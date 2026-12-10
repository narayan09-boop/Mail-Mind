import { useEffect, useRef, useState } from 'react'
import { Brain } from 'lucide-react'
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

const SUGGESTED_PROMPTS = [
  'Triage my inbox: summarize urgent emails, find threads needing a reply, and extract tasks',
  'Archive all promotional emails and mark unread newsletters as read',
  'Find emails waiting on my reply today and draft natural human responses',
  'Give me a complete executive briefing of my inbox, pending tasks, and calendar',
  'Analyze my top senders, priority distribution, and VIP contacts',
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
          ? { display: 'flex', flexDirection: 'column', height: 'calc(100vh - 54px)', paddingTop: 20, paddingBottom: 20, maxWidth: 960 }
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
            <MiloAvatar size={36} mood={loading ? 'syncing' : 'calm'} interactive={false} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 14 }}>
                  Milo
                </span>
                {agentStatus && (
                  <Badge tone={agentStatus.gemini_connected ? 'success' : 'warning'}>
                    {agentStatus.gemini_connected && <span className="live-dot" />}
                    {agentStatus.gemini_connected ? 'Online' : 'Fallback'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Your Mail Manager · Gmail, Drafts, Tasks & Calendar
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

        {/* Message List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            background: 'var(--bg)',
          }}
        >
          {loadingHistory ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 24 }}>
              Loading history…
            </div>
          ) : messages.length === 0 ? (
            <div style={{ padding: '10px 2px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
                <MiloAvatar size={48} mood="calm" />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14.5, marginBottom: 4 }}>
                    Hey! I&apos;m Milo, your mail manager
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    Fed up with managing your mail? Leave it to me — ask to clean promos, spot urgent replies, extract tasks, or check your schedule.
                  </p>
                </div>
              </div>
              <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Suggestions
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
                        maxWidth: '82%',
                        padding: '9px 14px',
                        borderRadius: 8,
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        background: 'var(--accent)',
                        color: 'var(--accent-ink)',
                        fontWeight: 500,
                      }}
                    >
                      {msg.content}
                    </div>
                  ) : (
                    <div
                      className="card"
                      style={{
                        width: '100%',
                        maxWidth: mode === 'page' ? '92%' : '100%',
                        padding: '14px 16px',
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
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-faint)' }}>
                              {msg.routing
                                ? `${msg.routing.tier.replace(/_/g, ' ')} · ${msg.routing.latency_ms}ms`
                                : 'Completed'}
                              {msg.memory_meta && msg.memory_meta.recalled_count > 0
                                ? ` · ${msg.memory_meta.recalled_count} mem`
                                : ''}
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
              Milo is on it…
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
            placeholder="Ask Milo anything about your mail, tasks, or calendar…"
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
