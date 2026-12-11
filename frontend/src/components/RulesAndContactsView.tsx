import { useEffect, useState } from 'react'
import { api } from '../services/api'
import { playSound } from '../utils/sounds'
import type { ContactEntry, EmailRule } from '../types'
import { Badge, Button, EmptyState, IconButton, Input, Modal, Select, Switch, UiIcon } from './ui'

interface RulesAndContactsViewProps {
  onRefreshAll: () => Promise<void>
  onFilterInboxBySender: (email: string) => void
  onAskAgent: (prompt: string) => void
  toast: (msg: string) => void
}

const CATEGORIES = ['Work', 'Meetings', 'Finance', 'Applications', 'Education', 'Personal', 'Promotions', 'Social', 'Other']

export function RulesAndContactsView({
  onRefreshAll,
  onFilterInboxBySender,
  onAskAgent,
  toast,
}: RulesAndContactsViewProps) {
  const [tab, setTab] = useState<'rules' | 'contacts'>('rules')
  const [rules, setRules] = useState<EmailRule[]>([])
  const [contacts, setContacts] = useState<ContactEntry[]>([])
  const [contactQuery, setContactQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [runningRules, setRunningRules] = useState(false)
  const [showRuleModal, setShowRuleModal] = useState(false)

  const loadData = async () => {
    setLoading(true)
    try {
      const [r, c] = await Promise.all([api.getRules(), api.getContacts()])
      setRules(r || [])
      setContacts(c || [])
    } catch (err: any) {
      toast(err.message || 'Failed to load rules and contacts')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleToggleRule = async (rule: EmailRule) => {
    try {
      await api.updateRule(rule.id, { is_active: !rule.is_active })
      await loadData()
      playSound('toggle')
      toast(rule.is_active ? 'Rule paused' : 'Rule activated')
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Failed to update rule')
    }
  }

  const handleDeleteRule = async (id: string) => {
    try {
      await api.deleteRule(id)
      await loadData()
      playSound('delete')
      toast('Rule deleted')
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Failed to delete rule')
    }
  }

  const handleRunRules = async () => {
    setRunningRules(true)
    playSound('syncStart')
    try {
      const res = await api.runRules()
      await loadData()
      await onRefreshAll()
      playSound('taskComplete')
      toast(`Evaluated ${res.rules_evaluated} rule(s) · ${res.emails_matched} email(s) updated`)
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Failed to execute rules')
    } finally {
      setRunningRules(false)
    }
  }

  const handleToggleVip = async (contact: ContactEntry) => {
    try {
      if (contact.is_vip) {
        await api.removeVipContact(contact.email)
        playSound('unstar')
        toast(`Removed VIP status for ${contact.name}`)
      } else {
        await api.setVipContact({ email: contact.email, name: contact.name, auto_priority: 'critical' })
        playSound('star')
        toast(`${contact.name} marked as VIP`)
      }
      await loadData()
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Failed to update VIP status')
    }
  }

  const filteredContacts = contacts.filter((c) =>
    `${c.name} ${c.email}`.toLowerCase().includes(contactQuery.toLowerCase()),
  )

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Rules & VIP Contacts</h1>
          <p>Automatically triage incoming mail and prioritize key senders.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="default" onClick={handleRunRules} disabled={runningRules || rules.length === 0}>
            <UiIcon name="sync" size={14} className={runningRules ? 'sync-spinning' : ''} /> {runningRules ? 'Running…' : 'Run Rules'}
          </Button>
          <Button variant="primary" onClick={() => setShowRuleModal(true)}>
            <UiIcon name="plus" size={14} /> New Rule
          </Button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        <Button size="sm" variant={tab === 'rules' ? 'primary' : 'default'} onClick={() => setTab('rules')}>
          <UiIcon name="rules" size={13} /> Automation Rules ({rules.length})
        </Button>
        <Button size="sm" variant={tab === 'contacts' ? 'primary' : 'default'} onClick={() => setTab('contacts')}>
          <UiIcon name="users" size={13} /> Senders & VIPs ({contacts.length})
        </Button>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading rules & contacts…
        </div>
      ) : tab === 'rules' ? (
        rules.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rules.map((r) => (
              <div
                key={r.id}
                className="card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  flexWrap: 'wrap',
                  opacity: r.is_active ? 1 : 0.65,
                }}
              >
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <UiIcon name="rules" size={14} color="var(--text-muted)" />
                    <strong style={{ fontSize: 14 }}>{r.name}</strong>
                    <Badge tone={r.is_active ? 'success' : 'neutral'}>{r.is_active ? 'Active' : 'Paused'}</Badge>
                    <Badge>{r.matches_count} matches</Badge>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    If <strong>{r.match_field}</strong> contains <code>"{r.match_value}"</code> →{' '}
                    {[
                      r.action_category && `Category: ${r.action_category}`,
                      r.action_priority && `Priority: ${r.action_priority}`,
                      r.action_archive && 'Archive',
                      r.action_star && 'Star',
                      r.action_mark_read && 'Mark read',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No actions'}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Button size="sm" variant="default" onClick={() => handleToggleRule(r)}>
                    {r.is_active ? 'Pause' : 'Enable'}
                  </Button>
                  <IconButton label="Delete rule" onClick={() => handleDeleteRule(r.id)}>
                    <UiIcon name="trash" size={14} />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<UiIcon name="rules" size={20} />}
            title="No automation rules yet"
            detail="Create rules to automatically categorize newsletters, archive alerts, or elevate key domains."
            action={
              <Button variant="primary" onClick={() => setShowRuleModal(true)}>
                <UiIcon name="plus" size={14} /> Create First Rule
              </Button>
            }
          />
        )
      ) : (
        <div>
          <div style={{ position: 'relative', maxWidth: 380, marginBottom: 16 }}>
            <span style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-faint)', display: 'grid', placeItems: 'center' }}>
              <UiIcon name="search" size={14} />
            </span>
            <Input
              placeholder="Search senders by name or email…"
              value={contactQuery}
              onChange={(e) => setContactQuery(e.target.value)}
              style={{ paddingLeft: 32 }}
            />
          </div>

          {filteredContacts.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
              {filteredContacts.map((c) => (
                <div key={c.email} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.name}
                        </strong>
                        {c.is_vip && <Badge tone="warning">VIP</Badge>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.email}
                      </div>
                    </div>
                    <IconButton label={c.is_vip ? 'Remove VIP' : 'Mark as VIP'} onClick={() => handleToggleVip(c)}>
                      <UiIcon name={c.is_vip ? 'star-filled' : 'star'} size={15} color={c.is_vip ? '#F59E0B' : 'currentColor'} />
                    </IconButton>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Badge>{c.email_count} emails</Badge>
                    {c.unread_count > 0 && <Badge tone="accent">{c.unread_count} unread</Badge>}
                    {c.critical_count > 0 && <Badge tone="danger">{c.critical_count} urgent</Badge>}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <Button size="sm" variant="default" style={{ flex: 1 }} onClick={() => onFilterInboxBySender(c.email)}>
                      <UiIcon name="mail" size={12} /> View Mail
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => onAskAgent(`Summarize all emails and pending actions from ${c.email}`)}
                    >
                      <UiIcon name="agent" size={12} /> Ask Assistant
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<UiIcon name="users" size={20} />}
              title="No contacts indexed yet"
              detail="Sync your Gmail inbox to build your sender and VIP directory."
            />
          )}
        </div>
      )}

      {showRuleModal && (
        <CreateRuleModal
          onClose={() => setShowRuleModal(false)}
          onSave={async (payload) => {
            try {
              await api.createRule(payload)
              setShowRuleModal(false)
              await loadData()
              toast('Automation rule created')
            } catch (err: any) {
              toast(err.message || 'Failed to create rule')
            }
          }}
        />
      )}
    </div>
  )
}

function CreateRuleModal({
  onClose,
  onSave,
}: {
  onClose: () => void
  onSave: (rule: Omit<EmailRule, 'id' | 'matches_count' | 'created_at'>) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [matchField, setMatchField] = useState<'sender' | 'domain' | 'subject' | 'body'>('sender')
  const [matchValue, setMatchValue] = useState('')
  const [category, setCategory] = useState('')
  const [priority, setPriority] = useState('')
  const [archive, setArchive] = useState(false)
  const [star, setStar] = useState(false)
  const [markRead, setMarkRead] = useState(false)
  const [saving, setSaving] = useState(false)

  return (
    <Modal title="Create Automation Rule" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim() || !matchValue.trim()) return
          setSaving(true)
          try {
            await onSave({
              name: name.trim(),
              match_field: matchField,
              match_value: matchValue.trim(),
              action_category: category || null,
              action_priority: priority || null,
              action_archive: archive,
              action_star: star,
              action_mark_read: markRead,
              is_active: true,
            })
          } finally {
            setSaving(false)
          }
        }}
      >
        <div className="modal-body">
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>Rule Name</label>
            <Input autoFocus required placeholder="e.g. Auto-archive Newsletters" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>When Field</label>
              <Select value={matchField} onChange={(e) => setMatchField(e.target.value as any)}>
                <option value="sender">Sender</option>
                <option value="domain">Domain</option>
                <option value="subject">Subject</option>
                <option value="body">Body / Content</option>
              </Select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>Contains</label>
              <Input required placeholder="e.g. newsletter, substack.com" value={matchValue} onChange={(e) => setMatchValue(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>Set Category (optional)</label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">No change</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>Set Priority (optional)</label>
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="">No change</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>
          </div>
          <div>
            <Switch label="Auto-archive matching emails" checked={archive} onChange={setArchive} />
            <Switch label="Star matching emails" checked={star} onChange={setStar} />
            <Switch label="Mark matching emails as read" checked={markRead} onChange={setMarkRead} />
          </div>
        </div>
        <div className="modal-foot">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Creating…' : 'Create Rule'}</Button>
        </div>
      </form>
    </Modal>
  )
}
