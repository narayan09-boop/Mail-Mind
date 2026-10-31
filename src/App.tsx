import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Archive, ArrowLeft, ArrowRight, BarChart3, Bell, CalendarDays, Check, CheckCircle2,
  ChevronDown, ChevronRight, CircleAlert, Clock3, Command, FileText, Inbox, Info,
  LayoutDashboard, ListFilter, Mail, Menu, MessageSquareText, MoreHorizontal, PenLine,
  Plus, RefreshCw, Search, Send, Settings, ShieldCheck, Sparkles, SquarePen, Star,
  Tags, Trash2, UserRound, WandSparkles, X, Zap,
} from 'lucide-react'
import { Badge, Button, EmptyState, IconButton, Input, Modal, Select, Switch, Textarea } from './components/ui'
import { demoData } from './services/mockData'
import type { Mail as MailType, Priority, Task } from './types'

type Page = 'overview' | 'inbox' | 'tasks' | 'calendar' | 'briefings' | 'drafts' | 'analytics' | 'settings'

const nav: { id: Page; label: string; icon: typeof Inbox; count?: number }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inbox', label: 'Inbox', icon: Inbox, count: 2 },
  { id: 'tasks', label: 'Tasks', icon: CheckCircle2, count: 4 },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'briefings', label: 'AI Briefings', icon: Sparkles },
  { id: 'drafts', label: 'Drafts', icon: FileText, count: 3 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
]

const pageTitles: Record<Page, string> = {
  overview: 'Overview', inbox: 'Smart inbox', tasks: 'Tasks', calendar: 'Calendar',
  briefings: 'Daily briefing', drafts: 'Drafts', analytics: 'Analytics', settings: 'Settings',
}

function PriorityMark({ priority, showLabel = false }: { priority: Priority; showLabel?: boolean }) {
  return <span className={`priority priority-${priority}`}><i />{showLabel && priority}</span>
}

function Logo() {
  return <div className="logo"><span className="logo-mark"><Mail size={17} strokeWidth={2.2} /></span><strong>MailMind</strong></div>
}

function Sidebar({ page, setPage, open, onClose }: { page: Page; setPage: (page: Page) => void; open: boolean; onClose: () => void }) {
  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top"><Logo /><IconButton label="Close navigation" className="sidebar-close" onClick={onClose}><X size={18} /></IconButton></div>
        <nav className="side-nav" aria-label="Main navigation">
          {nav.map((item) => <Button variant="quiet" className={page === item.id ? 'active' : ''} key={item.id} onClick={() => { setPage(item.id); onClose() }}>
            <item.icon size={17} /><span>{item.label}</span>{item.count && <em>{item.count}</em>}
          </Button>)}
        </nav>
        <div className="sidebar-account">
          <div className="gmail-icon">M</div><div><strong>alex@northstar.co</strong><span><i /> Gmail connected</span></div><IconButton label="Account options"><MoreHorizontal size={16} /></IconButton>
        </div>
        <div className="sidebar-profile"><div className="avatar avatar-dark">AK</div><div><strong>Alex Kim</strong><span>Workspace admin</span></div><ChevronDown size={15} /></div>
      </aside>
    </>
  )
}

function Topbar({ page, openNav, onSearch }: { page: Page; openNav: () => void; onSearch: () => void }) {
  return <header className="topbar">
    <div className="topbar-title"><IconButton label="Open navigation" className="menu-button" onClick={openNav}><Menu size={19} /></IconButton><span>{pageTitles[page]}</span></div>
    <Button variant="quiet" className="search-trigger" onClick={onSearch}><Search size={16} /><span>Search mail, tasks, and people</span><kbd>⌘ K</kbd></Button>
    <div className="top-actions"><IconButton label="Notifications"><Bell size={18} /><span className="notification-dot" /></IconButton><IconButton label="Help"><Info size={18} /></IconButton></div>
  </header>
}

function StatStrip({ tasks }: { tasks: Task[] }) {
  const stats = [
    ['Critical emails', '1', 'Needs attention', 'critical'],
    ['Important unread', '2', 'Since yesterday', 'high'],
    ['Pending tasks', String(tasks.filter((task) => !task.completed).length), '2 due today', 'medium'],
    ['Upcoming deadlines', '3', 'Next 7 days', 'low'],
  ]
  return <div className="stat-strip">{stats.map(([label, value, note, tone]) => <div className="stat" key={label}><span><i className={`stat-dot ${tone}`} />{label}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
}

function TaskRow({ task, onToggle, onOpen }: { task: Task; onToggle: () => void; onOpen: () => void }) {
  return <div className={`task-row ${task.completed ? 'completed' : ''}`}>
    <Button variant="quiet" className="check-control" onClick={onToggle} aria-label={task.completed ? 'Mark incomplete' : 'Complete task'}>{task.completed && <Check size={13} />}</Button>
    <Button variant="quiet" className="task-main" onClick={onOpen}><span>{task.title}</span><small>From {task.source}</small></Button>
    <span className="task-due"><Clock3 size={13} />{task.due}</span><PriorityMark priority={task.priority} showLabel />
    <IconButton label="Task options"><MoreHorizontal size={16} /></IconButton>
  </div>
}

function Overview({ tasks, onToggleTask, openMail, navigate }: { tasks: Task[]; onToggleTask: (id: string) => void; openMail: (id: string) => void; navigate: (page: Page) => void }) {
  return <div className="page overview-page">
    <div className="greeting"><div><p>Tuesday, October 15</p><h1>Good morning, Alex.</h1><span>Here’s what needs your attention today.</span></div><Button variant="default" onClick={() => navigate('briefings')}><Sparkles size={15} />Open daily briefing</Button></div>
    <StatStrip tasks={tasks} />
    <div className="overview-grid">
      <section className="content-section priorities-section">
        <div className="section-head"><div><h2>Today’s priorities</h2><p>Ranked by urgency and impact</p></div><Button variant="quiet" onClick={() => navigate('tasks')}>View all <ArrowRight size={14} /></Button></div>
        <div className="ranked-list">{tasks.filter((t) => !t.completed).slice(0, 4).map((task, index) => <div className="ranked-item" key={task.id}><b>0{index + 1}</b><TaskRow task={task} onToggle={() => onToggleTask(task.id)} onOpen={() => openMail(task.sourceId)} /></div>)}</div>
      </section>
      <aside className="briefing-card">
        <div className="eyebrow"><Sparkles size={14} /> MAILMIND BRIEFING</div><h2>Your day, distilled.</h2>
        <p>The Q4 campaign approval is the only critical item. It is due at 2:00 PM and currently blocks Northstar’s production slot.</p>
        <div className="briefing-rule" />
        <ul><li><strong>3 responses</strong> are waiting on you</li><li><strong>2 deadlines</strong> fall within 48 hours</li><li>Friday’s finance review needs preparation</li></ul>
        <Button variant="primary" onClick={() => navigate('briefings')}>Read full briefing <ArrowRight size={15} /></Button><small>Generated at 8:30 AM · Sources linked</small>
      </aside>
    </div>
    <section className="content-section recent-section">
      <div className="section-head"><div><h2>Recent important email</h2><p>Messages MailMind thinks you should see</p></div><Button variant="quiet" onClick={() => navigate('inbox')}>Open inbox <ArrowRight size={14} /></Button></div>
      <div className="mail-compact">{demoData.mail.slice(0, 4).map((mail) => <Button variant="quiet" key={mail.id} onClick={() => openMail(mail.id)}><span className={`avatar avatar-${mail.id}`}>{mail.initials}</span><div><strong>{mail.sender}</strong><span>{mail.subject}</span></div><Badge>{mail.category}</Badge><PriorityMark priority={mail.priority} /><time>{mail.time}</time><ChevronRight size={15} /></Button>)}</div>
    </section>
  </div>
}

function InboxPage({ selectedId, selectMail, tasks, onToggleTask, toast }: { selectedId: string; selectMail: (id: string) => void; tasks: Task[]; onToggleTask: (id: string) => void; toast: (message: string) => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All mail')
  const [showIntelligence, setShowIntelligence] = useState(true)
  const [composer, setComposer] = useState(false)
  const [mobileReader, setMobileReader] = useState(true)
  const selected = demoData.mail.find((mail) => mail.id === selectedId) ?? demoData.mail[0]
  const filtered = demoData.mail.filter((mail) => `${mail.sender} ${mail.subject}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'All mail' || filter === 'Unread' && mail.unread || filter === mail.category))
  return <div className="inbox-layout">
    <section className="mail-list-pane">
      <div className="inbox-toolbar"><div className="inbox-search"><Search size={15} /><Input aria-label="Search inbox" placeholder="Search inbox" value={query} onChange={(event) => setQuery(event.target.value)} /></div><IconButton label="Filter mail"><ListFilter size={17} /></IconButton></div>
      <div className="filter-row">{['All mail', 'Unread', 'Approval', 'Project'].map((item) => <Button key={item} variant="quiet" className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</Button>)}<Select aria-label="Sort mail" defaultValue="importance"><option value="importance">Most important</option><option value="date">Newest</option></Select></div>
      <div className="list-meta"><span>{filtered.length} conversations</span><Button variant="quiet"><RefreshCw size={14} /> Updated now</Button></div>
      <div className="mail-list">{filtered.map((mail) => <Button variant="quiet" className={`${mail.id === selected.id ? 'selected' : ''} ${mail.unread ? 'unread' : ''}`} key={mail.id} onClick={() => { selectMail(mail.id); setMobileReader(true) }}>
        <span className="unread-mark" /><div className="mail-row-head"><strong>{mail.sender}</strong><time>{mail.time}</time></div><div className="mail-row-subject">{mail.subject}</div><p>{mail.preview}</p><div className="mail-row-foot"><Badge>{mail.category}</Badge><PriorityMark priority={mail.priority} showLabel /></div>
      </Button>)}</div>
    </section>
    <section className={`reader-pane ${mobileReader ? 'mobile-open' : ''}`}>
      <div className="reader-actions"><div><IconButton label="Back to inbox" className="reader-back" onClick={() => setMobileReader(false)}><ArrowLeft size={17} /></IconButton><IconButton label="Archive"><Archive size={17} /></IconButton><IconButton label="Delete"><Trash2 size={17} /></IconButton></div><div><IconButton label="Previous"><ArrowLeft size={17} /></IconButton><IconButton label="Next"><ArrowRight size={17} /></IconButton><IconButton label="More actions"><MoreHorizontal size={17} /></IconButton></div></div>
      <article className="email-content">
        <div className="email-title"><div><h1>{selected.subject}</h1><div><Badge>{selected.category}</Badge><PriorityMark priority={selected.priority} showLabel /></div></div><IconButton label="Star message"><Star size={18} /></IconButton></div>
        <div className="sender-block"><span className={`avatar avatar-${selected.id}`}>{selected.initials}</span><div><strong>{selected.sender}</strong><span>&lt;{selected.senderEmail}&gt;</span><small>to me <ChevronDown size={12} /></small></div><time>{selected.time}</time></div>
        <div className="message-body">{selected.body.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
        <div className="reply-actions"><Button variant="default" onClick={() => setComposer(true)}><ArrowLeft size={15} /> Reply</Button><Button variant="default"><ArrowRight size={15} /> Forward</Button><Button variant="quiet"><SmileIcon /> React</Button></div>
      </article>
      {composer && <ReplyComposer mail={selected} onClose={() => setComposer(false)} toast={toast} />}
    </section>
    <aside className={`intelligence-panel ${showIntelligence ? '' : 'collapsed'}`}>
      {showIntelligence ? <><div className="intel-head"><div><WandSparkles size={16} /><strong>Intelligence</strong></div><IconButton label="Close intelligence panel" onClick={() => setShowIntelligence(false)}><X size={16} /></IconButton></div>
        <div className="ai-disclaimer"><Sparkles size={14} /><span>AI-generated · Verify important details</span></div>
        <IntelSection title="Summary"><p>{selected.summary}</p><Button variant="quiet" className="source-link">View source <ArrowRight size={12} /></Button></IntelSection>
        <IntelSection title="Key information">{selected.keyInfo.map((info) => <div className="key-info" key={info}><CalendarDays size={14} /><span>{info}</span></div>)}</IntelSection>
        <IntelSection title="Extracted actions">{tasks.filter((task) => task.sourceId === selected.id).map((task) => <div className="extracted-task" key={task.id}><Button variant="quiet" className="check-control" onClick={() => onToggleTask(task.id)}>{task.completed && <Check size={12} />}</Button><div><strong>{task.title}</strong><span>{task.due}</span></div></div>)}</IntelSection>
        <IntelSection title="Why this priority?"><div className="priority-explain"><CircleAlert size={15} /><p>Time-sensitive approval with a same-day deadline. A delayed reply may block a reserved production slot.</p></div></IntelSection>
      </> : <IconButton label="Open intelligence panel" className="intel-open" onClick={() => setShowIntelligence(true)}><WandSparkles size={17} /></IconButton>}
    </aside>
  </div>
}

function SmileIcon() { return <span className="smile-icon">⌣</span> }
function IntelSection({ title, children }: { title: string; children: ReactNode }) { return <section className="intel-section"><h3>{title}</h3>{children}</section> }

function ReplyComposer({ mail, onClose, toast }: { mail: MailType; onClose: () => void; toast: (message: string) => void }) {
  const [tone, setTone] = useState('Professional')
  const [text, setText] = useState('')
  const generate = () => setText(`Hi ${mail.sender.split(' ')[0]},\n\nThanks for sending this through. I’ve reviewed the updated materials and can confirm my approval. The revised allocation looks appropriate for launch week.\n\nPlease proceed with the production slot.\n\nBest,\nAlex`)
  return <div className="composer">
    <div className="composer-head"><div><SquarePen size={15} /><strong>Reply to {mail.sender}</strong><Badge tone="warning">Draft</Badge></div><IconButton label="Close composer" onClick={onClose}><X size={16} /></IconButton></div>
    <div className="composer-tools"><span>Write with MailMind</span>{['Professional', 'Concise', 'Friendly', 'Follow-up'].map((item) => <Button key={item} variant="quiet" className={tone === item ? 'selected' : ''} onClick={() => setTone(item)}>{item}</Button>)}<Button variant="quiet" onClick={generate}><WandSparkles size={14} />{text ? 'Regenerate' : 'Generate'}</Button></div>
    <Textarea aria-label="Reply content" placeholder="Write a reply or generate a draft…" value={text} onChange={(event) => setText(event.target.value)} />
    <div className="composer-foot"><div><Button variant="primary" onClick={() => toast('Draft saved. No email was sent.')}><Send size={14} />Save draft</Button><Button variant="quiet" onClick={() => toast('Copied to clipboard')}><FileText size={14} />Copy</Button></div><span>Generated text is a draft. Review before sending.</span></div>
  </div>
}

function TasksPage({ tasks, onToggleTask, openMail }: { tasks: Task[]; onToggleTask: (id: string) => void; openMail: (id: string) => void }) {
  const [tab, setTab] = useState('All tasks')
  const visible = tasks.filter((task) => tab === 'Completed' ? task.completed : tab === 'All tasks' ? true : !task.completed)
  return <div className="page tasks-page">
    <PageHeading title="Tasks" detail="Actions extracted from your email, organized by urgency."><Button variant="primary"><Plus size={15} />Add task</Button></PageHeading>
    <div className="tabs">{['All tasks', 'Today', 'Upcoming', 'Overdue', 'Completed'].map((item) => <Button variant="quiet" className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}{item === 'All tasks' && <span>{tasks.length}</span>}</Button>)}</div>
    <div className="task-toolbar"><div><Button variant="default"><ListFilter size={15} />Filter</Button><Button variant="default"><Tags size={15} />Group: Priority</Button></div><div className="view-toggle"><Button variant="quiet" className="active">List</Button><Button variant="quiet">Compact</Button></div></div>
    {visible.length ? <div className="task-groups">{(['critical', 'high', 'medium', 'low'] as Priority[]).map((priority) => {
      const group = visible.filter((task) => task.priority === priority)
      if (!group.length) return null
      return <section key={priority}><div className="task-group-head"><PriorityMark priority={priority} showLabel /><span>{group.length}</span></div>{group.map((task) => <TaskRow key={task.id} task={task} onToggle={() => onToggleTask(task.id)} onOpen={() => openMail(task.sourceId)} />)}</section>
    })}</div> : <EmptyState icon={<CheckCircle2 size={22} />} title="Nothing here" detail={`You don’t have any ${tab.toLowerCase()} right now.`} />}
  </div>
}

function BriefingPage({ navigate }: { navigate: (page: Page) => void }) {
  return <div className="page briefing-page">
    <PageHeading title="Tuesday’s briefing" detail="October 15 · Prepared at 8:30 AM"><Button variant="default"><RefreshCw size={15} />Refresh briefing</Button></PageHeading>
    <div className="briefing-layout"><article className="briefing-report">
      <div className="report-lede"><span>GOOD MORNING, ALEX</span><h2>Your focus today is approval, not volume.</h2><p>One campaign decision requires immediate attention. Once cleared, the remainder of your day is primarily review work and three short responses.</p></div>
      <ReportSection number="01" title="Needs your attention"><BriefItem tone="critical" title="Approve the Q4 launch campaign" meta="From Elena Rossi · Due today at 2:00 PM" detail="The team needs sign-off to retain its production slot." action={() => navigate('inbox')} /></ReportSection>
      <ReportSection number="02" title="Waiting for your response">{demoData.mail.slice(1, 3).map((mail) => <BriefItem key={mail.id} tone={mail.priority} title={mail.subject} meta={`${mail.sender} · ${mail.time}`} />)}</ReportSection>
      <ReportSection number="03" title="Coming up"><div className="timeline"><div><time>WED 16</time><span>Workspace renewal seat count</span></div><div><time>THU 17</time><span>Customer interview guide review</span></div><div><time>FRI 18</time><span>Finance forecast discussion</span></div></div></ReportSection>
    </article><aside className="briefing-aside"><h3>At a glance</h3><dl><div><dt>Important mail</dt><dd>4</dd></div><div><dt>Open tasks</dt><dd>4</dd></div><div><dt>Meetings</dt><dd>2</dd></div><div><dt>Awaiting reply</dt><dd>3</dd></div></dl><p><ShieldCheck size={15} />Every insight links back to its source. MailMind does not send replies or change deadlines without your confirmation.</p></aside></div>
  </div>
}

function ReportSection({ number, title, children }: { number: string; title: string; children: ReactNode }) { return <section className="report-section"><div className="report-section-title"><span>{number}</span><h3>{title}</h3></div><div>{children}</div></section> }
function BriefItem({ tone, title, meta, detail, action }: { tone: string; title: string; meta: string; detail?: string; action?: () => void }) { return <div className="brief-item"><i className={`brief-tone ${tone}`} /><div><strong>{title}</strong><span>{meta}</span>{detail && <p>{detail}</p>}</div>{action && <Button variant="quiet" onClick={action}>Open <ArrowRight size={14} /></Button>}</div> }

function AnalyticsPage() {
  return <div className="page analytics-page"><PageHeading title="Analytics" detail="A factual view of how email turns into work."><Select defaultValue="30" aria-label="Analytics date range"><option value="30">Last 30 days</option><option value="7">Last 7 days</option></Select></PageHeading>
    <div className="data-notice"><Info size={16} /><div><strong>Analytics will appear after a full sync</strong><span>MailMind needs enough verified account history before calculating trends. We never estimate or fabricate missing metrics.</span></div></div>
    <div className="analytics-skeleton"><section><h2>Email processing trend</h2><div className="chart-empty"><BarChart3 size={24} /><span>Insufficient data</span><small>Complete your first 30-day sync to see this trend.</small></div></section><section><h2>Task completion</h2><div className="chart-empty"><CheckCircle2 size={24} /><span>No historical data yet</span><small>Completed tasks will appear here.</small></div></section></div>
    <div className="metric-definitions"><h2>What MailMind will measure</h2><div>{['Emails processed', 'Priority distribution', 'Tasks extracted', 'Tasks completed', 'Email categories', 'Response time'].map((item) => <span key={item}><Check size={14} />{item}</span>)}</div><small>Response time is only shown when reliable sent-mail timestamps are available.</small></div>
  </div>
}

function SettingsPage({ toast }: { toast: (message: string) => void }) {
  const [section, setSection] = useState('Integrations')
  const [calendar, setCalendar] = useState(false)
  return <div className="page settings-page"><PageHeading title="Settings" detail="Manage your workspace, connections, and preferences." />
    <div className="settings-layout"><nav>{['Account', 'Integrations', 'AI preferences', 'Notifications', 'Synchronization', 'Privacy'].map((item) => <Button variant="quiet" className={section === item ? 'active' : ''} key={item} onClick={() => setSection(item)}>{item}</Button>)}</nav>
      <section className="settings-content"><div className="settings-title"><h2>{section}</h2><p>{section === 'Integrations' ? 'Connect the services MailMind uses to organize your work.' : `Control your ${section.toLowerCase()} settings.`}</p></div>
        {section === 'Integrations' ? <div className="integration-list">
          <Integration icon={<div className="gmail-icon large">M</div>} title="Gmail" detail="alex@northstar.co" connected><Button variant="default" onClick={() => toast('Gmail sync started')}><RefreshCw size={14} />Sync now</Button><Button variant="quiet">Manage</Button></Integration>
          <Integration icon={<CalendarDays size={22} />} title="Google Calendar" detail={calendar ? 'Connected to alex@northstar.co' : 'Add events and meeting context to your briefings.'} connected={calendar}><Button variant={calendar ? 'default' : 'primary'} onClick={() => setCalendar(!calendar)}>{calendar ? 'Disconnect' : 'Connect calendar'}</Button></Integration>
        </div> : <Preferences section={section} toast={toast} />}
      </section></div>
  </div>
}

function Integration({ icon, title, detail, connected, children }: { icon: ReactNode; title: string; detail: string; connected: boolean; children: ReactNode }) { return <div className="integration"><div className="integration-icon">{icon}</div><div><div><h3>{title}</h3>{connected ? <Badge tone="success">Connected</Badge> : <Badge>Not connected</Badge>}</div><p>{detail}</p>{connected && <small><i /> Last synced 2 minutes ago</small>}</div><div className="integration-actions">{children}</div></div> }
function Preferences({ section, toast }: { section: string; toast: (message: string) => void }) { return <div className="preferences"><div><h3>{section} defaults</h3><p>Choose how MailMind should handle this part of your workspace.</p></div>{['Include source links in AI insights', 'Confirm before changing extracted information', 'Send a weekday morning briefing'].map((label, index) => <Switch key={label} label={label} defaultChecked={index < 2} />)}<Button variant="primary" onClick={() => toast('Preferences saved')}>Save changes</Button></div> }

function CalendarPage() { return <div className="page"><PageHeading title="Calendar" detail="Meetings and deadlines, with context from your inbox." /><EmptyState icon={<CalendarDays size={23} />} title="Connect your calendar" detail="See meetings alongside the emails and tasks that prepare you for them." action={<Button variant="primary">Connect Google Calendar</Button>} /></div> }
function DraftsPage({ openMail }: { openMail: (id: string) => void }) { return <div className="page"><PageHeading title="Drafts" detail="Saved replies that have not been sent." /><div className="draft-list">{demoData.mail.slice(0, 3).map((mail, index) => <Button variant="quiet" key={mail.id} onClick={() => openMail(mail.id)}><SquarePen size={16} /><div><strong>Re: {mail.subject}</strong><span>{index === 0 ? 'Thanks for sending this through. I’ve reviewed the updated…' : 'Hi, following up on the note below…'}</span></div><Badge tone="warning">Draft</Badge><time>{index === 0 ? '10:12 AM' : 'Yesterday'}</time></Button>)}</div></div> }

function PageHeading({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) { return <div className="page-heading"><div><h1>{title}</h1><p>{detail}</p></div><div>{children}</div></div> }

function SearchModal({ onClose, openMail, navigate }: { onClose: () => void; openMail: (id: string) => void; navigate: (page: Page) => void }) {
  const [query, setQuery] = useState('')
  const results = demoData.mail.filter((mail) => `${mail.sender} ${mail.subject}`.toLowerCase().includes(query.toLowerCase()))
  return <Modal title="Search MailMind" onClose={onClose}><div className="command-search"><Search size={17} /><Input autoFocus placeholder="Search mail, tasks, and people…" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>ESC</kbd></div><div className="search-results"><span>{query ? 'RESULTS' : 'RECENT'}</span>{results.slice(0, 4).map((mail) => <Button variant="quiet" key={mail.id} onClick={() => { openMail(mail.id); onClose() }}><Mail size={16} /><div><strong>{mail.subject}</strong><span>{mail.sender}</span></div><Command size={13} /></Button>)}<Button variant="quiet" onClick={() => { navigate('tasks'); onClose() }}><CheckCircle2 size={16} /><div><strong>Search tasks</strong><span>Open task manager</span></div><ArrowRight size={14} /></Button></div></Modal>
}

function Login({ onLogin }: { onLogin: () => void }) {
  return <main className="login-page"><div className="login-brand"><Logo /><div><span>EMAIL, MADE ACTIONABLE</span><h1>Focus on the work.<br />Not the inbox.</h1><p>MailMind finds the decisions, deadlines, and tasks hidden in your email—then brings them into one calm workspace.</p></div><small>Private by design · Your data is never used to train shared models</small></div><div className="login-panel"><div className="login-box"><h2>Start with your inbox</h2><p>Connect Gmail to create your private MailMind workspace.</p><Button variant="primary" onClick={onLogin}><span className="google-g">G</span>Continue with Google</Button><div className="login-points"><span><ShieldCheck size={16} />Read-only access by default</span><span><Zap size={16} />Disconnect any time</span></div><small>By continuing, you agree to MailMind’s Terms and Privacy Policy.</small></div></div></main>
}

export default function App() {
  const [page, setPage] = useState<Page>('overview')
  const [tasks, setTasks] = useState(demoData.tasks)
  const [selectedMail, setSelectedMail] = useState('m1')
  const [sidebar, setSidebar] = useState(false)
  const [search, setSearch] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [loggedIn, setLoggedIn] = useState(true)

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearch(true) }
      if (event.key === 'Escape') { setSearch(false); setSidebar(false) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
  useEffect(() => {
    if (!toastMessage) return
    const timer = window.setTimeout(() => setToastMessage(''), 3000)
    return () => window.clearTimeout(timer)
  }, [toastMessage])

  const openMail = (id: string) => { setSelectedMail(id); setPage('inbox') }
  const toggleTask = (id: string) => setTasks((current) => current.map((task) => task.id === id ? { ...task, completed: !task.completed } : task))
  const content = useMemo(() => {
    if (page === 'overview') return <Overview tasks={tasks} onToggleTask={toggleTask} openMail={openMail} navigate={setPage} />
    if (page === 'inbox') return <InboxPage selectedId={selectedMail} selectMail={setSelectedMail} tasks={tasks} onToggleTask={toggleTask} toast={setToastMessage} />
    if (page === 'tasks') return <TasksPage tasks={tasks} onToggleTask={toggleTask} openMail={openMail} />
    if (page === 'briefings') return <BriefingPage navigate={setPage} />
    if (page === 'analytics') return <AnalyticsPage />
    if (page === 'settings') return <SettingsPage toast={setToastMessage} />
    if (page === 'calendar') return <CalendarPage />
    return <DraftsPage openMail={openMail} />
  }, [page, tasks, selectedMail])

  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />
  return <div className="app-shell"><Sidebar page={page} setPage={setPage} open={sidebar} onClose={() => setSidebar(false)} /><main className="main-shell"><Topbar page={page} openNav={() => setSidebar(true)} onSearch={() => setSearch(true)} />{content}</main>{search && <SearchModal onClose={() => setSearch(false)} openMail={openMail} navigate={setPage} />}{toastMessage && <div className="toast"><CheckCircle2 size={17} />{toastMessage}</div>}<Button variant="quiet" className="demo-login-toggle" onClick={() => setLoggedIn(false)}>View login</Button></div>
}
