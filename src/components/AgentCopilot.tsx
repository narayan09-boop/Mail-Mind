import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Forward,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import { api } from '../services/api'
import type { AgentChatMessage, AgentPendingAction, AgentSession, AgentStatus } from '../types'
import { MailMindMascot } from './BrandSystem'
import { Badge, Button, IconButton, Select, Textarea } from './ui'

interface AgentCopilotProps {
  mode: 'page' | 'drawer'
  open?: boolean
  onClose?: () => void
  initialPrompt?: string
  onConsumeInitialPrompt?: () => void
  onMutated: (resources: string[]) => Promise<void> | void
  toast: (msg: string) => void
}

const SUGGESTED_PROMPTS = [
  'Triage my inbox: summarize urgent emails, find threads needing a reply, and extract tasks',
  'Archive all promotional emails and mark unread newsletters as read',
  'Find emails waiting on my reply today and draft natural human responses',
  'Give me a complete executive briefing of my inbox, pending tasks, and calendar',
  'Analyze my top senders, priority distribution, and VIP contacts',
]

function renderFormattedText(text: string) {
  const lines = text.split('\n')
  return lines.map((line, i) => {
    const trimmed = line.trim()
    if (!trimmed) return <div key={i} style={{ height: 6 }} />
    const parts = line.split(/(\*\*.*?\*\*|`.*?`)/g)
    const rendered = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.88em',
              background: 'var(--bg-subtle)',
              padding: '1px 5px',
              borderRadius: 4,
            }}
          >
            {part.slice(1, -1)}
          </code>
        )
      }
      return <span key={idx}>{part}</span>
    })

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4, margin: '2px 0' }}>
          <span style={{ color: 'var(--accent)', fontWeight: 700 }}>•</span>
          <div style={{ flex: 1 }}>{rendered}</div>
        </div>
      )
    }
    return <div key={i} style={{ margin: '2px 0' }}>{rendered}</div>
  })
}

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
  const bottomRef = useRef<HTMLDivElement>(null)

  const loadSessionData = async (sid: string) => {
    setLoadingHistory(true)
    try {
      const [histRes, sessRes, statusRes] = await Promise.all([
        api.getAgentHistory(sid),
        api.getAgentSessions().catch(() => ({ sessions: [] })),
        api.getAgentStatus().catch(() => null),
      ])
      setMessages(histRes.messages || [])
      setSessions(sessRes.sessions || [])
      if (statusRes) setAgentStatus(statusRes)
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
    toast('Started new AI session')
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
      if (reply.mutated_resources && reply.mutated_resources.length > 0) {
        await onMutated(reply.mutated_resources)
      }
    } catch (err: any) {
      toast(err.message || 'AI Agent request failed')
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `I encountered an error: ${err.message || 'Unable to process request.'}`,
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
      toast('Session cleared')
    } catch {
      toast('Failed to clear history')
    }
  }

  const handleConfirmPending = async (msgId: string, idx: number, action: AgentPendingAction) => {
    const key = `${msgId}_${idx}`
    if (confirmingKey === key) return
    setConfirmingKey(key)
    try {
      const res = await api.confirmAgentAction(action)
      setExecutedConfirmIds((prev) => ({ ...prev, [key]: true }))
      toast(res.result?.message || 'Action confirmed and executed!')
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

  const containerStyle =
    mode === 'drawer'
      ? undefined
      : {
          height: 'calc(100vh - 58px)',
          display: 'flex',
          flexDirection: 'column' as const,
          maxWidth: 1020,
          margin: '0 auto',
          padding: '20px 24px',
          width: '100%',
        }

  return (
    <div className={mode === 'drawer' ? 'copilot-drawer' : ''} style={containerStyle}>
      <div
        className={mode === 'page' ? 'card' : ''}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid var(--line)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: 'var(--surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MailMindMascot size={36} withBackdrop={false} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14.5 }}>
                  MailMind AI Agent
                </span>
                {agentStatus && (
                  <Badge tone={agentStatus.gemini_connected ? 'success' : 'warning'}>
                    {agentStatus.gemini_connected && <span className="live-dot" style={{ width: 6, height: 6 }} />}
                    {agentStatus.gemini_connected
                      ? `Live · ${agentStatus.tools_count} tools`
                      : 'Fallback Mode'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Full workspace operator · Gmail Search, Labels, Replies, Rules, VIPs & Calendar
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {sessions.length > 0 && (
              <Select
                aria-label="Select chat session"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                style={{ width: 150, height: 30, fontSize: 12 }}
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
            <IconButton label="New conversation" onClick={handleNewChat}>
              <MessageSquarePlus size={15} />
            </IconButton>
            <IconButton label="Clear conversation" onClick={handleClear}>
              <Trash2 size={15} />
            </IconButton>
            {mode === 'drawer' && onClose && (
              <IconButton label="Close Copilot" onClick={onClose}>
                <X size={17} />
              </IconButton>
            )}
          </div>
        </div>

        {/* Gemini Diagnostic Warning Banner */}
        {agentStatus && !agentStatus.gemini_connected && (
          <div
            style={{
              padding: '9px 16px',
              background: 'rgba(245, 158, 11, 0.1)',
              borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: 'var(--text)',
            }}
          >
            <AlertTriangle size={14} color="#D97706" style={{ flexShrink: 0 }} />
            <span>
              <strong>Gemini AI engine is disconnected</strong>
              {agentStatus.last_error ? ` (${agentStatus.last_error})` : ''}. Direct inbox commands still work; set a valid <code>GEMINI_API_KEY</code> on the backend for full conversational reasoning.
            </span>
          </div>
        )}

        {/* Message List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            background: 'var(--bg)',
          }}
        >
          {loadingHistory ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 24 }}>
              Loading conversation history…
            </div>
          ) : messages.length === 0 ? (
            <div style={{ padding: '16px 6px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card" style={{ padding: 18, display: 'flex', alignItems: 'center', gap: 14 }}>
                <MailMindMascot size={64} />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14, marginBottom: 6 }}>
                    What can I manage for you today?
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                    I manage your inbox like a personal Chief of Staff: live Gmail search, thread triage, Gmail labels, bulk cleanup, natural reply drafting, forwarding with CC/BCC, task extraction, automation rules, VIP tracking, and Google Calendar scheduling.
                  </p>
                </div>
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Try asking
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="card"
                    onClick={() => handleSend(p)}
                    style={{
                      padding: '10px 14px',
                      textAlign: 'left',
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    maxWidth: '88%',
                    padding: '10px 14px',
                    borderRadius: 12,
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    background: msg.role === 'user' ? 'linear-gradient(135deg, var(--accent) 0%, #4F46E5 100%)' : 'var(--surface)',
                    color: msg.role === 'user' ? '#FFFFFF' : 'var(--text)',
                    border: msg.role === 'user' ? '1px solid rgba(255,255,255,0.14)' : '1px solid var(--line)',
                    boxShadow: 'var(--shadow-xs)',
                  }}
                >
                  {msg.role === 'user' ? msg.content : renderFormattedText(msg.content)}
                </div>

                {((msg.tool_calls && msg.tool_calls.length > 0) || msg.routing) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, maxWidth: '88%', alignItems: 'center' }}>
                    {msg.routing && (
                      <span title={`${msg.routing.reason} (thinking budget: ${msg.routing.thinking_budget}, tools loaded: ${msg.routing.tools_loaded})`}>
                        <Badge tone={msg.routing.tier === 'instant_chat' || msg.routing.tier === 'direct_fast_path' ? 'success' : 'neutral'}>
                          {msg.routing.tier === 'instant_chat'
                            ? 'Instant'
                            : msg.routing.tier === 'direct_fast_path'
                              ? 'Fast Path'
                              : msg.routing.tier === 'scoped_fast_agent'
                                ? `Scoped (${msg.routing.tools_loaded} tools)`
                                : `Deep Agent (${msg.routing.tools_loaded} tools)`}{' '}
                          · {msg.routing.latency_ms}ms
                        </Badge>
                      </span>
                    )}
                    {msg.tool_calls?.map((tc, idx) => (
                      <span key={idx} title={JSON.stringify(tc.args || {})}>
                        <Badge tone={tc.status === 'error' ? 'danger' : 'accent'}>
                          <Wrench size={10} /> {tc.name}
                        </Badge>
                      </span>
                    ))}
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
                          padding: 12,
                          maxWidth: '88%',
                          borderColor: isDelete ? '#DC2626' : 'var(--accent)',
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
                              fontSize: 12,
                              background: 'var(--bg)',
                              padding: 8,
                              borderRadius: 6,
                              whiteSpace: 'pre-wrap',
                              maxHeight: 140,
                              overflowY: 'auto',
                            }}
                          >
                            {act.body}
                          </div>
                        )}
                        <div>
                          {done ? (
                            <Badge tone="success">
                              <CheckCircle2 size={12} /> {isDelete ? 'Moved to Trash' : 'Sent & Executed'}
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant={isDelete ? 'danger' : 'primary'}
                              disabled={busy}
                              onClick={() => handleConfirmPending(msg.id, idx, act)}
                            >
                              {isDelete ? <Trash2 size={12} /> : isForward ? <Forward size={12} /> : <Send size={12} />}
                              {busy
                                ? 'Executing...'
                                : isDelete
                                  ? 'Confirm Move to Trash'
                                  : isForward
                                    ? 'Confirm & Forward'
                                    : 'Confirm & Send Email'}
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>
            ))
          )}

          {loading && (
            <div
              className="card"
              style={{
                padding: '10px 14px',
                alignSelf: 'flex-start',
                fontSize: 13,
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Sparkles size={14} className="sync-spinning" color="var(--accent)" />
              Executing tools and analyzing workspace…
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Box */}
        <div
          style={{
            padding: 14,
            borderTop: '1px solid var(--line)',
            background: 'var(--surface)',
            display: 'flex',
            gap: 10,
            alignItems: 'flex-end',
          }}
        >
          <Textarea
            rows={2}
            placeholder="Ask MailMind AI to analyze emails, create rules, edit tasks, archive threads, schedule meetings…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            style={{ minHeight: 44, maxHeight: 140 }}
          />
          <Button
            variant="primary"
            disabled={loading || !input.trim()}
            onClick={() => handleSend()}
            style={{ height: 44, padding: '0 16px' }}
          >
            <Send size={15} />
          </Button>
        </div>
      </div>
    </div>
  )
}
