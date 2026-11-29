'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { COLUMN_COUNT, labelOf, locate, moveSection, nudge, toColumns, type Category, type Section } from '@/lib/shopTv/layout'

/**
 * Plan de la disposition : 4 colonnes fixes du gabarit TV, une pile de sections par colonne.
 * Glisser-déposer en Pointer Events (souris, doigt, stylet) par la poignée, sans dépendance :
 * le modèle colonne/ordre/largeur du moteur VPS ne correspond pas à une grille libre (React Grid
 * Layout) et dnd-kit apporterait plusieurs paquets pour un besoin couvert ici en ~150 lignes.
 *
 * Clavier : Entrée sélectionne ; Espace saisit la section, les flèches la déplacent,
 * Espace/Entrée la déposent, Échap annule.
 */

type Drag = {
  id: string
  pointerId: number
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  width: number
  active: boolean
  x: number
  y: number
  target: { column: number; index: number } | null
}

const DRAG_THRESHOLD = 6

export default function LayoutBoard({
  sections,
  categories,
  selectedId,
  onSelect,
  onChange,
  announce,
}: {
  sections: Section[]
  categories: Category[]
  selectedId: string | null
  onSelect: (id: string) => void
  onChange: (next: Section[], label: string) => void
  announce: (msg: string) => void
}) {
  const cols = toColumns(sections)
  const laneRefs = useRef<(HTMLOListElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [grabbed, setGrabbed] = useState<{ id: string; before: Section[] } | null>(null)
  const cardRefs = useRef(new Map<string, HTMLButtonElement>())

  const setDragBoth = (d: Drag | null) => {
    dragRef.current = d
    setDrag(d)
  }

  const nameOf = useCallback((id: string) => {
    const s = sections.find((x) => x.id === id)
    return s ? labelOf(s, categories) : id
  }, [sections, categories])

  /** Colonne + index d'insertion sous le pointeur (cartes de la pile hors section déplacée). */
  const hitTest = useCallback((x: number, y: number, id: string) => {
    let best: { column: number; dist: number } | null = null
    laneRefs.current.forEach((lane, column) => {
      if (!lane) return
      const r = lane.getBoundingClientRect()
      const dist = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
      if (!best || dist < best.dist) best = { column, dist }
    })
    if (!best) return null
    const column = (best as { column: number }).column
    const lane = laneRefs.current[column]!
    const cards = Array.from(lane.querySelectorAll<HTMLElement>('[data-section-id]')).filter((el) => el.dataset.sectionId !== id)
    let index = cards.length
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect()
      if (y < r.top + r.height / 2) {
        index = i
        break
      }
    }
    return { column, index }
  }, [])

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const card = cardRefs.current.get(id)
    if (!card) return
    const r = card.getBoundingClientRect()
    e.preventDefault()
    setDragBoth({
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - r.left,
      offsetY: e.clientY - r.top,
      width: r.width,
      active: false,
      x: e.clientX,
      y: e.clientY,
      target: null,
    })
  }

  // Suivi du pointeur au niveau de la fenêtre : robuste même si le pointeur quitte la poignée
  const dragId = drag?.id ?? null
  useEffect(() => {
    if (!dragId) return
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.pointerId) return
      const active = d.active || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > DRAG_THRESHOLD
      if (active) e.preventDefault()
      setDragBoth({ ...d, active, x: e.clientX, y: e.clientY, target: active ? hitTest(e.clientX, e.clientY, d.id) : null })
    }
    const onEnd = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.pointerId) return
      setDragBoth(null)
      if (!d.active) {
        onSelect(d.id)
        return
      }
      if (e.type === 'pointercancel' || !d.target) return
      const at = locate(sections, d.id)
      if (at && at.column === d.target.column && at.index === d.target.index) return
      const next = moveSection(sections, d.id, d.target.column, d.target.index)
      onSelect(d.id)
      onChange(next, `${nameOf(d.id)} déplacée en colonne ${d.target.column + 1}, position ${d.target.index + 1}`)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
    }
  }, [dragId, hitTest, nameOf, onChange, onSelect, sections])

  // Échap annule un glisser en cours
  useEffect(() => {
    if (!drag?.active) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDragBoth(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drag?.active])

  // Garde le focus sur la carte saisie après un déplacement clavier (le DOM est recréé)
  useEffect(() => {
    if (grabbed) cardRefs.current.get(grabbed.id)?.focus()
  }, [sections, grabbed])

  const onCardKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (grabbed?.id === id) {
      const dir = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const)[e.key as 'ArrowLeft']
      if (dir) {
        e.preventDefault()
        const next = nudge(sections, id, dir)
        if (next !== sections) {
          const at = locate(next, id)!
          onChange(next, `${nameOf(id)} : colonne ${at.column + 1}, position ${at.index + 1}`)
        }
        return
      }
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        setGrabbed(null)
        announce(`${nameOf(id)} déposée`)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        onChange(grabbed.before, `Déplacement de ${nameOf(id)} annulé`)
        setGrabbed(null)
        return
      }
      return
    }
    if (e.key === ' ') {
      e.preventDefault()
      onSelect(id)
      setGrabbed({ id, before: sections })
      const at = locate(sections, id)!
      announce(`${nameOf(id)} saisie, colonne ${at.column + 1}, position ${at.index + 1}. Flèches pour déplacer, Espace pour déposer, Échap pour annuler.`)
    }
  }

  const dragging = drag?.active ? drag : null
  const dragged = dragging ? sections.find((s) => s.id === dragging.id) : null

  return (
    <div className="select-none">
      <p id="board-help" className="sr-only">
        Entrée pour sélectionner. Espace pour saisir la section, flèches pour la déplacer, Espace pour la déposer, Échap pour annuler.
      </p>
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2" role="group" aria-label="Plan de la disposition TV (4 colonnes)">
        {cols.map((col, c) => {
          const isTarget = dragging?.target?.column === c
          const targetIndex = isTarget ? dragging!.target!.index : -1
          let rank = 0 // position parmi les cartes hors section déplacée
          const others = col.filter((s) => s.id !== dragging?.id).length
          return (
            <div key={c} className="min-w-0">
              <div className="type-label text-[11px] text-ink-3 text-center mb-1.5">Col. {c + 1}</div>
              <ol
                ref={(el) => {
                  laneRefs.current[c] = el
                }}
                aria-label={`Colonne ${c + 1}`}
                className={`well min-h-[120px] p-1 sm:p-1.5 flex flex-col gap-1.5 transition-colors ${
                  isTarget ? 'ring-1 ring-amber/60 bg-amber/[0.05]' : ''
                }`}
              >
                {col.map((s) => {
                  const isDragged = s.id === dragging?.id
                  const marker = !isDragged && rank === targetIndex
                  if (!isDragged) rank++
                  return (
                    <li key={s.id} className="contents">
                      {marker && <DropMarker />}
                      <SectionCard
                        section={s}
                        label={labelOf(s, categories)}
                        selected={selectedId === s.id}
                        grabbed={grabbed?.id === s.id}
                        ghost={isDragged}
                        overflowRight={s.width === 2 && c < COLUMN_COUNT - 1}
                        refFn={(el) => {
                          if (el) cardRefs.current.set(s.id, el)
                          else cardRefs.current.delete(s.id)
                        }}
                        onKeyDown={(e) => onCardKeyDown(e, s.id)}
                        onClick={() => onSelect(s.id)}
                        onBlur={() => grabbed?.id === s.id && setGrabbed(null)}
                        onHandleDown={(e) => onPointerDown(e, s.id)}
                      />
                    </li>
                  )
                })}
                {targetIndex === others && <DropMarker />}
                {col.length === 0 && !isTarget && <li className="text-[11px] text-ink-3 text-center py-6">Vide</li>}
              </ol>
            </div>
          )
        })}
      </div>

      {dragging && dragged && (
        <div
          aria-hidden="true"
          className="fixed z-[90] pointer-events-none"
          style={{ left: 0, top: 0, width: dragging.width, transform: `translate(${dragging.x - dragging.offsetX}px, ${dragging.y - dragging.offsetY}px) rotate(-1.5deg)` }}
        >
          <div className="rounded-ctrl bg-raised ring-2 ring-amber shadow-[0_18px_40px_-12px_rgb(var(--c-accent)/0.6)] px-2 py-2 text-[12px] font-semibold text-ink truncate">
            {labelOf(dragged, categories)}
          </div>
        </div>
      )}
    </div>
  )
}

function DropMarker() {
  return <li aria-hidden="true" className="h-1 rounded-full bg-amber shadow-[0_0_12px_2px_rgb(var(--c-accent)/0.7)]" />
}

function SectionCard({
  section,
  label,
  selected,
  grabbed,
  ghost,
  overflowRight,
  refFn,
  onKeyDown,
  onClick,
  onBlur,
  onHandleDown,
}: {
  section: Section
  label: string
  selected: boolean
  grabbed: boolean
  ghost: boolean
  overflowRight: boolean
  refFn: (el: HTMLButtonElement | null) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void
  onClick: () => void
  onBlur: () => void
  onHandleDown: (e: React.PointerEvent<HTMLElement>) => void
}) {
  const details = [
    section.width === 2 ? '2 colonnes' : null,
    section.height !== 'auto' ? `${section.height}px` : null,
    section.fontScale !== 1 ? `texte ×${section.fontScale}` : null,
    section.spacing ? `+${section.spacing}px` : null,
  ].filter(Boolean)
  return (
    <div
      data-section-id={section.id}
      className={`group relative flex items-stretch rounded-ctrl bg-raised/90 ring-1 transition-[box-shadow,opacity] ${
        selected ? 'ring-amber shadow-[0_0_0_1px_rgb(var(--c-accent)/0.5),0_6px_20px_-10px_rgb(var(--c-accent)/0.7)]' : 'ring-metal/35'
      } ${grabbed ? 'ring-2 ring-amber' : ''} ${ghost ? 'opacity-30 border border-dashed border-amber/60' : section.visible ? '' : 'opacity-55'}`}
    >
      <span
        className="shrink-0 grid place-items-center w-5 sm:w-7 cursor-grab active:cursor-grabbing text-ink-3 hover:text-amber-ink touch-none"
        aria-hidden="true"
        data-drag-handle
        onPointerDown={onHandleDown}
      >
        <Icon name="grip" className="w-4 h-4" strokeWidth={3} />
      </span>
      <button
        ref={refFn}
        type="button"
        onClick={onClick}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        aria-pressed={selected}
        aria-describedby="board-help"
        aria-label={`${label}${section.visible ? '' : ' (masquée)'}${section.width === 2 ? ', 2 colonnes' : ''}`}
        className="min-w-0 flex-1 text-left py-2 pr-1.5 sm:pr-2 outline-none focus-visible:ring-2 focus-visible:ring-amber rounded-r-ctrl"
      >
        <span className="flex items-center gap-1">
          {!section.visible && <Icon name="eyeOff" className="w-3.5 h-3.5 shrink-0 text-ink-3" />}
          <span className="block line-clamp-2 break-words [hyphens:auto] leading-tight text-[12px] sm:text-[13px] font-semibold text-ink" lang="fr">{label}</span>
        </span>
        {details.length > 0 && <span className="hidden sm:block truncate text-[11px] text-ink-3">{details.join(' · ')}</span>}
      </button>
      {overflowRight && (
        // Rappel visuel : la section déborde sur la colonne de droite
        <span aria-hidden="true" className="absolute -right-2 top-1/2 -translate-y-1/2 z-10 rounded-full bg-amber text-amber-on text-[10px] font-bold px-1 leading-4">
          ×2
        </span>
      )}
    </div>
  )
}
