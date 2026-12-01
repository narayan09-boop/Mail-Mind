import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export const BRAND_COLORS = [
  { name: 'Midnight Ink', hex: '#111B20', role: 'Primary canvas & deep ink surface' },
  { name: 'Warm Paper', hex: '#F1EEE6', role: 'Editorial contrast & light typography' },
  { name: 'Signal Coral', hex: '#E66B4E', role: 'Envelope accent & urgent signal' },
  { name: 'Acid Lime', hex: '#D5FF54', role: 'Controlled action & highlight accent' },
] as const

export const BRAND_TYPOGRAPHY = [
  { family: 'Space Grotesk', fontVar: 'var(--font-display)', role: 'Headlines', weight: 700 },
  { family: 'Inter', fontVar: 'var(--font-sans)', role: 'Interface & Body', weight: 500 },
  { family: 'IBM Plex Mono', fontVar: 'var(--font-mono)', role: 'Code & Metadata', weight: 500 },
] as const

/**
 * Primary MailMind M-envelope geometric symbol.
 * Left pillar + left downward fold in primary ink (`#F1EEE6` on dark, `#111B20` on light);
 * right upward diagonal envelope flap in Signal Coral (`#E66B4E`);
 * right vertical pillar in primary ink.
 */
export function MailMindSymbol({
  size = 28,
  tone = 'dark',
}: {
  size?: number
  tone?: 'dark' | 'light'
}) {
  const ink = tone === 'light' ? '#111B20' : '#F1EEE6'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* Left stem + left downward fold */}
      <path
        d="M10 47V20.5C10 16.9 14.1 14.9 16.9 17.3L32 30.2V40.4L18.8 29.1V47C18.8 48.7 17.4 50 15.8 50H13C11.3 50 10 48.7 10 47Z"
        fill={ink}
      />
      {/* Right vertical stem */}
      <path
        d="M45.2 47V29.1L54 21.6V47C54 48.7 52.7 50 51 50H48.2C46.6 50 45.2 48.7 45.2 47Z"
        fill={ink}
      />
      {/* Right upward envelope flap (Signal Coral) */}
      <path
        d="M32 30.2L47.1 17.3C49.9 14.9 54 16.9 54 20.5V21.6L32 40.4V30.2Z"
        fill="#E66B4E"
      />
    </svg>
  )
}

/**
 * Rounded-square App Icon & Favicon identity.
 */
export function MailMindAppIcon({
  size = 44,
  variant = 'dark',
}: {
  size?: number
  variant?: 'dark' | 'light'
}) {
  const isLight = variant === 'light'
  const radius = Math.max(4, Math.round(size * 0.24))
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: isLight ? '#F1EEE6' : '#111B20',
        border: isLight ? '1px solid rgba(17,27,32,0.12)' : '1px solid rgba(255,255,255,0.14)',
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
    >
      <MailMindSymbol size={Math.round(size * 0.7)} tone={isLight ? 'light' : 'dark'} />
    </div>
  )
}

/**
 * Official MailMind Logo supporting horizontal, symbol-only, light pill, and dark pill lockups.
 */
export function MailMindLogo({
  tone = 'dark',
  variant = 'horizontal',
  size = 28,
  showTm = false,
}: {
  tone?: 'dark' | 'light'
  variant?: 'horizontal' | 'symbol' | 'pill-light' | 'pill-dark'
  size?: number
  showTm?: boolean
}) {
  if (variant === 'symbol') {
    return <MailMindAppIcon size={size} variant={tone} />
  }

  if (variant === 'pill-light' || variant === 'pill-dark') {
    const isLight = variant === 'pill-light'
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 20px',
          borderRadius: 12,
          background: isLight ? '#F1EEE6' : '#111B20',
          border: isLight ? '1px solid rgba(17,27,32,0.12)' : '1px solid rgba(255,255,255,0.14)',
        }}
      >
        <MailMindSymbol size={size} tone={isLight ? 'light' : 'dark'} />
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: Math.round(size * 0.72),
            letterSpacing: '-0.03em',
            color: isLight ? '#111B20' : '#F1EEE6',
            display: 'inline-flex',
            alignItems: 'flex-start',
          }}
        >
          MailMind
          {showTm && (
            <sup style={{ fontSize: '0.45em', fontWeight: 600, marginLeft: 2, marginTop: 4, opacity: 0.75 }}>
              TM
            </sup>
          )}
        </span>
      </span>
    )
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.max(8, Math.round(size * 0.34)) }}>
      <MailMindSymbol size={size} tone={tone} />
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: Math.max(16, Math.round(size * 0.64)),
          letterSpacing: '-0.03em',
          color: tone === 'light' ? '#111B20' : '#F1EEE6',
          display: 'inline-flex',
          alignItems: 'flex-start',
          lineHeight: 1,
        }}
      >
        MailMind
        {showTm && (
          <sup style={{ fontSize: '0.45em', fontWeight: 600, marginLeft: 2, marginTop: 2, opacity: 0.75 }}>
            TM
          </sup>
        )}
      </span>
    </span>
  )
}

/**
 * MailMind's little AI mail assistant mascot.
 * Cream Warm Paper helmet, Midnight Ink visor, happy arched eyes, Signal Coral earcups & sparks,
 * holding a Warm Paper envelope stamped with the MailMind two-tone M emblem.
 */
export function MailMindMascot({
  size = 64,
  withBackdrop = true,
}: {
  size?: number
  withBackdrop?: boolean
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-label="MailMind AI Assistant Mascot"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <radialGradient id="mmMascotGlow" cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="#E66B4E" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#111B20" stopOpacity="0" />
        </radialGradient>
      </defs>

      {withBackdrop && <circle cx="60" cy="64" r="50" fill="url(#mmMascotGlow)" />}

      {/* Expression sparks top-right */}
      <path d="M84 18L87 9" stroke="#E66B4E" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M93 23L100 16" stroke="#E66B4E" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M97 32L105 29" stroke="#E66B4E" strokeWidth="2.6" strokeLinecap="round" />

      {/* Left & Right Earcups (Signal Coral + rim) */}
      <rect x="19" y="42" width="11" height="22" rx="5.5" fill="#E66B4E" stroke="#111B20" strokeWidth="2" />
      <rect x="86" y="42" width="11" height="22" rx="5.5" fill="#E66B4E" stroke="#111B20" strokeWidth="2" />
      <rect x="22" y="47" width="3" height="10" rx="1.5" fill="#F1EEE6" fillOpacity="0.45" />

      {/* Head Helmet (Warm Paper) */}
      <rect x="27" y="25" width="62" height="50" rx="24" fill="#F1EEE6" stroke="#111B20" strokeWidth="2.2" />

      {/* Visor Screen (Midnight Ink) */}
      <rect x="34" y="34" width="48" height="33" rx="14" fill="#111B20" />
      {/* Subtle visor top sheen */}
      <path d="M43 38.5H73" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="2" strokeLinecap="round" />

      {/* Happy arched eyes (Warm Paper) */}
      <path d="M43 50C43 46.2 49.5 46.2 49.5 50" stroke="#F1EEE6" strokeWidth="3" strokeLinecap="round" />
      <path d="M66.5 50C66.5 46.2 73 46.2 73 50" stroke="#F1EEE6" strokeWidth="3" strokeLinecap="round" />

      {/* Friendly smile (Signal Coral) */}
      <path d="M53.5 55.5C55.3 58.6 60.7 58.6 62.5 55.5" stroke="#E66B4E" strokeWidth="2.8" strokeLinecap="round" />

      {/* Small Torso */}
      <path d="M39 74C39 71 42 69 58 69C74 69 77 71 77 74L79 97C79 101 75 104 58 104C41 104 37 101 37 97L39 74Z" fill="#232D32" stroke="#111B20" strokeWidth="2" />

      {/* Held Envelope (Warm Paper card) */}
      <rect x="33" y="71" width="50" height="34" rx="8" fill="#F1EEE6" stroke="#111B20" strokeWidth="2" />
      {/* M-envelope emblem inside held card */}
      <path
        d="M47 96V82C47 80.5 48.7 79.7 49.8 80.7L58 87.7V92.8L51.4 87.2V96C51.4 96.8 50.8 97.4 50 97.4H48.4C47.6 97.4 47 96.8 47 96Z"
        fill="#111B20"
      />
      <path
        d="M64.6 96V87.2L69 83.4V96C69 96.8 68.4 97.4 67.6 97.4H66C65.2 97.4 64.6 96.8 64.6 96Z"
        fill="#111B20"
      />
      <path
        d="M58 87.7L66.2 80.7C67.3 79.7 69 80.5 69 82V83.4L58 92.8V87.7Z"
        fill="#E66B4E"
      />

      {/* Little Paws/Hands holding envelope */}
      <circle cx="33" cy="87" r="6" fill="#F1EEE6" stroke="#111B20" strokeWidth="2" />
      <circle cx="83" cy="87" r="6" fill="#F1EEE6" stroke="#111B20" strokeWidth="2" />
    </svg>
  )
}

/**
 * Supporting Interface Brand Icons matching the 4-icon brand sheet row:
 * envelope | bolt | check | stack
 */
export function BrandIcon({
  kind,
  size = 18,
  color = 'currentColor',
}: {
  kind: 'envelope' | 'bolt' | 'check' | 'stack'
  size?: number
  color?: string
}) {
  if (kind === 'envelope') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2.5" stroke={color} strokeWidth="1.75" />
        <path d="M4.5 7L12 13L19.5 7" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (kind === 'bolt') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M13.5 3L5.5 13.5H11.5L10.5 21L18.5 10.5H12.5L13.5 3Z"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (kind === 'check') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" stroke={color} strokeWidth="1.75" />
        <path d="M8 12.2L10.8 15L16.2 9.2" stroke={color} strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 4L3.5 8.5L12 13L20.5 8.5L12 4Z" stroke={color} strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M3.5 12.5L12 17L20.5 12.5" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 16.5L12 21L20.5 16.5" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Interactive Brand Identity & System Specification Sheet
 * Presents the full extracted MailMind brand guidelines inside Settings or the Brand Kit modal.
 */
export function BrandGuidelinesPanel({ compact = false }: { compact?: boolean }) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null)

  const copyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex)
      setCopiedHex(hex)
      setTimeout(() => setCopiedHex((curr) => (curr === hex ? null : curr)), 1600)
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 16 : 22 }}>
      {/* Hero Identity Row: Primary Logo + Mascot */}
      <div
        style={{
          background: '#111B20',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 10,
          padding: compact ? 18 : 22,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              letterSpacing: '0.1em',
              color: '#82908D',
              textTransform: 'uppercase',
            }}
          >
            Primary Logo · M-Envelope & Wordmark
          </span>
          <MailMindLogo tone="dark" variant="horizontal" size={40} showTm />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <MailMindMascot size={compact ? 64 : 76} />
          <div style={{ maxWidth: 180 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13.5, color: '#F1EEE6' }}>
              MailMind Assistant
            </div>
            <div style={{ fontSize: 12, color: '#82908D', lineHeight: 1.45 }}>
              Official AI email intelligence mascot holding the branded M envelope.
            </div>
          </div>
        </div>
      </div>

      {/* Logo Variations & App Icons */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 14,
        }}
      >
        <div
          style={{
            background: '#111B20',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              letterSpacing: '0.09em',
              color: '#82908D',
              textTransform: 'uppercase',
            }}
          >
            Logo Variations
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <MailMindLogo variant="pill-light" size={24} showTm />
            <MailMindLogo variant="pill-dark" size={24} showTm />
            <MailMindAppIcon size={44} variant="light" />
          </div>
        </div>

        <div
          style={{
            background: '#111B20',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              letterSpacing: '0.09em',
              color: '#82908D',
              textTransform: 'uppercase',
            }}
          >
            App Icon & Favicon Scale
          </span>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
            <MailMindAppIcon size={48} variant="dark" />
            <MailMindAppIcon size={48} variant="light" />
            <MailMindAppIcon size={32} variant="dark" />
            <MailMindAppIcon size={24} variant="light" />
          </div>
        </div>
      </div>

      {/* Color Palette */}
      <div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 10.5,
            letterSpacing: '0.09em',
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          Color Palette (Click swatch to copy HEX)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          {BRAND_COLORS.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              onClick={() => copyHex(swatch.hex)}
              style={{
                textAlign: 'left',
                padding: 10,
                borderRadius: 8,
                border: '1px solid var(--line)',
                background: 'var(--surface)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  height: 38,
                  borderRadius: 6,
                  background: swatch.hex,
                  border: '1px solid rgba(128,128,128,0.22)',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{swatch.name}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>
                    {swatch.hex}
                  </div>
                </div>
                {copiedHex === swatch.hex ? <Check size={13} color="#D5FF54" /> : <Copy size={13} color="var(--text-muted)" />}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Typography + Brand Elements */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 14,
        }}
      >
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: 10,
            padding: 14,
            background: 'var(--surface)',
          }}
        >
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              letterSpacing: '0.09em',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              marginBottom: 10,
            }}
          >
            Typography
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {BRAND_TYPOGRAPHY.map((t) => (
              <div key={t.family}>
                <div
                  style={{
                    fontFamily: t.fontVar,
                    fontWeight: t.weight,
                    fontSize: 22,
                    color: 'var(--text)',
                    lineHeight: 1.1,
                  }}
                >
                  Aa
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text)', marginTop: 4 }}>
                  {t.family}
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                  {t.role}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: 10,
            padding: 14,
            background: 'var(--surface)',
          }}
        >
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              letterSpacing: '0.09em',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              marginBottom: 10,
            }}
          >
            Supporting Brand Elements
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '8px 0' }}>
            {(['envelope', 'bolt', 'check', 'stack'] as const).map((kind) => (
              <div
                key={kind}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--text)',
                }}
              >
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    display: 'grid',
                    placeItems: 'center',
                    background: 'var(--bg)',
                  }}
                >
                  <BrandIcon kind={kind} size={18} />
                </div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                  {kind}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
