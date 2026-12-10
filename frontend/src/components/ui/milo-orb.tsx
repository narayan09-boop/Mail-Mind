import * as React from 'react'
import { motion } from 'framer-motion'

export type MiloOrbState = 'idle' | 'thinking' | 'syncing' | 'alert'

interface MiloOrbProps {
  size?: number
  state?: MiloOrbState
  interactive?: boolean
  onClick?: () => void
  children?: React.ReactNode
  title?: string
}

const PALETTES: Record<MiloOrbState, { c1: string; c2: string; c3: string; glow: string }> = {
  idle: {
    c1: 'rgba(46, 125, 91, 0.95)',
    c2: 'rgba(82, 183, 136, 0.85)',
    c3: 'rgba(181, 228, 178, 0.85)',
    glow: 'rgba(46, 125, 91, 0.34)',
  },
  thinking: {
    c1: 'rgba(26, 107, 78, 0.98)',
    c2: 'rgba(72, 202, 165, 0.92)',
    c3: 'rgba(216, 243, 220, 0.9)',
    glow: 'rgba(64, 188, 138, 0.5)',
  },
  syncing: {
    c1: 'rgba(34, 106, 148, 0.95)',
    c2: 'rgba(72, 169, 166, 0.88)',
    c3: 'rgba(186, 230, 253, 0.85)',
    glow: 'rgba(42, 111, 154, 0.42)',
  },
  alert: {
    c1: 'rgba(198, 92, 62, 0.95)',
    c2: 'rgba(223, 118, 89, 0.88)',
    c3: 'rgba(252, 211, 178, 0.85)',
    glow: 'rgba(223, 118, 89, 0.42)',
  },
}

/**
 * Interactive living aurora orb for Milo's AI Assistant experience.
 * Uses smooth multi-harmonic Canvas gradients + optional centered avatar framing.
 */
export function MiloOrb({
  size = 128,
  state = 'idle',
  interactive = true,
  onClick,
  children,
  title,
}: MiloOrbProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const [hovered, setHovered] = React.useState(false)
  const pal = PALETTES[state]

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const start = performance.now()

    const render = (now: number) => {
      const t = ((now - start) / 1000) * (state === 'thinking' ? 2.1 : state === 'syncing' ? 1.55 : 0.78)
      const cx = size / 2
      const cy = size / 2
      const r = size * 0.47

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)

      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.clip()

      // Deep luminous core backdrop
      const base = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.28, r * 0.1, cx, cy, r)
      base.addColorStop(0, pal.c3)
      base.addColorStop(0.55, pal.c2)
      base.addColorStop(1, pal.c1)
      ctx.fillStyle = base
      ctx.fillRect(0, 0, size, size)

      // Orbiting fluid blobs inside the sphere
      for (let i = 0; i < 3; i++) {
        const angle = t * (0.9 + i * 0.35) + i * 2.1
        const ox = cx + Math.cos(angle) * r * (0.34 - i * 0.05)
        const oy = cy + Math.sin(angle * 1.15) * r * (0.32 - i * 0.04)
        const br = r * (0.72 - i * 0.1)
        const blob = ctx.createRadialGradient(ox, oy, 0, ox, oy, br)
        blob.addColorStop(0, i === 1 ? pal.c3 : i === 2 ? 'rgba(255,255,255,0.42)' : pal.c2)
        blob.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.globalCompositeOperation = i === 2 ? 'screen' : 'lighter'
        ctx.fillStyle = blob
        ctx.beginPath()
        ctx.arc(ox, oy, br, 0, Math.PI * 2)
        ctx.fill()
      }

      // Specular inner rim highlight
      ctx.globalCompositeOperation = 'screen'
      const rim = ctx.createLinearGradient(0, 0, size, size)
      rim.addColorStop(0, 'rgba(255,255,255,0.34)')
      rim.addColorStop(0.5, 'rgba(255,255,255,0.02)')
      rim.addColorStop(1, 'rgba(255,255,255,0.22)')
      ctx.strokeStyle = rim
      ctx.lineWidth = Math.max(1.5, size * 0.03)
      ctx.beginPath()
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2)
      ctx.stroke()

      ctx.restore()
      ctx.globalCompositeOperation = 'source-over'

      if (!reduced) {
        raf = requestAnimationFrame(render)
      }
    }

    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [size, state, pal.c1, pal.c2, pal.c3])

  return (
    <motion.div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onClick()
        }
      }}
      onMouseEnter={() => interactive && setHovered(true)}
      onMouseLeave={() => interactive && setHovered(false)}
      animate={{
        scale: hovered ? 1.05 : state === 'thinking' ? [1, 1.04, 1] : [1, 1.015, 1],
      }}
      transition={{
        duration: state === 'thinking' ? 1.3 : 3.2,
        repeat: hovered ? 0 : Infinity,
        ease: 'easeInOut',
      }}
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
        cursor: onClick ? 'pointer' : 'default',
        boxShadow: `0 0 ${Math.round(size * 0.36)}px -4px ${pal.glow}, inset 0 1px 1px rgba(255,255,255,0.45)`,
      }}
    >
      {/* Subtle outer concentric pulse ring when thinking or alerting */}
      {(state === 'thinking' || state === 'alert' || hovered) && (
        <motion.span
          aria-hidden="true"
          animate={{ scale: [1, 1.24, 1], opacity: [0.55, 0, 0.55] }}
          transition={{ duration: state === 'thinking' ? 1.35 : 2.2, repeat: Infinity, ease: 'easeOut' }}
          style={{
            position: 'absolute',
            inset: -Math.max(4, Math.round(size * 0.06)),
            borderRadius: '50%',
            border: `1.5px solid ${pal.glow}`,
            pointerEvents: 'none',
          }}
        />
      )}

      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          borderRadius: '50%',
          display: 'block',
        }}
      />

      {children && (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'grid',
            placeItems: 'center',
            borderRadius: '50%',
          }}
        >
          {children}
        </div>
      )}
    </motion.div>
  )
}
