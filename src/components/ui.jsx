import { Children, cloneElement, isValidElement, useEffect } from 'react'

export function Icon({ name, className = '' }) {
  return (
    <span className={`material-symbols-outlined ${className}`} aria-hidden="true">
      {name}
    </span>
  )
}

export function Card({ className = '', children, ...props }) {
  return (
    <div className={`rounded-xl border border-line bg-card p-4 shadow-xs md:p-5 ${className}`} {...props}>
      {children}
    </div>
  )
}

const buttonStyles = {
  primary: 'bg-secondary text-white hover:bg-secondary-light',
  navy: 'bg-navy text-white hover:bg-primary',
  soft: 'bg-mid text-ink hover:bg-high',
  outline: 'border border-line bg-card text-ink hover:bg-low',
  ai: 'bg-ai text-white hover:opacity-90',
  danger: 'bg-danger-soft text-danger hover:opacity-80',
}

export function Button({ variant = 'primary', icon, className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold transition disabled:cursor-default disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} className="text-[18px]!" />}
      {children}
    </button>
  )
}

const badgeStyles = {
  neutral: 'bg-low text-muted',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-secondary-soft text-secondary',
  ai: 'bg-ai-soft text-ai',
}

export function Badge({ tone = 'neutral', children }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeStyles[tone]}`}>
      {children}
    </span>
  )
}

export function Progress({ value, color = 'bg-secondary' }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-mid">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
    </div>
  )
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
      <div>
        <h1 className="m-0 text-xl font-bold tracking-tight text-primary sm:text-2xl md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, note, danger }) {
  return (
    <Card className={danger ? 'bg-danger-soft!' : ''}>
      <div className="text-[11px] font-semibold text-muted">{label}</div>
      <div className={`mt-2 text-2xl font-bold sm:text-3xl ${danger ? 'text-danger' : ''}`}>{value}</div>
      <div className="mt-1 text-xs text-muted">{note}</div>
    </Card>
  )
}

// Scrollable table: head = array of strings, children = <tr> rows
export function Table({ head, children }) {
  const mobileRows = Children.map(children, (row) => {
    if (!isValidElement(row)) return row
    return cloneElement(row, {}, Children.map(row.props.children, (cell, index) =>
      isValidElement(cell) ? cloneElement(cell, { 'data-label': head[index] || '' }) : cell))
  })
  return (
    <div className="responsive-table min-w-0 rounded-xl border border-line bg-card md:overflow-x-auto">
      <table className="w-full text-start text-[13px] md:min-w-[720px] [&_td]:border-line [&_td]:p-3 md:[&_td]:border-t [&_th]:bg-low [&_th]:p-3 [&_th]:text-start [&_th]:text-[11px] [&_th]:text-muted">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{mobileRows}</tbody>
      </table>
    </div>
  )
}

// Delete confirmation. Labels come from the caller so they can be translated.
export function ConfirmModal({ title, message, confirmLabel, cancelLabel, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-muted">{message}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="soft" onClick={onClose}>{cancelLabel}</Button>
        <Button variant="danger" icon="delete" onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  )
}

// Small icon-only action button used in cards and table rows.
export function IconButton({ icon, label, tone = 'text-secondary', ...props }) {
  return (
    <button type="button" aria-label={label} title={label} className={`flex size-9 items-center justify-center rounded-lg hover:bg-low ${tone}`} {...props}>
      <Icon name={icon} className="text-[20px]!" />
    </button>
  )
}

// 16px text on phones stops iOS Safari from zooming into the field on focus.
export const inputClass = 'h-11 max-w-full rounded-xl border border-line bg-card px-3 text-base outline-none focus:border-secondary md:h-10 md:text-[13px]'

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const escape = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', escape)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', escape) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center overflow-hidden bg-primary/45 backdrop-blur-xs sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-label={title} aria-modal="true" className="max-h-[94dvh] w-full min-w-0 overflow-x-hidden overflow-y-auto rounded-t-2xl bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:max-h-[92dvh] sm:max-w-3xl sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="m-0 text-lg font-bold text-primary">{title}</h2>
          <button type="button" className="-me-2 p-2" onClick={onClose} aria-label="close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
