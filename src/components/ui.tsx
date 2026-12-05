import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

export type UiIconName =
  | 'overview'
  | 'inbox'
  | 'agent'
  | 'tasks'
  | 'calendar'
  | 'briefings'
  | 'drafts'
  | 'rules'
  | 'analytics'
  | 'settings'
  | 'compose'
  | 'search'
  | 'sync'
  | 'bell'
  | 'sun'
  | 'moon'
  | 'keyboard'
  | 'menu'
  | 'close'
  | 'chevron-right'
  | 'arrow-right'
  | 'arrow-left'
  | 'check'
  | 'plus'
  | 'trash'
  | 'edit'
  | 'star'
  | 'star-filled'
  | 'archive'
  | 'archive-restore'
  | 'mail'
  | 'mail-open'
  | 'send'
  | 'forward'
  | 'download'
  | 'copy'
  | 'external-link'
  | 'link'
  | 'logout'
  | 'users'
  | 'clock'
  | 'alert'
  | 'shield'
  | 'video'
  | 'command'
  | 'plus-chat'
  | 'wrench'
  | 'file-text'

export function UiIcon({
  name,
  size = 15,
  color,
  className = '',
}: {
  name: UiIconName
  size?: number
  color?: string
  className?: string
}) {
  const url = `/icons/${name}.svg`
  return (
    <span
      aria-hidden="true"
      className={`mm-icon ${className}`}
      style={{
        width: size,
        height: size,
        color,
        WebkitMaskImage: `url(${url})`,
        maskImage: `url(${url})`,
      }}
    />
  )
}

export function Button({
  variant = 'default',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'quiet' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizeCls = size === 'sm' ? 'mm-btn-sm' : size === 'lg' ? 'mm-btn-lg' : ''
  return <button className={`mm-btn mm-btn-${variant} ${sizeCls} ${className}`} {...props} />
}

export function IconButton({
  label,
  active = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      className={`mm-icon-btn ${active ? 'active' : ''} ${className}`}
      aria-label={label}
      title={label}
      {...props}
    />
  )
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`mm-input ${className}`} {...props} />
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`mm-select ${className}`} {...props} />
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`mm-textarea ${className}`} {...props} />
}

export function Switch({
  label,
  description,
  checked,
  defaultChecked,
  onChange,
}: {
  label: string
  description?: string
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (checked: boolean) => void
}) {
  return (
    <label className="mm-switch">
      <div>
        <div style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text)' }}>{label}</div>
        {description && <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: 2 }}>{description}</div>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        defaultChecked={checked === undefined ? defaultChecked : undefined}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <span className="mm-switch-track" />
    </label>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
  className?: string
}) {
  return <span className={`mm-badge mm-badge-${tone} ${className}`}>{children}</span>
}

export function Modal({
  title,
  children,
  onClose,
  maxWidth,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  maxWidth?: string
}) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="modal-box"
        style={maxWidth ? { maxWidth } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <UiIcon name="close" size={16} />
          </IconButton>
        </div>
        {children}
      </section>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  detail,
  action,
}: {
  icon: ReactNode
  title: string
  detail: string
  action?: ReactNode
}) {
  return (
    <div
      className="card"
      style={{
        padding: '44px 24px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 8,
          background: 'var(--bg-subtle)',
          border: '1px solid var(--line)',
          color: 'var(--text-muted)',
          display: 'grid',
          placeItems: 'center',
          marginBottom: 4,
        }}
      >
        {icon}
      </div>
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600 }}>{title}</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 400 }}>{detail}</p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  )
}
