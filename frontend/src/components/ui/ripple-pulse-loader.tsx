import { cn } from '@/lib/utils'

export interface RipplePulseLoaderProps {
  label?: string
  size?: number
  className?: string
}

export function RipplePulseLoader({
  label = 'Syncing your workspace',
  size = 240,
  className,
}: RipplePulseLoaderProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-7 select-none', className)} role="status" aria-live="polite">
      <div className="rpl-loader" style={{ ['--size' as string]: `${size}px` }}>
        <div className="rpl-box">
          <div className="rpl-logo">
            {/* MailMind signature geometric M-envelope mark */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 64 64" className="rpl-svg" aria-hidden="true">
              <path
                className="rpl-svg-stem"
                d="M10 47V20.5C10 16.9 14.1 14.9 16.9 17.3L32 30.2V40.4L18.8 29.1V47C18.8 48.7 17.4 50 15.8 50H13C11.3 50 10 48.7 10 47Z"
              />
              <path
                className="rpl-svg-stem"
                d="M45.2 47V29.1L54 21.6V47C54 48.7 52.7 50 51 50H48.2C46.6 50 45.2 48.7 45.2 47Z"
              />
              <path
                d="M32 30.2L47.1 17.3C49.9 14.9 54 16.9 54 20.5V21.6L32 40.4V30.2Z"
                fill="#E67E45"
              />
            </svg>
          </div>
        </div>
        <div className="rpl-box" />
        <div className="rpl-box" />
        <div className="rpl-box" />
        <div className="rpl-box" />
      </div>

      {label && (
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 15,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: '#F5F7FA',
            }}
          >
            {label}
          </p>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              color: '#8B95A7',
              letterSpacing: '0.04em',
            }}
          >
            MailMind · Fetching latest mail &amp; calendar
          </span>
        </div>
      )}
    </div>
  )
}

export const Component = RipplePulseLoader
export default RipplePulseLoader
