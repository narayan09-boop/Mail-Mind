import { useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useMotionValue, useSpring, useTransform } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Inbox,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { ColdEmailCrowdHero, OPEN_PEEPS, type Reach } from '@/components/ui/cold-email-crowd-hero'
import { MailMindLogo } from './BrandSystem'
import { MILO_AVATAR_URL, MiloAvatar } from './MiloMascot'

interface LandingPageProps {
  onGoogleLogin: () => void
  onGoToDashboard?: () => void
  isLoggedIn?: boolean
  authError?: string
}

const MAILMIND_CROWD_DATA: Reach[] = [
  {
    tag: 'Clutter',
    tc: 'caution',
    signal: '42 unread promo & newsletter threads',
    lab: 'AI · Cleanup',
    line: 'Archiving 42 digests & clearing inbox noise —',
    rtag: 'Cleaned',
    rc: 'route',
    reply: 'Inbox cleaned · 42 promos archived',
  },
  {
    tag: 'Urgent',
    tc: 'route',
    signal: 'Sarah needs Q4 budget sign-off by 2:00 PM',
    lab: 'AI · Priority',
    line: 'Flagged critical + drafted approval reply —',
    rtag: 'Ready',
    rc: 'route',
    reply: 'Draft ready · Task added for 2:00 PM',
  },
  {
    tag: 'Calendar',
    tc: 'caution',
    signal: 'Marcus proposed contract sync Thu 10 AM',
    lab: 'AI · Calendar',
    line: 'Synced slot directly with Google Calendar —',
    rtag: 'Booked',
    rc: 'plain',
    reply: 'Two-way Calendar event confirmed Thu 10 AM',
  },
  {
    tag: 'Invoice',
    tc: 'plain',
    signal: 'AWS Cloud Invoice $2,840.00 due Oct 24',
    lab: 'AI · Extract',
    line: 'Logged due date & organized under Finance —',
    rtag: 'Tracked',
    rc: 'caution',
    reply: 'Bill tracked · Reminder set before Oct 24',
  },
  {
    tag: 'VIP Reply',
    tc: 'route',
    signal: 'Elena shared 4 senior engineer profiles',
    lab: 'AI · First line',
    line: 'Thanks Elena — reviewed the shortlist and —',
    rtag: 'Approved',
    rc: 'route',
    reply: 'Great, let’s schedule interviews Tuesday!',
  },
]

const MILO_DEMOS = [
  {
    id: 'clean',
    prompt: 'Hey Milo, sweep away all promo clutter',
    chip: 'Clean 42 promos',
    bubble: 'Done! Swept 42 promos out of Primary.',
    status: 'Inbox Cleared · 42 Archived',
    detail: 'I checked every promo & newsletter, kept your receipts searchable, and left only 3 real human conversations in Primary.',
    followUp: 'Auto-archive future promos? [One click to enable]',
  },
  {
    id: 'urgent',
    prompt: "Who's waiting on my reply right now?",
    chip: 'Spot urgent replies',
    bubble: 'Sarah needs a sign-off before 2:00 PM!',
    status: '2 Priority Drafts Waiting for You',
    detail: 'Sarah Connor (VP Marketing) needs Q4 budget approval today, and Marcus asked to confirm Thursday 10 AM.',
    followUp: 'I drafted both human-sounding replies — nothing sends until you click Send.',
  },
  {
    id: 'calendar',
    prompt: 'Book a 30-min catch-up tomorrow at 3 PM',
    chip: 'Book Calendar slot',
    bubble: 'Slot looks open — ready to add to Google Calendar!',
    status: 'Two-Way Calendar Sync Ready',
    detail: 'Checked your primary Google Calendar from 2:00–5:00 PM tomorrow. 3:00–3:30 PM is wide open with zero conflicts.',
    followUp: 'Event synced directly to Google Calendar with invite ready.',
  },
  {
    id: 'brief',
    prompt: 'Give me my calm morning briefing',
    chip: 'Morning briefing',
    bubble: "Here's your calm 20-second game plan!",
    status: '3 Focus Items · Zero Buried Surprises',
    detail: '1 urgent approval today, 1 AWS invoice reminder for Oct 24, and 2 interviews scheduled on your calendar this week.',
    followUp: 'Take a breath — I am keeping watch for new urgent mail.',
  },
]

const CLEANUP_SAMPLES = [
  {
    id: 'em_001',
    sender: 'Sarah Connor',
    role: 'VP Marketing · Northstar',
    peepIndex: 2,
    subject: 'Urgent: Q4 Marketing Campaign Sign-off Needed',
    time: '09:30 AM',
    badge: 'Urgent · Work',
    action: 'Flagged as Critical + Reply Drafted',
    reason: 'Explicit same-day 2:00 PM deadline with $145,000 allocation blocking production.',
    summary: 'Requests approval on revised Q4 paid acquisition budget ($145,000) before 2:00 PM today.',
    draft: 'Hi Sarah — approved the $145,000 Q4 allocation on my end. Feel free to lock the November slot.',
  },
  {
    id: 'em_002',
    sender: 'Daily SaaS Digest + 41 more',
    role: 'Promotions & Bulk Newsletters',
    peepIndex: 5,
    subject: 'Weekly Growth Roundup, Product Launches & Receipts',
    time: '08:14 AM',
    badge: 'Noise · Cleaned',
    action: 'Auto-Archived 42 Low-Signal Threads',
    reason: 'Bulk marketing senders and recurring digests with zero required human response.',
    summary: '42 promotional and digest emails grouped, summarized in one line, and cleared out of primary inbox.',
    draft: 'No reply needed. Rule saved: Keep future digests cleanly archived out of Primary.',
  },
  {
    id: 'em_003',
    sender: 'Marcus Brody',
    role: 'General Counsel · Acme Corp',
    peepIndex: 14,
    subject: 'Contract Revisions Review: Acme Partnership',
    time: 'Yesterday',
    badge: 'Calendar · Synced',
    action: 'Synced to Google Calendar (Thu 10:00 AM)',
    reason: 'Proposed 30-minute legal alignment call ahead of Thursday board vote.',
    summary: 'Section 4.2 indemnity edits completed; event kept in two-way sync with Google Calendar.',
    draft: 'Hi Marcus — Thursday at 10:00 AM works well. Added to my calendar and looking forward to syncing.',
  },
  {
    id: 'em_004',
    sender: 'Amazon Web Services',
    role: 'Billing Notification',
    peepIndex: 7,
    subject: 'AWS Cloud Invoice ($2,840.00 Due Oct 24)',
    time: 'Mon',
    badge: 'Finance · Extracted',
    action: 'Task Created · Verify Account Balance',
    reason: 'Scheduled infrastructure charge ($2,840.00) with explicit Oct 24 due date.',
    summary: 'Monthly billing statement parsed cleanly and indexed under Finance without cluttering active mail.',
    draft: 'No reply needed. Action item logged: Verify AWS billing balance ahead of Oct 24 auto-pay.',
  },
]

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: Inbox,
    title: 'Connect Gmail in one click',
    desc: 'Authorize with Google OAuth 2.0. MailMind immediately reads unread noise, newsletters, VIP threads, and upcoming invites.',
  },
  {
    step: '02',
    icon: Trash2,
    title: 'Sweep the crowd cleanly',
    desc: 'Low-value promos and automated blasts are archived in batches while real people, blockers, and bills stay front and center.',
  },
  {
    step: '03',
    icon: Calendar,
    title: 'Sync Calendar & approve replies',
    desc: 'Meetings sync two-way with Google Calendar, deadlines turn into tracked tasks, and AI drafts wait for your final send click.',
  },
]

const METRIC_CARDS = [
  { value: '100%', label: 'Task & Deadline Capture', note: 'Every explicit date and commitment extracted with source link' },
  { value: '9', label: 'Inbox Domains Routed', note: 'Work, Meetings, Finance, Applications, Promotions & more' },
  { value: '2-Way', label: 'Google Calendar Sync', note: 'Edits in Google Calendar stay synchronized in MailMind' },
  { value: '0', label: 'Unapproved Auto-Sends', note: 'Every AI draft stops for human review unless you send it' },
]

const LEGAL_META = {
  effectiveDate: 'December 5, 2026',
  productName: 'MailMind',
  domain: 'https://mail-mind-phi.vercel.app',
  contactEmail: 'nk09092004@gmail.com',
}

const PRIVACY_SECTIONS = [
  {
    title: '1. Scope & Data Controller',
    body: 'This Privacy Policy explains how MailMind ("we", "our", "us") collects, uses, protects, and deletes personal information when you access https://mail-mind-phi.vercel.app and connect your Google Workspace or Gmail account. For any privacy inquiries, contact nk09092004@gmail.com.',
  },
  {
    title: '2. Google User Data & OAuth 2.0 Scopes Accessed',
    body: 'MailMind accesses your Google account strictly upon your explicit Google OAuth 2.0 consent and only requests permissions required for core product features: userinfo.email and userinfo.profile (account identity); gmail.modify and gmail.compose / gmail.send (reading threads for priority classification, cleanup, archiving, starring, draft management, and explicitly user-confirmed email sending); and calendar.readonly / calendar.events (displaying and two-way synchronizing meetings with Google Calendar).',
  },
  {
    title: '3. Purpose of Processing',
    body: 'We process authorized mailbox and calendar data exclusively to deliver user-facing workspace features: categorizing mail, calculating transparent priority scores, extracting tasks and deadlines, generating executive briefings, preparing tone-calibrated reply drafts, and syncing scheduled events with Google Calendar.',
  },
  {
    title: '4. Google API Services User Data Policy (Limited Use)',
    body: "MailMind's use and transfer to any other app of information received from Google APIs adheres strictly to the Google API Services User Data Policy, including the Limited Use requirements. We do not sell Google user data, use private emails or calendar records for advertising, transfer data to data brokers, or allow human inspection except with your explicit consent, for security abuse investigation, or where required by law.",
  },
  {
    title: '5. AI Processing & Zero Third-Party Model Training',
    body: 'When you request an AI summary, draft, inbox cleanup, or calendar action, relevant thread context is transmitted over encrypted TLS solely to generate your response. Your private Google Workspace data is never used to train foundation or third-party advertising models.',
  },
  {
    title: '6. Security Controls & Token Encryption',
    body: 'All Google OAuth access and refresh tokens are encrypted at rest using AES-Fernet symmetric encryption prior to database persistence. Sessions use signed tokens over HTTPS, generated replies remain un-dispatched drafts until you explicitly confirm sending, and incoming email HTML/text is treated as untrusted input with prompt-injection defenses.',
  },
  {
    title: '7. Data Retention, Revocation & Deletion',
    body: 'We retain synced workspace data only while your account remains active. You can disconnect your Gmail and Calendar integration anytime inside MailMind Settings, revoke access immediately via Google Account Security (myaccount.google.com/permissions), or request permanent account and data deletion by emailing nk09092004@gmail.com (processed within 7 business days).',
  },
  {
    title: '8. Sub-Processors & Hosting Infrastructure',
    body: 'MailMind operates on encrypted cloud infrastructure providers strictly as technical processors bound by confidentiality and security safeguards solely to host the application and process your explicit workspace actions.',
  },
  {
    title: '9. Changes to This Policy',
    body: 'If we make material updates to how we process Google user data or our privacy practices, we will update the Effective Date above and surface prominent notice before new scopes or uses take effect.',
  },
]

const TERMS_SECTIONS = [
  {
    title: '1. Acceptance of Terms',
    body: 'By accessing or using MailMind at https://mail-mind-phi.vercel.app or connecting a Gmail / Google Workspace account, you agree to be bound by these Terms of Service, our Privacy Policy, and all applicable Google Workspace acceptable use rules.',
  },
  {
    title: '2. Service Description & Permissions',
    body: 'MailMind provides AI-assisted email organization, bulk clutter cleanup, priority triage, deadline/task extraction, draft composition, executive briefings, and interactive two-way Google Calendar synchronization.',
  },
  {
    title: '3. Account Security & User Conduct',
    body: 'You are responsible for maintaining control of your authenticated Google session and ensuring that your use of MailMind complies with anti-spam laws (including CAN-SPAM and GDPR) and does not transmit unlawful, abusive, or automated unsolicited bulk messages.',
  },
  {
    title: '4. Human-in-the-Loop Responsibility',
    body: 'MailMind generates suggested classifications, summaries, replies, and calendar actions as productivity assistance. You remain solely responsible for reviewing and explicitly confirming recipients, wording, attachments, archive/delete actions, and calendar invitations prior to execution.',
  },
  {
    title: '5. Ownership of Your Data',
    body: 'You retain 100% ownership and intellectual property rights over all emails, attachments, drafts, tasks, rules, and calendar events connected to or created within your MailMind workspace.',
  },
  {
    title: '6. AI Output Disclaimer',
    body: 'AI-generated summaries, priority scores, and drafts may occasionally omit nuance or contain inaccuracies. MailMind does not provide legal, financial, or medical advice; always verify time-sensitive commitments and critical communications directly against source threads.',
  },
  {
    title: '7. Service Availability & Termination',
    body: 'We strive for high reliability, but MailMind is provided on an "as is" and "as available" basis without warranties of uninterrupted uptime. You may stop using MailMind and revoke Google OAuth permissions at any time.',
  },
  {
    title: '8. Limitation of Liability & Contact',
    body: 'To the maximum extent permitted by applicable law, MailMind and its operators shall not be liable for indirect, incidental, special, or consequential damages arising out of your use of or inability to use the service. Support or legal notices may be sent to nk09092004@gmail.com.',
  },
]

function MailMindHeroBrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
      <rect width="64" height="64" rx="16" fill="#2e7d5b" />
      <path
        d="M15 44V22.5C15 19.6 18.4 18 20.6 19.9L32 29.6V38L21.5 29.1V44C21.5 45.4 20.4 46.5 19 46.5H17.5C16.1 46.5 15 45.4 15 44Z"
        fill="#FFFFFF"
      />
      <path
        d="M42.5 44V29.1L49 23.5V44C49 45.4 47.9 46.5 46.5 46.5H45C43.6 46.5 42.5 45.4 42.5 44Z"
        fill="#FFFFFF"
      />
      <path
        d="M32 29.6L43.4 19.9C45.6 18 49 19.6 49 22.5V23.5L32 38V29.6Z"
        fill="#b5d98c"
      />
    </svg>
  )
}

function MailMindBeaconMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <path
        d="M10 47V20.5C10 16.9 14.1 14.9 16.9 17.3L32 30.2V40.4L18.8 29.1V47C18.8 48.7 17.4 50 15.8 50H13C11.3 50 10 48.7 10 47Z"
        fill="#FFFFFF"
      />
      <path
        d="M45.2 47V29.1L54 21.6V47C54 48.7 52.7 50 51 50H48.2C46.6 50 45.2 48.7 45.2 47Z"
        fill="#FFFFFF"
      />
      <path
        d="M32 30.2L47.1 17.3C49.9 14.9 54 16.9 54 20.5V21.6L32 40.4V30.2Z"
        fill="#cfe4d8"
      />
    </svg>
  )
}

export function LandingPage({
  onGoogleLogin,
  onGoToDashboard,
  isLoggedIn = false,
  authError = '',
}: LandingPageProps) {
  const [selectedSampleId, setSelectedSampleId] = useState(CLEANUP_SAMPLES[0].id)
  const [selectedMiloId, setSelectedMiloId] = useState(MILO_DEMOS[0].id)
  const [hoveredStep, setHoveredStep] = useState<number | null>(null)
  const [activeSecBadge, setActiveSecBadge] = useState(0)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)

  const ctaMouseX = useMotionValue(0)
  const ctaParallaxLeft = useSpring(useTransform(ctaMouseX, [-1, 1], [-14, 14]), { stiffness: 120, damping: 18 })
  const ctaParallaxRight = useSpring(useTransform(ctaMouseX, [-1, 1], [14, -14]), { stiffness: 120, damping: 18 })

  const SECURITY_QUOTES = [
    'Humans stay in control',
    'Tokens encrypted with AES-Fernet',
    'Zero silent background sends',
  ]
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

  const handleExplore = () => {
    if (isLoggedIn && onGoToDashboard) {
      onGoToDashboard()
      return
    }
    setLoadingGoogle(true)
    onGoogleLogin()
  }

  const scrollToFeatures = () => {
    document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })
  }

  const selectedSample = CLEANUP_SAMPLES.find((item) => item.id === selectedSampleId) ?? CLEANUP_SAMPLES[0]
  const selectedMilo = MILO_DEMOS.find((item) => item.id === selectedMiloId) ?? MILO_DEMOS[0]

  if (legalView) {
    const isPrivacy = legalView === 'privacy'
    return (
      <MotionConfig reducedMotion="user">
        <div style={{ minHeight: '100vh', background: '#f5f9f4', color: '#37352f', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <header
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 50,
              background: 'rgba(245, 249, 244, 0.92)',
              backdropFilter: 'blur(10px)',
              borderBottom: '1px solid rgba(55,53,47,0.1)',
            }}
          >
            <div style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <button
                type="button"
                onClick={() => openLegal(null)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontWeight: 700, fontSize: 19, color: '#37352f' }}
              >
                <MailMindHeroBrandMark size={26} />
                MailMind
              </button>
              <button
                type="button"
                onClick={() => openLegal(null)}
                style={{
                  height: 38,
                  padding: '0 16px',
                  borderRadius: 10,
                  border: '1px solid rgba(55,53,47,0.12)',
                  background: '#ffffff',
                  color: '#37352f',
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Back to MailMind
              </button>
            </div>
          </header>

          <main style={{ maxWidth: 820, margin: '0 auto', padding: '64px 24px 96px', color: '#504e49', lineHeight: 1.75 }}>
            <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5, color: '#2e7d5b', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
              {isPrivacy ? 'LEGAL / PRIVACY POLICY' : 'LEGAL / TERMS OF SERVICE'}
            </div>
            <h1 style={{ fontFamily: '"Source Serif 4", Georgia, serif', fontSize: 'clamp(32px, 4vw, 46px)', fontWeight: 400, color: '#37352f', marginBottom: 14 }}>
              {isPrivacy ? 'MailMind Privacy Policy' : 'MailMind Terms of Service'}
            </h1>
            <p style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12, color: '#6b6a65', marginBottom: 24 }}>
              Effective Date: {LEGAL_META.effectiveDate} · Application: {LEGAL_META.domain} · Contact: {LEGAL_META.contactEmail}
            </p>

            <div style={{ display: 'inline-flex', gap: 6, padding: 4, borderRadius: 999, background: '#e6f1eb', marginBottom: 28 }}>
              <button
                type="button"
                onClick={() => openLegal('privacy')}
                style={{
                  padding: '7px 16px',
                  borderRadius: 999,
                  border: 'none',
                  background: isPrivacy ? '#2e7d5b' : 'transparent',
                  color: isPrivacy ? '#ffffff' : '#256b4c',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openLegal('terms')}
                style={{
                  padding: '7px 16px',
                  borderRadius: 999,
                  border: 'none',
                  background: !isPrivacy ? '#2e7d5b' : 'transparent',
                  color: !isPrivacy ? '#ffffff' : '#256b4c',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Terms of Service
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 22, fontSize: 15 }}>
              {(isPrivacy ? PRIVACY_SECTIONS : TERMS_SECTIONS).map((sec) => (
                <section
                  key={sec.title}
                  style={{
                    background: '#ffffff',
                    border: '1px solid rgba(55,53,47,0.09)',
                    borderRadius: 14,
                    padding: '20px 22px',
                  }}
                >
                  <h2 style={{ fontSize: 17, fontWeight: 600, color: '#37352f', marginBottom: 6 }}>{sec.title}</h2>
                  <p style={{ color: '#504e49', lineHeight: 1.7 }}>{sec.body}</p>
                </section>
              ))}
            </div>
          </main>
        </div>
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div style={{ minHeight: '100vh', background: '#f5f9f4', color: '#37352f', fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' }}>
        {authError && (
          <div
            style={{
              background: '#fbf3db',
              borderBottom: '1px solid #ead89f',
              color: '#7a5a12',
              padding: '10px 24px',
              fontSize: 13.5,
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <ShieldCheck size={16} />
            <span>Authentication notice: {authError}</span>
          </div>
        )}

        {/* HERO WITH OPEN PEEPS CROWD & LIVE TRIAGE BEAMS */}
        <section id="product">
          <ColdEmailCrowdHero
            brand="MailMind"
            kicker="MEET MILO · YOUR AI MAIL MANAGER"
            headlineStart={['Fed', 'up', 'with', 'mails?']}
            headlineSecond={[]}
            headlineEm={['Leave', 'it', 'to', 'Milo.']}
            lead="Fed up with managing thousands of unread emails, promos, and buried deadlines? Leave it to Milo—your personal mail-managing pal who clears the noise, syncs Google Calendar, and drafts replies you approve."
            primaryCtaLabel={isLoggedIn ? 'Open MailMind Workspace' : 'Try Milo Free with Google'}
            secondaryCtaLabel="See how Milo works"
            signInLabel={isLoggedIn ? 'Workspace' : 'Sign in'}
            navCtaLabel={isLoggedIn ? 'Open App' : 'Try Milo'}
            primaryLoading={loadingGoogle}
            onPrimaryCta={handleExplore}
            onSecondaryCta={scrollToFeatures}
            onSignIn={handleExplore}
            navLinks={[
              { label: 'Meet Milo', href: '#milo' },
              { label: 'Cleanup', href: '#features' },
              { label: 'How it works', href: '#workflow' },
              { label: 'Reliability', href: '#evaluation' },
              { label: 'Security', href: '#security' },
              { label: 'Guide', onClick: () => setDocsOpen(true) },
            ]}
            logoNode={<MailMindHeroBrandMark size={26} />}
            beaconMarkNode={<MailMindBeaconMark />}
            data={MAILMIND_CROWD_DATA}
          />
        </section>

        {/* MEET MILO — INTERACTIVE BRAND COMPANION SECTION */}
        <section id="milo" style={{ background: '#f5f9f4', borderTop: '1px solid rgba(55,53,47,0.08)' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '80px 24px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: 32,
                alignItems: 'center',
                background: '#ffffff',
                borderRadius: 24,
                border: '1px solid rgba(55,53,47,0.1)',
                padding: 'clamp(24px, 4vw, 44px)',
                boxShadow: '0 24px 56px -34px rgba(30,40,35,0.22)',
              }}
            >
              {/* Left: Animated Interactive Milo Mascot Card */}
              <div
                style={{
                  position: 'relative',
                  borderRadius: 20,
                  background: 'linear-gradient(155deg, #eef6f0 0%, #f5f9f4 60%, #e7f2f7 100%)',
                  border: '1px solid rgba(46,125,91,0.16)',
                  padding: '28px 24px 0',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  overflow: 'hidden',
                  minHeight: 340,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, zIndex: 2 }}>
                  <motion.span
                    animate={{ scale: [1, 1.25, 1] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ width: 8, height: 8, borderRadius: '50%', background: '#2e7d5b' }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#256b4c', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    Milo · Active Mail Manager
                  </span>
                </div>

                {/* Live reactive speech bubble from Milo */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={selectedMilo.id}
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.22 }}
                    style={{
                      background: '#ffffff',
                      border: '1px solid rgba(46,125,91,0.2)',
                      borderRadius: 16,
                      padding: '10px 16px',
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: '#256b4c',
                      boxShadow: '0 10px 24px -14px rgba(30,40,35,0.28)',
                      textAlign: 'center',
                      maxWidth: 290,
                      zIndex: 2,
                    }}
                  >
                    “{selectedMilo.bubble}”
                  </motion.div>
                </AnimatePresence>

                <motion.div
                  key={`milo-pose-${selectedMilo.id}`}
                  initial={{ y: 10, scale: 0.96 }}
                  animate={{ y: [0, -7, 0], rotate: [-1.8, 1.8, -1.8], scale: 1 }}
                  transition={{
                    y: { duration: 3.1, repeat: Infinity, ease: 'easeInOut' },
                    rotate: { duration: 4.0, repeat: Infinity, ease: 'easeInOut' },
                    scale: { type: 'spring', stiffness: 320, damping: 20 },
                  }}
                  whileHover={{ scale: 1.07, y: -10 }}
                  whileTap={{ scale: 0.95, y: -14 }}
                  style={{ cursor: 'pointer', marginTop: 'auto', paddingTop: 10 }}
                  onClick={() => {
                    const idx = MILO_DEMOS.findIndex((d) => d.id === selectedMilo.id)
                    setSelectedMiloId(MILO_DEMOS[(idx + 1) % MILO_DEMOS.length].id)
                  }}
                  title="Click Milo to see his next superpower!"
                >
                  <img
                    src={MILO_AVATAR_URL}
                    alt="Milo, MailMind's friendly mail manager"
                    style={{ width: 200, height: 220, objectFit: 'contain', display: 'block' }}
                  />
                </motion.div>
              </div>

              {/* Right: Interactive "Try Milo" Prompt Switcher */}
              <div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: '#e6f1eb',
                    color: '#256b4c',
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    marginBottom: 14,
                  }}
                >
                  <Sparkles size={13} /> Meet Milo
                </span>
                <h2
                  style={{
                    fontFamily: '"Source Serif 4", Georgia, serif',
                    fontSize: 'clamp(28px, 3.6vw, 42px)',
                    fontWeight: 400,
                    letterSpacing: '-0.025em',
                    lineHeight: 1.12,
                    color: '#37352f',
                    marginBottom: 10,
                  }}
                >
                  Your own mail-managing pal.
                </h2>
                <p style={{ fontSize: 15.5, lineHeight: 1.6, color: '#6b6a65', marginBottom: 20 }}>
                  Fed up of managing your mail every morning? Leave it to Milo. Tap a request below to watch how Milo handles your inbox and alerts you before anything important slips:
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
                  {MILO_DEMOS.map((demo) => {
                    const active = demo.id === selectedMilo.id
                    return (
                      <motion.button
                        key={demo.id}
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setSelectedMiloId(demo.id)}
                        style={{
                          padding: '8px 14px',
                          borderRadius: 999,
                          border: active ? '1.5px solid #2e7d5b' : '1px solid rgba(55,53,47,0.14)',
                          background: active ? '#2e7d5b' : '#fafbfa',
                          color: active ? '#ffffff' : '#37352f',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                          transition: 'all 0.16s ease',
                        }}
                      >
                        {demo.chip}
                      </motion.button>
                    )
                  })}
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={selectedMilo.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    style={{
                      borderRadius: 16,
                      background: '#f5f9f4',
                      border: '1px solid rgba(46,125,91,0.18)',
                      padding: 18,
                      marginBottom: 20,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <MiloAvatar size={28} mood="calm" interactive={false} />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#256b4c' }}>{selectedMilo.status}</span>
                    </div>
                    <p style={{ fontSize: 14, color: '#37352f', lineHeight: 1.55, marginBottom: 8 }}>
                      {selectedMilo.detail}
                    </p>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#2e7d5b' }}>
                      ✓ {selectedMilo.followUp}
                    </div>
                  </motion.div>
                </AnimatePresence>

                <button
                  type="button"
                  onClick={handleExplore}
                  disabled={loadingGoogle}
                  style={{
                    height: 44,
                    padding: '0 20px',
                    borderRadius: 12,
                    border: 'none',
                    background: '#14202a',
                    color: '#ffffff',
                    fontSize: 14,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  {isLoggedIn ? 'Talk to Milo in Workspace' : loadingGoogle ? 'Connecting…' : 'Try Milo Free with Google'}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE INBOX CLEANUP PREVIEW */}
        <section id="features" style={{ background: '#ffffff', borderTop: '1px solid rgba(55,53,47,0.08)', borderBottom: '1px solid rgba(55,53,47,0.08)' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '88px 24px' }}>
            <div style={{ maxWidth: 680, marginBottom: 40 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 12px',
                  borderRadius: 999,
                  background: '#e6f1eb',
                  color: '#256b4c',
                  fontSize: 12,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  marginBottom: 14,
                }}
              >
                <Sparkles size={13} /> Inbox Triage Workbench
              </span>
              <h2
                style={{
                  fontFamily: '"Source Serif 4", Georgia, serif',
                  fontSize: 'clamp(30px, 4vw, 46px)',
                  fontWeight: 400,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.12,
                  color: '#37352f',
                  marginBottom: 12,
                }}
              >
                Clear the noise. Keep the humans.
              </h2>
              <p style={{ fontSize: 16.5, lineHeight: 1.65, color: '#6b6a65' }}>
                Click any incoming message below to see how MailMind separates 42+ noisy newsletters from real decisions, deadlines, and calendar invites.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: 24,
                alignItems: 'stretch',
              }}
            >
              {/* Left list: Simulated cluttered stream with Open Peeps avatars */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {CLEANUP_SAMPLES.map((item) => {
                  const active = item.id === selectedSample.id
                  const peepUrl = OPEN_PEEPS[item.peepIndex % OPEN_PEEPS.length]
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileHover={{ x: 3 }}
                      transition={{ duration: 0.18 }}
                      onClick={() => setSelectedSampleId(item.id)}
                      style={{
                        textAlign: 'left',
                        padding: '14px 18px',
                        borderRadius: 14,
                        border: active ? '1.5px solid #2e7d5b' : '1px solid rgba(55,53,47,0.1)',
                        background: active ? '#f5f9f4' : '#ffffff',
                        cursor: 'pointer',
                        transition: 'border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease',
                        boxShadow: active ? '0 10px 26px -14px rgba(46,125,91,0.35)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                      }}
                    >
                      <motion.div
                        animate={
                          active
                            ? { y: [0, -3, 0], rotate: [-2, 2, -2] }
                            : { y: [0, -1.5, 0] }
                        }
                        transition={{
                          duration: active ? 2.4 : 3.4,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                        style={{
                          position: 'relative',
                          width: 44,
                          height: 44,
                          borderRadius: '50%',
                          background: active ? '#e6f1eb' : '#f4f6f4',
                          border: active ? '1.5px solid #2e7d5b' : '1px solid rgba(55,53,47,0.1)',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        <img
                          src={peepUrl}
                          alt=""
                          style={{
                            width: '100%',
                            height: '125%',
                            objectFit: 'cover',
                            objectPosition: '50% 10%',
                            filter: item.id === 'em_002' ? 'contrast(0.55) opacity(0.75)' : 'none',
                          }}
                        />
                        {active && (
                          <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: [1, 1.15, 1] }}
                            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                            style={{
                              position: 'absolute',
                              right: -1,
                              bottom: -1,
                              width: 16,
                              height: 16,
                              borderRadius: '50%',
                              background: '#2e7d5b',
                              color: '#ffffff',
                              display: 'grid',
                              placeItems: 'center',
                              border: '2px solid #ffffff',
                            }}
                          >
                            <Check size={9} strokeWidth={3} />
                          </motion.span>
                        )}
                      </motion.div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#37352f' }}>{item.sender}</span>
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: active ? '#2e7d5b' : '#e6f1eb',
                              color: active ? '#ffffff' : '#256b4c',
                              flexShrink: 0,
                            }}
                          >
                            {item.badge}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 500, color: '#37352f', marginBottom: 2 }}>{item.subject}</div>
                        <div style={{ fontSize: 12.5, color: '#6b6a65' }}>
                          {item.role} · {item.time}
                        </div>
                      </div>
                    </motion.button>
                  )
                })}
              </div>

              {/* Right card: AI Triage & Cleanup Result with interactive Open Peeps person */}
              <div
                style={{
                  borderRadius: 18,
                  background: '#f5f9f4',
                  border: '1px solid #cfe4d8',
                  padding: 28,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 20,
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '5px 12px',
                        borderRadius: 999,
                        background: '#ffffff',
                        border: '1px solid #cfe4d8',
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: '#256b4c',
                      }}
                    >
                      <CheckCircle2 size={14} /> {selectedSample.action}
                    </span>
                    <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5, color: '#6b6a65' }}>
                      {selectedSample.time}
                    </span>
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={selectedSample.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                        <motion.div
                          initial={{ scale: 0.85, rotate: -6 }}
                          animate={{
                            scale: 1,
                            y: [0, -4, 0],
                            rotate: [-1.8, 1.8, -1.8],
                          }}
                          whileHover={{ scale: 1.08, rotate: 3 }}
                          transition={{
                            scale: { type: 'spring', stiffness: 320, damping: 20 },
                            y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                            rotate: { duration: 3.4, repeat: Infinity, ease: 'easeInOut' },
                          }}
                          style={{
                            position: 'relative',
                            width: 58,
                            height: 58,
                            borderRadius: 16,
                            background: '#ffffff',
                            border: '1px solid #cfe4d8',
                            overflow: 'hidden',
                            flexShrink: 0,
                            boxShadow: '0 10px 22px -12px rgba(46,125,91,0.35)',
                          }}
                        >
                          <img
                            src={OPEN_PEEPS[selectedSample.peepIndex % OPEN_PEEPS.length]}
                            alt={selectedSample.sender}
                            style={{ width: '100%', height: '120%', objectFit: 'cover', objectPosition: '50% 8%' }}
                          />
                          <motion.span
                            animate={{ scale: [1, 1.18, 1] }}
                            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                            style={{
                              position: 'absolute',
                              right: 3,
                              bottom: 3,
                              width: 15,
                              height: 15,
                              borderRadius: '50%',
                              background: '#2e7d5b',
                              color: '#ffffff',
                              display: 'grid',
                              placeItems: 'center',
                              border: '1.5px solid #ffffff',
                            }}
                          >
                            <Check size={9} strokeWidth={3} />
                          </motion.span>
                        </motion.div>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#2e7d5b' }}>{selectedSample.sender}</div>
                          <h3 style={{ fontSize: 19, fontWeight: 600, color: '#37352f', lineHeight: 1.25 }}>{selectedSample.subject}</h3>
                        </div>
                      </div>

                      <p style={{ fontSize: 14.5, lineHeight: 1.65, color: '#504e49', marginBottom: 18 }}>{selectedSample.summary}</p>

                      <div style={{ padding: 14, borderRadius: 12, background: '#ffffff', border: '1px solid rgba(55,53,47,0.08)', marginBottom: 14 }}>
                        <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, color: '#2e7d5b', textTransform: 'uppercase', marginBottom: 4 }}>
                          Why MailMind picked this
                        </div>
                        <div style={{ fontSize: 13.5, color: '#37352f', lineHeight: 1.55 }}>{selectedSample.reason}</div>
                      </div>

                      <div style={{ padding: 14, borderRadius: 12, background: '#ffffff', border: '1px solid rgba(55,53,47,0.08)' }}>
                        <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, color: '#2e7d5b', textTransform: 'uppercase', marginBottom: 4 }}>
                          Prepared Next Step / Reply Draft
                        </div>
                        <div style={{ fontSize: 13.5, color: '#37352f', lineHeight: 1.55 }}>{selectedSample.draft}</div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingTop: 6 }}>
                  <span style={{ fontSize: 12.5, color: '#6b6a65' }}>Nothing ever sends without your explicit click.</span>
                  <button
                    type="button"
                    onClick={handleExplore}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      height: 40,
                      padding: '0 18px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#2e7d5b',
                      color: '#ffffff',
                      fontSize: 13.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isLoggedIn ? 'Open Live Inbox' : 'Try on Your Gmail'} <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WORKFLOW */}
        <section id="workflow" style={{ background: '#f5f9f4' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '84px 24px' }}>
            <div style={{ maxWidth: 640, marginBottom: 38 }}>
              <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12, color: '#2e7d5b', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
                HOW MAILMIND WORKS
              </div>
              <h2
                style={{
                  fontFamily: '"Source Serif 4", Georgia, serif',
                  fontSize: 'clamp(28px, 3.6vw, 42px)',
                  fontWeight: 400,
                  color: '#37352f',
                  letterSpacing: '-0.02em',
                }}
              >
                From overcrowded inbox to calm focus in seconds.
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
              {WORKFLOW_STEPS.map((item, idx) => {
                const Icon = item.icon
                const peepUrl = OPEN_PEEPS[[0, 8, 17][idx] ?? 0]
                const chipTexts = ['Connected!', '42 cleaned', 'Synced!']
                const isCardHovered = hoveredStep === idx
                return (
                  <motion.div
                    key={item.step}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ duration: 0.45, delay: idx * 0.08 }}
                    whileHover={{ y: -5 }}
                    onMouseEnter={() => setHoveredStep(idx)}
                    onMouseLeave={() => setHoveredStep(null)}
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      background: '#ffffff',
                      border: isCardHovered ? '1px solid #2e7d5b' : '1px solid rgba(55,53,47,0.09)',
                      borderRadius: 16,
                      padding: '26px 26px 86px',
                      boxShadow: isCardHovered ? '0 18px 36px -22px rgba(46,125,91,0.32)' : '0 14px 32px -24px rgba(30,40,35,0.22)',
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                      <span
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: '#e6f1eb',
                          color: '#2e7d5b',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <Icon size={18} />
                      </span>
                      <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 12, color: '#6b6a65' }}>{item.step}</span>
                    </div>
                    <h3 style={{ fontSize: 18, fontWeight: 600, color: '#37352f', marginBottom: 8 }}>{item.title}</h3>
                    <p style={{ fontSize: 14.5, lineHeight: 1.65, color: '#6b6a65' }}>{item.desc}</p>

                    <motion.span
                      initial={false}
                      animate={{
                        opacity: isCardHovered ? 1 : 0.78,
                        y: isCardHovered ? -8 : [0, -3, 0],
                        scale: isCardHovered ? 1.05 : 1,
                      }}
                      transition={{
                        y: isCardHovered ? { duration: 0.25 } : { duration: 3 + idx * 0.4, repeat: Infinity, ease: 'easeInOut' },
                        opacity: { duration: 0.2 },
                      }}
                      style={{
                        position: 'absolute',
                        right: 98,
                        bottom: 24,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: isCardHovered ? '#2e7d5b' : '#e6f1eb',
                        color: isCardHovered ? '#ffffff' : '#256b4c',
                        fontSize: 11,
                        fontWeight: 600,
                        pointerEvents: 'none',
                        boxShadow: '0 6px 14px -8px rgba(30,40,35,0.25)',
                      }}
                    >
                      {chipTexts[idx]}
                    </motion.span>

                    <motion.img
                      src={peepUrl}
                      alt=""
                      aria-hidden="true"
                      animate={
                        isCardHovered
                          ? { y: -10, rotate: -4, scale: 1.08 }
                          : { y: [0, -5, 0], rotate: [-2, 2, -2] }
                      }
                      transition={
                        isCardHovered
                          ? { type: 'spring', stiffness: 320, damping: 18 }
                          : { duration: 3.2 + idx * 0.5, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.35 }
                      }
                      style={{
                        position: 'absolute',
                        right: 12,
                        bottom: -12,
                        width: 84,
                        height: 112,
                        objectFit: 'contain',
                        pointerEvents: 'none',
                        opacity: 0.94,
                      }}
                    />
                  </motion.div>
                )
              })}
            </div>
          </div>
        </section>

        {/* METRICS */}
        <section id="evaluation" style={{ background: '#ffffff', borderTop: '1px solid rgba(55,53,47,0.08)', borderBottom: '1px solid rgba(55,53,47,0.08)' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '72px 24px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18 }}>
              {METRIC_CARDS.map((card) => (
                <div
                  key={card.label}
                  style={{
                    padding: 24,
                    borderRadius: 16,
                    background: '#f5f9f4',
                    border: '1px solid #cfe4d8',
                  }}
                >
                  <div style={{ fontFamily: '"Source Serif 4", Georgia, serif', fontSize: 40, fontWeight: 500, color: '#2e7d5b', lineHeight: 1.1, marginBottom: 8 }}>
                    {card.value}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#37352f', marginBottom: 4 }}>{card.label}</div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.55, color: '#6b6a65' }}>{card.note}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECURITY */}
        <section id="security" style={{ background: '#f5f9f4' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', padding: '80px 24px' }}>
            <div
              style={{
                background: '#ffffff',
                border: '1px solid rgba(55,53,47,0.1)',
                borderRadius: 20,
                padding: 'clamp(26px, 4vw, 44px)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 28,
                alignItems: 'center',
              }}
            >
              <div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#256b4c',
                    background: '#e6f1eb',
                    padding: '4px 10px',
                    borderRadius: 999,
                    marginBottom: 12,
                  }}
                >
                  <Lock size={13} /> Security & Google OAuth
                </span>
                <h2 style={{ fontFamily: '"Source Serif 4", Georgia, serif', fontSize: 'clamp(26px, 3vw, 36px)', fontWeight: 400, color: '#37352f', marginBottom: 10 }}>
                  Your inbox stays private and under your control.
                </h2>
                <p style={{ fontSize: 15, lineHeight: 1.65, color: '#6b6a65' }}>
                  MailMind follows Google API Services Limited Use rules, encrypts every OAuth token with AES-Fernet, and keeps AI drafts waiting for your review.
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    {[1, 11, 16].map((peepIdx, idx) => (
                      <motion.button
                        key={peepIdx}
                        type="button"
                        aria-label={`Security assurance ${idx + 1}`}
                        onClick={() => setActiveSecBadge(idx)}
                        onMouseEnter={() => setActiveSecBadge(idx)}
                        animate={{
                          y: activeSecBadge === idx ? -5 : [0, -3, 0],
                          scale: activeSecBadge === idx ? 1.1 : 1,
                        }}
                        transition={{
                          y: activeSecBadge === idx ? { type: 'spring', stiffness: 360, damping: 16 } : { duration: 2.6 + idx * 0.4, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.25 },
                          scale: { type: 'spring', stiffness: 360, damping: 18 },
                        }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: '50%',
                          background: activeSecBadge === idx ? '#e6f1eb' : '#f5f9f4',
                          border: activeSecBadge === idx ? '2px solid #2e7d5b' : '2px solid #ffffff',
                          boxShadow: '0 6px 14px -8px rgba(30,40,35,0.28)',
                          overflow: 'hidden',
                          marginLeft: idx === 0 ? 0 : -10,
                          zIndex: activeSecBadge === idx ? 10 : 3 - idx,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <img
                          src={OPEN_PEEPS[peepIdx]}
                          alt=""
                          style={{ width: '100%', height: '122%', objectFit: 'cover', objectPosition: '50% 8%' }}
                        />
                      </motion.button>
                    ))}
                  </div>
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={activeSecBadge}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                      style={{ fontSize: 12.5, fontWeight: 600, color: '#256b4c', background: '#e6f1eb', padding: '5px 12px', borderRadius: 999 }}
                    >
                      {SECURITY_QUOTES[activeSecBadge]}
                    </motion.span>
                  </AnimatePresence>
                </div>
                {[
                  'Encrypted OAuth 2.0 refresh & access tokens at rest',
                  'Human-in-the-loop drafts — zero silent emails sent',
                  'One-click disconnect and full data revocation anytime',
                ].map((line) => (
                  <div key={line} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14.5, color: '#37352f' }}>
                    <span style={{ width: 24, height: 24, borderRadius: 999, background: '#e6f1eb', color: '#2e7d5b', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <Check size={14} />
                    </span>
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* BOTTOM CTA WITH LIVE ANIMATED & POINTER-REACTIVE OPEN PEEPS */}
        <section
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            ctaMouseX.set(((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1)
          }}
          onPointerLeave={() => ctaMouseX.set(0)}
          style={{ position: 'relative', overflow: 'hidden', background: '#ffffff', borderTop: '1px solid rgba(55,53,47,0.08)' }}
        >
          <motion.div
            style={{
              position: 'absolute',
              left: 'max(24px, calc(50% - 530px))',
              bottom: -10,
              x: ctaParallaxLeft,
              cursor: 'pointer',
              zIndex: 2,
            }}
            className="hidden md:block"
            whileHover={{ scale: 1.06, y: -6 }}
            whileTap={{ y: -20, scale: 1.12 }}
          >
            <motion.span
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                position: 'absolute',
                left: 16,
                top: -22,
                padding: '4px 10px',
                borderRadius: 999,
                background: '#e6f1eb',
                color: '#256b4c',
                fontSize: 11,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                boxShadow: '0 8px 18px -10px rgba(30,40,35,0.28)',
              }}
            >
              Inbox cleared ✓
            </motion.span>
            <motion.div
              animate={{
                y: [0, -8, 0],
                rotate: [-2.2, 2.2, -2.2],
              }}
              transition={{
                y: { duration: 3.1, repeat: Infinity, ease: 'easeInOut' },
                rotate: { duration: 4, repeat: Infinity, ease: 'easeInOut' },
              }}
            >
              <img
                src={OPEN_PEEPS[3]}
                alt=""
                aria-hidden="true"
                style={{
                  width: 146,
                  height: 196,
                  objectFit: 'contain',
                }}
              />
            </motion.div>
          </motion.div>

          <motion.div
            style={{
              position: 'absolute',
              right: 'max(24px, calc(50% - 530px))',
              bottom: -10,
              x: ctaParallaxRight,
              cursor: 'pointer',
              zIndex: 2,
            }}
            className="hidden md:block"
            whileHover={{ scale: 1.06, y: -6 }}
            whileTap={{ y: -20, scale: 1.12 }}
          >
            <motion.span
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 2.9, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
              style={{
                position: 'absolute',
                right: 12,
                top: -22,
                padding: '4px 10px',
                borderRadius: 999,
                background: '#2e7d5b',
                color: '#ffffff',
                fontSize: 11,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                boxShadow: '0 8px 18px -10px rgba(46,125,91,0.55)',
              }}
            >
              Calendar synced
            </motion.span>
            <motion.div
              animate={{
                y: [0, -8, 0],
                rotate: [2.2, -2.2, 2.2],
              }}
              transition={{
                y: { duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: 0.45 },
                rotate: { duration: 4.2, repeat: Infinity, ease: 'easeInOut' },
              }}
            >
              <img
                src={OPEN_PEEPS[13]}
                alt=""
                aria-hidden="true"
                style={{
                  width: 146,
                  height: 196,
                  objectFit: 'contain',
                  transform: 'scaleX(-1)',
                }}
              />
            </motion.div>
          </motion.div>
          <div style={{ position: 'relative', zIndex: 1, maxWidth: 660, margin: '0 auto', padding: '88px 24px', textAlign: 'center' }}>
            <h2
              style={{
                fontFamily: '"Source Serif 4", Georgia, serif',
                fontSize: 'clamp(34px, 4.8vw, 56px)',
                fontWeight: 400,
                letterSpacing: '-0.025em',
                color: '#37352f',
                marginBottom: 14,
              }}
            >
              Fed up with managing your mail? Leave it to Milo.
            </h2>
            <p style={{ fontSize: 16.5, color: '#6b6a65', maxWidth: 520, margin: '0 auto 28px', lineHeight: 1.6 }}>
              Connect your Google Workspace or Gmail account in seconds and let Milo clean the clutter, track deadlines, and watch your inbox today.
            </p>
            <button
              type="button"
              onClick={handleExplore}
              disabled={loadingGoogle}
              style={{
                height: 48,
                padding: '0 24px',
                borderRadius: 12,
                border: 'none',
                background: '#2e7d5b',
                color: '#ffffff',
                fontSize: 15,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                boxShadow: '0 14px 28px -12px rgba(46,125,91,0.65)',
              }}
            >
              {isLoggedIn ? 'Open MailMind Workspace' : loadingGoogle ? 'Connecting…' : 'Try Milo Free with Google'}
              <ArrowRight size={15} />
            </button>
          </div>
        </section>

        {/* FOOTER */}
        <footer style={{ background: '#f5f9f4', borderTop: '1px solid rgba(55,53,47,0.1)' }}>
          <div
            style={{
              maxWidth: 1200,
              margin: '0 auto',
              padding: '28px 24px',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              fontSize: 13.5,
              color: '#6b6a65',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <MailMindHeroBrandMark size={22} />
              <span style={{ fontWeight: 600, color: '#37352f' }}>MailMind</span>
              <span>·</span>
              <span>AI Inbox Cleanup & Productivity Assistant</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <a href="#features" style={{ color: '#37352f', textDecoration: 'none' }}>Cleanup</a>
              <a href="#workflow" style={{ color: '#37352f', textDecoration: 'none' }}>How it works</a>
              <a href="#security" style={{ color: '#37352f', textDecoration: 'none' }}>Security</a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault()
                  openLegal('privacy')
                }}
                style={{ color: '#504e49', textDecoration: 'none', fontWeight: 600 }}
              >
                Privacy Policy
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault()
                  openLegal('terms')
                }}
                style={{ color: '#504e49', textDecoration: 'none', fontWeight: 600 }}
              >
                Terms of Service
              </a>
              <button
                type="button"
                onClick={() => setDocsOpen(true)}
                style={{ background: 'none', border: 'none', color: '#2e7d5b', fontWeight: 600, cursor: 'pointer', font: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <BookOpen size={14} /> Guide
              </button>
              <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5 }}>© 2026 MailMind</span>
            </div>
          </div>
        </footer>

        {/* PRODUCT GUIDE MODAL */}
        {docsOpen && (
          <div
            role="presentation"
            onMouseDown={() => setDocsOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 80,
              background: 'rgba(20, 28, 24, 0.45)',
              backdropFilter: 'blur(4px)',
              display: 'grid',
              placeItems: 'center',
              padding: 20,
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="MailMind Product Guide"
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 640,
                background: '#ffffff',
                color: '#37352f',
                borderRadius: 18,
                border: '1px solid rgba(55,53,47,0.12)',
                boxShadow: '0 24px 60px -18px rgba(20,30,25,0.35)',
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(55,53,47,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MailMindLogo tone="light" variant="symbol" size={22} />
                  <h2 style={{ fontSize: 17, fontWeight: 600 }}>MailMind Workspace Guide</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDocsOpen(false)}
                  aria-label="Close guide"
                  style={{ background: 'none', border: 'none', color: '#6b6a65', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>
              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, fontSize: 14, color: '#504e49', lineHeight: 1.65 }}>
                <div>
                  <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, color: '#2e7d5b', marginBottom: 4 }}>1. CLEAN & TRIAGE AUTOMATICALLY</div>
                  <p>
                    Sign in with Google OAuth 2.0 to connect your Gmail and Google Calendar. Incoming noise is cleared cleanly, urgent threads are surfaced with clear reasons, and action items become tracked tasks.
                  </p>
                </div>
                <div>
                  <div style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, color: '#2e7d5b', marginBottom: 4 }}>2. AI COPILOT & TWO-WAY CALENDAR</div>
                  <p>
                    Ask the MailMind AI Copilot to clean promotions, summarize urgent mail, reply in your preferred tone, or schedule Google Calendar events kept in live sync.
                  </p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid rgba(55,53,47,0.08)', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5, color: '#6b6a65' }}>
                    Google OAuth 2.0 & AES-Fernet Encrypted Tokens
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDocsOpen(false)
                      handleExplore()
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#2e7d5b',
                      color: '#ffffff',
                      fontSize: 13.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Launch Workspace <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </MotionConfig>
  )
}
export default LandingPage
