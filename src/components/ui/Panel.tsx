/**
 * Glass panel with optional title row. `glow` enables the pointer-following rim
 * light; `accent` lights the title in amber (data tables, as on the reference).
 */
export default function Panel({
  title,
  description,
  actions,
  children,
  className = '',
  bodyClassName = '',
  glow = false,
  accent = false,
  as: Tag = 'section',
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
  className?: string
  bodyClassName?: string
  glow?: boolean
  accent?: boolean
  as?: 'section' | 'div' | 'article'
}) {
  return (
    <Tag className={`glass ${className}`} data-glow={glow ? '' : undefined}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            {title && (
              <h2 className={`text-[17px] font-semibold ${accent ? 'text-amber-ink [text-shadow:0_0_18px_rgb(var(--c-accent)/0.35)]' : 'text-ink'}`}>
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-sm text-ink-3">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`p-5 sm:p-6 ${title || actions ? 'pt-4 sm:pt-5' : ''} ${bodyClassName}`}>{children}</div>
    </Tag>
  )
}
