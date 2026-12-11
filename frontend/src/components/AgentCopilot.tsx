import { useCallback, useEffect, useRef, useState } from 'react'
import { Brain, Calendar, CheckSquare, MailCheck, Sparkles } from 'lucide-react'
import { MiloOrb } from '@/components/ui/milo-orb'
import PromptComposer, { type ComposerPlatform, type ComposerSubmit } from '@/components/ui/prompt-composer'
import { api } from '../services/api'
import { playSound } from '../utils/sounds'
import type { AgentChatMessage, AgentMemoryItem, AgentMemoryResponse, AgentPendingAction, AgentSession, AgentStatus } from '../types'
import { FormattedMarkdown as FormattedResponse } from './FormattedMarkdown'
import { MiloAvatar } from './MiloMascot'
import { Badge, Button, IconButton, Select, UiIcon } from './ui'

interface AgentCopilotProps {
  mode: 'page' | 'drawer'
  open?: boolean
  onClose?: () => void
  initialPrompt?: string
  onConsumeInitialPrompt?: () => void
  onMutated: (resources: string[]) => Promise<void> | void
  toast: (msg: string) => void
}

const MILO_COMPOSER_PROMPTS = [
  'Mark all my unread emails as read and highlight urgent threads...',
  'Archive promotional clutter and extract action items from this week...',
  'Draft a natural, concise reply to the most important email waiting on me...',
  'Remember that I always prefer brief replies under 4 sentences...',
]

const MILO_FOCUS_MODES: ComposerPlatform[] = [
  { label: 'Everything', icon: 'spark' },
  { label: 'Inbox & Mail', icon: 'chat' },
  { label: 'Tasks & Due', icon: 'bars' },
  { label: 'Calendar', icon: 'eye' },
]

const MILO_MODELS = ['Quick', 'Balanced', 'Deep']
const MILO_MODEL_NOTES = ['Fastest answers', 'Smart context', 'Full reasoning']

const QUICK_STARTERS = [
  {
    icon: Sparkles,
    label: 'Triage urgent mail',
    prompt: 'Triage my inbox: summarize urgent emails, find threads needing a reply, and extract tasks',
  },
  {
    icon: MailCheck,
    label: 'Mark all read',
    prompt: 'Mark all the mails as read',
  },
  {
    icon: CheckSquare,
    label: 'Draft replies',
    prompt: 'Find emails waiting on my reply today and draft natural human responses',
  },
  {
    icon: Calendar,
    label: 'Check calendar',
    prompt: 'Show my upcoming Google Calendar schedule and align it with email deadlines',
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
  const [prefillPrompt, setPrefillPrompt] = useState<string | undefined>(undefined)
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

  const handleSend = useCallback(
    async (rawText: string, meta?: { platform?: string; model?: string }) => {
      const displayText = rawText.trim()
      if (!displayText || loading) return

      // Attach optional scope/reasoning hint subtly only when non-default and long/complex, leaving short commands untouched
      let payloadText = displayText
      const isShortCmd = displayText.split(/\s+/).length <= 3
      if (!isShortCmd && meta) {
        const hints: string[] = []
        if (meta.platform && meta.platform !== 'Everything') hints.push(`Focus: ${meta.platform}`)
        if (meta.model === 'Deep') hints.push('Use thorough step-by-step reasoning')
        if (hints.length) payloadText = `${displayText}\n[${hints.join(' · ')}]`
      }

      const optimisticUser: AgentChatMessage = {
        id: `local_${Date.now()}`,
        role: 'user',
        content: displayText,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, optimisticUser])
      setLoading(true)
      playSound('send')

      try {
        const reply = await api.agentChat(payloadText, sessionId)
        setMessages((prev) => [...prev, reply])
        if (reply.pending_actions && reply.pending_actions.length > 0) {
          playSound('confirmPrompt')
        } else if (reply.memory_meta?.saved_facts && reply.memory_meta.saved_facts.length > 0) {
          playSound('memorySave')
        } else {
          playSound('receive')
        }
        api.getAgentSessions().then((r) => setSessions(r.sessions || [])).catch(() => {})
        api.getAgentStatus().then(setAgentStatus).catch(() => {})
        loadMemories(sessionId)
        if (reply.mutated_resources && reply.mutated_resources.length > 0) {
          await onMutated(reply.mutated_resources)
        }
      } catch (err: any) {
        playSound('error')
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
    },
    [loading, onMutated, sessionId, toast],
  )

  useEffect(() => {
    if (initialPrompt && (mode === 'page' || open)) {
      const promptToSend = initialPrompt
      onConsumeInitialPrompt?.()
      handleSend(promptToSend)
    }
  }, [initialPrompt, mode, open])

  const handleComposerSubmit = (sub: ComposerSubmit) => {
    handleSend(sub.prompt, { platform: sub.platform, model: sub.model })
  }

  const handleNewChat = () => {
    playSound('click')
    const nextId = `session_${Date.now()}`
    setSessionId(nextId)
    setMessages([])
    toast('Started new Milo conversation')
  }

  const handleClear = async () => {
    try {
      await api.clearAgentHistory(sessionId)
      setMessages([])
      api.getAgentSessions().then((r) => setSessions(r.sessions || [])).catch(() => {})
      loadMemories(sessionId)
      playSound('delete')
      toast('Conversation cleared (long-term memory kept)')
    } catch {
      playSound('error')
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
      playSound('memorySave')
      toast('Saved to Milo Memory')
    } catch (err: any) {
      playSound('error')
      toast(err.message || 'Could not save memory')
    } finally {
      setSavingMemory(false)
    }
  }

  const handleDeleteMemory = async (id: string) => {
    try {
      await api.deleteAgentMemory(id)
      setMemories((prev) => prev.filter((m) => m.id !== id))
      playSound('memoryForget')
      toast('Memory forgotten')
    } catch {
      playSound('error')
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
      playSound(action.type === 'bulk_delete' ? 'delete' : 'send')
      toast(res.result?.message || 'Action executed')
      if (res.mutated_resources?.length) {
        await onMutated(res.mutated_resources)
      }
    } catch (err: any) {
      playSound('error')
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
          ? { display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px)', paddingTop: 12, paddingBottom: 14, maxWidth: 1080 }
          : undefined
      }
    >
      {/* Liquid-Glass Studio Frame */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          borderRadius: mode === 'page' ? 22 : undefined,
          border: mode === 'page' ? '1px solid rgba(255,255,255,0.09)' : undefined,
          background:
            'radial-gradient(46% 36% at 22% 24%, rgba(46, 125, 91, 0.22), transparent 72%), radial-gradient(40% 34% at 82% 74%, rgba(95, 178, 242, 0.14), transparent 72%), #090b0f',
          color: '#f3f4f6',
          boxShadow: mode === 'page' ? '0 30px 80px -28px rgba(0, 0, 0, 0.72)' : undefined,
        }}
      >
        {/* Top Frosted Header */}
        <div
          style={{
            padding: mode === 'page' ? '13px 20px' : '12px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            background: 'rgba(14, 17, 22, 0.74)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <MiloOrb size={40} state={loading ? 'thinking' : 'idle'} interactive>
              <MiloAvatar size={28} mood={loading ? 'syncing' : 'calm'} interactive={false} />
            </MiloOrb>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15, letterSpacing: '-0.015em', color: '#ffffff' }}>
                  Milo
                </span>
                {agentStatus && (
                  <Badge tone={loading ? 'neutral' : agentStatus.gemini_connected ? 'success' : 'warning'}>
                    {agentStatus.gemini_connected && <span className="live-dot" />}
                    {loading ? 'Thinking' : agentStatus.gemini_connected ? 'Online' : 'Fallback'}
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'rgba(229, 231, 235, 0.6)' }}>
                MailMind AI Agent · Persistent Memory &amp; Live Tools
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {sessions.length > 0 && (
              <Select
                aria-label="Select chat session"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                style={{
                  width: 148,
                  height: 30,
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.06)',
                  borderColor: 'rgba(255,255,255,0.12)',
                  color: '#e5e7eb',
                }}
              >
                {!sessions.some((s) => s.session_id === sessionId) && (
                  <option value={sessionId} style={{ background: '#12151c', color: '#f3f4f6' }}>Current Session</option>
                )}
                {sessions.map((s) => (
                  <option key={s.session_id} value={s.session_id} style={{ background: '#12151c', color: '#f3f4f6' }}>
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
              style={{
                height: 30,
                fontSize: 11.5,
                gap: 5,
                padding: '0 10px',
                color: memoryOpen ? '#ffffff' : '#d1d5db',
                background: memoryOpen ? '#2e7d5b' : 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <Brain size={13} />
              Memory{memories.length > 0 ? ` (${memories.length})` : ''}
            </Button>
            <IconButton label="New conversation" onClick={handleNewChat} style={{ color: '#d1d5db' }}>
              <UiIcon name="plus-chat" size={15} />
            </IconButton>
            <IconButton label="Clear conversation" onClick={handleClear} style={{ color: '#d1d5db' }}>
              <UiIcon name="trash" size={15} />
            </IconButton>
            {mode === 'drawer' && onClose && (
              <IconButton label="Close Assistant" onClick={onClose} style={{ color: '#d1d5db' }}>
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
              background: 'rgba(245, 158, 11, 0.14)',
              borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: '#fde68a',
            }}
          >
            <UiIcon name="alert" size={14} color="#fbbf24" />
            <span>
              <strong>Gemini engine disconnected</strong>
              {agentStatus.last_error ? ` (${agentStatus.last_error})` : ''}. Direct workspace commands still run; verify <code>GEMINI_API_KEY</code> on the server.
            </span>
          </div>
        )}

        {/* Milo Persistent Memory Drawer */}
        {memoryOpen && (
          <div
            style={{
              padding: '14px 18px',
              background: 'rgba(17, 20, 27, 0.88)',
              backdropFilter: 'blur(16px)',
              borderBottom: '1px solid rgba(255,255,255,0.09)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              maxHeight: 300,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: '#ffffff' }}>
                <Brain size={14} color="#7be3b3" />
                Milo Memory · Persistent Across Chats
              </div>
              <button
                type="button"
                onClick={() => setMemoryOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', fontSize: 11.5 }}
              >
                Close
              </button>
            </div>

            {sessionMemoryState && (sessionMemoryState.pending_offer || sessionMemoryState.rolling_summary) && (
              <div
                style={{
                  fontSize: 12,
                  padding: '8px 11px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#d1d5db',
                  lineHeight: 1.5,
                }}
              >
                {sessionMemoryState.pending_offer && (
                  <div>
                    <strong style={{ color: '#7be3b3' }}>Active offer:</strong> {sessionMemoryState.pending_offer}
                  </div>
                )}
                {sessionMemoryState.rolling_summary && (
                  <div style={{ marginTop: sessionMemoryState.pending_offer ? 4 : 0 }}>
                    <strong style={{ color: '#93c5fd' }}>Session digest:</strong> {sessionMemoryState.rolling_summary}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 7 }}>
              <input
                type="text"
                placeholder="Teach Milo a lasting preference (e.g. 'Keep replies under 4 lines')…"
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
                  height: 34,
                  padding: '0 12px',
                  borderRadius: 9,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.05)',
                  color: '#f3f4f6',
                  fontSize: 12.5,
                }}
              />
              <Button size="sm" variant="primary" disabled={savingMemory || newMemoryFact.trim().length < 4} onClick={handleAddMemory}>
                {savingMemory ? 'Saving…' : 'Remember'}
              </Button>
            </div>

            {memories.length === 0 ? (
              <div style={{ fontSize: 12, color: '#9ca3af' }}>
                No saved memories yet. Say &ldquo;remember that…&rdquo; in chat or add an instruction above.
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
                      padding: '7px 11px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.045)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <Badge tone="neutral">{m.category}</Badge>
                      <span style={{ color: '#f3f4f6', lineHeight: 1.4 }}>{m.fact}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteMemory(m.id)}
                      title="Forget this memory"
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#9ca3af',
                        fontSize: 11.5,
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

        {/* Main Stage */}
        {loadingHistory ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, color: '#9ca3af', fontSize: 13 }}>
            <MiloOrb size={56} state="syncing" interactive={false} />
            <span>Waking up Milo and loading memory…</span>
          </div>
        ) : messages.length === 0 ? (
          /* Hero Empty State with Living Orb + Centered Liquid-Glass Prompt Composer */
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: mode === 'page' ? '24px 24px 28px' : '18px 14px',
              gap: mode === 'page' ? 22 : 16,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
              <MiloOrb
                size={mode === 'page' ? 112 : 84}
                state={loading ? 'thinking' : 'idle'}
                onClick={() => {
                  playSound('miloWake')
                  handleSend('Give me a quick executive briefing of my inbox, tasks, and calendar')
                }}
                title="Click Milo to run a quick executive briefing"
              >
                <MiloAvatar size={mode === 'page' ? 74 : 56} mood="calm" interactive={false} />
              </MiloOrb>
              <div>
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: mode === 'page' ? 'clamp(22px, 2.4vw, 28px)' : 18,
                    fontWeight: 600,
                    letterSpacing: '-0.025em',
                    color: '#ffffff',
                    marginBottom: 5,
                  }}
                >
                  What can Milo handle for you?
                </h2>
                <p style={{ fontSize: 13.5, color: 'rgba(229, 231, 235, 0.68)', lineHeight: 1.5, maxWidth: 520, margin: '0 auto' }}>
                  Your MailMind AI agent—remembers your preferences across chats, clears clutter, extracts tasks, and syncs Calendar.
                </p>
              </div>
            </div>

            <div style={{ width: '100%', maxWidth: 740 }}>
              <PromptComposer
                prompts={MILO_COMPOSER_PROMPTS}
                placeholder="Ask Milo anything about your mail, tasks, or calendar..."
                platforms={MILO_FOCUS_MODES}
                models={MILO_MODELS}
                modelNotes={MILO_MODEL_NOTES}
                simulate={false}
                showAttach={false}
                accent="emerald"
                disabled={loading}
                prefill={prefillPrompt}
                onPrefillConsumed={() => setPrefillPrompt(undefined)}
                ariaLabel="Ask Milo"
                submitLabel="Send to Milo"
                hint={mode === 'page'}
                hintContent={
                  <>
                    <kbd>Enter</kbd> to ask Milo <span aria-hidden="true">/</span> <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line
                  </>
                }
                onSubmit={handleComposerSubmit}
              />
            </div>

            {/* 4 Easy One-Tap Starter Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 740 }}>
              {QUICK_STARTERS.map((s) => {
                const Icon = s.icon
                return (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => handleSend(s.prompt)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '7px 13px',
                      borderRadius: 999,
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'rgba(255,255,255,0.05)',
                      backdropFilter: 'blur(10px)',
                      color: '#e5e7eb',
                      fontSize: 12.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                      transition: 'background 0.18s ease, border-color 0.18s ease',
                    }}
                  >
                    <Icon size={13} color="#7be3b3" />
                    <span>{s.label}</span>
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => setPrefillPrompt('Remember that ')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 13px',
                  borderRadius: 999,
                  border: '1px dashed rgba(123, 227, 179, 0.35)',
                  background: 'rgba(46, 125, 91, 0.12)',
                  color: '#a7f3d0',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                <Brain size={13} />
                Teach Milo
              </button>
            </div>
          </div>
        ) : (
          /* Active Conversation Thread + Pinned Liquid-Glass PromptComposer */
          <>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: mode === 'page' ? '22px 26px' : '16px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
              }}
            >
              {messages.map((msg) => {
                const toolsCount = msg.tool_calls?.length || 0
                const showTools = Boolean(expandedTools[msg.id])
                return (
                  <div
                    key={msg.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                      gap: 7,
                    }}
                  >
                    {msg.role === 'user' ? (
                      <div
                        style={{
                          maxWidth: '78%',
                          padding: '10px 16px',
                          borderRadius: '18px 18px 4px 18px',
                          fontSize: 13.5,
                          lineHeight: 1.5,
                          background: 'linear-gradient(145deg, #2e7d5b, #236348)',
                          color: '#ffffff',
                          fontWeight: 500,
                          boxShadow: '0 10px 26px -12px rgba(46, 125, 91, 0.65)',
                        }}
                      >
                        {msg.content}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11, width: '100%', maxWidth: mode === 'page' ? '92%' : '100%' }}>
                        {mode === 'page' && (
                          <div style={{ marginTop: 2 }}>
                            <MiloAvatar size={30} mood="calm" interactive={false} />
                          </div>
                        )}
                        <div
                          style={{
                            flex: 1,
                            minWidth: 0,
                            padding: '15px 17px',
                            borderRadius: 16,
                            fontSize: 13.5,
                            color: '#f3f4f6',
                            background: 'rgba(24, 27, 34, 0.78)',
                            border: '1px solid rgba(255, 255, 255, 0.09)',
                            backdropFilter: 'blur(14px)',
                          }}
                        >
                          <FormattedResponse text={msg.content} />

                          {(msg.routing || toolsCount > 0 || (msg.memory_meta && (msg.memory_meta.recalled_count > 0 || msg.memory_meta.saved_facts.length > 0))) && (
                            <div
                              style={{
                                marginTop: 10,
                                paddingTop: 8,
                                borderTop: '1px solid rgba(255,255,255,0.08)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#9ca3af', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span>
                                    {msg.routing
                                      ? `${msg.routing.tier.replace(/_/g, ' ')} · ${msg.routing.latency_ms}ms`
                                      : 'Completed'}
                                  </span>
                                  {msg.memory_meta && msg.memory_meta.recalled_count > 0 && (
                                    <span>· {msg.memory_meta.recalled_count} memory active</span>
                                  )}
                                  {msg.memory_meta && msg.memory_meta.saved_facts.length > 0 && (
                                    <Badge tone="success">Memory updated</Badge>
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
                                      color: '#cbd5e1',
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
                            style={{
                              padding: 14,
                              width: '100%',
                              maxWidth: mode === 'page' ? '88%' : '100%',
                              marginLeft: mode === 'page' ? 41 : 0,
                              borderRadius: 14,
                              background: 'rgba(24, 27, 34, 0.9)',
                              border: `1px solid ${isDelete ? 'rgba(239, 68, 68, 0.5)' : 'rgba(255, 255, 255, 0.14)'}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                            }}
                          >
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#ffffff' }}>
                              Confirmation required: {act.label}
                            </div>
                            {act.cc && act.cc.length > 0 && (
                              <div style={{ fontSize: 11.5, color: '#9ca3af' }}>CC: {act.cc.join(', ')}</div>
                            )}
                            {act.bcc && act.bcc.length > 0 && (
                              <div style={{ fontSize: 11.5, color: '#9ca3af' }}>BCC: {act.bcc.join(', ')}</div>
                            )}
                            {act.subject && (
                              <div style={{ fontSize: 12, color: '#cbd5e1' }}>Subject: {act.subject}</div>
                            )}
                            {act.body && (
                              <div
                                style={{
                                  fontSize: 12.5,
                                  background: 'rgba(0,0,0,0.28)',
                                  color: '#e5e7eb',
                                  padding: 10,
                                  borderRadius: 8,
                                  whiteSpace: 'pre-wrap',
                                  maxHeight: 150,
                                  overflowY: 'auto',
                                  border: '1px solid rgba(255,255,255,0.08)',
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
              })}

              {loading && (
                <div
                  style={{
                    padding: '10px 15px',
                    borderRadius: 14,
                    alignSelf: 'flex-start',
                    fontSize: 13,
                    color: '#d1d5db',
                    background: 'rgba(24, 27, 34, 0.78)',
                    border: '1px solid rgba(255,255,255,0.08)',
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

            {/* Pinned Liquid-Glass Composer Bar + Quick Chips */}
            <div
              style={{
                padding: mode === 'page' ? '10px 20px 14px' : '8px 12px 12px',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(11, 13, 18, 0.76)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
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
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'rgba(255,255,255,0.05)',
                      color: '#d1d5db',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <PromptComposer
                prompts={MILO_COMPOSER_PROMPTS}
                placeholder="Ask Milo anything — follow up, say 'yes' to confirm, or teach a preference..."
                platforms={MILO_FOCUS_MODES}
                models={MILO_MODELS}
                modelNotes={MILO_MODEL_NOTES}
                simulate={false}
                showAttach={false}
                accent="emerald"
                disabled={loading}
                prefill={prefillPrompt}
                onPrefillConsumed={() => setPrefillPrompt(undefined)}
                ariaLabel="Message Milo"
                submitLabel="Send to Milo"
                hint={false}
                onSubmit={handleComposerSubmit}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
