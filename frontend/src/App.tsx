import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MotionConfig, motion } from 'framer-motion'
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  LayoutGrid,
  Mail as MailLucide,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search as SearchLucide,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import { isSoundEnabled, playSound, setSoundEnabled } from './utils/sounds'
import { AgentCopilot } from './components/AgentCopilot'
import { AnalyticsView } from './components/AnalyticsView'
import { MailMindLogo } from './components/BrandSystem'
import {
  CORBEL_WORKSPACE_CSS,
  CorbelLogoMark,
  CorbelOdometer,
  CorbelOverview,
  CorbelPalettePicker,
  CorbelPillTabs,
  CorbelRiseTitle,
  type CorbelPalette,
  type CorbelTheme,
  type PillItem,
} from './components/CorbelWorkspace'
import { InteractiveCalendar } from './components/InteractiveCalendar'
import { LandingPage } from './components/LandingPage'
import { MiloCompanionDock } from './components/MiloMascot'
import { RulesAndContactsView } from './components/RulesAndContactsView'
import { RipplePulseLoader } from './components/ui/ripple-pulse-loader'
import { Badge, Button, EmptyState, IconButton, Input, Modal, Select, Switch, Textarea, UiIcon, type UiIconName } from './components/ui'
import { api, clearToken, getToken, setToken } from './services/api'
import type {
  AnalyticsData,
  CalendarEvent,
  Draft,
  Mail as MailType,
  Priority,
  Task,
  UserProfile,
  WorkspaceSettings,
} from './types'

type Page = 'overview' | 'inbox' | 'agent' | 'tasks' | 'calendar' | 'briefings' | 'drafts' | 'rules' | 'analytics' | 'settings' | 'landing'

const nav: { id: Page; label: string; icon: UiIconName; countKey?: 'inbox' | 'tasks' | 'drafts' }[] = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'inbox', label: 'Inbox', icon: 'inbox', countKey: 'inbox' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks', countKey: 'tasks' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'drafts', label: 'Drafts', icon: 'drafts', countKey: 'drafts' },
  { id: 'briefings', label: 'Briefings', icon: 'briefings' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'agent', label: 'Milo', icon: 'agent' },
  { id: 'rules', label: 'Rules & VIPs', icon: 'rules' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

const pageTitles: Record<Page, string> = {
  overview: 'Overview',
  inbox: 'Smart Inbox',
  agent: 'Milo · AI Assistant',
  tasks: 'Tasks & Actions',
  calendar: 'Google Calendar',
  briefings: 'Executive Briefing',
  drafts: 'Saved Drafts',
  rules: 'Rules & VIP Contacts',
  analytics: 'Analytics',
  settings: 'Settings & Integrations',
  landing: 'MailMind',
}

const EMAIL_CATEGORIES = ['Work', 'Meetings', 'Finance', 'Applications', 'Education', 'Personal', 'Promotions', 'Social', 'Other']

// The backend only sends short error codes after Google sign-in; these are the texts shown.
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  login_failed: 'Google sign-in failed. Please try again.',
  invalid_state: 'Your sign-in session expired or was started in another browser. Please try again.',
  missing_code: 'Google did not complete the sign-in. Please try again.',
  access_denied: 'Google sign-in was cancelled.',
  consent_required: 'Please allow the requested Google permissions to continue.',
  interaction_required: 'Please complete the Google sign-in and try again.',
  login_required: 'Please sign in to Google and try again.',
  oauth_not_configured: 'Google sign-in is not configured on the server.',
  token_exchange_failed: 'Google sign-in could not be completed. Please try again.',
  userinfo_failed: 'Could not read your Google profile. Please try again.',
  email_missing: 'Your Google account did not share an email address.',
  email_not_verified: 'Your Google account email is not verified.',
  account_disabled: 'This account has been disabled.',
}

// One login-code exchange and one initial sync per page load, shared across React StrictMode mounts.
let pendingLoginExchange: Promise<void> | null = null
let pendingInitialSync: Promise<void> | null = null

function PriorityMark({ priority, showLabel = true }: { priority: Priority; showLabel?: boolean }) {
  return (
    <span className={`priority-pill priority-${priority || 'medium'}`}>
      <i />
      {showLabel && (priority || 'medium')}
    </span>
  )
}

function getGreeting(): string {
  const hr = new Date().getHours()
  if (hr < 12) return 'Good morning'
  if (hr < 17) return 'Good afternoon'
  return 'Good evening'
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return 'Recently'
  try {
    const d = new Date(dateStr)
    const now = new Date()
    const diffHours = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60))
    if (diffHours < 1) return 'Just now'
    if (diffHours < 24) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    if (diffHours < 48) return 'Yesterday'
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  } catch {
    return dateStr
  }
}

function formatDateTimeStr(dateStr?: string): { month: string; day: string; time: string } {
  if (!dateStr) return { month: 'EVT', day: '01', time: 'All day' }
  try {
    const trimmed = dateStr.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, dayNum] = trimmed.split('-').map(Number)
      const localDate = new Date(y, m - 1, dayNum)
      return {
        month: localDate.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
        day: String(dayNum).padStart(2, '0'),
        time: 'All day',
      }
    }
    const d = new Date(trimmed)
    if (Number.isNaN(d.getTime())) return { month: 'EVT', day: '01', time: dateStr }
    return {
      month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
      day: d.toLocaleDateString('en-US', { day: '2-digit' }),
      time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
  } catch {
    return { month: 'EVT', day: '01', time: 'Scheduled' }
  }
}

function mapApiEmail(e: any): MailType {
  const senderName = e.sender_name || (e.sender_email ? e.sender_email.split('@')[0] : 'Unknown')
  const bodyRaw = e.body_text || e.snippet || ''
  return {
    id: e.id,
    gmailMessageId: e.gmail_message_id,
    gmailThreadId: e.gmail_thread_id,
    sender: senderName,
    senderEmail: e.sender_email || '',
    initials: senderName
      .split(' ')
      .filter(Boolean)
      .map((n: string) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'MM',
    subject: e.subject || '(No subject)',
    preview: e.snippet || bodyRaw.slice(0, 120),
    body: bodyRaw.split(/\n\n+/).filter(Boolean),
    bodyRaw,
    bodyHtml: e.body_html || '',
    time: formatRelativeTime(e.received_at),
    receivedAt: e.received_at,
    category: e.category || 'Other',
    priority: (e.priority as Priority) || 'medium',
    unread: Boolean(e.is_unread),
    starred: Boolean(e.is_starred),
    archived: Boolean(e.is_archived),
    summary: e.ai_summary || e.snippet || '',
    keyInfo: Array.isArray(e.key_information) ? e.key_information : [],
    entities: e.entities || {},
    priorityReason: e.priority_reason || '',
  }
}

/* ============================================================
   SIDEBAR & TOPBAR
   ============================================================ */
function Sidebar({
  page,
  setPage,
  open,
  onClose,
  user,
  integrations,
  onLogout,
  onCompose,
  onConnectGoogle,
  counts,
  theme,
}: {
  page: Page
  setPage: (page: Page) => void
  open: boolean
  onClose: () => void
  user: UserProfile | null
  integrations?: WorkspaceSettings['integrations']
  onLogout: () => void
  onCompose: () => void
  onConnectGoogle: () => void
  counts: { inbox: number; tasks: number; drafts: number }
  theme: 'light' | 'dark'
}) {
  const initials = user?.full_name
    ? user.full_name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'MM'

  return (
    <>
      <div className={`sidebar-scrim ${open ? 'open' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 6px 14px' }}>
          <button
            type="button"
            onClick={() => {
              setPage('overview')
              onClose()
            }}
            className="logo"
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
          >
            <MailMindLogo tone={theme === 'light' ? 'light' : 'dark'} variant="horizontal" size={24} />
          </button>
          <IconButton label="Close navigation" className="menu-button" onClick={onClose}>
            <UiIcon name="close" size={16} />
          </IconButton>
        </div>

        <Button
          variant="primary"
          onClick={() => {
            onCompose()
            onClose()
          }}
          style={{ width: '100%', justifyContent: 'center', marginBottom: 4 }}
        >
          <UiIcon name="compose" size={14} /> Compose
        </Button>

        <nav className="side-nav" aria-label="Main navigation">
          {nav.map((item, idx) => (
            <div key={item.id}>
              {idx === 0 && (
                <div style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', letterSpacing: '0.06em', padding: '4px 10px 4px', textTransform: 'uppercase' }}>
                  Workspace
                </div>
              )}
              {idx === 5 && (
                <div style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', letterSpacing: '0.06em', padding: '12px 10px 4px', textTransform: 'uppercase' }}>
                  Intelligence
                </div>
              )}
              {idx === 8 && (
                <div style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', letterSpacing: '0.06em', padding: '12px 10px 4px', textTransform: 'uppercase' }}>
                  System
                </div>
              )}
              <button
                type="button"
                className={`nav-item ${page === item.id ? 'active' : ''}`}
                onClick={() => {
                  setPage(item.id)
                  onClose()
                }}
              >
                <UiIcon name={item.icon} size={15} />
                <span>{item.label}</span>
                {item.countKey && counts[item.countKey] > 0 && <em>{counts[item.countKey]}</em>}
              </button>
            </div>
          ))}
        </nav>

        {integrations && !integrations.gmail_connected && (
          <div
            className="card"
            style={{
              padding: 10,
              marginTop: 8,
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)', marginBottom: 6 }}>
              Connect Gmail
            </div>
            <Button size="sm" variant="primary" style={{ width: '100%' }} onClick={onConnectGoogle}>
              <UiIcon name="link" size={12} /> Link Account
            </Button>
          </div>
        )}

        <div className="sidebar-user-card">
          <div className="avatar">
            {user?.avatar_url ? <img src={user.avatar_url} alt={user.full_name} /> : initials}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.full_name || 'Workspace User'}</span>
              {integrations?.gmail_connected && <span className="live-dot" title="Gmail connected" />}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.email || 'Not signed in'}
            </div>
          </div>
          <IconButton label="Log out" onClick={onLogout}>
            <UiIcon name="logout" size={14} />
          </IconButton>
        </div>
      </aside>
    </>
  )
}

function Topbar({
  page,
  openNav,
  onSearch,
  onSync,
  isSyncing,
  onToggleCopilot,
  copilotOpen,
  theme,
  onToggleTheme,
  onOpenShortcuts,
  notifications,
  onSelectNotification,
}: {
  page: Page
  openNav: () => void
  onSearch: () => void
  onSync: () => void
  isSyncing: boolean
  onToggleCopilot: () => void
  copilotOpen: boolean
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onOpenShortcuts: () => void
  notifications: { id: string; title: string; subtitle: string; targetPage: Page; mailId?: string }[]
  onSelectNotification: (n: { targetPage: Page; mailId?: string }) => void
}) {
  const [notifOpen, setNotifOpen] = useState(false)

  return (
    <header className="topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <IconButton label="Open navigation" className="menu-button" onClick={openNav}>
          <UiIcon name="menu" size={17} />
        </IconButton>
        <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 14.5 }}>
          {pageTitles[page]}
        </span>
      </div>

      <button type="button" className="search-trigger" onClick={onSearch}>
        <UiIcon name="search" size={14} />
        <span>Search mail, tasks, drafts, or calendar…</span>
        <kbd>⌘K</kbd>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', position: 'relative' }}>
        <Button size="sm" variant={copilotOpen ? 'primary' : 'default'} onClick={onToggleCopilot} title="Toggle Assistant (Ctrl/Cmd + J)">
          <UiIcon name="agent" size={13} />
          <span>Assistant</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, opacity: 0.7 }}>⌘J</span>
        </Button>

        <Button size="sm" variant="default" onClick={onSync} disabled={isSyncing} title="Sync Gmail & Calendar">
          <UiIcon name="sync" size={13} className={isSyncing ? 'sync-spinning' : ''} />
          <span>{isSyncing ? 'Syncing…' : 'Sync'}</span>
        </Button>

        <IconButton label="Keyboard shortcuts (?)" onClick={onOpenShortcuts}>
          <UiIcon name="keyboard" size={15} />
        </IconButton>

        <IconButton label="Toggle theme" onClick={onToggleTheme}>
          <UiIcon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
        </IconButton>

        <IconButton label="Notifications" onClick={() => setNotifOpen((v) => !v)}>
          <UiIcon name="bell" size={15} />
          {notifications.length > 0 && <span className="notification-dot" />}
        </IconButton>

        {notifOpen && (
          <div
            className="card"
            style={{
              position: 'absolute',
              top: '42px',
              right: 0,
              width: 320,
              maxHeight: 380,
              overflowY: 'auto',
              boxShadow: 'var(--shadow-lg)',
              zIndex: 50,
            }}
          >
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13 }}>Alerts ({notifications.length})</strong>
              <IconButton label="Close notifications" onClick={() => setNotifOpen(false)}>
                <UiIcon name="close" size={14} />
              </IconButton>
            </div>
            {notifications.length > 0 ? (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectNotification(n)
                    setNotifOpen(false)
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    border: 'none',
                    borderBottom: '1px solid var(--line)',
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{n.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{n.subtitle}</div>
                </button>
              ))
            ) : (
              <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                You are completely caught up.
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

/* ============================================================
   OVERVIEW PAGE
   ============================================================ */
function Overview({
  user,
  integrations,
  tasks,
  emails,
  events,
  briefing,
  onToggleTask,
  openMail,
  navigate,
  onAskCopilot,
  onConnectGoogle,
  onSyncAll,
  isSyncing,
}: {
  user: UserProfile | null
  integrations?: WorkspaceSettings['integrations']
  tasks: Task[]
  emails: MailType[]
  events: CalendarEvent[]
  briefing: any
  onToggleTask: (id: string) => void
  openMail: (id: string) => void
  navigate: (page: Page) => void
  onAskCopilot: (prompt: string) => void
  onConnectGoogle: () => void
  onSyncAll: () => void
  isSyncing: boolean
}) {
  const [quickPrompt, setQuickPrompt] = useState('')
  const firstName = user?.full_name ? user.full_name.split(' ')[0] : 'there'

  const criticalCount = emails.filter((e) => e.priority === 'critical' && !e.archived).length
  const unreadImportant = emails.filter((e) => e.unread && (e.priority === 'critical' || e.priority === 'high')).length
  const pendingTasks = tasks.filter((t) => !t.completed)
  const upcomingEventsCount = events.length

  return (
    <div className="page-container">
      <div className="page-header" style={{ marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </div>
          <h1>
            {getGreeting()}, {firstName}
          </h1>
          <p>
            {integrations?.gmail_connected
              ? `Synced with ${integrations.connected_email}`
              : 'Connect your Google account in Settings to sync live mail and calendar.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {integrations && !integrations.gmail_connected && (
            <Button variant="primary" onClick={onConnectGoogle}>
              <UiIcon name="link" size={14} /> Connect Gmail
            </Button>
          )}
          <Button variant="default" onClick={onSyncAll} disabled={isSyncing}>
            <UiIcon name="sync" size={13} className={isSyncing ? 'sync-spinning' : ''} />
            {isSyncing ? 'Syncing…' : 'Sync'}
          </Button>
          <Button variant="default" onClick={() => navigate('briefings')}>
            <UiIcon name="briefings" size={13} /> Full Briefing
          </Button>
        </div>
      </div>

      {/* Unified 4-Column Executive Metric Strip */}
      <div className="mm-metric-strip" style={{ marginBottom: 14 }}>
        {[
          {
            label: 'Critical',
            value: criticalCount,
            note: 'Immediate review',
            page: 'inbox' as Page,
            dot: criticalCount > 0 ? 'var(--critical)' : 'var(--text-faint)',
          },
          {
            label: 'Unread Priority',
            value: unreadImportant,
            note: 'High & critical',
            page: 'inbox' as Page,
            dot: unreadImportant > 0 ? 'var(--high)' : 'var(--text-faint)',
          },
          {
            label: 'Open Tasks',
            value: pendingTasks.length,
            note: 'Action items',
            page: 'tasks' as Page,
            dot: pendingTasks.length > 0 ? 'var(--accent)' : 'var(--text-faint)',
          },
          {
            label: 'Schedule',
            value: upcomingEventsCount,
            note: 'Calendar events',
            page: 'calendar' as Page,
            dot: upcomingEventsCount > 0 ? 'var(--success)' : 'var(--text-faint)',
          },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            className="mm-metric-cell"
            onClick={() => navigate(stat.page)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: stat.dot, flexShrink: 0 }} />
              <span>{stat.label}</span>
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 26,
                fontWeight: 600,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
                color: 'var(--text)',
                lineHeight: 1.15,
              }}
            >
              {stat.value}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{stat.note}</div>
          </button>
        ))}
      </div>

      {/* Integrated Assistant Spotlight Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!quickPrompt.trim()) return
          onAskCopilot(quickPrompt.trim())
          setQuickPrompt('')
        }}
        className="mm-command-pill"
        style={{ marginBottom: 18 }}
      >
        <UiIcon name="agent" size={15} color="var(--accent-text)" />
        <input
          value={quickPrompt}
          onChange={(e) => setQuickPrompt(e.target.value)}
          placeholder="Ask Assistant to search mail, draft replies, extract tasks, or check schedule…"
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            fontSize: 13.5,
            color: 'var(--text)',
          }}
        />
        <Button size="sm" variant={quickPrompt.trim() ? 'primary' : 'default'} type="submit" disabled={!quickPrompt.trim()}>
          Ask <UiIcon name="arrow-right" size={12} />
        </Button>
      </form>

      {/* Asymmetric Command Workspace */}
      <div className="mm-overview-grid">
        {/* Left Primary Column: Inbox Queue & Tasks */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600 }}>Inbox Queue</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Latest classified messages</p>
              </div>
              <Button size="sm" variant="quiet" onClick={() => navigate('inbox')}>
                Open Inbox <UiIcon name="arrow-right" size={12} />
              </Button>
            </div>

            {emails.filter((e) => !e.archived).length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {emails
                  .filter((e) => !e.archived)
                  .slice(0, 6)
                  .map((mail, idx, arr) => (
                    <button
                      key={mail.id}
                      type="button"
                      className="mm-row-hover"
                      onClick={() => openMail(mail.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 18px',
                        border: 'none',
                        borderBottom: idx === arr.length - 1 ? 'none' : '1px solid var(--line)',
                        background: 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                      }}
                    >
                      <span className="avatar">{mail.initials}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <strong style={{ fontSize: 13, fontWeight: mail.unread ? 600 : 500, color: 'var(--text)' }}>{mail.sender}</strong>
                          {mail.unread && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {mail.subject}
                        </div>
                      </div>
                      <Badge>{mail.category}</Badge>
                      <PriorityMark priority={mail.priority} />
                      <span style={{ fontSize: 11.5, color: 'var(--text-faint)', fontFamily: 'var(--font-mono)', minWidth: 56, textAlign: 'right' }}>
                        {mail.time}
                      </span>
                    </button>
                  ))}
              </div>
            ) : (
              <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                No active inbox emails. Click <strong>Sync</strong> to fetch messages.
              </div>
            )}
          </section>

          <section className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600 }}>Action Items</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Open tasks ordered by urgency</p>
              </div>
              <Button size="sm" variant="quiet" onClick={() => navigate('tasks')}>
                All Tasks <UiIcon name="arrow-right" size={12} />
              </Button>
            </div>
            {pendingTasks.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {pendingTasks.slice(0, 5).map((task, idx, arr) => (
                  <div
                    key={task.id}
                    className="mm-row-hover"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 18px',
                      borderBottom: idx === arr.length - 1 ? 'none' : '1px solid var(--line)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label="Toggle task"
                      style={{
                        width: 17,
                        height: 17,
                        borderRadius: 4,
                        border: '1.5px solid var(--line-strong)',
                        background: task.completed ? 'var(--accent)' : 'var(--bg-subtle)',
                        color: 'var(--accent-ink)',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      {task.completed && <UiIcon name="check" size={11} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => (task.sourceId ? openMail(task.sourceId) : navigate('tasks'))}
                      style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', minWidth: 0 }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {task.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {task.source || 'Task'} · {task.due || 'Pending'}
                      </div>
                    </button>
                    <PriorityMark priority={task.priority} />
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                All caught up — no pending tasks.
              </div>
            )}
          </section>
        </div>

        {/* Right Executive Rail: Daily Briefing + Deadlines & Waiting */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <aside
            className="card"
            style={{
              padding: 18,
              borderTop: '2px solid var(--accent)',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Badge tone="accent">DAILY BRIEFING</Badge>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-faint)' }}>
                {briefing?.waiting_on_responses?.length || 0} awaiting · {briefing?.upcoming_deadlines?.length || 0} due
              </span>
            </div>
            <div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16.5, fontWeight: 600, marginBottom: 6, color: 'var(--text)', letterSpacing: '-0.015em' }}>
                {briefing?.title || 'Your day, distilled.'}
              </h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {briefing?.executive_summary || 'Sync your inbox to generate your personalized daily briefing.'}
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <Button size="sm" variant="primary" onClick={() => navigate('briefings')}>
                Read Briefing <UiIcon name="arrow-right" size={12} />
              </Button>
            </div>
          </aside>

          <section className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 600 }}>Deadlines & Follow-ups</h2>
              <Badge>{(briefing?.upcoming_deadlines?.length || 0) + (briefing?.waiting_on_responses?.length || 0)}</Badge>
            </div>

            <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                  Upcoming Deadlines
                </div>
                {briefing?.upcoming_deadlines?.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {briefing.upcoming_deadlines.slice(0, 3).map((d: any, i: number) => (
                      <button
                        key={i}
                        type="button"
                        className="mm-row-hover"
                        onClick={() => navigate('tasks')}
                        style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 8px', borderRadius: 6, background: 'transparent', border: 'none', fontSize: 12.5, cursor: 'pointer' }}
                      >
                        <span style={{ fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }}>{d.title}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>{d.due}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No upcoming deadlines.</div>
                )}
              </div>

              <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                  Waiting on Response
                </div>
                {briefing?.waiting_on_responses?.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {briefing.waiting_on_responses.slice(0, 3).map((w: any, i: number) => (
                      <button
                        key={i}
                        type="button"
                        className="mm-row-hover"
                        onClick={() => navigate('inbox')}
                        style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 8px', borderRadius: 6, background: 'transparent', border: 'none', fontSize: 12.5, cursor: 'pointer' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.subject}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{w.from || w.sender}</div>
                        </div>
                        <Badge tone="warning">{w.status || 'Pending'}</Badge>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No response blockers.</div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

/* ============================================================
   SMART INBOX PAGE (FULL CRUD + BULK + THREAD SUMMARY + REPLY/FORWARD)
   ============================================================ */
function InboxPage({
  emails,
  selectedId,
  selectMail,
  tasks,
  onToggleTask,
  onRefreshAll,
  onOpenCompose,
  onCreateTaskFromMail,
  onScheduleMeetingFromMail,
  senderFilter,
  onClearSenderFilter,
  onSync,
  isSyncing,
  onOptimisticPatch,
  onOptimisticDelete,
  toast,
}: {
  emails: MailType[]
  selectedId: string
  selectMail: (id: string) => void
  tasks: Task[]
  onToggleTask: (id: string) => void
  onRefreshAll: () => Promise<void>
  onOpenCompose: (prefill?: { to?: string; subject?: string; body?: string }) => void
  onCreateTaskFromMail: (mail: MailType) => void
  onScheduleMeetingFromMail: (mail: MailType) => void
  senderFilter: string
  onClearSenderFilter: () => void
  onSync: () => void
  isSyncing: boolean
  onOptimisticPatch?: (emailId: string, patch: { is_unread?: boolean; is_starred?: boolean; is_archived?: boolean; category?: string; priority?: string }) => void
  onOptimisticDelete?: (emailId: string) => void
  toast: (msg: string) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [showIntelligence, setShowIntelligence] = useState(true)
  const [composerOpen, setComposerOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [threadSummary, setThreadSummary] = useState<any>(null)
  const [threadEmails, setThreadEmails] = useState<MailType[]>([])
  const [viewMode, setViewMode] = useState<'text' | 'html'>('text')
  const [loadingThread, setLoadingThread] = useState(false)
  const [reanalyzing, setReanalyzing] = useState(false)

  const filtered = useMemo(() => {
    return emails.filter((mail) => {
      if (senderFilter && mail.senderEmail.toLowerCase() !== senderFilter.toLowerCase()) {
        return false
      }
      if (filter === 'Archived') {
        if (!mail.archived) return false
      } else {
        if (mail.archived) return false
      }
      if (filter === 'Unread' && !mail.unread) return false
      if (filter === 'Starred' && !mail.starred) return false
      if (!['All', 'Unread', 'Starred', 'Archived'].includes(filter)) {
        if (mail.category.toLowerCase() !== filter.toLowerCase()) return false
      }
      if (priorityFilter !== 'all' && mail.priority !== priorityFilter) return false
      if (query.trim()) {
        const hay = `${mail.sender} ${mail.senderEmail} ${mail.subject} ${mail.preview} ${mail.summary}`.toLowerCase()
        if (!hay.includes(query.toLowerCase())) return false
      }
      return true
    })
  }, [emails, filter, priorityFilter, query, senderFilter])

  const selected = filtered.find((m) => m.id === selectedId) ?? emails.find((m) => m.id === selectedId) ?? filtered[0] ?? null

  useEffect(() => {
    setThreadSummary(null)
    setThreadEmails([])
    setViewMode(selected?.bodyHtml ? 'html' : 'text')
    if (!selected?.id) return
    api
      .getEmailThread(selected.id)
      .then((res) => {
        if (res?.emails?.length > 1) {
          setThreadEmails(res.emails.map(mapApiEmail))
        }
        if (res?.summary) {
          setThreadSummary(res.summary)
        }
      })
      .catch(() => {})
  }, [selected?.id])

  // Single-key inbox shortcuts (j/k/e/s/r) when not typing
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.metaKey || ev.ctrlKey || ev.altKey) return
      if (!filtered.length || !selected) return
      const idx = filtered.findIndex((m) => m.id === selected.id)
      if (ev.key === 'j' && idx < filtered.length - 1) {
        selectMail(filtered[idx + 1].id)
      } else if (ev.key === 'k' && idx > 0) {
        selectMail(filtered[idx - 1].id)
      } else if (ev.key === 'e') {
        handlePatchEmail(selected.id, { is_archived: !selected.archived }, selected.archived ? 'Restored to inbox' : 'Archived email')
      } else if (ev.key === 's') {
        handlePatchEmail(selected.id, { is_starred: !selected.starred })
      } else if (ev.key === 'r') {
        ev.preventDefault()
        setComposerOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered, selected])

  const handlePatchEmail = async (emailId: string, patch: { is_unread?: boolean; is_starred?: boolean; is_archived?: boolean; category?: string; priority?: string }, msg?: string) => {
    if (patch.is_starred === true) playSound('star')
    else if (patch.is_starred === false) playSound('unstar')
    else if (patch.is_archived !== undefined) playSound('archive')
    else if (patch.is_unread !== undefined) playSound('markRead')
    else playSound('click')
    onOptimisticPatch?.(emailId, patch)
    if (msg) toast(msg)
    try {
      await api.updateEmail(emailId, patch)
      await onRefreshAll()
    } catch (err: any) {
      playSound('error')
      await onRefreshAll().catch(() => {})
      toast(err.message || 'Update failed')
    }
  }

  const handleDeleteEmail = async (emailId: string) => {
    playSound('delete')
    onOptimisticDelete?.(emailId)
    toast('Email moved to trash')
    try {
      await api.deleteEmail(emailId, false)
      await onRefreshAll()
    } catch (err: any) {
      playSound('error')
      await onRefreshAll().catch(() => {})
      toast(err.message || 'Delete failed')
    }
  }

  const handleBulkAction = async (action: string) => {
    if (selectedIds.length === 0) return
    try {
      const res = await api.bulkEmails(selectedIds, action)
      setSelectedIds([])
      await onRefreshAll()
      playSound(
        action === 'archive'
          ? 'archive'
          : action === 'mark_read'
            ? 'markRead'
            : action === 'star'
              ? 'star'
              : action === 'delete'
                ? 'delete'
                : 'click',
      )
      toast(`Applied '${action}' to ${res.affected_count} email(s)`)
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Bulk action failed')
    }
  }

  const handleSummarizeThread = async () => {
    if (!selected) return
    setLoadingThread(true)
    try {
      const res = await api.summarizeThread(selected.id)
      setThreadSummary(res)
      toast('Thread summary generated')
    } catch (err: any) {
      toast(err.message || 'Unable to summarize thread')
    } finally {
      setLoadingThread(false)
    }
  }

  const handleReanalyze = async () => {
    if (!selected) return
    setReanalyzing(true)
    try {
      await api.reanalyzeEmail(selected.id)
      await onRefreshAll()
      toast('AI analysis refreshed')
    } catch (err: any) {
      toast(err.message || 'Re-analysis failed')
    } finally {
      setReanalyzing(false)
    }
  }

  const toggleCheck = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  return (
    <div className={`inbox-workspace ${showIntelligence ? '' : 'no-intel'}`}>
      {/* Left: List */}
      <section className="inbox-list-pane">
        <div style={{ padding: 12, borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <span style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-faint)', display: 'grid', placeItems: 'center' }}>
                <UiIcon name="search" size={14} />
              </span>
              <Input
                aria-label="Search inbox"
                placeholder="Search mail…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ paddingLeft: 32, height: 36 }}
              />
            </div>
            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              style={{ width: 112, height: 36, fontSize: 12.5 }}
            >
              <option value="all">All levels</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </div>

          <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
            {['All', 'Unread', 'Starred', 'Work', 'Meetings', 'Finance', 'Applications', 'Promotions', 'Archived'].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  border: '1px solid',
                  borderColor: filter === item ? 'var(--accent)' : 'var(--line)',
                  background: filter === item ? 'var(--accent-soft)' : 'transparent',
                  color: filter === item ? 'var(--accent-text)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
            <span>{filtered.length} messages</span>
            <Button size="sm" variant="quiet" onClick={onSync} disabled={isSyncing}>
              <UiIcon name="sync" size={12} className={isSyncing ? 'sync-spinning' : ''} />
              {isSyncing ? 'Syncing…' : 'Sync'}
            </Button>
          </div>

          {senderFilter && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderRadius: 6, background: 'var(--accent-soft)', fontSize: 12 }}>
              <span style={{ color: 'var(--accent-text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Sender: {senderFilter}
              </span>
              <button type="button" onClick={onClearSenderFilter} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-text)', fontWeight: 700 }}>
                ×
              </button>
            </div>
          )}

          {selectedIds.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: 6, borderRadius: 8, background: 'var(--accent-soft)' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-text)', marginRight: 4 }}>
                {selectedIds.length} selected
              </span>
              <Button size="sm" variant="default" onClick={() => handleBulkAction('mark_read')}>Read</Button>
              <Button size="sm" variant="default" onClick={() => handleBulkAction('archive')}>Archive</Button>
              <Button size="sm" variant="danger" onClick={() => handleBulkAction('delete')}>Delete</Button>
              <Button size="sm" variant="quiet" onClick={() => setSelectedIds([])}>Clear</Button>
            </div>
          )}
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filtered.length > 0 ? (
            filtered.map((mail) => (
              <div
                key={mail.id}
                className={`mail-item ${mail.id === selected?.id ? 'selected' : ''} ${mail.unread ? 'unread' : ''}`}
                onClick={() => {
                  selectMail(mail.id)
                  if (mail.unread) {
                    api.updateEmail(mail.id, { is_unread: false }).then(() => onRefreshAll()).catch(() => {})
                  }
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(mail.id)}
                  onChange={() => toggleCheck(mail.id)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Select ${mail.subject}`}
                  style={{ marginTop: 4, cursor: 'pointer' }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span className="mail-sender" style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {mail.sender}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-faint)', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                      {mail.time}
                    </span>
                  </div>
                  <div className="mail-subject" style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', margin: '2px 0' }}>
                    {mail.subject}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {mail.preview}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <Badge>{mail.category}</Badge>
                    <PriorityMark priority={mail.priority} />
                    {mail.starred && <UiIcon name="star-filled" size={12} color="#F59E0B" />}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No emails match this filter.
            </div>
          )}
        </div>
      </section>

      {/* Center: Reader */}
      <section className="inbox-reader-pane">
        {selected ? (
          <>
            <div
              style={{
                padding: '10px 20px',
                borderBottom: '1px solid var(--line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <IconButton
                  label={selected.archived ? 'Restore to Inbox' : 'Archive'}
                  onClick={() =>
                    handlePatchEmail(
                      selected.id,
                      { is_archived: !selected.archived },
                      selected.archived ? 'Restored to inbox' : 'Archived email',
                    )
                  }
                >
                  <UiIcon name={selected.archived ? 'archive-restore' : 'archive'} size={15} />
                </IconButton>
                <IconButton
                  label={selected.unread ? 'Mark read' : 'Mark unread'}
                  onClick={() =>
                    handlePatchEmail(
                      selected.id,
                      { is_unread: !selected.unread },
                      selected.unread ? 'Marked as read' : 'Marked as unread',
                    )
                  }
                >
                  <UiIcon name="mail-open" size={15} />
                </IconButton>
                <IconButton
                  label={selected.starred ? 'Unstar' : 'Star'}
                  onClick={() => handlePatchEmail(selected.id, { is_starred: !selected.starred })}
                >
                  <UiIcon name={selected.starred ? 'star-filled' : 'star'} size={15} color={selected.starred ? '#F59E0B' : 'currentColor'} />
                </IconButton>
                <IconButton label="Delete email" onClick={() => handleDeleteEmail(selected.id)}>
                  <UiIcon name="trash" size={15} />
                </IconButton>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Select
                  aria-label="Category"
                  value={EMAIL_CATEGORIES.find((c) => c.toLowerCase() === (selected.category || '').toLowerCase()) || 'Other'}
                  onChange={(e) => handlePatchEmail(selected.id, { category: e.target.value }, `Category updated to ${e.target.value}`)}
                  style={{ width: 132, height: 34, fontSize: 12.5, fontWeight: 600 }}
                >
                  {EMAIL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
                <Select
                  aria-label="Priority"
                  value={['critical', 'high', 'medium', 'low'].includes((selected.priority || '').toLowerCase()) ? selected.priority.toLowerCase() : 'medium'}
                  onChange={(e) => handlePatchEmail(selected.id, { priority: e.target.value }, `Priority set to ${e.target.value}`)}
                  style={{ width: 112, height: 34, fontSize: 12.5, fontWeight: 600 }}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
                <IconButton
                  label={showIntelligence ? 'Hide Inspector' : 'Show Inspector'}
                  active={showIntelligence}
                  onClick={() => setShowIntelligence((v) => !v)}
                >
                  <UiIcon name="briefings" size={15} />
                </IconButton>
              </div>
            </div>

            <div style={{ padding: '24px 28px', flex: 1 }}>
              <div style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Badge tone="accent">{selected.category}</Badge>
                  <PriorityMark priority={selected.priority} />
                </div>
                <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, lineHeight: 1.25 }}>
                  {selected.subject}
                </h1>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 16, borderBottom: '1px solid var(--line)', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="avatar" style={{ width: 38, height: 38 }}>{selected.initials}</span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{selected.sender}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>&lt;{selected.senderEmail}&gt;</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {selected.bodyHtml && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <Button size="sm" variant={viewMode === 'html' ? 'primary' : 'default'} onClick={() => setViewMode('html')}>
                        Rich View
                      </Button>
                      <Button size="sm" variant={viewMode === 'text' ? 'primary' : 'default'} onClick={() => setViewMode('text')}>
                        Plain Text
                      </Button>
                    </div>
                  )}
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    {selected.time}
                  </span>
                </div>
              </div>

              {viewMode === 'html' && selected.bodyHtml ? (
                <div className="card" style={{ marginBottom: 24, overflow: 'hidden', background: '#FFFFFF' }}>
                  <iframe
                    title="Email HTML Preview"
                    sandbox=""
                    srcDoc={selected.bodyHtml}
                    style={{ width: '100%', minHeight: 340, border: 'none', display: 'block' }}
                  />
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14.5, lineHeight: 1.7, color: 'var(--text-secondary)', marginBottom: 26 }}>
                  {selected.body.map((p, idx) => (
                    <p key={idx} style={{ whiteSpace: 'pre-wrap' }}>{p}</p>
                  ))}
                </div>
              )}

              {threadEmails.length > 1 && (
                <div style={{ marginBottom: 22 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                    Conversation Thread ({threadEmails.length} messages)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {threadEmails.map((tm) => (
                      <div key={tm.id} className="card" style={{ padding: 12, background: tm.id === selected.id ? 'var(--accent-soft)' : 'var(--bg)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                          <strong>{tm.sender}</strong>
                          <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{tm.time}</span>
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                          {tm.bodyRaw.slice(0, 400)}{tm.bodyRaw.length > 400 ? '…' : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                <Button variant="primary" onClick={() => setComposerOpen(true)}>
                  <UiIcon name="arrow-left" size={13} /> Reply
                </Button>
                <Button
                  variant="default"
                  onClick={() =>
                    onOpenCompose({
                      subject: `Fwd: ${selected.subject}`,
                      body: `\n\n---------- Forwarded message ---------\nFrom: ${selected.sender} <${selected.senderEmail}>\nSubject: ${selected.subject}\n\n${selected.bodyRaw}`,
                    })
                  }
                >
                  <UiIcon name="forward" size={13} /> Forward
                </Button>
                <Button variant="default" onClick={() => onCreateTaskFromMail(selected)}>
                  <UiIcon name="tasks" size={13} /> Turn into Task
                </Button>
                <Button variant="default" onClick={() => onScheduleMeetingFromMail(selected)}>
                  <UiIcon name="calendar" size={13} /> Schedule Meeting
                </Button>
                <Button variant="default" onClick={handleSummarizeThread} disabled={loadingThread}>
                  <UiIcon name="briefings" size={13} /> {loadingThread ? 'Summarizing…' : 'Summarize Thread'}
                </Button>
              </div>

              {threadSummary && (
                <div className="card" style={{ marginTop: 18, padding: 16, background: 'var(--bg)' }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6, color: 'var(--accent-text)' }}>
                    Thread Synthesis: {threadSummary.main_topic}
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 8 }}>{threadSummary.overview}</p>
                  {threadSummary.who_needs_to_respond && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      <strong>Next responder:</strong> {threadSummary.who_needs_to_respond}
                    </div>
                  )}
                </div>
              )}

              {composerOpen && (
                <ReplyComposer
                  mail={selected}
                  onClose={() => setComposerOpen(false)}
                  onRefreshAll={onRefreshAll}
                  toast={toast}
                />
              )}
            </div>
          </>
        ) : (
          <div style={{ padding: 36 }}>
            <EmptyState
              icon={<UiIcon name="inbox" size={20} />}
              title="No message selected"
              detail="Select an email from your inbox or click Sync to import your latest Gmail messages."
              action={<Button variant="primary" onClick={onSync}>Sync Gmail</Button>}
            />
          </div>
        )}
      </section>

      {/* Right: Inspector */}
      {showIntelligence && selected && (
        <aside className="inbox-intel-pane">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 13.5 }}>
              <UiIcon name="briefings" size={14} color="var(--text-muted)" />
              <span>Message Analysis</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Button size="sm" variant="quiet" onClick={handleReanalyze} disabled={reanalyzing}>
                <UiIcon name="sync" size={12} className={reanalyzing ? 'sync-spinning' : ''} />
                {reanalyzing ? 'Running…' : 'Re-run'}
              </Button>
              <IconButton label="Close Inspector" onClick={() => setShowIntelligence(false)}>
                <UiIcon name="close" size={14} />
              </IconButton>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Summary
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>{selected.summary}</p>
            </div>

            {selected.priorityReason && (
              <div className="card" style={{ padding: 14 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Priority Rationale
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <span style={{ flexShrink: 0, marginTop: 2 }}>
                    <UiIcon name="alert" size={14} color="var(--text-muted)" />
                  </span>
                  <span>{selected.priorityReason}</span>
                </div>
              </div>
            )}

            {selected.keyInfo && selected.keyInfo.length > 0 && (
              <div className="card" style={{ padding: 14 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                  Key Facts
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selected.keyInfo.map((info, i) => (
                    <div key={i} style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', gap: 6 }}>
                      <span style={{ color: 'var(--accent)' }}>•</span>
                      <span>{info}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                Extracted Tasks
              </div>
              {tasks.filter((t) => t.sourceId === selected.id).length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tasks
                    .filter((t) => t.sourceId === selected.id)
                    .map((t) => (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5 }}>
                        <input
                          type="checkbox"
                          checked={t.completed}
                          onChange={() => onToggleTask(t.id)}
                          style={{ marginTop: 3, cursor: 'pointer' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600, textDecoration: t.completed ? 'line-through' : 'none' }}>{t.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t.due || 'Pending'}</div>
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No tasks extracted for this message.</div>
              )}
            </div>

            {selected.entities && Object.values(selected.entities).some((arr: any) => Array.isArray(arr) && arr.length > 0) && (
              <div className="card" style={{ padding: 14 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
                  Extracted Entities
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                  {(['people', 'organizations', 'dates_and_times'] as const).map((key) => {
                    const list = selected.entities?.[key]
                    if (!Array.isArray(list) || list.length === 0) return null
                    return (
                      <div key={key}>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-faint)', textTransform: 'uppercase', marginBottom: 4 }}>
                          {key.replace(/_/g, ' ')}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {list.map((v: string, idx: number) => (
                            <Badge key={idx}>{v}</Badge>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                Source Traceability
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span>Msg ID: {selected.gmailMessageId || selected.id.slice(0, 12)}</span>
                <span>Thread: {selected.gmailThreadId || 'N/A'}</span>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}

function ReplyComposer({
  mail,
  onClose,
  onRefreshAll,
  toast,
}: {
  mail: MailType
  onClose: () => void
  onRefreshAll: () => Promise<void>
  toast: (msg: string) => void
}) {
  const [tone, setTone] = useState<'professional' | 'concise' | 'friendly' | 'follow_up' | 'custom'>('professional')
  const [instructions, setInstructions] = useState('')
  const [text, setText] = useState('')
  const [draftId, setDraftId] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isSending, setIsSending] = useState(false)

  const handleGenerate = async () => {
    setIsGenerating(true)
    try {
      const res = await api.generateReply(mail.id, tone, instructions || undefined)
      setText(res.content)
      if (res.draft_id) setDraftId(res.draft_id)
      await onRefreshAll()
      toast('Reply draft generated with Gemini')
    } catch (err: any) {
      toast(err.message || 'Failed to generate reply')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleSaveDraft = async () => {
    if (!text.trim()) {
      toast('Enter reply content first')
      return
    }
    try {
      if (draftId) {
        await api.updateDraft(draftId, { content: text })
      } else {
        const created = await api.createDraft({
          email_id: mail.id,
          recipient: mail.senderEmail,
          subject: mail.subject.toLowerCase().startsWith('re:') ? mail.subject : `Re: ${mail.subject}`,
          content: text,
          style: tone,
        })
        setDraftId(created.id)
      }
      await onRefreshAll()
      toast('Draft saved')
    } catch (err: any) {
      toast(err.message || 'Failed to save draft')
    }
  }

  const handleSendNow = async () => {
    if (!text.trim()) {
      toast('Reply cannot be empty')
      return
    }
    setIsSending(true)
    try {
      if (draftId) {
        await api.updateDraft(draftId, { content: text })
        await api.sendDraft(draftId, false)
      } else {
        await api.composeEmail({
          to: mail.senderEmail,
          subject: mail.subject.toLowerCase().startsWith('re:') ? mail.subject : `Re: ${mail.subject}`,
          body: text,
          thread_id: mail.gmailThreadId,
        })
      }
      playSound('send')
      toast(`Reply sent to ${mail.senderEmail}`)
      await onRefreshAll()
      onClose()
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Failed to send reply')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="card" style={{ marginTop: 20, padding: 16, borderColor: 'var(--line-strong)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UiIcon name="edit" size={14} color="var(--text-muted)" />
          <strong style={{ fontSize: 13.5 }}>Reply to {mail.sender}</strong>
          <Badge>{mail.senderEmail}</Badge>
        </div>
        <IconButton label="Close composer" onClick={onClose}>
          <UiIcon name="close" size={14} />
        </IconButton>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10, alignItems: 'center' }}>
        {(['professional', 'concise', 'friendly', 'follow_up', 'custom'] as const).map((t) => (
          <Button key={t} size="sm" variant={tone === t ? 'primary' : 'default'} onClick={() => setTone(t)}>
            {t.replace('_', ' ')}
          </Button>
        ))}
        <Input
          placeholder="Optional instructions (e.g. 'approve budget and ask for timeline')…"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          style={{ flex: 1, minWidth: 200, height: 30, fontSize: 12 }}
        />
        <Button size="sm" variant="default" onClick={handleGenerate} disabled={isGenerating}>
          <UiIcon name="drafts" size={12} />
          {isGenerating ? 'Generating…' : 'Draft Reply'}
        </Button>
      </div>

      <Textarea
        rows={5}
        placeholder="Write your reply or click 'Draft Reply'…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button size="sm" variant="primary" onClick={handleSendNow} disabled={isSending}>
            <UiIcon name="send" size={12} /> {isSending ? 'Sending…' : 'Send Email'}
          </Button>
          <Button size="sm" variant="default" onClick={handleSaveDraft}>
            Save Draft
          </Button>
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Only sends when you click Send</span>
      </div>
    </div>
  )
}

/* ============================================================
   TASKS PAGE (FULL CRUD)
   ============================================================ */
function TasksPage({
  tasks,
  onToggleTask,
  onEditTask,
  onDeleteTask,
  openMail,
  onAddTask,
}: {
  tasks: Task[]
  onToggleTask: (id: string) => void
  onEditTask: (task: Task) => void
  onDeleteTask: (id: string) => void
  openMail: (id: string) => void
  onAddTask: () => void
}) {
  const [tab, setTab] = useState<'All' | 'Pending' | 'Completed'>('All')
  const visible = tasks.filter((t) => (tab === 'Completed' ? t.completed : tab === 'Pending' ? !t.completed : true))

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Tasks & Action Items</h1>
          <p>Create, edit, prioritize, and complete actions extracted from emails or created by you.</p>
        </div>
        <Button variant="primary" onClick={onAddTask}>
          <UiIcon name="plus" size={14} /> New Task
        </Button>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
        {(['All', 'Pending', 'Completed'] as const).map((item) => (
          <Button key={item} size="sm" variant={tab === item ? 'primary' : 'default'} onClick={() => setTab(item)}>
            {item}
          </Button>
        ))}
      </div>

      {visible.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map((task) => (
            <div
              key={task.id}
              className="card"
              style={{
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                opacity: task.completed ? 0.72 : 1,
              }}
            >
              <button
                type="button"
                onClick={() => onToggleTask(task.id)}
                aria-label="Toggle complete"
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 5,
                  border: '1.5px solid var(--line-strong)',
                  background: task.completed ? 'var(--accent)' : 'var(--surface)',
                  color: 'var(--accent-ink)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {task.completed && <UiIcon name="check" size={12} />}
              </button>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 14,
                    textDecoration: task.completed ? 'line-through' : 'none',
                  }}
                >
                  {task.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                  <Badge>{task.status || (task.completed ? 'completed' : 'pending')}</Badge>
                  <span>{task.source || 'Workspace'}</span>
                  {task.sourceThreadId && (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                      Thread: {task.sourceThreadId.slice(0, 12)}
                    </span>
                  )}
                  {task.due && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <UiIcon name="clock" size={11} /> {task.due}
                    </span>
                  )}
                  <Badge tone={task.isInferredDue ? 'warning' : 'accent'}>
                    {task.isInferredDue ? 'Inferred' : 'Explicit'}
                  </Badge>
                </div>
              </div>

              <PriorityMark priority={task.priority} />

              <div style={{ display: 'flex', gap: 4 }}>
                {task.sourceId && (
                  <IconButton label="Open source email" onClick={() => openMail(task.sourceId)}>
                    <UiIcon name="mail" size={14} />
                  </IconButton>
                )}
                <IconButton label="Edit task" onClick={() => onEditTask(task)}>
                  <UiIcon name="edit" size={14} />
                </IconButton>
                <IconButton label="Delete task" onClick={() => onDeleteTask(task.id)}>
                  <UiIcon name="trash" size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<UiIcon name="tasks" size={20} />}
          title="No tasks in this view"
          detail="Create a task manually, ask Assistant to extract tasks, or switch tabs."
          action={<Button variant="primary" onClick={onAddTask}><UiIcon name="plus" size={13} /> Add Task</Button>}
        />
      )}
    </div>
  )
}

/* ============================================================
   CALENDAR PAGE (FULL CRUD + GOOGLE SYNC)
   ============================================================ */
function CalendarPage({
  events,
  onSync,
  onNewMeeting,
  onEditEvent,
  onDeleteEvent,
  isSyncing,
  calendarError,
  onConnectGoogle,
}: {
  events: CalendarEvent[]
  onSync: () => void
  onNewMeeting: () => void
  onEditEvent: (evt: CalendarEvent) => void
  onDeleteEvent: (id: string) => void
  isSyncing: boolean
  calendarError?: string
  onConnectGoogle?: () => void
}) {
  const urlMatch = calendarError?.match(/https:\/\/[^\s]+/)
  const activationUrl = urlMatch ? urlMatch[0] : null

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Google Calendar</h1>
          <p>Synchronized schedule alongside email commitments and meetings.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="default" onClick={onSync} disabled={isSyncing}>
            <UiIcon name="sync" size={13} className={isSyncing ? 'sync-spinning' : ''} />
            {isSyncing ? 'Syncing…' : 'Sync Calendar'}
          </Button>
          <Button variant="primary" onClick={onNewMeeting}>
            <UiIcon name="plus" size={14} /> Schedule Event
          </Button>
        </div>
      </div>

      {calendarError && (
        <div
          className="card"
          style={{
            padding: 16,
            marginBottom: 18,
            borderColor: 'rgba(239, 68, 68, 0.35)',
            background: 'var(--danger-soft)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--danger)', marginBottom: 4 }}>
              Google Calendar Sync Notice
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {calendarError}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {activationUrl && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => window.open(activationUrl, '_blank', 'noreferrer')}
              >
                <UiIcon name="external-link" size={12} /> Enable Calendar API
              </Button>
            )}
            {onConnectGoogle && (
              <Button size="sm" variant="default" onClick={onConnectGoogle}>
                <UiIcon name="link" size={12} /> Reconnect Google
              </Button>
            )}
          </div>
        </div>
      )}

      {events.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {events.map((evt) => {
            const dt = formatDateTimeStr(evt.start)
            return (
              <div
                key={evt.id}
                className="card"
                style={{
                  padding: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 1, minWidth: 240 }}>
                  <div
                    style={{
                      width: 54,
                      height: 54,
                      borderRadius: 12,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em' }}>{dt.month}</span>
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: 19, lineHeight: 1.1 }}>{dt.day}</strong>
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <h3 style={{ fontWeight: 700, fontSize: 15 }}>{evt.title}</h3>
                      {evt.source === 'google' && <Badge tone="success">Google Synced</Badge>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {dt.time} {evt.location ? `· ${evt.location}` : ''}
                    </div>
                    {evt.description && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>{evt.description}</div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {evt.hangoutLink && (
                    <Button size="sm" variant="primary" onClick={() => window.open(evt.hangoutLink, '_blank')}>
                      <UiIcon name="video" size={12} /> Join Meet
                    </Button>
                  )}
                  {evt.htmlLink && (
                    <Button size="sm" variant="default" onClick={() => window.open(evt.htmlLink, '_blank')}>
                      <UiIcon name="external-link" size={12} /> Google
                    </Button>
                  )}
                  <IconButton label="Edit event" onClick={() => onEditEvent(evt)}>
                    <UiIcon name="edit" size={14} />
                  </IconButton>
                  <IconButton label="Delete event" onClick={() => onDeleteEvent(evt.id)}>
                    <UiIcon name="trash" size={14} />
                  </IconButton>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <EmptyState
          icon={<UiIcon name="calendar" size={20} />}
          title="No scheduled events"
          detail="Your calendar is clear. Schedule a meeting or sync your Google Calendar."
          action={<Button variant="primary" onClick={onNewMeeting}><UiIcon name="plus" size={13} /> Schedule Event</Button>}
        />
      )}
    </div>
  )
}

/* ============================================================
   BRIEFING PAGE
   ============================================================ */
function BriefingPage({
  briefing,
  navigate,
  onRefresh,
  isRefreshing,
  toast,
}: {
  briefing: any
  navigate: (page: Page) => void
  onRefresh: () => void
  isRefreshing: boolean
  toast: (msg: string) => void
}) {
  const buildMarkdown = () => {
    const crits = (briefing?.critical_items || []).map((c: any) => `- **${c.title || c.subject}** (${c.meta || 'Urgent'})`).join('\n') || '- None'
    const acts = (briefing?.action_items || []).map((a: any) => `- [ ] ${a.title} *(Due: ${a.due || 'Pending'})*`).join('\n') || '- None'
    const waits = (briefing?.waiting_on_responses || []).map((w: any) => `- ${w.subject} · *${w.from || w.sender}*`).join('\n') || '- None'
    return `# MailMind Executive Briefing (${new Date().toISOString().slice(0, 10)})\n\n## ${briefing?.title || 'Your day, distilled.'}\n${briefing?.executive_summary || ''}\n\n## Critical Attention\n${crits}\n\n## Action Items\n${acts}\n\n## Awaiting Response\n${waits}\n`
  }

  const handleCopyMd = () => {
    navigator.clipboard.writeText(buildMarkdown())
    toast('Copied briefing as Markdown')
  }

  const handleDownloadMd = () => {
    const blob = new Blob([buildMarkdown()], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `mailmind-briefing-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
    toast('Downloaded Markdown briefing')
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Daily Executive Briefing</h1>
          <p>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · Synthesized from live workspace data</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="default" onClick={handleCopyMd}>
            <UiIcon name="copy" size={13} /> Copy Markdown
          </Button>
          <Button variant="default" onClick={handleDownloadMd}>
            <UiIcon name="download" size={13} /> Export .md
          </Button>
          <Button variant="primary" onClick={onRefresh} disabled={isRefreshing}>
            <UiIcon name="sync" size={13} className={isRefreshing ? 'sync-spinning' : ''} />
            {isRefreshing ? 'Regenerating…' : 'Refresh Briefing'}
          </Button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', gap: 20 }}>
        <article className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
            <Badge tone="accent">Executive Synthesis</Badge>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, margin: '10px 0 8px' }}>
              {briefing?.title || 'Your day, distilled.'}
            </h2>
            <p style={{ fontSize: 14.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
              {briefing?.executive_summary || 'Sync your inbox to generate a real executive briefing.'}
            </p>
          </div>

          <div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
              01 · Critical Attention
            </h3>
            {briefing?.critical_items?.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {briefing.critical_items.map((item: any, i: number) => (
                  <div key={i} className="card" style={{ padding: 12, background: 'var(--critical-soft)', borderColor: 'transparent', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title || item.subject}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.meta || 'Urgent'} {item.detail ? `· ${item.detail}` : ''}</div>
                    </div>
                    <Button size="sm" variant="default" onClick={() => navigate('inbox')}>Open</Button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No critical blockers flagged right now.</p>
            )}
          </div>

          <div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
              02 · Priority Action Items
            </h3>
            {briefing?.action_items?.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {briefing.action_items.map((item: any, i: number) => (
                  <div key={i} className="card" style={{ padding: 12, background: 'var(--bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Due: {item.due || 'Pending'}</div>
                    </div>
                    <Button size="sm" variant="quiet" onClick={() => navigate('tasks')}>View <UiIcon name="arrow-right" size={12} /></Button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>All action items are complete.</p>
            )}
          </div>

          <div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
              03 · Awaiting Response
            </h3>
            {briefing?.waiting_on_responses?.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {briefing.waiting_on_responses.map((item: any, i: number) => (
                  <div key={i} className="card" style={{ padding: 12, background: 'var(--bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.subject}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>From: {item.from || item.sender} · {item.status}</div>
                    </div>
                    <Button size="sm" variant="quiet" onClick={() => navigate('inbox')}>Reply <UiIcon name="arrow-right" size={12} /></Button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No pending response blockers.</p>
            )}
          </div>
        </article>

        <aside className="card" style={{ padding: 20, height: 'fit-content', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700 }}>At a Glance</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(briefing?.metrics || []).map((m: any) => (
              <div key={m.label} style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--line)', fontSize: 13 }}>
                <span style={{ color: 'var(--text-muted)' }}>{m.label}</span>
                <strong>{m.value}</strong>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 8, lineHeight: 1.5 }}>
            <UiIcon name="shield" size={15} color="var(--success)" />
            <span>Insights are synthesized strictly from your indexed emails and tasks.</span>
          </div>
        </aside>
      </div>
    </div>
  )
}

/* ============================================================
   DRAFTS PAGE (FULL CRUD + SEND)
   ============================================================ */
function DraftsPage({
  drafts,
  openMail,
  onEditDraft,
  onDeleteDraft,
  onSendDraft,
}: {
  drafts: Draft[]
  openMail: (id: string) => void
  onEditDraft: (draft: Draft) => void
  onDeleteDraft: (id: string) => void
  onSendDraft: (id: string, saveOnly: boolean) => void
}) {
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Saved Drafts</h1>
          <p>Review, edit, sync to Gmail Drafts, or send AI-assisted replies.</p>
        </div>
      </div>

      {drafts.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {drafts.map((draft) => (
            <div key={draft.id} className="card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h3 style={{ fontWeight: 700, fontSize: 15 }}>{draft.subject}</h3>
                    <Badge tone={draft.is_sent ? 'success' : 'warning'}>{draft.is_sent ? 'Sent' : 'Draft'}</Badge>
                    <Badge>{draft.style}</Badge>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    To: {draft.recipient} · {formatRelativeTime(draft.created_at)}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {!draft.is_sent && (
                    <Button size="sm" variant="primary" onClick={() => onSendDraft(draft.id, false)}>
                      <UiIcon name="send" size={12} /> Send Now
                    </Button>
                  )}
                  <Button size="sm" variant="default" onClick={() => onEditDraft(draft)}>
                    <UiIcon name="edit" size={12} /> Edit
                  </Button>
                  {draft.email_id && (
                    <Button size="sm" variant="quiet" onClick={() => openMail(draft.email_id)}>
                      Thread
                    </Button>
                  )}
                  <IconButton label="Delete draft" onClick={() => onDeleteDraft(draft.id)}>
                    <UiIcon name="trash" size={14} />
                  </IconButton>
                </div>
              </div>

              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap', background: 'var(--bg-subtle)', padding: 12, borderRadius: 6 }}>
                {draft.content}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<UiIcon name="drafts" size={20} />}
          title="No drafts saved"
          detail="Generate a reply from any email in your Inbox or ask Assistant to prepare a draft."
        />
      )}
    </div>
  )
}

/* ============================================================
   SETTINGS PAGE (REAL OAUTH & PERSISTENT PREFERENCES)
   ============================================================ */
function SettingsPage({
  settingsData,
  onUpdateSettings,
  onConnectGoogle,
  onDisconnectGmail,
  onSyncGmail,
  onSyncCalendar,
  isSyncing,
  onLogout,
  palette,
  onChangePalette,
  theme,
  onToggleTheme,
}: {
  settingsData: WorkspaceSettings | null
  onUpdateSettings: (patch: Partial<WorkspaceSettings['preferences']>) => Promise<void>
  onConnectGoogle: () => void
  onDisconnectGmail: () => Promise<void>
  onSyncGmail: () => void
  onSyncCalendar: () => void
  isSyncing: boolean
  onLogout: () => void
  palette: CorbelPalette
  onChangePalette: (p: CorbelPalette) => void
  theme: CorbelTheme
  onToggleTheme: (btn?: HTMLElement | null) => void
}) {
  const integrations = settingsData?.integrations
  const prefs = settingsData?.preferences

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Settings & Integrations</h1>
          <p>Manage your connected Google Workspace account, security boundaries, and AI preferences.</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
        {/* Google Integration Card */}
        <section className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700 }}>Google Workspace Connection</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Connect your Gmail and Google Calendar with AES-256 encrypted token storage.
            </p>
          </div>

          <div className="card" style={{ padding: 14, background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>Gmail & Calendar</strong>
              {integrations?.gmail_connected ? (
                <Badge tone="success">Connected (Live)</Badge>
              ) : (
                <Badge tone="danger">Disconnected</Badge>
              )}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Account: <strong>{integrations?.connected_email || settingsData?.user.email || 'None'}</strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Badge tone={integrations?.modify_enabled ? 'success' : 'neutral'}>
                Modify/Archive: {integrations?.modify_enabled ? 'Active' : 'Off'}
              </Badge>
              <Badge tone={integrations?.send_enabled ? 'success' : 'neutral'}>
                Send Mail: {integrations?.send_enabled ? 'Active' : 'Off'}
              </Badge>
              <Badge tone={integrations?.calendar_enabled ? 'success' : 'neutral'}>
                Calendar: {integrations?.calendar_enabled ? 'Active' : 'Local'}
              </Badge>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="primary" onClick={onConnectGoogle}>
              <UiIcon name="link" size={13} /> {integrations?.gmail_connected ? 'Reconnect Google' : 'Connect Gmail'}
            </Button>
            {integrations?.gmail_connected && (
              <>
                <Button variant="default" onClick={onSyncGmail} disabled={isSyncing}>
                  <UiIcon name="sync" size={13} className={isSyncing ? 'sync-spinning' : ''} /> Sync Mail
                </Button>
                <Button variant="default" onClick={onSyncCalendar} disabled={isSyncing}>
                  <UiIcon name="calendar" size={13} /> Sync Calendar
                </Button>
                <Button variant="danger" onClick={onDisconnectGmail}>
                  Disconnect
                </Button>
              </>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Signed in as {settingsData?.user.email}
            </div>
            <Button size="sm" variant="danger" onClick={onLogout}>
              <UiIcon name="logout" size={12} /> Sign Out
            </Button>
          </div>
        </section>

        {/* Appearance & Palettes */}
        <section className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              Appearance & Theme
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Switch between Light and Dark modes or pick your workspace palette. Applies immediately.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Theme Mode</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Clean Paper Light or Night Slate Dark</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={(e) => theme !== 'light' && onToggleTheme(e.currentTarget)}
                className={`cb-btn cb-btn-sm ${theme === 'light' ? 'cb-btn-ink' : ''}`}
              >
                <Sun size={14} /> Light
              </button>
              <button
                type="button"
                onClick={(e) => theme !== 'dark' && onToggleTheme(e.currentTarget)}
                className={`cb-btn cb-btn-sm ${theme === 'dark' ? 'cb-btn-ink' : ''}`}
              >
                <Moon size={14} /> Dark
              </button>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>Colour Palette</div>
            <CorbelPalettePicker value={palette} onChange={onChangePalette} />
          </div>
        </section>

        {/* AI & Workspace Preferences */}
        <section className="card" style={{ padding: 22 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
            AI & Workspace Preferences
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
            Saved automatically to your account.
          </p>

          {prefs && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <Switch
                label="Confirm before sending email via Assistant"
                description="Require a confirmation card before external emails are sent"
                checked={prefs.confirm_before_send}
                onChange={(v) => onUpdateSettings({ confirm_before_send: v })}
              />
              <Switch
                label="Dark appearance"
                description="Switch between Obsidian Dark and Clean Light workspace modes"
                checked={prefs.theme !== 'light'}
                onChange={(v) => onUpdateSettings({ theme: v ? 'dark' : 'light' })}
              />
              <Switch
                label="Include source links in AI insights"
                description="Reference source threads in daily briefings and summaries"
                checked={prefs.include_source_links}
                onChange={(v) => onUpdateSettings({ include_source_links: v })}
              />
              <Switch
                label="Heuristic fallback engine"
                description="Ensure extraction continues if AI rate limits occur"
                checked={prefs.heuristic_fallback}
                onChange={(v) => onUpdateSettings({ heuristic_fallback: v })}
              />
              <Switch
                label="Workspace notifications"
                description="Surface critical email and deadline alerts in topbar"
                checked={prefs.notifications_enabled}
                onChange={(v) => onUpdateSettings({ notifications_enabled: v })}
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Sync Window (Days)
                  </label>
                  <Select
                    value={String(prefs.sync_window_days)}
                    onChange={(e) => onUpdateSettings({ sync_window_days: Number(e.target.value) })}
                  >
                    <option value="7">7 days</option>
                    <option value="14">14 days</option>
                    <option value="30">30 days</option>
                    <option value="60">60 days</option>
                  </Select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Max Emails Per Sync
                  </label>
                  <Select
                    value={String(prefs.max_batch_size)}
                    onChange={(e) => onUpdateSettings({ max_batch_size: Number(e.target.value) })}
                  >
                    <option value="20">20 emails</option>
                    <option value="50">50 emails</option>
                    <option value="100">100 emails</option>
                  </Select>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

/* ============================================================
   MODALS: TASK, EVENT, DRAFT, COMPOSE, SEARCH
   ============================================================ */
function TaskModal({
  task,
  prefill,
  onClose,
  onSave,
}: {
  task?: Task | null
  prefill?: { title?: string; description?: string; priority?: Priority; source_email_id?: string } | null
  onClose: () => void
  onSave: (data: { title: string; description: string; due_date_str: string; priority: Priority; source_email_id?: string }) => Promise<void>
}) {
  const [title, setTitle] = useState(task?.title || prefill?.title || '')
  const [description, setDescription] = useState(task?.description || prefill?.description || '')
  const [due, setDue] = useState(task?.due || 'Tomorrow 5:00 PM')
  const [priority, setPriority] = useState<Priority>(task?.priority || prefill?.priority || 'high')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      await onSave({ title, description, due_date_str: due, priority, source_email_id: prefill?.source_email_id })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={task ? 'Edit Task' : 'Create New Task'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="modal-body">
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Title</label>
            <Input autoFocus required placeholder="e.g. Review Q4 marketing budget" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Notes</label>
            <Textarea rows={3} placeholder="Additional context…" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Due Timeline</label>
              <Input value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Priority</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : task ? 'Save Changes' : 'Create Task'}</Button>
        </div>
      </form>
    </Modal>
  )
}

function toLocalDatetimeInput(value?: string, fallbackHoursOffset = 2): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  let d: Date
  if (value) {
    const trimmed = value.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `${trimmed}T10:00`
    }
    const parsed = new Date(trimmed)
    d = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  } else {
    d = new Date()
    d.setHours(d.getHours() + fallbackHoursOffset, 0, 0, 0)
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function EventModal({
  event,
  prefill,
  onClose,
  onSave,
}: {
  event?: CalendarEvent | null
  prefill?: { title?: string; description?: string; attendees?: string[]; start?: string; end?: string } | null
  onClose: () => void
  onSave: (data: { title: string; start_time: string; end_time: string; description: string; location: string; attendees?: string[] }) => Promise<void>
}) {
  const [title, setTitle] = useState(event?.title || prefill?.title || '')
  const [start, setStart] = useState(() => toLocalDatetimeInput(event?.start || prefill?.start, 2))
  const [end, setEnd] = useState(() => toLocalDatetimeInput(event?.end || prefill?.end, 3))
  const [location, setLocation] = useState(event?.location || 'Google Meet')
  const [desc, setDesc] = useState(event?.description || prefill?.description || '')
  const [attendeesStr, setAttendeesStr] = useState((event?.attendees || prefill?.attendees || []).join(', '))
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      const attendees = attendeesStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      await onSave({
        title,
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
        description: desc,
        location,
        attendees,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={event ? 'Edit Calendar Event' : 'Schedule Calendar Event'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="modal-body">
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Event Title</label>
            <Input autoFocus required placeholder="e.g. Contract Review Sync" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Start Time</label>
              <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>End Time</label>
              <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Location / Link</label>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Attendees (comma-separated emails)</label>
            <Input placeholder="alex@company.com, sarah@company.com" value={attendeesStr} onChange={(e) => setAttendeesStr(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Description</label>
            <Textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : event ? 'Save Changes' : 'Create Event'}</Button>
        </div>
      </form>
    </Modal>
  )
}

function DraftEditModal({
  draft,
  onClose,
  onSave,
  toast,
}: {
  draft: Draft
  onClose: () => void
  onSave: (subject: string, content: string) => Promise<void>
  toast: (msg: string) => void
}) {
  const [subject, setSubject] = useState(draft.subject)
  const [content, setContent] = useState(draft.content)
  const [saving, setSaving] = useState(false)
  const [polishing, setPolishing] = useState(false)

  const handlePolish = async (instruction: string) => {
    setPolishing(true)
    try {
      const res = await api.polishText(content, instruction)
      setContent(res.content)
      toast('Draft polished with AI')
    } catch {
      toast('Unable to polish draft')
    } finally {
      setPolishing(false)
    }
  }

  return (
    <Modal title="Edit Draft" onClose={onClose} maxWidth="640px">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setSaving(true)
          try {
            await onSave(subject, content)
          } finally {
            setSaving(false)
          }
        }}
      >
        <div className="modal-body">
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Subject</label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
              <label style={{ fontSize: 12.5, fontWeight: 600 }}>Message Body</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <Button size="sm" type="button" variant="quiet" disabled={polishing} onClick={() => handlePolish('Make it concise and direct')}>
                  Shorten
                </Button>
                <Button size="sm" type="button" variant="quiet" disabled={polishing} onClick={() => handlePolish('Make it polished and executive-ready')}>
                  {polishing ? 'Refining…' : 'Refine'}
                </Button>
              </div>
            </div>
            <Textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} required />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save Draft'}</Button>
        </div>
      </form>
    </Modal>
  )
}

function ComposeEmailModal({
  prefill,
  onClose,
  onSend,
  toast,
}: {
  prefill?: { to?: string; subject?: string; body?: string } | null
  onClose: () => void
  onSend: (payload: { to: string; subject: string; body: string; cc?: string[] }) => Promise<void>
  toast: (msg: string) => void
}) {
  const [to, setTo] = useState(prefill?.to || '')
  const [cc, setCc] = useState('')
  const [subject, setSubject] = useState(prefill?.subject || '')
  const [body, setBody] = useState(prefill?.body || '')
  const [sending, setSending] = useState(false)
  const [polishing, setPolishing] = useState(false)

  const handlePolish = async (instruction: string) => {
    if (!body.trim()) return
    setPolishing(true)
    try {
      const res = await api.polishText(body, instruction)
      setBody(res.content)
      toast('Message polished with AI')
    } catch {
      toast('Unable to polish text')
    } finally {
      setPolishing(false)
    }
  }

  return (
    <Modal title="Compose Email" onClose={onClose} maxWidth="640px">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!to.trim() || !subject.trim() || !body.trim()) return
          setSending(true)
          try {
            const ccList = cc.split(',').map((s) => s.trim()).filter(Boolean)
            await onSend({ to: to.trim(), subject: subject.trim(), body, cc: ccList.length ? ccList : undefined })
          } finally {
            setSending(false)
          }
        }}
      >
        <div className="modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>To</label>
              <Input autoFocus type="email" required placeholder="recipient@company.com" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>CC (optional)</label>
              <Input placeholder="cc@company.com" value={cc} onChange={(e) => setCc(e.target.value)} />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>Subject</label>
            <Input required placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
              <label style={{ fontSize: 12.5, fontWeight: 600 }}>Message</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <Button size="sm" type="button" variant="quiet" disabled={polishing || !body.trim()} onClick={() => handlePolish('Make it crisp and executive-ready')}>
                  {polishing ? 'Refining…' : 'Refine'}
                </Button>
                <Button size="sm" type="button" variant="quiet" disabled={polishing || !body.trim()} onClick={() => handlePolish('Make it shorter and more direct')}>
                  Shorten
                </Button>
              </div>
            </div>
            <Textarea rows={8} required placeholder="Write your message…" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={sending}>
            <UiIcon name="send" size={13} /> {sending ? 'Sending…' : 'Send Email'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const shortcuts = [
    { keys: '⌘ / Ctrl + K', desc: 'Open global workspace search' },
    { keys: '⌘ / Ctrl + J', desc: 'Toggle AI Copilot drawer' },
    { keys: '?', desc: 'Open keyboard shortcuts guide' },
    { keys: 'J / K', desc: 'Next / previous email in Smart Inbox' },
    { keys: 'E', desc: 'Archive or restore selected email' },
    { keys: 'S', desc: 'Star or unstar selected email' },
    { keys: 'R', desc: 'Reply to selected email' },
    { keys: 'Esc', desc: 'Close active modal or drawer' },
  ]
  return (
    <Modal title="Keyboard Shortcuts" onClose={onClose} maxWidth="440px">
      <div className="modal-body" style={{ gap: 8 }}>
        {shortcuts.map((s) => (
          <div key={s.keys} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
            <span style={{ color: 'var(--text-secondary)' }}>{s.desc}</span>
            <kbd style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, padding: '3px 8px', borderRadius: 6, background: 'var(--bg)', border: '1px solid var(--line)' }}>
              {s.keys}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  )
}

function SearchModal({
  onClose,
  emails,
  tasks,
  events,
  openMail,
  navigate,
}: {
  onClose: () => void
  emails: MailType[]
  tasks: Task[]
  events: CalendarEvent[]
  openMail: (id: string) => void
  navigate: (page: Page) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.toLowerCase()
  const filteredMails = emails.filter((m) => `${m.sender} ${m.subject} ${m.preview}`.toLowerCase().includes(q))
  const filteredTasks = tasks.filter((t) => t.title.toLowerCase().includes(q))
  const filteredEvents = events.filter((ev) => ev.title.toLowerCase().includes(q))

  return (
    <Modal title="Search Workspace" onClose={onClose} maxWidth="580px">
      <div className="modal-body">
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-faint)', display: 'grid', placeItems: 'center' }}>
            <UiIcon name="search" size={14} />
          </span>
          <Input autoFocus placeholder="Search emails, tasks, and calendar events…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ paddingLeft: 32 }} />
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredMails.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>EMAILS</div>
              {filteredMails.slice(0, 5).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="mm-row-hover"
                  onClick={() => {
                    openMail(m.id)
                    onClose()
                  }}
                  style={{ width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 6, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{m.subject}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.sender}</div>
                  </div>
                  <UiIcon name="command" size={12} color="var(--text-faint)" />
                </button>
              ))}
            </div>
          )}

          {filteredTasks.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>TASKS</div>
              {filteredTasks.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    navigate('tasks')
                    onClose()
                  }}
                  style={{ width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 'none', background: 'transparent', cursor: 'pointer' }}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{t.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.due || 'Pending'}</div>
                </button>
              ))}
            </div>
          )}

          {filteredEvents.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>CALENDAR</div>
              {filteredEvents.slice(0, 4).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    navigate('calendar')
                    onClose()
                  }}
                  style={{ width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 'none', background: 'transparent', cursor: 'pointer' }}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ev.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ev.location || ev.start}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

/* ============================================================
   ROOT APPLICATION
   ============================================================ */
export default function App() {
  const [page, setPage] = useState<Page>('overview')
  const [emails, setEmails] = useState<MailType[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [briefing, setBriefing] = useState<any>(null)
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [settingsData, setSettingsData] = useState<WorkspaceSettings | null>(null)
  const [user, setUser] = useState<UserProfile | null>(null)
  const [selectedMail, setSelectedMail] = useState<string>('')

  const [sidebar, setSidebar] = useState(false)
  const [search, setSearch] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [senderFilter, setSenderFilter] = useState('')
  const [copilotOpen, setCopilotOpen] = useState(false)
  const [copilotInitialPrompt, setCopilotInitialPrompt] = useState<string | undefined>(undefined)

  const [taskModal, setTaskModal] = useState<{ open: boolean; editing?: Task | null; prefill?: { title?: string; description?: string; priority?: Priority; source_email_id?: string } | null }>({ open: false })
  const [eventModal, setEventModal] = useState<{ open: boolean; editing?: CalendarEvent | null; prefill?: { title?: string; description?: string; attendees?: string[]; start?: string; end?: string } | null }>({ open: false })
  const [draftModal, setDraftModal] = useState<Draft | null>(null)
  const [composeModal, setComposeModal] = useState<{ open: boolean; prefill?: { to?: string; subject?: string; body?: string } | null }>({ open: false })

  const [toastMessage, setToastMessage] = useState('')
  const [soundEnabled, setSoundEnabledState] = useState(() => isSoundEnabled())
  const [calendarError, setCalendarError] = useState('')
  const [isSyncing, setIsSyncing] = useState(false)
  const [isRefreshingBriefing, setIsRefreshingBriefing] = useState(false)
  const [authError, setAuthError] = useState('')
  const [loggedIn, setLoggedIn] = useState(false)
  const [initializing, setInitializing] = useState(true)

  const corbelRootRef = useRef<HTMLDivElement>(null)
  const corbelMainRef = useRef<HTMLElement>(null)
  const tabsWrapRef = useRef<HTMLDivElement>(null)
  const moreTabRef = useRef<HTMLElement | null>(null)

  const [corbelPalette, setCorbelPalette] = useState<CorbelPalette>(() => {
    const saved = localStorage.getItem('mm_corbel_palette')
    return saved === 'mono' || saved === 'pastel' || saved === 'ocean' || saved === 'sage' ? saved : 'mono'
  })
  const [theme, setTheme] = useState<CorbelTheme>(() => {
    const saved = localStorage.getItem('mm_corbel_theme')
    return saved === 'dark' ? 'dark' : 'light'
  })
  const [moreMenu, setMoreMenu] = useState(false)
  const [moreSheet, setMoreSheet] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const [wideTabs, setWideTabs] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1440px)')
    const sync = () => setWideTabs(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (wideTabs) setMoreMenu(false)
  }, [wideTabs])

  useEffect(() => {
    localStorage.setItem('mm_corbel_palette', corbelPalette)
  }, [corbelPalette])

  useEffect(() => {
    localStorage.setItem('mm_corbel_theme', theme)
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  useEffect(() => {
    if (!bellOpen && !moreMenu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false)
        setMoreMenu(false)
      }
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('[data-cb-bell]')) setBellOpen(false)
      if (!target.closest('[data-cb-more]')) setMoreMenu(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [bellOpen, moreMenu])

  const setThemeTo = useCallback(
    (next: CorbelTheme, btn?: HTMLElement | null) => {
      if (next === theme) return
      const flip = () => {
        if (corbelRootRef.current) corbelRootRef.current.dataset.theme = next
        setTheme(next)
        handleUpdateSettings({ theme: next })
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
      if (!doc.startViewTransition || reduce || !btn) {
        flip()
        return
      }
      const r = btn.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      doc
        .startViewTransition(flip)
        .ready.then(() => {
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
            { duration: 620, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' }
          )
        })
        .catch(() => {})
    },
    [theme]
  )

  const toggleTheme = useCallback(
    (btn?: HTMLElement | null) => setThemeTo(theme === 'dark' ? 'light' : 'dark', btn),
    [theme, setThemeTo]
  )

  const navigateCorbel = useCallback((nextPage: Page) => {
    playSound(nextPage === 'agent' ? 'miloWake' : 'tab')
    setPage(nextPage)
    setBellOpen(false)
    setMoreMenu(false)
    setMoreSheet(false)
    corbelMainRef.current?.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    let cancelled = false
    const urlParams = new URLSearchParams(window.location.search)
    const loginCode = urlParams.get('login_code')
    const errParam = urlParams.get('auth_error')

    // Remove the one-time code from the address bar and history right away.
    if (errParam || loginCode) {
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (errParam) {
      setAuthError(AUTH_ERROR_MESSAGES[errParam] || AUTH_ERROR_MESSAGES.login_failed)
    }
    if (loginCode && !pendingLoginExchange) {
      pendingLoginExchange = api
        .exchangeLoginCode(loginCode)
        .then((res) => setToken(res.access_token))
        .finally(() => {
          pendingLoginExchange = null
        })
    }

    const exchange = pendingLoginExchange
    if (!exchange) {
      loadInitialData(false, () => cancelled)
      return () => {
        cancelled = true
      }
    }
    exchange
      .then(() => {
        if (cancelled) return
        setAuthError('')
        setToastMessage('Connected Gmail account successfully!')
        loadInitialData(true, () => cancelled)
      })
      .catch((err: any) => {
        if (cancelled) return
        setAuthError(err?.message || AUTH_ERROR_MESSAGES.login_failed)
        loadInitialData(false, () => cancelled)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const runAutoSync = (batchSize = 50, showToast = false) => {
    if (pendingInitialSync) return pendingInitialSync
    setIsSyncing(true)
    if (showToast) {
      setToastMessage('Syncing your Gmail & Google Calendar…')
    }
    pendingInitialSync = Promise.allSettled([
      api.syncEmails(batchSize, false),
      api.syncCalendar(),
    ])
      .then(async ([mailResult]) => {
        if (mailResult.status === 'fulfilled') {
          await refreshAllData()
          if (mailResult.value?.new_emails_count > 0) {
            setToastMessage(`Synced ${mailResult.value.new_emails_count} new email${mailResult.value.new_emails_count === 1 ? '' : 's'}`)
          }
        } else {
          await refreshAllData()
        }
      })
      .finally(() => {
        pendingInitialSync = null
        setIsSyncing(false)
      })
    return pendingInitialSync
  }

  const loadInitialData = async (fromFreshLogin = false, isCancelled?: () => boolean) => {
    const token = getToken()
    if (!token) {
      setLoggedIn(false)
      setInitializing(false)
      return
    }
    try {
      const me = await api.getMe()
      if (isCancelled?.()) return
      setUser(me)
      setLoggedIn(true)
      const count = await refreshAllData()
      if (isCancelled?.()) return
      setInitializing(false)
      // Sync live mail & calendar in the background on every dashboard reload and immediately on sign-in
      await runAutoSync(fromFreshLogin ? 30 : 50, fromFreshLogin && count === 0)
    } catch (err: any) {
      if (isCancelled?.()) return
      clearToken()
      setLoggedIn(false)
      if (fromFreshLogin) {
        setAuthError(err?.message || AUTH_ERROR_MESSAGES.login_failed)
      }
    } finally {
      setInitializing(false)
    }
  }

  const refreshAllData = async (): Promise<number> => {
    const emailP = api
      .getEmails({ page_size: 100, include_archived: true })
      .then((res) => {
        const mapped = (res.items || []).map(mapApiEmail)
        setEmails(mapped)
        setSelectedMail((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0]?.id || ''))
        return mapped.length
      })
      .catch(() => 0)

    const taskP = api
      .getTasks()
      .then((res) => {
        const mappedTasks: Task[] = (res || []).map((t: any) => ({
          id: t.id,
          title: t.title,
          description: t.description || '',
          source: t.source_label || 'Workspace',
          sourceId: t.source_email_id || '',
          sourceThreadId: t.source_thread_id || '',
          due: t.due_date_str || 'Pending',
          isInferredDue: Boolean(t.is_inferred_due),
          priority: (t.priority as Priority) || 'medium',
          status: t.status || 'pending',
          completed: Boolean(t.completed),
          confidence: t.confidence_score,
        }))
        setTasks(mappedTasks)
      })
      .catch(() => {})

    const calP = api
      .getCalendarEvents()
      .then((res) => setEvents(res.events || []))
      .catch(() => {})

    const draftP = api
      .getDrafts()
      .then((res) => setDrafts(res || []))
      .catch(() => {})

    const briefP = api
      .getDailyBriefing()
      .then((res) => setBriefing(res))
      .catch(() => {})

    const analP = api
      .getAnalytics()
      .then((res) => setAnalytics(res))
      .catch(() => {})

    const setP = api
      .getSettings()
      .then((res) => setSettingsData(res))
      .catch(() => {})

    const [emailCount] = await Promise.all([emailP, taskP, calP, draftP, briefP, analP, setP])
    return emailCount
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearch(true)
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        setCopilotOpen((v) => !v)
      }
      const tag = (event.target as HTMLElement)?.tagName
      if (event.key === '?' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        event.preventDefault()
        setShortcutsOpen((v) => !v)
      }
      if (event.key === 'Escape') {
        setSearch(false)
        setShortcutsOpen(false)
        setSidebar(false)
        setTaskModal({ open: false })
        setEventModal({ open: false })
        setDraftModal(null)
        setComposeModal({ open: false })
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (!loggedIn || page !== 'calendar') return
    api
      .syncCalendar()
      .then((res) => {
        if (res?.events) setEvents(res.events)
      })
      .catch(() => {})
  }, [loggedIn, page])

  useEffect(() => {
    if (!toastMessage) return
    const timer = window.setTimeout(() => setToastMessage(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toastMessage])

  const handleSilentCalendarSync = useCallback(async () => {
    const res = await api.getCalendarEvents(120)
    if (res?.events) setEvents(res.events)
    setCalendarError('')
  }, [])

  const openMail = (id: string) => {
    if (id) setSelectedMail(id)
    setPage('inbox')
  }

  const toggleTask = async (id: string) => {
    const target = tasks.find((t) => t.id === id)
    if (!target) return
    const nextCompleted = !target.completed
    setTasks((curr) => curr.map((t) => (t.id === id ? { ...t, completed: nextCompleted } : t)))
    try {
      await api.updateTask(id, {
        completed: nextCompleted,
        status: nextCompleted ? 'completed' : 'pending',
      })
      await refreshAllData()
      playSound(nextCompleted ? 'taskComplete' : 'taskReopen')
      setToastMessage(nextCompleted ? 'Task marked complete' : 'Task reopened')
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Failed to update task')
    }
  }

  const handleSaveTask = async (data: { title: string; description: string; due_date_str: string; priority: Priority; source_email_id?: string }) => {
    try {
      if (taskModal.editing) {
        await api.updateTask(taskModal.editing.id, data)
        playSound('click')
        setToastMessage('Task updated')
      } else {
        await api.createTask(data)
        playSound('taskComplete')
        setToastMessage('Task created')
      }
      setTaskModal({ open: false })
      await refreshAllData()
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Failed to save task')
    }
  }

  const handleDeleteTask = async (taskId: string) => {
    try {
      await api.deleteTask(taskId)
      await refreshAllData()
      playSound('delete')
      setToastMessage('Task deleted')
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Failed to delete task')
    }
  }

  const handleSaveEvent = async (data: { title: string; start_time: string; end_time: string; description: string; location: string; attendees?: string[] }) => {
    try {
      if (eventModal.editing) {
        await api.updateCalendarEvent(eventModal.editing.id, data)
        playSound('calendarBook')
        setToastMessage('Calendar event updated')
      } else {
        const res = await api.createCalendarEvent(data)
        playSound('calendarBook')
        setToastMessage(res?.event?.sync_warning ? 'Event saved locally (enable Google Calendar API for cloud sync)' : 'Calendar event created')
      }
      setEventModal({ open: false })
      await refreshAllData()
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Failed to save calendar event')
    }
  }

  const handleDeleteEvent = async (eventId: string) => {
    try {
      await api.deleteCalendarEvent(eventId)
      await refreshAllData()
      playSound('delete')
      setToastMessage('Event deleted')
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Failed to delete event')
    }
  }

  const handleSyncAll = async () => {
    playSound('syncStart')
    setIsSyncing(true)
    setToastMessage('Syncing Gmail & Calendar…')
    try {
      const [mailRes] = await Promise.all([
        api.syncEmails(settingsData?.preferences?.max_batch_size || 50, false),
        api.syncCalendar().catch(() => null),
      ])
      await refreshAllData()
      playSound('syncComplete')
      setToastMessage(mailRes.message || 'Workspace synced!')
    } catch (err: any) {
      playSound('error')
      setToastMessage(err.message || 'Sync failed')
    } finally {
      setIsSyncing(false)
    }
  }

  const handleSyncCalendar = async () => {
    playSound('syncStart')
    setIsSyncing(true)
    setCalendarError('')
    try {
      const res = await api.syncCalendar()
      await refreshAllData()
      playSound('calendarBook')
      setToastMessage(`Calendar synced (${res.synced_count || 0} events)`)
    } catch (err: any) {
      playSound('error')
      const msg = err.message || 'Calendar sync failed'
      setCalendarError(msg)
      setToastMessage(msg)
    } finally {
      setIsSyncing(false)
    }
  }

  const handleRefreshBriefing = async () => {
    setIsRefreshingBriefing(true)
    try {
      const fresh = await api.refreshDailyBriefing()
      setBriefing(fresh)
      setToastMessage('Daily briefing refreshed!')
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to refresh briefing')
    } finally {
      setIsRefreshingBriefing(false)
    }
  }

  const handleGoogleLogin = () => {
    // A full-page navigation (not fetch) so the backend can set its anti-CSRF login cookie.
    window.location.href = api.getLoginUrl()
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch {}
    clearToken()
    setUser(null)
    setEmails([])
    setTasks([])
    setEvents([])
    setDrafts([])
    setAnalytics(null)
    setSettingsData(null)
    setLoggedIn(false)
    setToastMessage('Signed out')
  }

  const handleUpdateSettings = async (patch: Partial<WorkspaceSettings['preferences']>) => {
    try {
      const res = await api.updateSettings(patch)
      setSettingsData((prev) => (prev ? { ...prev, preferences: res.preferences } : prev))
      setToastMessage('Preferences saved')
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to save preferences')
    }
  }

  const handleAskCopilot = (prompt: string) => {
    setCopilotInitialPrompt(prompt)
    if (page !== 'agent') setCopilotOpen(true)
  }

  const notifications = useMemo(() => {
    if (settingsData?.preferences?.notifications_enabled === false) return []
    const items: { id: string; title: string; subtitle: string; targetPage: Page; mailId?: string }[] = []
    emails
      .filter((e) => e.priority === 'critical' && !e.archived)
      .slice(0, 3)
      .forEach((e) => {
        items.push({ id: `m_${e.id}`, title: `Critical: ${e.subject}`, subtitle: `From ${e.sender}`, targetPage: 'inbox', mailId: e.id })
      })
    tasks
      .filter((t) => !t.completed && t.priority === 'critical')
      .slice(0, 2)
      .forEach((t) => {
        items.push({ id: `t_${t.id}`, title: `Task due: ${t.title}`, subtitle: t.due || 'Critical priority', targetPage: 'tasks' })
      })
    return items
  }, [emails, tasks])

  const counts = useMemo(
    () => ({
      inbox: emails.filter((e) => e.unread && !e.archived).length,
      tasks: tasks.filter((t) => !t.completed).length,
      drafts: drafts.filter((d) => !d.is_sent).length,
    }),
    [emails, tasks, drafts],
  )

  if (initializing) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.035) 0%, #050608 62%, #020304 100%)',
          padding: 24,
        }}
      >
        <RipplePulseLoader label="Syncing your workspace" size={250} />
      </div>
    )
  }

  const isLegalRoute = window.location.pathname === '/privacy' || window.location.pathname === '/terms'

  if (!loggedIn || page === 'landing' || isLegalRoute) {
    return (
      <LandingPage
        onGoogleLogin={handleGoogleLogin}
        onGoToDashboard={() => {
          setPage('overview')
          void runAutoSync()
        }}
        isLoggedIn={loggedIn}
        authError={authError}
      />
    )
  }

  const primaryTabOrder: Exclude<Page, 'landing'>[] = ['overview', 'inbox', 'tasks', 'calendar', 'drafts', 'briefings', 'analytics', 'agent', 'rules', 'settings']
  const shownTabs = wideTabs ? primaryTabOrder : primaryTabOrder.slice(0, 5)
  const overTabs = wideTabs ? [] : primaryTabOrder.slice(5)
  const activeInMore = (overTabs as string[]).includes(page)
  const corbelTabValue: Exclude<Page, 'landing'> | 'more' | null = activeInMore ? 'more' : page
  const corbelTabItems: PillItem<Exclude<Page, 'landing'> | 'more'>[] = [
    ...shownTabs.map((id) => {
      const nItem = nav.find((x) => x.id === id)
      return {
        id,
        label: nItem?.label || pageTitles[id],
        count: nItem?.countKey && counts[nItem.countKey] > 0 ? counts[nItem.countKey] : undefined,
      }
    }),
    ...(overTabs.length
      ? [
          {
            id: 'more' as const,
            label: 'More',
            current: false,
            trail: <ChevronDown size={14} strokeWidth={2.4} aria-hidden="true" className={`-ml-0.5 transition-transform ${moreMenu ? 'rotate-180' : ''}`} />,
            attrs: { 'aria-expanded': moreMenu },
          },
        ]
      : []),
  ]
  const userInitials = user?.full_name
    ? user.full_name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'MM'
  const indexedTotal = emails.length

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={corbelRootRef}
        data-theme={theme}
        data-palette={corbelPalette}
        className="cb relative isolate flex min-h-screen w-full min-w-0 flex-col overflow-x-clip lg:h-[100dvh] lg:overflow-hidden"
      >
        <style>{CORBEL_WORKSPACE_CSS}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden lg:absolute" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>

        <div className="relative mx-auto flex w-full max-w-[100rem] flex-1 flex-col lg:h-full">
          {/* Floating Left Vertical Dark Pill Dock (lg+) / Bottom Bar (<lg) */}
          <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:absolute lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center">
            <motion.nav
              aria-label="Workspace tools"
              data-cb-bell=""
              className="relative flex gap-1 rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[0_20px_40px_-18px_rgba(10,20,30,.5)] lg:flex-col lg:p-2 [.cb[data-theme=dark]_&]:shadow-[inset_0_0_0_1px_var(--cb-line),0_20px_40px_-18px_rgba(0,0,0,.6)] [.cb[data-theme=dark]_&]:backdrop-blur-[18px]"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
            >
              <button
                type="button"
                onClick={() => navigateCorbel('overview')}
                aria-current={page === 'overview' ? 'page' : undefined}
                aria-label="Overview"
                className="cb-dock-btn grid lg:hidden"
              >
                <LayoutGrid size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateCorbel('inbox')}
                aria-current={page === 'inbox' ? 'page' : undefined}
                aria-label={`Inbox, ${counts.inbox} unread`}
                className="cb-dock-btn grid lg:hidden"
              >
                <MailLucide size={18} aria-hidden="true" />
                {counts.inbox > 0 && (
                  <span className="absolute right-px top-0.5 h-[18px] min-w-[18px] rounded-full bg-[var(--cb-coral)] px-[5px] text-center text-[11px] font-bold leading-[18px] text-[#14202a]">
                    {counts.inbox}
                  </span>
                )}
              </button>
              <span className="mx-1 my-2.5 w-px bg-white/15 lg:hidden" aria-hidden="true" />

              <button
                type="button"
                onClick={() => (page === 'agent' ? navigateCorbel('overview') : setCopilotOpen((v) => !v))}
                aria-label="AI Copilot Assistant"
                aria-current={page === 'agent' || copilotOpen ? 'page' : undefined}
                className="cb-dock-btn hidden lg:grid"
              >
                <Sparkles size={18} aria-hidden="true" />
                <span className="cb-tipr">Ask Milo</span>
              </button>

              <button
                type="button"
                onClick={() => navigateCorbel('calendar')}
                aria-label="Google Calendar"
                aria-current={page === 'calendar' ? 'page' : undefined}
                className="cb-dock-btn hidden lg:grid"
              >
                <CalendarIcon size={18} aria-hidden="true" />
                <span className="cb-tipr">Calendar</span>
              </button>

              <button
                type="button"
                onClick={() => navigateCorbel('rules')}
                aria-label="Rules & VIPs"
                aria-current={page === 'rules' ? 'page' : undefined}
                className="cb-dock-btn hidden lg:grid"
              >
                <Zap size={18} aria-hidden="true" />
                <span className="cb-tipr">Rules & VIPs</span>
              </button>

              <button
                type="button"
                onClick={() => navigateCorbel('settings')}
                aria-label="Settings"
                aria-current={page === 'settings' ? 'page' : undefined}
                className="cb-dock-btn hidden lg:grid"
              >
                <SettingsIcon size={18} aria-hidden="true" />
                <span className="cb-tipr">Settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setBellOpen(false)
                  setMoreSheet((o) => !o)
                }}
                aria-label="More pages"
                aria-expanded={moreSheet}
                className="cb-dock-btn grid lg:hidden"
              >
                <MoreHorizontal size={18} aria-hidden="true" />
              </button>

              <span className="mx-1 my-2.5 w-px bg-white/15 lg:mx-2.5 lg:my-1 lg:h-px lg:w-auto" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setBellOpen((b) => !b)}
                aria-label="Notifications"
                aria-expanded={bellOpen}
                className="cb-dock-btn grid"
              >
                <Bell size={18} aria-hidden="true" />
                {notifications.length > 0 && (
                  <span className="absolute right-[11px] top-[10px] h-2 w-2 rounded-full bg-[var(--cb-down)] shadow-[0_0_0_2px_var(--cb-dock)]" aria-hidden="true" />
                )}
                <span className="cb-tipr">Notifications</span>
              </button>

              <button
                type="button"
                onClick={(e) => toggleTheme(e.currentTarget)}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="cb-dock-btn grid"
              >
                {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                <span className="cb-tipr">Theme</span>
              </button>

              {bellOpen && (
                <div className="absolute bottom-[calc(100%+10px)] left-1/2 w-[min(360px,calc(100vw-24px))] -translate-x-1/2 lg:bottom-auto lg:left-[calc(100%+14px)] lg:top-1/2 lg:translate-x-0 lg:-translate-y-1/2">
                  <div role="dialog" aria-label="Notifications" className="cb-float overflow-hidden rounded-[22px] text-[var(--cb-text)]">
                    <div className="flex items-center justify-between border-b border-[var(--cb-line)] px-4 py-3.5">
                      <b className="text-sm font-bold">Alerts ({notifications.length})</b>
                      <button type="button" onClick={() => setBellOpen(false)} className="cb-muted hover:text-[var(--cb-text)]" aria-label="Close alerts">
                        <X size={16} />
                      </button>
                    </div>
                    {notifications.length > 0 ? (
                      <ul className="m-0 list-none p-0">
                        {notifications.map((n) => (
                          <li key={n.id} className="border-b border-[var(--cb-line)] last:border-b-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (n.mailId) openMail(n.mailId)
                                else navigateCorbel(n.targetPage)
                                setBellOpen(false)
                              }}
                              className="flex w-full flex-col px-4 py-3 text-left transition-colors hover:bg-[var(--cb-well)]"
                            >
                              <span className="text-[13.5px] font-semibold">{n.title}</span>
                              <span className="cb-faint text-xs">{n.subtitle}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="cb-muted p-6 text-center text-[13px]">You are completely caught up.</div>
                    )}
                  </div>
                </div>
              )}
            </motion.nav>
          </div>

          {/* Top Bar */}
          <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-5 lg:pl-[104px] lg:pr-7 lg:pt-[22px]">
            <button
              type="button"
              onClick={() => navigateCorbel('overview')}
              className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px] text-left"
              aria-label="MailMind Overview"
            >
              <span className="grid h-10 w-10 flex-none place-items-center rounded-[13px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
                <CorbelLogoMark className="h-5 w-5" />
              </span>
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate text-[17px] font-bold tracking-[-0.02em] max-md:text-[15px]">MailMind</b>
                <small className="cb-muted truncate whitespace-nowrap text-xs max-xl:hidden">
                  {settingsData?.integrations?.connected_email || user?.email || 'AI Mail & Calendar'}
                </small>
              </span>
            </button>

            <div ref={tabsWrapRef} data-cb-more="" className="relative hidden min-w-0 justify-self-center lg:block">
              <CorbelPillTabs<Exclude<Page, 'landing'> | 'more'>
                variant="ink"
                label="Primary Navigation"
                value={corbelTabValue}
                onSelect={(v) => {
                  if (v !== 'more') {
                    navigateCorbel(v)
                    return
                  }
                  moreTabRef.current = tabsWrapRef.current?.querySelector<HTMLElement>('[data-tab="more"]') ?? null
                  setMoreMenu((o) => !o)
                }}
                items={corbelTabItems}
              />

              {moreMenu && overTabs.length > 0 && (
                <div className="cb-float absolute right-0 top-[calc(100%+10px)] z-50 w-[236px] rounded-[20px] p-1.5">
                  <ul className="m-0 grid list-none gap-0.5 p-0">
                    {overTabs.map((id) => {
                      const on = page === id
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => navigateCorbel(id)}
                            className={`flex h-10 w-full items-center justify-between rounded-[13px] px-3 text-left text-[13.5px] font-semibold transition-colors ${on ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'hover:bg-[var(--cb-well)]'}`}
                          >
                            <span>{nav.find((x) => x.id === id)?.label || pageTitles[id]}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 justify-self-end">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled
                  setSoundEnabled(next)
                  setSoundEnabledState(next)
                }}
                className="cb-btn cb-btn-sm"
                title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              >
                {soundEnabled ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  playSound('modalOpen')
                  setSearch(true)
                }}
                className="cb-btn cb-btn-sm"
                title="Search workspace (Ctrl/Cmd + K)"
                aria-label="Search workspace"
              >
                <SearchLucide size={14} aria-hidden="true" />
                <span className="max-md:hidden">Search</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playSound('modalOpen')
                  setComposeModal({ open: true, prefill: null })
                }}
                className="cb-btn cb-btn-ink cb-btn-sm"
              >
                <Plus size={14} aria-hidden="true" />
                <span className="max-sm:hidden">Compose</span>
              </button>

              <button
                type="button"
                onClick={() => navigateCorbel('settings')}
                className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-[var(--cb-glass-2)] p-0.5 shadow-[inset_0_0_0_1px_var(--cb-rim)]"
                title={user?.full_name || 'Workspace Account'}
                aria-label="Open account settings"
              >
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={user.full_name} className="h-full w-full rounded-full object-cover" />
                ) : (
                  <span className="cb-av h-9 w-9 text-xs" style={{ ['--h' as string]: '206' }}>
                    {userInitials}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Main Workspace Canvas */}
          <main ref={corbelMainRef} className="cb-scroll min-w-0 flex-1 px-4 pb-[120px] sm:px-6 lg:overflow-y-auto lg:pb-10 lg:pl-[104px] lg:pr-7">
            <div className="mb-5 flex min-h-12 flex-wrap items-center gap-x-[clamp(20px,2.4vw,36px)] gap-y-3 max-md:mb-4">
              <CorbelRiseTitle key={page} text={pageTitles[page]} />
              <div
                className="ml-auto inline-flex h-[34px] items-center gap-[7px] rounded-full bg-[var(--cb-mint)] pl-3 pr-[13px] text-[13.5px] font-semibold text-[#14202a] [.cb[data-palette=mono][data-theme=dark]_&]:bg-[var(--cb-glass-2)] [.cb[data-palette=mono][data-theme=dark]_&]:text-[var(--cb-text)] [.cb[data-palette=mono]:not([data-theme=dark])_&]:shadow-[inset_0_0_0_1px_var(--cb-line)]"
                title="Indexed Gmail emails synced in workspace"
              >
                <span className="cb-ping relative h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />
                <CorbelOdometer value={indexedTotal} />
                <span className="font-medium max-md:hidden">emails synced</span>
              </div>
            </div>

            <motion.div
              key={page}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
            >
              {page === 'overview' && (
                <CorbelOverview
                  user={user}
                  integrations={settingsData?.integrations}
                  tasks={tasks}
                  emails={emails}
                  events={events}
                  briefing={briefing}
                  onToggleTask={toggleTask}
                  openMail={openMail}
                  navigate={navigateCorbel}
                  onAskCopilot={handleAskCopilot}
                  onConnectGoogle={handleGoogleLogin}
                  onSyncAll={handleSyncAll}
                  isSyncing={isSyncing}
                />
              )}

              {page === 'inbox' && (
                <InboxPage
                  emails={emails}
                  selectedId={selectedMail}
                  selectMail={setSelectedMail}
                  tasks={tasks}
                  onToggleTask={toggleTask}
                  onRefreshAll={async () => {
                    await refreshAllData()
                  }}
                  onOpenCompose={(prefill) => setComposeModal({ open: true, prefill })}
                  onCreateTaskFromMail={(mail) =>
                    setTaskModal({
                      open: true,
                      editing: null,
                      prefill: {
                        title: `Follow up: ${mail.subject}`,
                        description: mail.summary || mail.preview,
                        priority: mail.priority,
                        source_email_id: mail.id,
                      },
                    })
                  }
                  onScheduleMeetingFromMail={(mail) =>
                    setEventModal({
                      open: true,
                      editing: null,
                      prefill: {
                        title: mail.subject.replace(/^(Re:|Fwd:)\s*/i, ''),
                        description: mail.summary || mail.preview,
                        attendees: mail.senderEmail ? [mail.senderEmail] : [],
                      },
                    })
                  }
                  senderFilter={senderFilter}
                  onClearSenderFilter={() => setSenderFilter('')}
                  onSync={handleSyncAll}
                  isSyncing={isSyncing}
                  onOptimisticPatch={(emailId, patch) =>
                    setEmails((curr) =>
                      curr.map((m) =>
                        m.id === emailId
                          ? {
                              ...m,
                              unread: patch.is_unread !== undefined ? patch.is_unread : m.unread,
                              starred: patch.is_starred !== undefined ? patch.is_starred : m.starred,
                              archived: patch.is_archived !== undefined ? patch.is_archived : m.archived,
                              category: patch.category !== undefined ? patch.category : m.category,
                              priority: patch.priority !== undefined ? (patch.priority as Priority) : m.priority,
                            }
                          : m
                      )
                    )
                  }
                  onOptimisticDelete={(emailId) => setEmails((curr) => curr.filter((m) => m.id !== emailId))}
                  toast={setToastMessage}
                />
              )}

              {page === 'agent' && (
                <AgentCopilot
                  mode="page"
                  initialPrompt={copilotInitialPrompt}
                  onConsumeInitialPrompt={() => setCopilotInitialPrompt(undefined)}
                  onMutated={async () => {
                    await refreshAllData()
                  }}
                  toast={setToastMessage}
                />
              )}

              {page === 'tasks' && (
                <TasksPage
                  tasks={tasks}
                  onToggleTask={toggleTask}
                  onEditTask={(t) => setTaskModal({ open: true, editing: t })}
                  onDeleteTask={handleDeleteTask}
                  openMail={openMail}
                  onAddTask={() => setTaskModal({ open: true, editing: null })}
                />
              )}

              {page === 'calendar' && (
                <InteractiveCalendar
                  events={events}
                  onSync={handleSyncCalendar}
                  onSilentSync={handleSilentCalendarSync}
                  onNewMeeting={(prefill) => setEventModal({ open: true, editing: null, prefill: prefill || null })}
                  onEditEvent={(ev) => setEventModal({ open: true, editing: ev })}
                  onQuickReschedule={async (ev, newStartIso, newEndIso) => {
                    setEvents((curr) => curr.map((item) => (item.id === ev.id ? { ...item, start: newStartIso, end: newEndIso } : item)))
                    try {
                      await api.updateCalendarEvent(ev.id, { start_time: newStartIso, end_time: newEndIso })
                      await refreshAllData()
                      setToastMessage(`Moved "${ev.title}" & synced to Google Calendar`)
                    } catch (err: any) {
                      await refreshAllData().catch(() => {})
                      setToastMessage(err.message || 'Failed to reschedule event')
                    }
                  }}
                  onDeleteEvent={handleDeleteEvent}
                  isSyncing={isSyncing}
                  calendarError={calendarError}
                  onConnectGoogle={handleGoogleLogin}
                  toast={setToastMessage}
                />
              )}

              {page === 'briefings' && (
                <BriefingPage
                  briefing={briefing}
                  navigate={navigateCorbel}
                  onRefresh={handleRefreshBriefing}
                  isRefreshing={isRefreshingBriefing}
                  toast={setToastMessage}
                />
              )}

              {page === 'drafts' && (
                <DraftsPage
                  drafts={drafts}
                  openMail={openMail}
                  onEditDraft={(d) => setDraftModal(d)}
                  onDeleteDraft={async (id) => {
                    await api.deleteDraft(id)
                    await refreshAllData()
                    setToastMessage('Draft deleted')
                  }}
                  onSendDraft={async (id, saveOnly) => {
                    try {
                      const res = await api.sendDraft(id, saveOnly)
                      await refreshAllData()
                      setToastMessage(res.message || 'Draft sent!')
                    } catch (err: any) {
                      setToastMessage(err.message || 'Failed to send draft')
                    }
                  }}
                />
              )}

              {page === 'rules' && (
                <RulesAndContactsView
                  onRefreshAll={async () => {
                    await refreshAllData()
                  }}
                  onFilterInboxBySender={(emailAddr) => {
                    setSenderFilter(emailAddr)
                    navigateCorbel('inbox')
                  }}
                  onAskAgent={handleAskCopilot}
                  toast={setToastMessage}
                />
              )}

              {page === 'analytics' && <AnalyticsView analytics={analytics} onAskAgent={handleAskCopilot} />}

              {page === 'settings' && (
                <SettingsPage
                  settingsData={settingsData}
                  onUpdateSettings={handleUpdateSettings}
                  onConnectGoogle={handleGoogleLogin}
                  onDisconnectGmail={async () => {
                    await api.disconnectGmail()
                    await refreshAllData()
                    setToastMessage('Gmail account disconnected')
                  }}
                  onSyncGmail={handleSyncAll}
                  onSyncCalendar={handleSyncCalendar}
                  isSyncing={isSyncing}
                  onLogout={handleLogout}
                  palette={corbelPalette}
                  onChangePalette={setCorbelPalette}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                />
              )}
            </motion.div>
          </main>
        </div>

        {/* Mobile More Navigation Sheet */}
        {moreSheet && (
          <>
            <button
              type="button"
              aria-label="Close more pages"
              onClick={() => setMoreSheet(false)}
              className="fixed inset-0 z-[44] bg-[rgba(10,16,20,.32)] backdrop-blur-[2px] lg:hidden"
            />
            <div className="cb-float fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+68px)] z-[45] mx-auto max-h-[calc(100dvh-110px)] max-w-[380px] overflow-y-auto rounded-[24px] p-3 text-[var(--cb-text)] lg:hidden">
              <div className="mb-2 flex items-center justify-between px-2">
                <b className="text-[15px] font-bold">Workspace Pages</b>
                <button type="button" onClick={() => setMoreSheet(false)} className="cb-muted">
                  <X size={18} />
                </button>
              </div>
              <div className="grid gap-1">
                {nav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateCorbel(item.id)}
                    className={`flex h-11 w-full items-center justify-between rounded-[14px] px-3 text-left text-[14px] font-semibold ${page === item.id ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'hover:bg-[var(--cb-well)]'}`}
                  >
                    <span>{item.label}</span>
                    {item.countKey && counts[item.countKey] > 0 && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{counts[item.countKey]}</span>
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheet(false)
                    handleSyncAll()
                  }}
                  className="mt-1 flex h-11 w-full items-center gap-2 rounded-[14px] border border-[var(--cb-line-2)] px-3 text-[13.5px] font-semibold"
                >
                  <RefreshCw size={15} className={isSyncing ? 'animate-spin' : ''} /> Sync Gmail & Calendar
                </button>
              </div>
            </div>
          </>
        )}

      {page !== 'agent' && (
        <AgentCopilot
          mode="drawer"
          open={copilotOpen}
          onClose={() => setCopilotOpen(false)}
          initialPrompt={copilotInitialPrompt}
          onConsumeInitialPrompt={() => setCopilotInitialPrompt(undefined)}
          onMutated={async () => {
            await refreshAllData()
          }}
          toast={setToastMessage}
        />
      )}

      {page !== 'agent' && !copilotOpen && (
        <MiloCompanionDock
          userName={user?.full_name}
          emails={emails}
          tasks={tasks}
          drafts={drafts}
          isSyncing={isSyncing}
          onAskMilo={handleAskCopilot}
          onOpenMiloChat={() => navigateCorbel('agent')}
          onOpenMail={openMail}
        />
      )}

      {search && (
        <SearchModal
          onClose={() => setSearch(false)}
          emails={emails}
          tasks={tasks}
          events={events}
          openMail={openMail}
          navigate={setPage}
        />
      )}

      {taskModal.open && (
        <TaskModal
          task={taskModal.editing}
          prefill={taskModal.prefill}
          onClose={() => setTaskModal({ open: false })}
          onSave={handleSaveTask}
        />
      )}

      {eventModal.open && (
        <EventModal
          event={eventModal.editing}
          prefill={eventModal.prefill}
          onClose={() => setEventModal({ open: false })}
          onSave={handleSaveEvent}
        />
      )}

      {draftModal && (
        <DraftEditModal
          draft={draftModal}
          onClose={() => setDraftModal(null)}
          onSave={async (subject, content) => {
            await api.updateDraft(draftModal.id, { subject, content })
            setDraftModal(null)
            await refreshAllData()
            setToastMessage('Draft updated')
          }}
          toast={setToastMessage}
        />
      )}

      {composeModal.open && (
        <ComposeEmailModal
          prefill={composeModal.prefill}
          onClose={() => setComposeModal({ open: false })}
          onSend={async (payload) => {
            try {
              const res = await api.composeEmail(payload)
              setComposeModal({ open: false })
              await refreshAllData()
              playSound('send')
              setToastMessage(res.message || 'Email sent!')
            } catch (err: any) {
              playSound('error')
              setToastMessage(err.message || 'Failed to send email')
            }
          }}
          toast={setToastMessage}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {toastMessage && (
        <div className="pointer-events-none fixed inset-x-3 bottom-[92px] z-[90] grid justify-items-center lg:bottom-[18px]" role="status" aria-live="polite">
          <div className="pointer-events-auto flex max-w-[min(400px,calc(100vw-36px))] items-center gap-2.5 rounded-full bg-[var(--cb-pill)] py-2.5 pl-2.5 pr-4 text-[13.5px] font-semibold text-[var(--cb-on-pill)] shadow-[var(--cb-shadow-pop)]">
            <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-[var(--cb-mint)] text-[#14202a] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]">
              <Check size={14} strokeWidth={2.4} aria-hidden="true" />
            </span>
            {toastMessage}
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  )
}
