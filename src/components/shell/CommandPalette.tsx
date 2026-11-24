'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon, { type IconName } from '@/components/ui/Icon'

export type Command = {
  id: string
  label: string
  hint?: string
  icon: IconName
  group: string
  run: () => void
}

/** Ctrl/⌘ + K command palette: jump to a page or run a shell action. */
export default function CommandPalette({
  open,
  onClose,
  commands,
}: {
  open: boolean
  onClose: () => void
  commands: Command[]
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const titleId = useId()

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter((c) => `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase().includes(q))
  }, [commands, query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
  }, [open])

  // Focus the field in the same frame the palette appears (no timer: keys typed
  // right after Ctrl+K land in it), then give focus back on close.
  useLayoutEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    inputRef.current?.focus()
    return () => {
      prev?.focus?.()
    }
  }, [open])

  // Escape closes the palette wherever the focus is.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => setIndex(0), [query])

  if (!open) return null

  const run = (c: Command | undefined) => {
    if (!c) return
    onClose()
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => (results.length ? (i + 1) % results.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(results[index])
    } else if (e.key === 'Tab') {
      e.preventDefault()
    }
  }

  let lastGroup = ''

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh] bg-canvas/70 backdrop-blur-sm animate-scrim-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="glass w-full max-w-xl overflow-hidden backdrop-blur-xl animate-dialog-in"
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="sr-only">Palette de commandes</h2>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-metal/25">
          <Icon name="search" className="w-5 h-5 text-amber-ink" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Aller à une page, changer de thème…"
            className="flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-3 outline-none py-1"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[index] ? `${listId}-${results[index].id}` : undefined}
            aria-autocomplete="list"
          />
          <kbd className="hidden sm:inline-flex text-[11px] text-ink-3 px-1.5 py-0.5 rounded-md border border-metal/35">Échap</kbd>
        </div>
        <ul id={listId} role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-3">Aucune commande ne correspond à « {query} ».</li>
          )}
          {results.map((c, i) => {
            const header = c.group !== lastGroup
            lastGroup = c.group
            const active = i === index
            return (
              <li key={c.id} role="presentation">
                {header && <div className="type-label px-3 pt-3 pb-1 text-xs text-ink-3">{c.group}</div>}
                <div
                  id={`${listId}-${c.id}`}
                  role="option"
                  aria-selected={active}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(c)}
                  className={`relative flex items-center gap-3 px-3 py-2.5 rounded-ctrl cursor-pointer transition-colors ${
                    active ? 'bg-amber/10 text-ink' : 'text-ink-2'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-amber shadow-[0_0_12px_rgb(var(--c-accent))]" />
                  )}
                  <Icon name={c.icon} className={`w-[18px] h-[18px] ${active ? 'text-amber-ink' : 'text-ink-3'}`} />
                  <span className="text-sm font-medium">{c.label}</span>
                  {c.hint && <span className="ml-auto text-xs text-ink-3 truncate">{c.hint}</span>}
                </div>
              </li>
            )
          })}
        </ul>
        <div className="flex items-center gap-4 px-4 py-2.5 border-t border-metal/25 text-[11px] text-ink-3">
          <span>↑↓ pour naviguer</span>
          <span>Entrée pour ouvrir</span>
        </div>
      </div>
    </div>
  )
}

export function useCommandHotkey(setOpen: (fn: (v: boolean) => boolean) => void) {
  // Layout effect: the shortcut is live before the shell is first painted, so a
  // Ctrl+K pressed as soon as the page appears is never lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])
}
