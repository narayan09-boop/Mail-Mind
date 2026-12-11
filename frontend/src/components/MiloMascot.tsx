import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BellRing, Check, MessageCircle, RefreshCw, Sparkles, X } from 'lucide-react'
import miloAvatarImg from '../assets/milo-avatar.png'
import { playSound } from '../utils/sounds'
import type { Draft, Mail as MailType, Task } from '../types'

// Signature avatar for Milo across Landing Page, Copilot, and Workspace
export const MILO_AVATAR_URL = miloAvatarImg

export type MiloMood = 'calm' | 'alert' | 'syncing' | 'busy'

export function MiloAvatar({
  size = 44,
  mood = 'calm',
  alertCount = 0,
  interactive = true,
}: {
  size?: number
  mood?: MiloMood
  alertCount?: number
  interactive?: boolean
}) {
  const isAlert = mood === 'alert' || alertCount > 0
  const isSyncing = mood === 'syncing'
  const ringColor = isAlert ? '#df7659' : isSyncing ? '#2a6f9a' : '#2e7d5b'

  return (
    <motion.div
      animate={
        isAlert
          ? { y: [0, -3, 0], rotate: [-2.5, 2.5, -2.5] }
          : { y: [0, -2.5, 0], rotate: [-1.2, 1.2, -1.2] }
      }
      transition={{
        duration: isAlert ? 2.1 : 3.2,
        repeat: Infinity,
        ease: 'easeInOut',
      }}
      whileHover={interactive ? { scale: 1.08, y: -3 } : undefined}
      whileTap={interactive ? { scale: 0.96 } : undefined}
      style={{
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      {/* Animated pulse halo when alerting or syncing */}
      {(isAlert || isSyncing) && (
        <motion.span
          aria-hidden="true"
          animate={{ scale: [1, 1.28, 1], opacity: [0.55, 0, 0.55] }}
          transition={{ duration: isSyncing ? 1.4 : 1.9, repeat: Infinity, ease: 'easeOut' }}
          style={{
            position: 'absolute',
            inset: -3,
            borderRadius: '50%',
            border: `2px solid ${ringColor}`,
            pointerEvents: 'none',
          }}
        />
      )}

      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '50%',
          background: '#16171d',
          border: `2px solid ${ringColor}`,
          overflow: 'hidden',
          boxShadow: '0 8px 20px -10px rgba(20,32,42,0.35)',
        }}
      >
        <img
          src={MILO_AVATAR_URL}
          alt="Milo, your MailMind assistant"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 50%',
            display: 'block',
          }}
        />
      </div>

      {alertCount > 0 ? (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: [1, 1.16, 1] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            minWidth: Math.max(17, Math.round(size * 0.38)),
            height: Math.max(17, Math.round(size * 0.38)),
            padding: '0 4px',
            borderRadius: 999,
            background: '#df7659',
            color: '#ffffff',
            fontSize: 10.5,
            fontWeight: 700,
            display: 'grid',
            placeItems: 'center',
            border: '2px solid #ffffff',
            boxShadow: '0 4px 10px -2px rgba(177,65,42,0.5)',
          }}
        >
          {alertCount > 9 ? '9+' : alertCount}
        </motion.span>
      ) : (
        <motion.span
          animate={{ scale: [1, 1.25, 1] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: Math.max(10, Math.round(size * 0.24)),
            height: Math.max(10, Math.round(size * 0.24)),
            borderRadius: '50%',
            background: isSyncing ? '#2a6f9a' : '#2e7d5b',
            border: '2px solid #ffffff',
          }}
        />
      )}
    </motion.div>
  )
}

interface MiloCompanionDockProps {
  userName?: string
  emails: MailType[]
  tasks: Task[]
  drafts: Draft[]
  isSyncing: boolean
  onAskMilo: (prompt: string) => void
  onOpenMiloChat: () => void
  onOpenMail: (mailId: string) => void
}

export function MiloCompanionDock({
  userName,
  emails,
  tasks,
  drafts,
  isSyncing,
  onAskMilo,
  onOpenMiloChat,
  onOpenMail,
}: MiloCompanionDockProps) {
  const [expanded, setExpanded] = useState(false)
  const [bubbleDismissed, setBubbleDismissed] = useState(false)
  const [quickText, setQuickText] = useState('')
  const [quipIndex, setQuipIndex] = useState(0)

  const firstName = (userName || '').split(' ')[0] || 'there'
  const activeEmails = emails.filter((e) => !e.archived)
  const criticalMails = activeEmails.filter((e) => e.priority === 'critical')
  const highMails = activeEmails.filter((e) => e.priority === 'high')
  const promoMails = activeEmails.filter((e) => e.category === 'Promotions')
  const openTasks = tasks.filter((t) => !t.completed)
  const unsentDrafts = drafts.filter((d) => !d.is_sent)

  const urgentCount = criticalMails.length + highMails.length
  const mood: MiloMood = isSyncing ? 'syncing' : criticalMails.length > 0 ? 'alert' : 'calm'

  // Periodically cycle Milo's friendly alert line so he feels genuinely alive
  useEffect(() => {
    const id = window.setInterval(() => {
      setQuipIndex((i) => (i + 1) % 3)
    }, 9000)
    return () => window.clearInterval(id)
  }, [])

  // Reset bubble dismissal whenever a brand-new critical alert appears
  useEffect(() => {
    if (criticalMails.length > 0) setBubbleDismissed(false)
  }, [criticalMails.length])

  const liveAlertLine = (() => {
    if (isSyncing) return 'Syncing your Gmail & Calendar right now…'
    if (criticalMails.length > 0) {
      return `Heads up ${firstName}! ${criticalMails.length} urgent email${criticalMails.length === 1 ? '' : 's'} need${criticalMails.length === 1 ? 's' : ''} you.`
    }
    if (quipIndex === 1 && promoMails.length >= 3) {
      return `I spotted ${promoMails.length} promo emails — want me to sweep them?`
    }
    if (quipIndex === 2 && unsentDrafts.length > 0) {
      return `${unsentDrafts.length} reply draft${unsentDrafts.length === 1 ? '' : 's'} waiting for your okay!`
    }
    if (openTasks.length > 0) {
      return `${openTasks.length} open task${openTasks.length === 1 ? '' : 's'} tracked — leave the clutter to me!`
    }
    return `All calm here, ${firstName}! Ask me anything anytime.`
  })()

  const handleSendQuick = () => {
    const q = quickText.trim()
    if (!q) return
    playSound('send')
    setQuickText('')
    setExpanded(false)
    onAskMilo(q)
  }

  return (
    <div
      className="fixed bottom-[max(84px,calc(env(safe-area-inset-bottom)+74px))] right-4 z-[42] flex flex-col items-end gap-2.5 lg:bottom-6 lg:right-6"
      aria-live="polite"
    >
      {/* Expandable Interactive Milo Card */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            className="cb-float w-[min(350px,calc(100vw-28px))] overflow-hidden rounded-[22px] text-[var(--cb-text)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--cb-line)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <MiloAvatar size={38} mood={mood} alertCount={criticalMails.length} interactive={false} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-bold tracking-tight">Milo</span>
                    <span className="rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--cb-up)]">
                      Your Mail Pal
                    </span>
                  </div>
                  <p className="cb-muted truncate text-[11.5px]">Fed up of mail? Leave it to me.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Minimize Milo"
                className="cb-muted rounded-full p-1 hover:bg-[var(--cb-well)]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-col gap-3 p-3.5">
              {/* Live urgent alert preview if critical emails exist */}
              {criticalMails[0] && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false)
                    onOpenMail(criticalMails[0].id)
                  }}
                  className="flex w-full items-start gap-2.5 rounded-2xl border border-[var(--cb-down)]/25 bg-[var(--cb-down-soft)] p-2.5 text-left transition-transform hover:scale-[1.01]"
                >
                  <BellRing size={15} className="mt-0.5 flex-none text-[var(--cb-down)]" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--cb-down)]">
                      Urgent alert · {criticalMails[0].sender}
                    </div>
                    <div className="truncate text-[12.5px] font-semibold text-[var(--cb-text)]">
                      {criticalMails[0].subject}
                    </div>
                  </div>
                </button>
              )}

              {/* One-click Milo Helpers */}
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  {
                    label: promoMails.length > 0 ? `Sweep ${promoMails.length} promos` : 'Clean promotions',
                    prompt: 'Archive all promotional emails and mark unread newsletters as read',
                  },
                  {
                    label: urgentCount > 0 ? `Triage ${urgentCount} urgent` : 'Summarize inbox',
                    prompt: 'Summarize my urgent emails, pending deadlines, and anything waiting on my reply',
                  },
                  {
                    label: 'Draft my replies',
                    prompt: 'Find emails waiting on my reply today and draft natural human responses',
                  },
                  {
                    label: 'Plan my day',
                    prompt: 'Give me a morning briefing of my emails, tasks, and calendar today',
                  },
                ].map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => {
                      setExpanded(false)
                      onAskMilo(act.prompt)
                    }}
                    className="flex items-center justify-between gap-1.5 rounded-xl border border-[var(--cb-line)] bg-[var(--cb-surface-2)] px-2.5 py-2 text-left text-[12px] font-semibold transition-colors hover:bg-[var(--cb-well)]"
                  >
                    <span className="truncate">{act.label}</span>
                    <ArrowRight size={12} className="cb-faint flex-none" />
                  </button>
                ))}
              </div>

              {/* Quick direct prompt */}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleSendQuick()
                }}
                className="flex items-center gap-1.5 rounded-full border border-[var(--cb-line-2)] bg-[var(--cb-surface)] pl-3 pr-1.5 py-1"
              >
                <input
                  type="text"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder="Tell Milo what to handle…"
                  className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--cb-text)] placeholder:text-[var(--cb-faint)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!quickText.trim()}
                  className="grid h-7 w-7 place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)] disabled:opacity-40"
                  aria-label="Send to Milo"
                >
                  <ArrowRight size={13} />
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setExpanded(false)
                  onOpenMiloChat()
                }}
                className="cb-muted inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold hover:text-[var(--cb-text)]"
              >
                <MessageCircle size={13} /> Open full Milo workspace
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Floating Pill + Live Animated Speech Bubble */}
      <div className="flex items-center gap-2.5">
        <AnimatePresence mode="wait">
          {!expanded && !bubbleDismissed && (
            <motion.div
              key={liveAlertLine}
              initial={{ opacity: 0, x: 12, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 10, scale: 0.94 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              className="cb-float hidden max-w-[270px] items-center gap-2 rounded-full py-1.5 pl-3 pr-2 text-[12px] font-semibold text-[var(--cb-text)] sm:flex"
            >
              <button
                type="button"
                onClick={() => {
                  playSound(criticalMails.length > 0 ? 'alert' : 'miloWake')
                  setExpanded(true)
                }}
                className="flex min-w-0 items-center gap-1.5 text-left"
              >
                {isSyncing ? (
                  <RefreshCw size={12} className="flex-none animate-spin text-[var(--cb-primary)]" />
                ) : criticalMails.length > 0 ? (
                  <BellRing size={12} className="flex-none text-[var(--cb-down)]" />
                ) : (
                  <Sparkles size={12} className="flex-none text-[var(--cb-up)]" />
                )}
                <span className="truncate">{liveAlertLine}</span>
              </button>
              <button
                type="button"
                onClick={() => setBubbleDismissed(true)}
                aria-label="Hide Milo tip"
                className="cb-faint flex-none rounded-full p-0.5 hover:bg-[var(--cb-well)]"
              >
                <X size={12} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => {
            const next = !expanded
            playSound(next ? (criticalMails.length > 0 ? 'alert' : 'miloWake') : 'modalClose')
            setExpanded(next)
          }}
          aria-label={expanded ? 'Close Milo companion' : 'Talk to Milo — your mail manager'}
          title="Meet Milo — your mail manager"
          className="group relative flex items-center gap-2 rounded-full bg-[var(--cb-glass-3)] p-1 pr-3 shadow-[var(--cb-shadow-pop)] backdrop-blur-md transition-transform hover:-translate-y-0.5 border border-[var(--cb-rim)]"
        >
          <MiloAvatar size={42} mood={mood} alertCount={criticalMails.length} interactive={false} />
          <div className="text-left leading-tight">
            <div className="flex items-center gap-1 text-[12.5px] font-bold text-[var(--cb-text)]">
              <span>Milo</span>
              {criticalMails.length === 0 && !isSyncing && (
                <Check size={11} className="text-[var(--cb-up)]" strokeWidth={2.8} />
              )}
            </div>
            <div className="text-[10.5px] font-medium text-[var(--cb-muted)]">
              {isSyncing ? 'Syncing…' : criticalMails.length > 0 ? `${criticalMails.length} alert` : 'Mail pal'}
            </div>
          </div>
        </button>
      </div>
    </div>
  )
}
