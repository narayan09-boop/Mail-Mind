import { useEffect, useRef, useState } from 'react'
import { Brain, Calendar, CheckSquare, MailCheck, SendHorizontal, Sparkles } from 'lucide-react'
import { MiloOrb } from '@/components/ui/milo-orb'
import { api } from '../services/api'
import type { AgentChatMessage, AgentMemoryItem, AgentMemoryResponse, AgentPendingAction, AgentSession, AgentStatus } from '../types'
import { FormattedMarkdown as FormattedResponse } from './FormattedMarkdown'
import { MiloAvatar } from './MiloMascot'
import { Badge, Button, IconButton, Select, Textarea, UiIcon } from './ui'

interface AgentCopilotProps {
  mode: 'page' | 'drawer'
  open?: boolean
  onClose?: () => void
  initialPrompt?: string
  onConsumeInitialPrompt?: () => void
  onMutated: (resources: string[]) => Promise<void> | void
  toast: (msg: string) => void
}

const WELCOME_CARDS = [
  {
    icon: Sparkles,
    title: 'Triage & Daily Briefing',
    desc: 'Surface urgent emails, key blockers, and open commitments.',
    prompt: 'Triage my inbox: summarize urgent emails, find threads needing a reply, and extract tasks',
  },
  {
    icon: MailCheck,
    title: 'Clean & Mark Read',
    desc: 'Archive promotions and clear unread newsletters in seconds.',
    prompt: 'Archive all promotional emails and mark unread newsletters as read',
  },
  {
    icon: CheckSquare,
    title: 'Draft Human Replies',
    desc: 'Spot emails waiting on your answer and write ready-to-send drafts.',
    prompt: 'Find emails waiting on my reply today and draft natural human responses',
  },
  {
    icon: Calendar,
    title: 'Schedule & Calendar',
    desc: 'Review meetings, spot conflicts, and sync Google Calendar.',
    prompt: 'Check my upcoming Google Calendar schedule and align it with pending email deadlines',
  },
]

const QUICK_CHIPS = [
  { label: 'Triage urgent', prompt: 'Summarize critical and high priority emails waiting on me' },
  { label: 'Mark all read', prompt: 'Mark all the mails as read' },
  { label: 'Sweep promos', prompt: 'Archive all promotional emails' },
  { label: 'Needs reply', prompt: 'Find emails waiting on my reply today' },
  { label: 'Open tasks', prompt: 'Show my pending tasks and deadlines' },
  { label: 'Check calendar', prompt: 'Show my upcoming Google Calendar events' },
]

export function AgentCopilot({
  mode,
  open = true,
  onClose,
  initialPrompt,
  onConsumeInitialPrompt,
  onMutated,
  toast,
}: AgentCopilotProps) {
  const [sessionId, setSessionId] = useState('default')
  const [sessions, setSessions] = useState<AgentSession[]>([])
  const [messages, setMessages] = useState<AgentChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null)
  const [executedConfirmIds, setExecutedConfirmIds] = useState<Record<string, boolean>>({})
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null)
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({})
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [memories, setMemories] = useState<AgentMemoryItem[]>([])
  const [sessionMemoryState, setSessionMemoryState] = useState<AgentMemoryResponse['session_state'] | null>(null)
  const [newMemoryFact, setNewMemoryFact] = useState('')
  const [savingMemory, setSavingMemory] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  const loadMemories = async (sid = sessionId) => {
    try {
      const memRes = await api.getAgentMemories(sid)
      setMemories(memRes.memories || [])
      setSessionMemoryState(memRes.session_state || null)
    } catch {
      // ignore
    }
  }

  const loadSessionData = async (sid: string) => {
    setLoadingHistory(true)
    try {
      const [histRes, sessRes, statusRes, memRes] = await Promise.all([
        api.getAgentHistory(sid),
        api.getAgentSessions().catch(() => ({ sessions: [] })),
        api.getAgentStatus().catch(() => null),
        api.getAgentMemories(sid).catch(() => null),
      ])
      setMessages(histRes.messages || [])
      setSessions(sessRes.sessions || [])
      if (statusRes) setAgentStatus(statusRes)
      if (memRes) {
        setMemories(memRes.memories || [])
        setSessionMemoryState(memRes.session_state || null)
      }
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false)
    }
  }

  useEffect(() => {
    if (mode === 'drawer' && !open) return
    loadSessionData(sessionId)
  }, [mode, open, sessionId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    if (initialPrompt && (mode === 'page' || open)) {
      const promptToSend = initialPrompt
      onConsumeInitialPrompt?.()
      handleSend(promptToSend)
    }
  }, [initialPrompt, mode, open])

  const handleNewChat = () => {
    const nextId = `session_${Date.now()}`
    setSessionId(nextId)
    setMessages([])
    toast('Started new session')
  }

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim()
    if (!text || loading) return
    if (!customText) setInput('')

    const optimisticUser: AgentChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimisticUser])
    setLoading(true)

    try {
      const reply = await api.agentChat(text, sessionId)
      setMessages((prev) => [...prev, reply])
      api.getAgentSessions().then((r) => setSessions(r.sessions || [])).catch(() => {})
      api.getAgentStatus().then(setAgentStatus).catch(() => {})
      loadMemories(sessionId)
      if (reply.mutated_resources && reply.mutated_resources.length > 0) {
        await onMutated(reply.mutated_resources)
      }
    } catch (err: any) {
      toast(err.message || 'Assistant request failed')
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `Request failed: ${err.message || 'Unable to process request.'}`,
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const handleClear = async () => {
    try {
      await api.clearAgentHistory(sessionId)
      setMessages([])
      api.getAgentSessions().then((r) => setSessions(r.sessions || [])).catch(() => {})
      loadMemories(sessionId)
      toast('Conversation cleared (long-term memory kept)')
    } catch {
      toast('Failed to clear history')
    }
  }

  const handleAddMemory = async () => {
    const fact = newMemoryFact.trim()
    if (fact.length < 4 || savingMemory) return
    setSavingMemory(true)
    try {
      await api.addAgentMemory(fact, 'preference')
      setNewMemoryFact('')
      await loadMemories(sessionId)
      toast('Saved to Milo Memory')
    } catch (err: any) {
      toast(err.message || 'Could not save memory')
    } finally {
      setSavingMemory(false)
    }
  }

  const handleDeleteMemory = async (id: string) => {
    try {
      await api.deleteAgentMemory(id)
      setMemories((prev) => prev.filter((m) => m.id !== id))
      toast('Memory forgotten')
    } catch {
      toast('Failed to forget memory')
    }
  }

  const handleConfirmPending = async (msgId: string, idx: number, action: AgentPendingAction) => {
    const key = `${msgId}_${idx}`
    if (confirmingKey === key) return
    setConfirmingKey(key)
    try {
      const res = await api.confirmAgentAction(action)
      setExecutedConfirmIds((prev) => ({ ...prev, [key]: true }))
      toast(res.result?.message || 'Action executed')
      if (res.mutated_resources?.length) {
        await onMutated(res.mutated_resources)
      }
    } catch (err: any) {
      toast(err.message || 'Failed to execute action')
    } finally {
      setConfirmingKey(null)
    }
  }

  if (mode === 'drawer' && !open) return null

  const containerClass = mode === 'drawer' ? 'copilot-drawer' : 'page-container'

  return (
    <div
      className={containerClass}
      style={
        mode === 'page'
          ? { display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px)', paddingTop: 14, paddingBottom: 14, maxWidth: 1040 }
          : undefined
      }
    >
      <div
        className={mode === 'page' ? 'card' : undefined}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          borderRadius: mode === 'page' ? 18 : undefined,
          boxShadow: mode === 'page' ? '0 22px 54px -32px rgba(10, 28, 20, 0.35)' : undefined,
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: mode === 'page' ? '14px 20px' : '12px 16px',
            borderBottom: '1px solid var(--line)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: 'var(--surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <MiloOrb size={42} state={loading ? 'thinking' : 'idle'} interactive>
              <MiloAvatar size={30} mood={loading ? 'syncing' : 'calm'} interactive={false} />
            </MiloOrb>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15, letterSpacing: '-0.015em' }}>
                  Milo
                </span>
                {agentStatus && (
                  <Badge tone={loading ? 'neutral' : agentStatus.gemini_connected ? 'success' : 'warning'}>
                    {agentStatus.gemini_connected && <span className="live-dot" />}
                    {loading ? 'Thinking' : agentStatus.gemini_connected ? 'Online' : 'Fallback'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                MailMind AI Agent · Remembers your context, preferences &amp; workflow
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {sessions.length > 0 && (
              <Select
                aria-label="Select chat session"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                style={{ width: 144, height: 30, fontSize: 12 }}
              >
                {!sessions.some((s) => s.session_id === sessionId) && (
                  <option value={sessionId}>Current Session</option>
                )}
                {sessions.map((s) => (
                  <option key={s.session_id} value={s.session_id}>
                    {s.title || s.session_id}
                  </option>
                ))}
              </Select>
            )}
            <Button
              size="sm"
              variant={memoryOpen ? 'primary' : 'quiet'}
              onClick={() => {
                const next = !memoryOpen
                setMemoryOpen(next)
                if (next) loadMemories(sessionId)
              }}
              title="View what Milo remembers across chats"
              style={{ height: 30, fontSize: 11.5, gap: 5, padding: '0 9px' }}
            >
              <Brain size={13} />
              Memory{memories.length > 0 ? ` (${memories.length})` : ''}
            </Button>
            <IconButton label="New conversation" onClick={handleNewChat}>
              <UiIcon name="plus-chat" size={15} />
            </IconButton>
            <IconButton label="Clear conversation" onClick={handleClear}>
              <UiIcon name="trash" size={15} />
            </IconButton>
            {mode === 'drawer' && onClose && (
              <IconButton label="Close Assistant" onClick={onClose}>
                <UiIcon name="close" size={15} />
              </IconButton>
            )}
          </div>
        </div>

        {/* Diagnostic Banner */}
        {agentStatus && !agentStatus.gemini_connected && (
          <div
            style={{
              padding: '9px 16px',
              background: 'var(--warning-soft)',
              borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: 'var(--text)',
            }}
          >
            <UiIcon name="alert" size={14} color="var(--warning)" />
            <span>
              <strong>Gemini engine disconnected</strong>
              {agentStatus.last_error ? ` (${agentStatus.last_error})` : ''}. Direct workspace commands still run; verify <code>GEMINI_API_KEY</code> on the server.
            </span>
          </div>
        )}

        {/* Milo Persistent Memory Panel */}
        {memoryOpen && (
          <div
            style={{
              padding: '12px 16px',
              background: 'var(--bg-subtle)',
              borderBottom: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              maxHeight: 290,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                <Brain size={14} color="var(--accent)" />
                Milo Memory · Persistent Across Chats
              </div>
              <button
                type="button"
                onClick={() => setMemoryOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 11.5 }}
              >
                Close
              </button>
            </div>

            {sessionMemoryState && (sessionMemoryState.pending_offer || sessionMemoryState.rolling_summary) && (
              <div
                style={{
                  fontSize: 11.5,
                  padding: '7px 10px',
                  borderRadius: 6,
                  background: 'var(--surface)',
                  border: '1px solid var(--line)',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.45,
                }}
              >
                {sessionMemoryState.pending_offer && (
                  <div>
                    <strong>Active offer:</strong> {sessionMemoryState.pending_offer}
                  </div>
                )}
                {sessionMemoryState.rolling_summary && (
                  <div style={{ marginTop: sessionMemoryState.pending_offer ? 4 : 0 }}>
                    <strong>Session digest:</strong> {sessionMemoryState.rolling_summary}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                placeholder="Teach Milo a lasting preference (e.g. 'Keep drafts under 4 lines')…"
                value={newMemoryFact}
                onChange={(e) => setNewMemoryFact(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddMemory()
                  }
                }}
                style={{
                  flex: 1,
                  height: 32,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: '1px solid var(--line-strong)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: 12,
                }}
              />
              <Button size="sm" variant="primary" disabled={savingMemory || newMemoryFact.trim().length < 4} onClick={handleAddMemory}>
                {savingMemory ? 'Saving…' : 'Remember'}
              </Button>
            </div>

            {memories.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                No saved memories yet. Say &ldquo;remember that…&rdquo; in chat or add a preference above.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {memories.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: 'var(--surface)',
                      border: '1px solid var(--line)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <Badge tone="neutral">{m.category}</Badge>
                      <span style={{ color: 'var(--text)', lineHeight: 1.4 }}>{m.fact}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteMemory(m.id)}
                      title="Forget this memory"
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--text-faint)',
                        fontSize: 11,
                        flexShrink: 0,
                      }}
                    >
                      Forget
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Message List / Welcome Stage */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: mode === 'page' ? '24px 28px' : '18px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            background:
              messages.length === 0
                ? 'radial-gradient(ellipse at 50% 0%, rgba(46, 125, 91, 0.11) 0%, transparent 58%), var(--bg)'
                : 'var(--bg)',
          }}
        >
          {loadingHistory ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 36, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <MiloOrb size={48} state="syncing" interactive={false} />
              <span>Waking up Milo and loading memory…</span>
            </div>
          ) : messages.length === 0 ? (
            <div
              style={{
                margin: mode === 'page' ? 'auto' : '4px 0',
                width: '100%',
                maxWidth: mode === 'page' ? 760 : '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: mode === 'page' ? 22 : 14,
                padding: mode === 'page' ? '12px 4px 18px' : '6px 2px',
              }}
            >
              {/* Centered Living Orb & Milo Portrait */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 14 }}>
                <MiloOrb
                  size={mode === 'page' ? 128 : 92}
                  state={loading ? 'thinking' : 'idle'}
                  onClick={() => handleSend('Give me a quick executive briefing of my inbox, tasks, and calendar')}
                  title="Click Milo to run a quick executive briefing"
                >
                  <MiloAvatar size={mode === 'page' ? 86 : 62} mood="calm" interactive={false} />
                </MiloOrb>
                <div>
                  <h2
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: mode === 'page' ? 23 : 17,
                      fontWeight: 600,
                      letterSpacing: '-0.02em',
                      color: 'var(--text)',
                      marginBottom: 6,
                    }}
                  >
                    Hi, I&apos;m Milo — how can I lighten your inbox?
                  </h2>
                  <p style={{ fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.55, maxWidth: 520, margin: '0 auto' }}>
                    Your MailMind AI agent. Ask naturally in plain English—I remember your preferences across sessions, clean bulk clutter, extract deadlines, draft human replies, and keep your Calendar synced.
                  </p>
                </div>
              </div>

              {/* 4 Easy Categorized Starter Cards */}
              <div
                style={{
                  width: '100%',
                  display: 'grid',
                  gridTemplateColumns: mode === 'page' ? 'repeat(auto-fit, minmax(260px, 1fr))' : '1fr',
                  gap: 10,
                }}
              >
                {WELCOME_CARDS.map((card) => {
                  const Icon = card.icon
                  return (
                    <button
                      key={card.title}
                      type="button"
                      className="card mm-row-hover"
                      onClick={() => handleSend(card.prompt)}
                      style={{
                        padding: mode === 'page' ? '14px 16px' : '11px 13px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        borderRadius: 12,
                        transition: 'transform 0.16s ease, border-color 0.16s ease',
                      }}
                    >
                      <span
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 9,
                          background: 'rgba(46, 125, 91, 0.14)',
                          color: 'var(--accent)',
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={16} />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)', marginBottom: 3 }}>
                          {card.title}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                          {card.desc}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Memory Tip Pill */}
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setInput('Remember that I always prefer brief, direct replies without corporate jargon')
                  }}
                  style={{
                    fontSize: 12,
                    padding: '5px 11px',
                    borderRadius: 999,
                    border: '1px dashed var(--line-strong)',
                    background: 'var(--surface)',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Brain size={12} /> Try teaching Milo: &ldquo;Remember I prefer concise replies&rdquo;
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const toolsCount = msg.tool_calls?.length || 0
              const showTools = Boolean(expandedTools[msg.id])
              return (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    gap: 6,
                  }}
                >
                  {msg.role === 'user' ? (
                    <div
                      style={{
                        maxWidth: '80%',
                        padding: '10px 15px',
                        borderRadius: '16px 16px 4px 16px',
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        background: 'var(--accent)',
                        color: 'var(--accent-ink)',
                        fontWeight: 500,
                        boxShadow: '0 8px 20px -12px rgba(46, 125, 91, 0.55)',
                      }}
                    >
                      {msg.content}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, width: '100%', maxWidth: mode === 'page' ? '92%' : '100%' }}>
                      {mode === 'page' && (
                        <div style={{ marginTop: 2 }}>
                          <MiloAvatar size={28} mood="calm" interactive={false} />
                        </div>
                      )}
                      <div
                        className="card"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '14px 16px',
                          borderRadius: 14,
                          fontSize: 13.5,
                          background: 'var(--surface)',
                        }}
                      >
                        <FormattedResponse text={msg.content} />

                        {(msg.routing || toolsCount > 0 || (msg.memory_meta && (msg.memory_meta.recalled_count > 0 || msg.memory_meta.saved_facts.length > 0))) && (
                          <div
                            style={{
                              marginTop: 10,
                              paddingTop: 8,
                              borderTop: '1px solid var(--line)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-faint)', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span>
                                  {msg.routing
                                    ? `${msg.routing.tier.replace(/_/g, ' ')} · ${msg.routing.latency_ms}ms`
                                    : 'Completed'}
                                </span>
                                {msg.memory_meta && msg.memory_meta.recalled_count > 0 && (
                                  <span>· {msg.memory_meta.recalled_count} memory active</span>
                                )}
                                {msg.memory_meta && msg.memory_meta.saved_facts.length > 0 && (
                                  <Badge tone="success">
                                    Memory updated
                                  </Badge>
                                )}
                              </span>
                              {toolsCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedTools((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 11,
                                    color: 'var(--text-muted)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: 0,
                                  }}
                                >
                                  <UiIcon name="wrench" size={11} />
                                  {toolsCount} {toolsCount === 1 ? 'action' : 'actions'} {showTools ? '▾' : '▸'}
                                </button>
                              )}
                            </div>

                            {showTools && msg.tool_calls && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                {msg.tool_calls.map((tc, idx) => (
                                  <span key={idx} title={JSON.stringify(tc.args || {})}>
                                    <Badge tone={tc.status === 'error' ? 'danger' : 'neutral'}>
                                      {tc.name}
                                    </Badge>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.pending_actions &&
                    msg.pending_actions.map((act, idx) => {
                      const key = `${msg.id}_${idx}`
                      const done = executedConfirmIds[key]
                      const busy = confirmingKey === key
                      const isDelete = act.type === 'bulk_delete'
                      const isForward = act.type === 'forward_email'
                      return (
                        <div
                          key={idx}
                          className="card"
                          style={{
                            padding: 14,
                            width: '100%',
                            maxWidth: mode === 'page' ? '92%' : '100%',
                            borderColor: isDelete ? 'var(--danger)' : 'var(--line-strong)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                            Confirmation required: {act.label}
                          </div>
                          {(act.cc && act.cc.length > 0) && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              CC: {act.cc.join(', ')}
                            </div>
                          )}
                          {(act.bcc && act.bcc.length > 0) && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              BCC: {act.bcc.join(', ')}
                            </div>
                          )}
                          {act.subject && (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              Subject: {act.subject}
                            </div>
                          )}
                          {act.body && (
                            <div
                              style={{
                                fontSize: 12.5,
                                background: 'var(--bg-subtle)',
                                padding: 10,
                                borderRadius: 6,
                                whiteSpace: 'pre-wrap',
                                maxHeight: 150,
                                overflowY: 'auto',
                                border: '1px solid var(--line)',
                              }}
                            >
                              {act.body}
                            </div>
                          )}
                          <div>
                            {done ? (
                              <Badge tone="success">
                                <UiIcon name="check" size={11} /> {isDelete ? 'Moved to Trash' : 'Sent'}
                              </Badge>
                            ) : (
                              <Button
                                size="sm"
                                variant={isDelete ? 'danger' : 'primary'}
                                disabled={busy}
                                onClick={() => handleConfirmPending(msg.id, idx, act)}
                              >
                                <UiIcon name={isDelete ? 'trash' : isForward ? 'forward' : 'send'} size={12} />
                                {busy
                                  ? 'Executing…'
                                  : isDelete
                                    ? 'Confirm Move to Trash'
                                    : isForward
                                      ? 'Confirm & Forward'
                                      : 'Confirm & Send'}
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                </div>
              )
            })
          )}

          {loading && (
            <div
              className="card"
              style={{
                padding: '10px 15px',
                borderRadius: 14,
                alignSelf: 'flex-start',
                fontSize: 13,
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <MiloOrb size={24} state="thinking" interactive={false} />
              <span>Milo is thinking and checking your workspace…</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick Actions Strip + Elevated Composer */}
        <div
          style={{
            padding: mode === 'page' ? '10px 20px 14px' : '10px 12px 12px',
            borderTop: '1px solid var(--line)',
            background: 'var(--surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={loading}
                onClick={() => handleSend(chip.prompt)}
                style={{
                  fontSize: 11.5,
                  fontWeight: 500,
                  padding: '4px 10px',
                  borderRadius: 999,
                  border: '1px solid var(--line)',
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'flex-end',
              background: 'var(--bg)',
              border: '1px solid var(--line-strong)',
              borderRadius: 14,
              padding: '6px 8px 6px 10px',
            }}
          >
            <Textarea
              rows={mode === 'page' ? 2 : 1}
              placeholder="Ask Milo anything — follow up on past messages, mark unread as read, draft replies, or say 'remember…'"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
              style={{ minHeight: 38, maxHeight: 140, border: 'none', background: 'transparent', boxShadow: 'none', padding: '4px 2px' }}
            />
            <Button
              variant="primary"
              disabled={loading || !input.trim()}
              onClick={() => handleSend()}
              style={{ height: 38, padding: '0 14px', borderRadius: 10, flexShrink: 0 }}
              aria-label="Send command"
            >
              <SendHorizontal size={15} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
