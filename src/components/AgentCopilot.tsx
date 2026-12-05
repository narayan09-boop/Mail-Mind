import { useEffect, useRef, useState } from 'react'
import { api } from '../services/api'
import type { AgentChatMessage, AgentPendingAction, AgentSession, AgentStatus } from '../types'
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
              fontSize: '0.9em',
              padding: '1px 5px',
              borderRadius: 4,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--line)',
            }}
          >
            {part.slice(1, -1)}
          </code>
        )
      }
      return part
    })

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={i} style={{ paddingLeft: 14, position: 'relative', marginBottom: 3 }}>
          <span style={{ position: 'absolute', left: 3, color: 'var(--text-muted)' }}>•</span>
          {rendered}
        </div>
      )
    }
    return (
      <div key={i} style={{ marginBottom: 3 }}>
        {rendered}
      </div>
    )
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
      toast('Conversation cleared')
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
          ? { display: 'flex', flexDirection: 'column', height: 'calc(100vh - 54px)', paddingTop: 20, paddingBottom: 20 }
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
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 6,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--line)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <UiIcon name="agent" size={15} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 14 }}>
                  Assistant
                </span>
                {agentStatus && (
                  <Badge tone={agentStatus.gemini_connected ? 'success' : 'warning'}>
                    {agentStatus.gemini_connected && <span className="live-dot" />}
                    {agentStatus.gemini_connected
                      ? `Connected · ${agentStatus.tools_count} tools`
                      : 'Fallback Mode'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Gmail Search, Labels, Replies, Rules, VIPs & Calendar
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
              Loading history…
            </div>
          ) : messages.length === 0 ? (
            <div style={{ padding: '12px 4px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                  Full-access workspace assistant
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Search Gmail, triage threads, apply labels, draft and forward replies, extract tasks, manage automation rules, and schedule calendar events.
                </p>
              </div>
              <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Suggested Commands
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="card mm-row-hover"
                    onClick={() => handleSend(p)}
                    style={{
                      padding: '10px 12px',
                      textAlign: 'left',
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <span>{p}</span>
                    <UiIcon name="chevron-right" size={13} color="var(--text-faint)" />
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
                    borderRadius: 8,
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    background: msg.role === 'user' ? 'var(--accent)' : 'var(--surface)',
                    color: msg.role === 'user' ? 'var(--accent-ink)' : 'var(--text)',
                    border: '1px solid var(--line)',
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
                        <Badge tone={tc.status === 'error' ? 'danger' : 'neutral'}>
                          <UiIcon name="wrench" size={10} /> {tc.name}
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
                              fontSize: 12,
                              background: 'var(--bg-subtle)',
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
            ))
          )}

          {loading && (
            <div
              className="card"
              style={{
                padding: '9px 14px',
                alignSelf: 'flex-start',
                fontSize: 13,
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <UiIcon name="sync" size={13} className="sync-spinning" />
              Processing request…
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Box */}
        <div
          style={{
            padding: 12,
            borderTop: '1px solid var(--line)',
            background: 'var(--surface)',
            display: 'flex',
            gap: 8,
            alignItems: 'flex-end',
          }}
        >
          <Textarea
            rows={2}
            placeholder="Type a command for MailMind Assistant…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            style={{ minHeight: 42, maxHeight: 140 }}
          />
          <Button
            variant="primary"
            disabled={loading || !input.trim()}
            onClick={() => handleSend()}
            style={{ height: 42, padding: '0 14px' }}
            aria-label="Send command"
          >
            <UiIcon name="send" size={14} />
          </Button>
        </div>
      </div>
    </div>
  )
}
