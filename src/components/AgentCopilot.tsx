import { useEffect, useRef, useState, type ReactNode } from 'react'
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

function renderInline(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[(CRITICAL|HIGH|MEDIUM|LOW|VIP)\])/g
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b_${match.index}`} style={{ fontWeight: 600, color: 'var(--text)' }}>
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c_${match.index}`}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.86em',
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--line)',
            color: 'var(--text)',
          }}
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (match[2]) {
      const level = match[2].toLowerCase()
      const tone =
        level === 'critical'
          ? 'danger'
          : level === 'high' || level === 'vip'
            ? 'warning'
            : level === 'medium'
              ? 'accent'
              : 'neutral'
      nodes.push(
        <Badge key={`p_${match.index}`} tone={tone} className="mr-1">
          {match[2]}
        </Badge>,
      )
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function isTableSeparator(line: string): boolean {
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line.trim())
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

function FormattedResponse({ text }: { text: string }) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr_${i}`} style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '10px 0' }} />)
      i++
      continue
    }

    // Markdown table block
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div
          key={`tbl_${i}`}
          style={{
            overflowX: 'auto',
            borderRadius: 6,
            border: '1px solid var(--line)',
            margin: '8px 0 10px',
            background: 'var(--bg-subtle)',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    style={{
                      padding: '7px 10px',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      fontSize: 11.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} style={{ borderBottom: ri === rows.length - 1 ? 'none' : '1px solid var(--line)' }}>
                  {headers.map((_, ci) => (
                    <td key={ci} style={{ padding: '7px 10px', color: 'var(--text-secondary)', verticalAlign: 'top' }}>
                      {renderInline(row[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = headingMatch[2]
      blocks.push(
        <div
          key={`h_${i}`}
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: level <= 2 ? 14.5 : 13,
            fontWeight: 600,
            color: 'var(--text)',
            marginTop: blocks.length === 0 ? 0 : 12,
            marginBottom: 6,
            paddingBottom: level <= 2 ? 4 : 0,
            borderBottom: level <= 2 ? '1px solid var(--line)' : 'none',
            letterSpacing: '-0.01em',
          }}
        >
          {renderInline(content)}
        </div>,
      )
      i++
      continue
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2))
        i++
      }
      blocks.push(
        <div
          key={`q_${i}`}
          style={{
            borderLeft: '2px solid var(--line-strong)',
            paddingLeft: 10,
            margin: '6px 0',
            color: 'var(--text-muted)',
            fontSize: 12.5,
          }}
        >
          {quoteLines.map((ql, qi) => (
            <div key={qi}>{renderInline(ql)}</div>
          ))}
        </div>,
      )
      continue
    }

    // Bullet list group
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
        i++
      }
      blocks.push(
        <ul
          key={`ul_${i}`}
          style={{
            margin: '4px 0 8px',
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, lineHeight: 1.55 }}>
              <span style={{ color: 'var(--text-faint)', marginTop: 1, flexShrink: 0 }}>•</span>
              <span style={{ flex: 1, color: 'var(--text-secondary)' }}>{renderInline(item)}</span>
            </li>
          ))}
        </ul>,
      )
      continue
    }

    // Numbered list group
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = []
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(\d+)\.\s+(.+)$/)
        if (!m) break
        items.push({ num: m[1], text: m[2] })
        i++
      }
      blocks.push(
        <ol
          key={`ol_${i}`}
          style={{
            margin: '4px 0 8px',
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, lineHeight: 1.55 }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  minWidth: 18,
                  paddingTop: 2,
                }}
              >
                {item.num}.
              </span>
              <span style={{ flex: 1, color: 'var(--text-secondary)' }}>{renderInline(item.text)}</span>
            </li>
          ))}
        </ol>,
      )
      continue
    }

    // Paragraph
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+\.\s+|>\s+|---|\*\*\*)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    blocks.push(
      <p key={`p_${i}`} style={{ margin: '0 0 8px', lineHeight: 1.58, color: 'var(--text-secondary)' }}>
        {renderInline(paraLines.join(' '))}
      </p>,
    )
  }

  return <div style={{ display: 'flex', flexDirection: 'column' }}>{blocks}</div>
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
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({})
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
                    {agentStatus.gemini_connected ? 'Online' : 'Fallback'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Gmail, Drafts, Tasks, Rules & Calendar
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
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                  Workspace Assistant
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Ask to search Gmail, triage priority mail, draft or forward replies, manage tasks, or check your schedule.
                </p>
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

                      {(msg.routing || toolsCount > 0) && (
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
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-faint)' }}>
                              {msg.routing
                                ? `${msg.routing.tier.replace(/_/g, ' ')} · ${msg.routing.latency_ms}ms`
                                : 'Completed'}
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
              Thinking…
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
            placeholder="Message Assistant…"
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
