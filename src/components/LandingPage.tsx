import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Database,
  FileText,
  Inbox,
  KeyRound,
  Lock,
  Menu,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react'
import { BrandGuidelinesPanel, BrandIcon, MailMindLogo, MailMindMascot } from './BrandSystem'

interface LandingPageProps {
  onGoogleLogin: () => void
  onGoToDashboard?: () => void
  isLoggedIn?: boolean
  authError?: string
}

const PREVIEW_EMAILS = [
  {
    id: 'em_001',
    sender: 'Sarah Connor',
    role: 'VP Marketing · Northstar',
    email: 'sarah.connor@northstar.co',
    subject: 'Urgent: Q4 Marketing Campaign Sign-off Needed',
    time: '09:30',
    category: 'Work',
    priority: 'critical' as const,
    reason: 'Same-day 2:00 PM deadline with $145,000 allocation blocking November production slot.',
    summary: 'Requests final approval on the revised Q4 paid acquisition budget ($145,000) before 2:00 PM today.',
    task: 'Approve Q4 paid acquisition budget ($145k)',
    due: 'Today · 2:00 PM (Explicit)',
  },
  {
    id: 'em_002',
    sender: 'Marcus Brody',
    role: 'General Counsel · Acme Corp',
    email: 'm.brody@acmecorp.com',
    subject: 'Contract Revisions Review: Acme Partnership',
    time: 'Yesterday',
    category: 'Meetings',
    priority: 'high' as const,
    reason: 'Indemnity clause review needed ahead of Thursday board vote.',
    summary: 'Legal completed section 4.2 edits; proposes a 30-minute alignment sync tomorrow at 10:00 AM EDT.',
    task: 'Confirm 10:00 AM contract review sync',
    due: 'Tomorrow · 10:00 AM (Explicit)',
  },
  {
    id: 'em_003',
    sender: 'Elena Rostova',
    role: 'TalentForge Recruiting',
    email: 'elena@talentforge.io',
    subject: 'Candidate Shortlist: Senior Backend Engineer',
    time: 'Mon',
    category: 'Applications',
    priority: 'high' as const,
    reason: 'Hiring round scheduling blocked until shortlist feedback is submitted.',
    summary: 'Top 4 candidates selected from 22 applicants; requests profile review by Wednesday evening.',
    task: 'Review 4 backend engineer profiles',
    due: 'Wed · Evening (Explicit)',
  },
  {
    id: 'em_004',
    sender: 'Amazon Web Services',
    role: 'Billing Notification',
    email: 'billing@amazon.com',
    subject: 'AWS Cloud Invoice (Due Oct 24)',
    time: 'Mon',
    category: 'Finance',
    priority: 'medium' as const,
    reason: 'Scheduled auto-pay billing notice ($2,840.00) with future due date.',
    summary: 'September infrastructure statement totaling $2,840.00 USD; auto-pay processes October 24.',
    task: 'Verify AWS billing account balance',
    due: 'Oct 24 (Explicit)',
  },
]

const EVALUATION_METRICS = [
  { label: 'Structured Output Reliability', value: 100, suffix: '%', decimals: 0, note: 'Consistent verified JSON delivery' },
  { label: 'Classification Accuracy', value: 66.7, suffix: '%', decimals: 1, note: '9-category inbox routing' },
  { label: 'Priority Scoring Accuracy', value: 83.3, suffix: '%', decimals: 1, note: 'Critical, High, Medium & Low' },
  { label: 'Task Extraction Precision', value: 100, suffix: '%', decimals: 0, note: 'Zero false-positive action items' },
  { label: 'Task Extraction Recall', value: 100, suffix: '%', decimals: 0, note: 'All stated commitments captured' },
  { label: 'Task Extraction F1 Score', value: 100, suffix: '%', decimals: 0, note: 'Balanced extraction quality' },
]

function CountUpNumber({ target, suffix = '%', decimals = 0 }: { target: number; suffix?: string; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.15 })
  const [val, setVal] = useState(target)

  useEffect(() => {
    if (!inView) return
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      setVal(target)
      return
    }
    const duration = 650
    const start = performance.now()
    const startVal = target * 0.4
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setVal(startVal + (target - startVal) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView, target])

  return (
    <span ref={ref}>
      {val.toFixed(decimals)}
      {suffix}
    </span>
  )
}

function ScrollProgressRule() {
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 })
  return (
    <motion.div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 60,
        left: 0,
        right: 0,
        height: 2,
        background: 'linear-gradient(90deg, #E66B4E 0%, #D5FF54 60%, #F1EEE6 100%)',
        transformOrigin: '0% 50%',
        scaleX,
        zIndex: 49,
        pointerEvents: 'none',
      }}
    />
  )
}

function Tilt3DStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const mouseX = useMotionValue(0.5)
  const mouseY = useMotionValue(0.5)
  const rotateX = useSpring(useTransform(mouseY, [0, 1], [6, -6]), { stiffness: 200, damping: 24 })
  const rotateY = useSpring(useTransform(mouseX, [0, 1], [-7, 7]), { stiffness: 200, damping: 24 })
  const glowX = useTransform(mouseX, [0, 1], ['0%', '100%'])
  const glowY = useTransform(mouseY, [0, 1], ['0%', '100%'])
  const sheen = useMotionTemplate`radial-gradient(520px circle at ${glowX} ${glowY}, rgba(213, 255, 84, 0.08), transparent 62%)`

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    mouseX.set((e.clientX - rect.left) / rect.width)
    mouseY.set((e.clientY - rect.top) / rect.height)
  }

  const handleLeave = () => {
    mouseX.set(0.5)
    mouseY.set(0.5)
  }

  return (
    <div style={{ perspective: 1200 }}>
      <motion.div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
          position: 'relative',
        }}
      >
        <motion.div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 12,
            background: sheen,
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />
        {children}
      </motion.div>
    </div>
  )
}

const CAPABILITY_TABS = [
  {
    id: 'classification',
    index: '01',
    iconKind: 'envelope' as const,
    title: 'Intelligent Classification',
    headline: 'Deterministic semantic routing across 9 inbox domains.',
    desc: 'Automatically classify incoming emails and identify important messages across Work, Finance, Meetings, Applications, and Personal with confidence telemetry.',
  },
  {
    id: 'priority',
    index: '02',
    iconKind: 'bolt' as const,
    title: 'Priority Intelligence',
    headline: 'Explainable triage instead of opaque priority scores.',
    desc: 'Understand which emails require attention and explain why, separating immediate operational blockers from scheduled billing notices.',
  },
  {
    id: 'tasks',
    index: '03',
    iconKind: 'check' as const,
    title: 'Task & Deadline Extraction',
    headline: 'Zero dropped commitments with full thread provenance.',
    desc: 'Extract action items with direct email and thread traceability, distinguishing explicit due dates from inferred timelines.',
  },
  {
    id: 'reply',
    index: '04',
    iconKind: 'stack' as const,
    title: 'Contextual Reply Assistant',
    headline: 'Tone-calibrated drafts that wait for explicit human sign-off.',
    desc: 'Generate contextual reply drafts in Professional, Concise, Friendly, Follow-up, or Custom communication tones without auto-sending.',
  },
] as const

const REPLY_TONE_SAMPLES: Record<string, string> = {
  professional:
    'Hi Sarah,\n\nApproved on the revised $145,000 Q4 paid acquisition allocation. Please proceed with locking the November production slot before 2:00 PM.\n\nBest regards',
  concise:
    'Approved for $145,000 Q4 allocation. Proceed with locking the November slot today.',
  friendly:
    'Hey Sarah! Looks great to me. You are cleared to lock the November slot with the $145,000 budget ahead of 2:00 PM!',
  follow_up:
    'Hi Sarah,\n\nConfirming receipt and approval on the $145,000 Q4 budget. Let me know once the November slot confirmation comes back.',
  custom:
    'Approved: Q4 Paid Acquisition ($145k). CC finance@northstar.co when PO #409 is finalized.',
}

function IntelligenceWorkbench() {
  const [activeId, setActiveId] = useState<'classification' | 'priority' | 'tasks' | 'reply'>('classification')
  const [selectedLane, setSelectedLane] = useState<'Work' | 'Meetings' | 'Finance' | 'Applications'>('Work')
  const [replyTone, setReplyTone] = useState<'professional' | 'concise' | 'friendly' | 'follow_up' | 'custom'>('professional')
  const [tracePinned, setTracePinned] = useState(true)

  const currentTab = CAPABILITY_TABS.find((t) => t.id === activeId) ?? CAPABILITY_TABS[0]

  return (
    <section id="features" style={{ maxWidth: 1240, margin: '0 auto', padding: '92px 24px' }}>
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.45 }}
        style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, marginBottom: 42 }}
      >
        <div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#D5FF54', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
            01 / Intelligence Layer
          </div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 3.6vw, 42px)', fontWeight: 700, letterSpacing: '-0.03em', maxWidth: 640 }}>
            Built to separate signal from volume.
          </h2>
        </div>
        <p style={{ fontSize: 14.5, color: '#82908D', maxWidth: 420, lineHeight: 1.6 }}>
          Select a capability below to inspect how incoming email turns into structured priorities, deadlines, and ready-to-send replies.
        </p>
      </motion.div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 28,
          alignItems: 'stretch',
        }}
      >
        {/* Left Interactive Capability Rail */}
        <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
          {CAPABILITY_TABS.map((cap) => {
            const isActive = cap.id === activeId
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => setActiveId(cap.id)}
                style={{
                  position: 'relative',
                  width: '100%',
                  textAlign: 'left',
                  padding: '22px 20px 22px 24px',
                  border: 'none',
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                  background: isActive ? 'rgba(241, 238, 230, 0.04)' : 'transparent',
                  cursor: 'pointer',
                  transition: 'background 0.2s ease',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                }}
              >
                {isActive && (
                  <motion.span
                    layoutId="intelActiveRail"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 3,
                      background: '#D5FF54',
                    }}
                  />
                )}
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 6,
                    border: isActive ? '1px solid rgba(213,255,84,0.4)' : '1px solid rgba(255,255,255,0.12)',
                    background: isActive ? '#172329' : 'transparent',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <BrandIcon kind={cap.iconKind} size={17} color={isActive ? '#D5FF54' : '#82908D'} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700, color: isActive ? '#F1EEE6' : '#A7B3B0' }}>
                      {cap.title}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: isActive ? '#E66B4E' : '#5D6A68' }}>
                      {cap.index}
                    </span>
                  </div>
                  <p style={{ fontSize: 13.5, color: isActive ? '#C7CECA' : '#82908D', lineHeight: 1.58 }}>
                    {cap.desc}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* Right 3D Interactive Workbench Stage */}
        <div style={{ perspective: 1100 }}>
          <motion.div
            whileHover={{ rotateY: -2, rotateX: 1.5 }}
            transition={{ type: 'spring', stiffness: 220, damping: 24 }}
            style={{
              height: '100%',
              minHeight: 410,
              borderRadius: 10,
              background: '#162228',
              border: '1px solid rgba(255,255,255,0.15)',
              boxShadow: '0 26px 60px rgba(0, 0, 0, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                background: '#0E161A',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#D5FF54', letterSpacing: '0.06em' }}>
                INTERACTIVE STAGE · {currentTab.index}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D' }}>
                {currentTab.headline}
              </span>
            </div>

            <div style={{ flex: 1, padding: 22, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <AnimatePresence mode="wait">
                {activeId === 'classification' && (
                  <motion.div
                    key="classification"
                    initial={{ opacity: 0, rotateY: 8, y: 8 }}
                    animate={{ opacity: 1, rotateY: 0, y: 0 }}
                    exit={{ opacity: 0, rotateY: -8, y: -6 }}
                    transition={{ duration: 0.25 }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(['Work', 'Meetings', 'Finance', 'Applications'] as const).map((lane) => {
                        const active = selectedLane === lane
                        return (
                          <button
                            key={lane}
                            type="button"
                            onClick={() => setSelectedLane(lane)}
                            style={{
                              padding: '5px 12px',
                              borderRadius: 4,
                              border: active ? '1px solid #D5FF54' : '1px solid rgba(255,255,255,0.12)',
                              background: active ? '#D5FF54' : '#111B20',
                              color: active ? '#111B20' : '#C7CECA',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {lane}
                          </button>
                        )
                      })}
                    </div>

                    {PREVIEW_EMAILS.map((em) => {
                      const matched = em.category === selectedLane
                      return (
                        <motion.div
                          key={em.id}
                          animate={{
                            scale: matched ? 1.01 : 0.985,
                            opacity: matched ? 1 : 0.45,
                            borderColor: matched ? 'rgba(213,255,84,0.45)' : 'rgba(255,255,255,0.08)',
                          }}
                          style={{
                            padding: '12px 14px',
                            borderRadius: 6,
                            background: '#111B20',
                            border: '1px solid rgba(255,255,255,0.1)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 12,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#F1EEE6' }}>{em.subject}</div>
                            <div style={{ fontSize: 11.5, color: '#82908D', marginTop: 2 }}>{em.sender} · {em.role}</div>
                          </div>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 10.5,
                              padding: '3px 8px',
                              borderRadius: 4,
                              background: matched ? '#D5FF54' : 'rgba(255,255,255,0.06)',
                              color: matched ? '#111B20' : '#82908D',
                              fontWeight: 600,
                            }}
                          >
                            {em.category}
                          </span>
                        </motion.div>
                      )
                    })}
                  </motion.div>
                )}

                {activeId === 'priority' && (
                  <motion.div
                    key="priority"
                    initial={{ opacity: 0, rotateY: 8, y: 8 }}
                    animate={{ opacity: 1, rotateY: 0, y: 0 }}
                    exit={{ opacity: 0, rotateY: -8, y: -6 }}
                    transition={{ duration: 0.25 }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                  >
                    <div style={{ padding: 14, borderRadius: 6, background: '#111B20', border: '1px solid rgba(230,107,78,0.4)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#E66B4E', fontWeight: 600 }}>
                          CRITICAL PRIORITY · SCORE 0.94
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#82908D' }}>Sarah Connor</span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#F1EEE6' }}>
                        Urgent: Q4 Marketing Campaign Sign-off Needed
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {[
                        { label: 'Deadline Proximity (< 5 hours)', weight: 95, color: '#E66B4E' },
                        { label: 'Financial Allocation Signal ($145,000)', weight: 88, color: '#D5FF54' },
                        { label: 'Executive Sender Authority (VIP)', weight: 82, color: '#F1EEE6' },
                        { label: 'Automated / Bulk Newsletter Suppression', weight: 12, color: '#82908D' },
                      ].map((bar) => (
                        <div key={bar.label}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#C7CECA', marginBottom: 4 }}>
                            <span>{bar.label}</span>
                            <span style={{ fontFamily: 'var(--font-mono)', color: bar.color }}>{bar.weight}%</span>
                          </div>
                          <div style={{ height: 6, borderRadius: 99, background: '#111B20', overflow: 'hidden' }}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${bar.weight}%` }}
                              transition={{ duration: 0.55, ease: 'easeOut' }}
                              style={{ height: '100%', background: bar.color, borderRadius: 99 }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {activeId === 'tasks' && (
                  <motion.div
                    key="tasks"
                    initial={{ opacity: 0, rotateY: 8, y: 8 }}
                    animate={{ opacity: 1, rotateY: 0, y: 0 }}
                    exit={{ opacity: 0, rotateY: -8, y: -6 }}
                    transition={{ duration: 0.25 }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                  >
                    <div style={{ padding: 14, borderRadius: 6, background: '#111B20', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#82908D' }}>RAW EMAIL SPAN</span>
                        <button
                          type="button"
                          onClick={() => setTracePinned((v) => !v)}
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10.5,
                            color: '#D5FF54',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          {tracePinned ? 'Trace Highlight: ON' : 'Trace Highlight: OFF'}
                        </button>
                      </div>
                      <p style={{ fontSize: 13, color: '#C7CECA', lineHeight: 1.65 }}>
                        &ldquo;Please confirm final sign-off on the{' '}
                        <span
                          style={{
                            background: tracePinned ? 'rgba(213,255,84,0.2)' : 'transparent',
                            color: tracePinned ? '#D5FF54' : 'inherit',
                            padding: '1px 4px',
                            borderRadius: 3,
                            transition: 'all 0.2s ease',
                          }}
                        >
                          Q4 paid acquisition budget ($145,000) before 2:00 PM today
                        </span>{' '}
                        so media ops locks our November slot.&rdquo;
                      </p>
                    </div>

                    <div style={{ padding: 14, borderRadius: 6, background: '#F1EEE6', color: '#111B20' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, fontWeight: 700, color: '#E66B4E' }}>
                          EXTRACTED ACTION ITEM
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, background: '#111B20', color: '#D5FF54', padding: '2px 7px', borderRadius: 3 }}>
                          EXPLICIT DEADLINE
                        </span>
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
                        Approve Q4 paid acquisition budget ($145k)
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#4A5754' }}>
                        Due: Today 2:00 PM · Linked directly to original email thread
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeId === 'reply' && (
                  <motion.div
                    key="reply"
                    initial={{ opacity: 0, rotateY: 8, y: 8 }}
                    animate={{ opacity: 1, rotateY: 0, y: 0 }}
                    exit={{ opacity: 0, rotateY: -8, y: -6 }}
                    transition={{ duration: 0.25 }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(['professional', 'concise', 'friendly', 'follow_up', 'custom'] as const).map((tone) => {
                        const active = replyTone === tone
                        return (
                          <button
                            key={tone}
                            type="button"
                            onClick={() => setReplyTone(tone)}
                            style={{
                              position: 'relative',
                              padding: '5px 11px',
                              borderRadius: 4,
                              border: '1px solid rgba(255,255,255,0.12)',
                              background: 'transparent',
                              color: active ? '#111B20' : '#A7B3B0',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer',
                              textTransform: 'capitalize',
                            }}
                          >
                            {active && (
                              <motion.span
                                layoutId="wbTonePill"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                style={{ position: 'absolute', inset: 0, background: '#D5FF54', borderRadius: 3, zIndex: 0 }}
                              />
                            )}
                            <span style={{ position: 'relative', zIndex: 1 }}>{tone.replace('_', ' ')}</span>
                          </button>
                        )
                      })}
                    </div>

                    <motion.div
                      key={replyTone}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      style={{
                        padding: 16,
                        borderRadius: 6,
                        background: '#111B20',
                        border: '1px solid rgba(255,255,255,0.12)',
                        fontSize: 13.5,
                        lineHeight: 1.65,
                        color: '#F1EEE6',
                        whiteSpace: 'pre-line',
                        minHeight: 140,
                      }}
                    >
                      {REPLY_TONE_SAMPLES[replyTone]}
                    </motion.div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D' }}>
                      <span>Draft status: Held for confirmation</span>
                      <span style={{ color: '#E66B4E' }}>Auto-send: Disabled</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div style={{ paddingTop: 14, marginTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D' }}>
                <span>Structured Intelligence Engine</span>
                <span style={{ color: '#D5FF54' }}>Source-Verified Output</span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

const ARCH_STAGES = [
  {
    step: '01',
    name: 'Instant Gmail Sync',
    sub: 'Real-time OAuth 2.0 connection',
    detail: 'Connects securely via Google OAuth 2.0 and keeps inbox threads and replies continuously synchronized.',
    tech: 'Google OAuth 2.0 · Live Delta Sync',
    icon: KeyRound,
  },
  {
    step: '02',
    name: 'Thread Normalization',
    sub: 'Noise stripping & context parsing',
    detail: 'Cleans email chains, strips promotional clutter, and isolates core decisions inside every conversation.',
    tech: 'Smart Threading · Context Filtering',
    icon: Workflow,
  },
  {
    step: '03',
    name: 'Priority & Intent Engine',
    sub: 'Urgency scoring & deadline detection',
    detail: 'Ranks urgency with transparent explanations and separates blocking approvals from routine updates.',
    tech: 'Adaptive AI Triage · Deadline Inference',
    icon: Sparkles,
  },
  {
    step: '04',
    name: 'Encrypted Workspace Vault',
    sub: 'AES-Fernet protection & isolation',
    detail: 'Protects credentials encrypted at rest while indexing your tasks, drafts, VIP contacts, and automation rules.',
    tech: 'AES-Fernet Vault · Scoped Access',
    icon: Database,
  },
  {
    step: '05',
    name: 'Executive Workspace',
    sub: 'Inbox, Tasks, Calendar & Briefings',
    detail: 'Delivers a calm, unified command center with your Smart Inbox, Calendar schedule, Analytics, and AI Copilot.',
    tech: 'Daily Briefings · AI Copilot',
    icon: FileText,
  },
]

function ArchitectureScrollStage() {
  const sectionRef = useRef<HTMLElement>(null)
  const [selectedStep, setSelectedStep] = useState(0)
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start 85%', 'center 55%'],
  })
  const lineScale = useSpring(scrollYProgress, { stiffness: 120, damping: 24 })
  const activeStage = ARCH_STAGES[selectedStep]

  return (
    <section
      ref={sectionRef}
      id="architecture"
      style={{ maxWidth: 1240, margin: '0 auto', padding: '92px 24px', borderBottom: '1px solid rgba(255,255,255,0.12)' }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.4 }}
        style={{ marginBottom: 44 }}
      >
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#D5FF54', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
          03 / How It Works
        </div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 700, letterSpacing: '-0.03em' }}>
          From crowded inbox to calm execution in seconds.
        </h2>
      </motion.div>

      {/* Scroll-Driven Horizontal Signal Line */}
      <div style={{ position: 'relative', marginBottom: 20, height: 3, background: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' }}>
        <motion.div
          style={{
            height: '100%',
            background: 'linear-gradient(90deg, #E66B4E 0%, #D5FF54 100%)',
            transformOrigin: '0% 50%',
            scaleX: lineScale,
          }}
        />
      </div>

      {/* 5-Stage Interactive 3D Pipeline Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 22,
          perspective: 1000,
        }}
      >
        {ARCH_STAGES.map((node, idx) => {
          const isSelected = idx === selectedStep
          return (
            <motion.button
              type="button"
              key={node.step}
              onClick={() => setSelectedStep(idx)}
              initial={{ opacity: 0, y: 20, rotateX: 8 }}
              whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.35, delay: idx * 0.07 }}
              whileHover={{ y: -4, rotateX: -2 }}
              style={{
                padding: 18,
                borderRadius: 8,
                background: isSelected ? '#F1EEE6' : '#172329',
                color: isSelected ? '#111B20' : '#F1EEE6',
                border: isSelected ? '1px solid #F1EEE6' : '1px solid rgba(255,255,255,0.12)',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'background 0.2s ease, border-color 0.2s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: isSelected ? '#E66B4E' : '#D5FF54', fontWeight: 600 }}>
                  STAGE {node.step}
                </span>
                <node.icon size={15} color={isSelected ? '#111B20' : '#82908D'} />
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15.5, marginBottom: 4 }}>
                {node.name}
              </div>
              <div style={{ fontSize: 12.5, color: isSelected ? '#4A5754' : '#82908D', lineHeight: 1.5 }}>{node.sub}</div>
            </motion.button>
          )
        })}
      </div>

      {/* Stage Detail Console */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeStage.step}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          style={{
            padding: '16px 20px',
            borderRadius: 8,
            background: '#141F25',
            border: '1px solid rgba(255,255,255,0.12)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 14,
            marginBottom: 24,
          }}
        >
          <div>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#E66B4E', marginRight: 10 }}>
              STAGE {activeStage.step} · {activeStage.name.toUpperCase()}
            </span>
            <span style={{ fontSize: 13.5, color: '#F1EEE6' }}>{activeStage.detail}</span>
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#D5FF54' }}>{activeStage.tech}</span>
        </motion.div>
      </AnimatePresence>

      {/* Suite Spec Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D', marginRight: 6 }}>INCLUDED WORKFLOWS:</span>
        {['Gmail Sync', 'Google Calendar', 'Priority Triage', 'Task Extraction', 'Tone Drafts', 'VIP Rules', 'AI Copilot'].map((cap) => (
          <span
            key={cap}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              padding: '5px 11px',
              borderRadius: 4,
              background: '#172329',
              border: '1px solid rgba(255,255,255,0.12)',
              color: '#F1EEE6',
            }}
          >
            {cap}
          </span>
        ))}
      </div>
    </section>
  )
}

const SECURITY_GATES = [
  {
    code: 'GATE 01',
    icon: KeyRound,
    title: 'Google OAuth 2.0',
    desc: 'Standard OAuth 2.0 authorization with signed CSRF state and automatic token refresh.',
    status: 'Verified CSRF State',
  },
  {
    code: 'GATE 02',
    icon: Lock,
    title: 'Read-Only Access by Default',
    desc: 'Core triage requires only read permissions; sending or modifying mail requires explicit scope authorization.',
    status: 'gmail.readonly Default',
  },
  {
    code: 'GATE 03',
    icon: ShieldCheck,
    title: 'AES-Fernet Token Encryption',
    desc: 'All OAuth access and refresh tokens are encrypted at rest before hitting relational storage.',
    status: 'Encrypted At Rest',
  },
  {
    code: 'GATE 04',
    icon: BrandIcon,
    title: 'Prompt Injection Defenses',
    desc: 'Untrusted email content is wrapped in strict boundary delimiters so embedded sender instructions are never executed.',
    status: 'Boundary Isolated',
  },
  {
    code: 'GATE 05',
    icon: Check,
    title: 'Explicit Send Confirmation',
    desc: 'Generated replies remain local drafts until a human explicitly confirms dispatch.',
    status: 'Human Gate Locked',
  },
  {
    code: 'GATE 06',
    icon: FileText,
    title: 'Source-Linked Task Extraction',
    desc: 'Every extracted action item links directly to its originating email ID and Gmail thread.',
    status: 'Thread Provenance',
  },
]

function SecurityTrustLedger() {
  const [activeGate, setActiveGate] = useState(0)
  const gate = SECURITY_GATES[activeGate]

  return (
    <section id="security" style={{ background: '#F1EEE6', color: '#111B20', borderBottom: '1px solid rgba(17,27,32,0.12)' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto', padding: '92px 24px' }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.4 }}
          style={{ marginBottom: 40 }}
        >
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#E66B4E', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10, fontWeight: 600 }}>
            05 / Security & Boundaries
          </div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 700, letterSpacing: '-0.03em' }}>
            Strict safeguards around your private correspondence.
          </h2>
        </motion.div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 32, alignItems: 'start' }}>
          {/* Left Architectural Ledger Rows */}
          <div style={{ borderTop: '1px solid rgba(17,27,32,0.14)' }}>
            {SECURITY_GATES.map((item, idx) => {
              const selected = idx === activeGate
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setActiveGate(idx)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '16px 16px',
                    border: 'none',
                    borderBottom: '1px solid rgba(17,27,32,0.12)',
                    background: selected ? '#111B20' : 'transparent',
                    color: selected ? '#F1EEE6' : '#111B20',
                    borderRadius: selected ? 6 : 0,
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 14,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: selected ? '#D5FF54' : '#E66B4E', fontWeight: 600, marginBottom: 3 }}>
                      {item.code}
                    </div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 15.5, fontWeight: 700 }}>{item.title}</div>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: selected ? '#F1EEE6' : '#5A6765' }}>
                    {item.status}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Right 3D Elevated Security Gate Inspector */}
          <div style={{ perspective: 1000 }}>
            <motion.div
              key={gate.code}
              initial={{ opacity: 0, rotateX: 6, y: 8 }}
              animate={{ opacity: 1, rotateX: 0, y: 0 }}
              transition={{ duration: 0.26 }}
              style={{
                background: '#111B20',
                color: '#F1EEE6',
                borderRadius: 10,
                padding: 28,
                border: '1px solid rgba(17,27,32,0.2)',
                boxShadow: '0 24px 48px rgba(17, 27, 32, 0.18)',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#D5FF54', padding: '3px 9px', borderRadius: 4, background: 'rgba(213,255,84,0.12)' }}>
                  ACTIVE BOUNDARY · {gate.code}
                </span>
                <ShieldCheck size={20} color="#E66B4E" />
              </div>

              <div>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, marginBottom: 10 }}>{gate.title}</h3>
                <p style={{ fontSize: 14.5, color: '#C7CECA', lineHeight: 1.65 }}>{gate.desc}</p>
              </div>

              <div style={{ paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.12)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 6, background: '#172329' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#82908D', marginBottom: 4 }}>ENFORCEMENT</div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: '#D5FF54' }}>{gate.status}</div>
                </div>
                <div style={{ padding: 12, borderRadius: 6, background: '#172329' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#82908D', marginBottom: 4 }}>HUMAN CONTROL</div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: '#F1EEE6' }}>Required on external send</div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function LandingPage({
  onGoogleLogin,
  onGoToDashboard,
  isLoggedIn = false,
  authError = '',
}: LandingPageProps) {
  const [previewTab, setPreviewTab] = useState<'inbox' | 'tasks' | 'briefing'>('inbox')
  const [selectedEmailId, setSelectedEmailId] = useState(PREVIEW_EMAILS[0].id)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  const [brandKitOpen, setBrandKitOpen] = useState(false)
  const [legalView, setLegalView] = useState<'privacy' | 'terms' | null>(() => {
    const p = window.location.pathname.toLowerCase()
    if (p === '/privacy') return 'privacy'
    if (p === '/terms') return 'terms'
    return null
  })

  const openLegal = (kind: 'privacy' | 'terms' | null) => {
    setLegalView(kind)
    const nextPath = kind ? `/${kind}` : '/'
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname.toLowerCase()
      setLegalView(p === '/privacy' ? 'privacy' : p === '/terms' ? 'terms' : null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const selectedEmail = PREVIEW_EMAILS.find((e) => e.id === selectedEmailId) ?? PREVIEW_EMAILS[0]

  const handleExplore = () => {
    if (isLoggedIn && onGoToDashboard) {
      onGoToDashboard()
      return
    }
    setLoadingGoogle(true)
    onGoogleLogin()
  }

  if (legalView) {
    const isPrivacy = legalView === 'privacy'
    return (
      <MotionConfig reducedMotion="user">
        <div className="mm-landing">
          <header
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 50,
              background: 'rgba(17, 27, 32, 0.94)',
              borderBottom: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <button
                type="button"
                onClick={() => openLegal(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                <MailMindLogo tone="dark" variant="horizontal" size={28} />
              </button>
              <button
                type="button"
                onClick={() => openLegal(null)}
                className="mm-btn"
              >
                Back to MailMind
              </button>
            </div>
          </header>

          <main style={{ maxWidth: 820, margin: '0 auto', padding: '64px 24px 96px', color: '#C7CECA', lineHeight: 1.75 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#D5FF54', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
              {isPrivacy ? 'LEGAL / PRIVACY POLICY' : 'LEGAL / TERMS OF SERVICE'}
            </div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(30px, 4vw, 44px)', fontWeight: 700, color: '#F1EEE6', marginBottom: 14 }}>
              {isPrivacy ? 'MailMind Privacy Policy' : 'MailMind Terms of Service'}
            </h1>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#82908D', marginBottom: 32 }}>
              Effective Date: December 1, 2026 · Contact: nk09092004@gmail.com
            </p>

            {isPrivacy ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22, fontSize: 14.5 }}>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>1. Data Accessed via Google OAuth</h2>
                  <p>
                    MailMind accesses your Google profile, Gmail messages/threads, and Google Calendar events strictly upon your explicit Google OAuth 2.0 authorization to classify priority mail, extract tasks/deadlines, compose optional drafts, and synchronize meetings.
                  </p>
                </section>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>2. Security & Encryption</h2>
                  <p>
                    All OAuth access and refresh tokens are encrypted at rest using AES-Fernet symmetric encryption prior to database storage. Generated email replies remain un-dispatched drafts until you explicitly confirm sending.
                  </p>
                </section>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>3. Google API Services User Data Policy</h2>
                  <p>
                    MailMind&apos;s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements. We do not sell user email data or use private mailbox contents for third-party advertising.
                  </p>
                </section>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>4. Revocation & Data Removal</h2>
                  <p>
                    You may disconnect your Gmail integration inside MailMind Settings or revoke access anytime in your Google Account security settings. For data deletion inquiries, contact nk09092004@gmail.com.
                  </p>
                </section>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22, fontSize: 14.5 }}>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>1. Acceptance of Terms</h2>
                  <p>
                    By accessing MailMind at mail-mind-phi.vercel.app and connecting a Google Workspace or Gmail account, you agree to use the service in compliance with applicable laws and Google Workspace policies.
                  </p>
                </section>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>2. Human-in-the-Loop Responsibility</h2>
                  <p>
                    MailMind provides AI-assisted priority scoring, deadline extraction, summaries, and draft generation. You remain responsible for reviewing and explicitly confirming any outgoing emails, calendar invitations, or automated actions before execution.
                  </p>
                </section>
                <section>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: '#F1EEE6', marginBottom: 6 }}>3. Service Availability</h2>
                  <p>
                    MailMind is provided &ldquo;as is&rdquo; without warranties of uninterrupted uptime. Support inquiries may be sent to nk09092004@gmail.com.
                  </p>
                </section>
              </div>
            )}
          </main>
        </div>
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mm-landing">
        {/* STICKY COMPACT NAVBAR */}
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            background: 'rgba(17, 27, 32, 0.92)',
            backdropFilter: 'blur(10px)',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div
            style={{
              maxWidth: 1240,
              margin: '0 auto',
              padding: '0 24px',
              height: 60,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <a href="#product" style={{ textDecoration: 'none' }}>
              <MailMindLogo tone="dark" variant="horizontal" size={28} />
            </a>

            <nav className="hidden lg:flex items-center gap-7" style={{ fontSize: 13.5, color: '#C7CECA', fontWeight: 500 }}>
              <a href="#product" style={{ color: 'inherit', textDecoration: 'none' }}>Product</a>
              <a href="#features" style={{ color: 'inherit', textDecoration: 'none' }}>Features</a>
              <a href="#architecture" style={{ color: 'inherit', textDecoration: 'none' }}>Workflow</a>
              <a href="#evaluation" style={{ color: 'inherit', textDecoration: 'none' }}>Accuracy</a>
              <a href="#security" style={{ color: 'inherit', textDecoration: 'none' }}>Security</a>
            </nav>

            <div className="hidden lg:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDocsOpen(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 34,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'transparent',
                  color: '#F1EEE6',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                <BookOpen size={14} /> Product Guide
              </button>
              <button
                type="button"
                onClick={handleExplore}
                disabled={loadingGoogle}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 34,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#D5FF54',
                  color: '#111B20',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isLoggedIn ? 'Open Workspace' : loadingGoogle ? 'Connecting…' : 'Get Started'}
                <ArrowRight size={14} />
              </button>
            </div>

            <button
              type="button"
              className="lg:hidden"
              aria-label="Toggle menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              style={{ background: 'none', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 6, padding: 6, color: '#F1EEE6', cursor: 'pointer' }}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          {mobileMenuOpen && (
            <div style={{ padding: '14px 24px 18px', borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <a href="#product" onClick={() => setMobileMenuOpen(false)} style={{ color: '#F1EEE6', textDecoration: 'none', fontSize: 14 }}>Product</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} style={{ color: '#F1EEE6', textDecoration: 'none', fontSize: 14 }}>Features</a>
              <a href="#architecture" onClick={() => setMobileMenuOpen(false)} style={{ color: '#F1EEE6', textDecoration: 'none', fontSize: 14 }}>Workflow</a>
              <a href="#evaluation" onClick={() => setMobileMenuOpen(false)} style={{ color: '#F1EEE6', textDecoration: 'none', fontSize: 14 }}>Accuracy</a>
              <a href="#security" onClick={() => setMobileMenuOpen(false)} style={{ color: '#F1EEE6', textDecoration: 'none', fontSize: 14 }}>Security</a>
              <div style={{ display: 'flex', gap: 10, paddingTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    setDocsOpen(true)
                    setMobileMenuOpen(false)
                  }}
                  className="mm-btn"
                  style={{ flex: 1 }}
                >
                  Product Guide
                </button>
                <button type="button" onClick={handleExplore} className="mm-btn mm-btn-primary" style={{ flex: 1 }}>
                  Get Started
                </button>
              </div>
            </div>
          )}
        </header>
        <ScrollProgressRule />

        {authError && (
          <div
            style={{
              background: 'rgba(230, 107, 78, 0.16)',
              borderBottom: '1px solid rgba(230, 107, 78, 0.35)',
              color: '#F1EEE6',
              padding: '10px 24px',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <BrandIcon kind="bolt" size={15} color="#E66B4E" />
            <span>Authentication notice: {authError}</span>
          </div>
        )}

        {/* HERO SECTION */}
        <section id="product" className="mm-hairline-grid" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <div
            style={{
              maxWidth: 1240,
              margin: '0 auto',
              padding: 'clamp(48px, 7vw, 88px) 24px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: 48,
              alignItems: 'center',
            }}
          >
            {/* Hero Left: Editorial Typography */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#D5FF54',
                  marginBottom: 20,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#D5FF54' }} />
                Email Intelligence & Productivity System
              </div>

              <h1
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(36px, 4.6vw, 54px)',
                  fontWeight: 700,
                  letterSpacing: '-0.035em',
                  lineHeight: 1.06,
                  color: '#F1EEE6',
                  marginBottom: 22,
                }}
              >
                Your inbox has a lot to say. We find what matters.
              </h1>

              <p
                style={{
                  fontSize: 16.5,
                  lineHeight: 1.65,
                  color: '#A7B3B0',
                  maxWidth: 520,
                  marginBottom: 30,
                }}
              >
                MailMind transforms everyday email into actionable intelligence. Understand priorities, extract deadlines, manage tasks, and respond with context without drowning in your inbox.
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 32 }}>
                <button
                  type="button"
                  onClick={handleExplore}
                  disabled={loadingGoogle}
                  style={{
                    height: 44,
                    padding: '0 22px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#D5FF54',
                    color: '#111B20',
                    fontFamily: 'var(--font-sans)',
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  {isLoggedIn ? 'Open MailMind Workspace' : loadingGoogle ? 'Connecting Google…' : 'Start with Google'}
                  <ArrowRight size={15} />
                </button>

                <a
                  href="#features"
                  style={{
                    height: 44,
                    padding: '0 20px',
                    borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.16)',
                    background: 'rgba(255,255,255,0.03)',
                    color: '#F1EEE6',
                    fontSize: 14,
                    fontWeight: 500,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    textDecoration: 'none',
                  }}
                >
                  Explore Features
                </a>
              </div>

              {/* Trust Highlights */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 16,
                  paddingTop: 22,
                  borderTop: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                {[
                  { k: 'INTELLIGENCE', v: 'Priority & Task Triage' },
                  { k: 'SECURITY', v: 'Google OAuth 2.0' },
                  { k: 'CONTROL', v: 'Drafts Hold Until Approved' },
                ].map((item) => (
                  <div key={item.k}>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#82908D', letterSpacing: '0.06em' }}>{item.k}</div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: '#F1EEE6', marginTop: 3 }}>{item.v}</div>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Hero Right: 3D Interactive MailMind Interface Mockup */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.1, ease: 'easeOut' }}
            >
              <Tilt3DStage>
                <div
                  style={{
                    background: '#162127',
                    border: '1px solid rgba(255,255,255,0.16)',
                    borderRadius: 10,
                    overflow: 'hidden',
                    boxShadow: '0 32px 72px rgba(0, 0, 0, 0.55)',
                    position: 'relative',
                  }}
                >
              {/* Mockup Chrome */}
              <div
                style={{
                  padding: '10px 14px',
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                  background: '#0E161A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.22)' }} />
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.22)' }} />
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.22)' }} />
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D' }}>
                    mailmind · workspace
                  </span>
                </div>

                {/* Animated Navigation Tabs */}
                <div style={{ display: 'flex', gap: 4, background: '#172329', padding: 3, borderRadius: 6, border: '1px solid rgba(255,255,255,0.08)' }}>
                  {[
                    { id: 'inbox', label: 'Inbox', icon: Inbox },
                    { id: 'tasks', label: 'Tasks', icon: CheckCircle2 },
                    { id: 'briefing', label: 'Briefing', icon: Sparkles },
                  ].map((tab) => {
                    const active = previewTab === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewTab(tab.id as any)}
                        style={{
                          position: 'relative',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '4px 10px',
                          borderRadius: 4,
                          border: 'none',
                          background: 'transparent',
                          color: active ? '#111B20' : '#A7B3B0',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {active && (
                          <motion.span
                            layoutId="heroPreviewTab"
                            transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                            style={{ position: 'absolute', inset: 0, background: '#D5FF54', borderRadius: 4, zIndex: 0 }}
                          />
                        )}
                        <span style={{ position: 'relative', zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <tab.icon size={12} /> {tab.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Mockup Body */}
              <div style={{ minHeight: 392 }}>
                <AnimatePresence mode="wait">
                  {previewTab === 'inbox' && (
                    <motion.div
                      key="inbox"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.05fr)' }}
                    >
                      {/* Email List */}
                      <div style={{ borderRight: '1px solid rgba(255,255,255,0.1)' }}>
                        <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#82908D' }}>
                          <span>PRIORITY QUEUE (4)</span>
                          <span>SYNCED</span>
                        </div>
                        {PREVIEW_EMAILS.map((em) => {
                          const isSel = em.id === selectedEmail.id
                          return (
                            <button
                              key={em.id}
                              type="button"
                              onClick={() => setSelectedEmailId(em.id)}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '11px 14px',
                                border: 'none',
                                borderBottom: '1px solid rgba(255,255,255,0.07)',
                                borderLeft: isSel ? '2px solid #D5FF54' : '2px solid transparent',
                                background: isSel ? 'rgba(213, 255, 84, 0.08)' : 'transparent',
                                cursor: 'pointer',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 600, color: '#F1EEE6' }}>{em.sender}</span>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#82908D' }}>{em.time}</span>
                              </div>
                              <div style={{ fontSize: 12, color: '#C7CECA', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 6 }}>
                                {em.subject}
                              </div>
                              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                                <span className={`priority-pill priority-${em.priority}`} style={{ fontSize: 9.5, padding: '1px 6px' }}>
                                  <i /> {em.priority}
                                </span>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#82908D', border: '1px solid rgba(255,255,255,0.1)', padding: '1px 6px', borderRadius: 3 }}>
                                  {em.category}
                                </span>
                              </div>
                            </button>
                          )
                        })}
                      </div>

                      {/* Inspector */}
                      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, background: '#111B20' }}>
                        <div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#D5FF54', letterSpacing: '0.06em', marginBottom: 4 }}>
                            INTELLIGENCE · {selectedEmail.category.toUpperCase()}
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: '#F1EEE6', lineHeight: 1.35 }}>
                            {selectedEmail.subject}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#82908D', marginTop: 2 }}>{selectedEmail.role}</div>
                        </div>

                        <div style={{ padding: 10, borderRadius: 6, background: '#172329', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#82908D', marginBottom: 4 }}>AI SUMMARY</div>
                          <div style={{ fontSize: 12, color: '#D8DEDB', lineHeight: 1.5 }}>{selectedEmail.summary}</div>
                        </div>

                        <div style={{ padding: 10, borderRadius: 6, background: 'rgba(230, 107, 78, 0.1)', border: '1px solid rgba(230, 107, 78, 0.25)' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#E66B4E', marginBottom: 3 }}>PRIORITY RATIONALE</div>
                          <div style={{ fontSize: 11.5, color: '#F1EEE6', lineHeight: 1.45 }}>{selectedEmail.reason}</div>
                        </div>

                        <div style={{ padding: 10, borderRadius: 6, background: '#172329', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#82908D', marginBottom: 4 }}>EXTRACTED ACTION</div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#F1EEE6' }}>{selectedEmail.task}</div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#D5FF54', marginTop: 3 }}>
                            Due: {selectedEmail.due}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {previewTab === 'tasks' && (
                    <motion.div
                      key="tasks"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D' }}>EXTRACTED TASKS & DEADLINES</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#D5FF54' }}>4 SOURCE-LINKED</span>
                      </div>
                      {PREVIEW_EMAILS.map((em) => (
                        <div
                          key={em.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 6,
                            background: '#111B20',
                            border: '1px solid rgba(255,255,255,0.1)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#F1EEE6' }}>{em.task}</div>
                            <div style={{ fontSize: 11, color: '#82908D', marginTop: 2 }}>
                              Source: {em.sender} · {em.due}
                            </div>
                          </div>
                          <span className={`priority-pill priority-${em.priority}`} style={{ fontSize: 9.5 }}>
                            <i /> {em.priority}
                          </span>
                        </div>
                      ))}
                    </motion.div>
                  )}

                  {previewTab === 'briefing' && (
                    <motion.div
                      key="briefing"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}
                    >
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#D5FF54' }}>
                        DAILY BRIEFING · SYNTHESIZED 08:00 AM
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#F1EEE6', lineHeight: 1.45 }}>
                        1 critical decision requires sign-off before 2:00 PM; 2 response blockers pending.
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div style={{ padding: 12, borderRadius: 6, background: '#111B20', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#E66B4E', marginBottom: 4 }}>UPCOMING DEADLINES</div>
                          <div style={{ fontSize: 12, color: '#F1EEE6' }}>2:00 PM · Q4 Budget ($145k)</div>
                          <div style={{ fontSize: 12, color: '#C7CECA', marginTop: 3 }}>Wed · Candidate Shortlist</div>
                        </div>
                        <div style={{ padding: 12, borderRadius: 6, background: '#111B20', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#D5FF54', marginBottom: 4 }}>WAITING ON RESPONSE</div>
                          <div style={{ fontSize: 12, color: '#F1EEE6' }}>Sarah Connor (Northstar)</div>
                          <div style={{ fontSize: 12, color: '#C7CECA', marginTop: 3 }}>Marcus Brody (Acme Corp)</div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
                </div>
              </Tilt3DStage>
            </motion.div>
          </div>
        </section>

        {/* INTELLIGENCE WORKBENCH (REPLACES STATIC 4-CARD GRID WITH INTERACTIVE 3D STAGE) */}
        <IntelligenceWorkbench />

        {/* DAILY BRIEFING SECTION (WARM PAPER EDITORIAL CONTRAST) */}
        <section style={{ background: '#F1EEE6', color: '#111B20', borderTop: '1px solid rgba(17,27,32,0.12)', borderBottom: '1px solid rgba(17,27,32,0.12)' }}>
          <div style={{ maxWidth: 1240, margin: '0 auto', padding: '88px 24px', perspective: 1200 }}>
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.4 }}
              style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, marginBottom: 40 }}
            >
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#E66B4E', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10, fontWeight: 600 }}>
                  02 / Executive Synthesis
                </div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 700, letterSpacing: '-0.03em' }}>
                  Your morning briefing, distilled.
                </h2>
              </div>
              <p style={{ fontSize: 14.5, color: '#4A5754', maxWidth: 440, lineHeight: 1.6 }}>
                Instead of scanning 40 overnight threads, review one structured brief linked directly to source emails.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, rotateX: 8, y: 24 }}
              whileInView={{ opacity: 1, rotateX: 0, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              whileHover={{ y: -3 }}
              style={{
                background: '#FAF8F3',
                border: '1px solid rgba(17,27,32,0.16)',
                borderRadius: 10,
                overflow: 'hidden',
                boxShadow: '0 22px 54px rgba(17, 27, 32, 0.1)',
                transformStyle: 'preserve-3d',
              }}
            >
              {/* Dossier Header */}
              <div
                style={{
                  padding: '18px 26px',
                  borderBottom: '1px solid rgba(17,27,32,0.12)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  background: '#EBE7DD',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 600, background: '#111B20', color: '#D5FF54', padding: '3px 9px', borderRadius: 4 }}>
                    BRIEFING · 08:00 UTC
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Executive Summary</span>
                </div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#5A6765' }}>
                  6 THREADS INDEXED · 4 TASKS EXTRACTED
                </span>
              </div>

              {/* Dossier Content */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
                <div style={{ padding: 26, borderRight: '1px solid rgba(17,27,32,0.1)' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#E66B4E', fontWeight: 600, marginBottom: 12 }}>
                    TODAY&apos;S PRIORITIES & DEADLINES
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ paddingBottom: 14, borderBottom: '1px solid rgba(17,27,32,0.08)' }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>Approve Q4 Acquisition Budget ($145,000)</div>
                      <p style={{ fontSize: 13, color: '#4A5754', lineHeight: 1.55 }}>
                        Sarah Connor requires final sign-off before 2:00 PM today to retain the November production slot.
                      </p>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#111B20', marginTop: 6 }}>
                        DEADLINE: TODAY 2:00 PM · EXPLICIT
                      </div>
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>Review Acme Corp Indemnity Revisions</div>
                      <p style={{ fontSize: 13, color: '#4A5754', lineHeight: 1.55 }}>
                        Marcus Brody requested a 30-minute sync tomorrow at 10:00 AM EDT prior to Thursday&apos;s board vote.
                      </p>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#5A6765', marginTop: 6 }}>
                        DEADLINE: TOMORROW 10:00 AM · EXPLICIT
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ padding: 26, borderRight: '1px solid rgba(17,27,32,0.1)' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#5A6765', fontWeight: 600, marginBottom: 12 }}>
                    PENDING TASKS & SUMMARIES
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {[
                      { title: 'Review 4 shortlisted Backend Engineer resumes', meta: 'Elena Rostova · Due Wednesday evening' },
                      { title: 'Confirm AWS September invoice ($2,840.00)', meta: 'AWS Billing · Auto-pay Oct 24' },
                      { title: 'Reply to David Zhang on Saturday dinner', meta: 'Personal · Low urgency' },
                    ].map((t) => (
                      <div key={t.title} style={{ padding: 12, borderRadius: 6, background: '#F1EEE6', border: '1px solid rgba(17,27,32,0.1)' }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{t.title}</div>
                        <div style={{ fontSize: 12, color: '#5A6765', marginTop: 3 }}>{t.meta}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ padding: 26 }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#5A6765', fontWeight: 600, marginBottom: 12 }}>
                    WAITING FOR YOUR RESPONSE
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      { person: 'Sarah Connor', topic: 'Q4 Paid Acquisition Sign-off', status: 'Reply overdue < 4h' },
                      { person: 'Marcus Brody', topic: 'Contract Section 4.2 Sync', status: 'Awaiting slot confirmation' },
                      { person: 'Elena Rostova', topic: 'Senior Backend Shortlist', status: 'Awaiting feedback' },
                    ].map((w) => (
                      <div key={w.person} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid rgba(17,27,32,0.08)' }}>
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{w.person}</div>
                          <div style={{ fontSize: 12, color: '#5A6765' }}>{w.topic}</div>
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#E66B4E', fontWeight: 600 }}>{w.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ARCHITECTURE SECTION (SCROLL-DRIVEN PIPELINE STAGE) */}
        <ArchitectureScrollStage />

        {/* EVALUATION SECTION */}
        <section id="evaluation" style={{ maxWidth: 1240, margin: '0 auto', padding: '92px 24px', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.4 }}
            style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, marginBottom: 36 }}
          >
            <div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#D5FF54', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
                04 / Verified Benchmarks
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 700, letterSpacing: '-0.03em' }}>
                Built for accuracy you can audit.
              </h2>
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                padding: '8px 12px',
                borderRadius: 6,
                background: '#172329',
                border: '1px solid rgba(255,255,255,0.14)',
                color: '#C7CECA',
              }}
            >
              Verified internal benchmark suite (6-thread evaluation)
            </div>
          </motion.div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              borderTop: '1px solid rgba(255,255,255,0.12)',
              borderLeft: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            {EVALUATION_METRICS.map((m, idx) => (
              <motion.div
                key={m.label}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.05 }}
                style={{
                  padding: '24px 22px',
                  borderRight: '1px solid rgba(255,255,255,0.12)',
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <div style={{ fontSize: 12.5, color: '#82908D', marginBottom: 10 }}>{m.label}</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 700, color: m.value === 100 ? '#D5FF54' : '#F1EEE6', letterSpacing: '-0.03em' }}>
                  <CountUpNumber target={m.value} suffix={m.suffix} decimals={m.decimals} />
                </div>
                <div style={{ height: 4, borderRadius: 4, background: 'rgba(255,255,255,0.08)', marginTop: 12, overflow: 'hidden' }}>
                  <motion.div
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: m.value / 100 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ duration: 0.7, ease: 'easeOut' }}
                    style={{
                      height: '100%',
                      transformOrigin: '0% 50%',
                      background: m.value === 100 ? '#D5FF54' : '#E66B4E',
                    }}
                  />
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#82908D', marginTop: 8 }}>{m.note}</div>
              </motion.div>
            ))}
          </div>

          <p style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: '#82908D', marginTop: 18, lineHeight: 1.6 }}>
            Note: Results reflect verified measurements across our internal six-scenario benchmark suite for structured extraction and task reliability.
          </p>
        </section>

        {/* SECURITY TRUST LEDGER */}
        <SecurityTrustLedger />

        {/* FINAL CTA */}
        <section style={{ maxWidth: 1240, margin: '0 auto', padding: '96px 24px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.35 }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                padding: '6px 14px 6px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              <MailMindMascot size={40} withBackdrop={false} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#F1EEE6', letterSpacing: '0.04em' }}>
                Meet MailMind · Your AI Email Assistant
              </span>
            </motion.div>
          </div>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(36px, 5vw, 56px)',
              fontWeight: 700,
              letterSpacing: '-0.035em',
              color: '#F1EEE6',
              marginBottom: 18,
            }}
          >
            Less inbox. More intention.
          </h2>
          <p style={{ fontSize: 16, color: '#82908D', maxWidth: 500, margin: '0 auto 30px' }}>
            Connect your Google Workspace account in seconds and let MailMind organize priorities, tasks, deadlines, and replies for your workday.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleExplore}
              style={{
                height: 46,
                padding: '0 24px',
                borderRadius: 6,
                border: 'none',
                background: '#D5FF54',
                color: '#111B20',
                fontSize: 14,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              {isLoggedIn ? 'Open Workspace' : 'Start Free with Google'} <ArrowRight size={15} />
            </button>
          </div>
        </section>

        {/* FOOTER */}
        <footer style={{ borderTop: '1px solid rgba(255,255,255,0.12)', background: '#0E161A' }}>
          <div
            style={{
              maxWidth: 1240,
              margin: '0 auto',
              padding: '28px 24px',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              fontSize: 13,
              color: '#82908D',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <MailMindLogo tone="dark" variant="horizontal" size={26} showTm />
              <span>·</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>AI Email Intelligence & Productivity Assistant</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <a href="#features" style={{ color: '#F1EEE6', textDecoration: 'none' }}>Features</a>
              <a href="#security" style={{ color: '#F1EEE6', textDecoration: 'none' }}>Security</a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault()
                  openLegal('privacy')
                }}
                style={{ color: '#C7CECA', textDecoration: 'none' }}
              >
                Privacy
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault()
                  openLegal('terms')
                }}
                style={{ color: '#C7CECA', textDecoration: 'none' }}
              >
                Terms
              </a>
              <button
                type="button"
                onClick={() => setDocsOpen(true)}
                style={{ background: 'none', border: 'none', color: '#F1EEE6', cursor: 'pointer', font: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <BookOpen size={14} /> Product Guide
              </button>
              <button
                type="button"
                onClick={() => setBrandKitOpen(true)}
                style={{ background: 'none', border: 'none', color: '#D5FF54', cursor: 'pointer', font: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                Brand Identity
              </button>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>© 2026 MailMind Inc.</span>
            </div>
          </div>
        </footer>

        {/* PRODUCT GUIDE MODAL */}
        {docsOpen && (
          <div className="modal-backdrop" role="presentation" onMouseDown={() => setDocsOpen(false)}>
            <section
              className="modal-box"
              style={{ maxWidth: 660 }}
              role="dialog"
              aria-modal="true"
              aria-label="MailMind Product Guide"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BookOpen size={16} color="#D5FF54" />
                  <h2>MailMind Workspace Guide</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDocsOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#82908D', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body" style={{ fontSize: 13.5, color: '#C7CECA', lineHeight: 1.65 }}>
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#D5FF54', marginBottom: 4 }}>1. CONNECT & TRIAGE</div>
                  <p>
                    Sign in with Google OAuth 2.0 to connect your Gmail and Google Calendar. Incoming threads are classified automatically, ranked by urgency with transparent explanations, and linked directly to extracted tasks and deadlines.
                  </p>
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#D5FF54', marginBottom: 4 }}>2. AI COPILOT & AUTOMATION</div>
                  <p>
                    Use the built-in MailMind AI Agent to summarize priority mail, ask analytics questions across your inbox, schedule Google Calendar meetings, create VIP sender rules, and prepare contextual reply drafts that wait for your explicit confirmation before sending.
                  </p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: '#82908D' }}>
                    Protected by Google OAuth 2.0 & AES-256 Token Encryption
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDocsOpen(false)
                      handleExplore()
                    }}
                    className="mm-btn mm-btn-primary"
                  >
                    Launch Workspace <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* BRAND IDENTITY MODAL */}
        {brandKitOpen && (
          <div className="modal-backdrop" role="presentation" onMouseDown={() => setBrandKitOpen(false)}>
            <section
              className="modal-box"
              style={{ maxWidth: 760 }}
              role="dialog"
              aria-modal="true"
              aria-label="MailMind Brand Identity System"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MailMindLogo tone="dark" variant="symbol" size={24} />
                  <h2>MailMind Brand Identity System</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setBrandKitOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#82908D', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
                <BrandGuidelinesPanel />
              </div>
            </section>
          </div>
        )}
      </div>
    </MotionConfig>
  )
}
