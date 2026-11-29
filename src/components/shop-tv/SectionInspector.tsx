'use client'

import { useEffect, useId, useState } from 'react'
import Icon from '@/components/ui/Icon'
import {
  COLUMN_COUNT,
  FONT_MAX,
  FONT_MIN,
  HEIGHT_MAX,
  HEIGHT_MIN,
  SPACING_MAX,
  SPACING_MIN,
  canNudge,
  labelOf,
  locate,
  moveSection,
  nudge,
  updateSection,
  type Category,
  type Section,
} from '@/lib/shopTv/layout'

/** Réglages de la section sélectionnée. Toutes les commandes sont des boutons/champs natifs (clavier + tactile). */
export default function SectionInspector({
  sections,
  section,
  categories,
  onChange,
}: {
  sections: Section[]
  section: Section
  categories: Category[]
  onChange: (next: Section[], label: string) => void
}) {
  const uid = useId()
  const name = labelOf(section, categories)
  const at = locate(sections, section.id)!
  const lastCol = at.column === COLUMN_COUNT - 1
  const visibleCount = sections.filter((s) => s.visible).length
  const [wantFixed, setWantFixed] = useState(false)
  const [heightAck, setHeightAck] = useState(false)
  const [heightDraft, setHeightDraft] = useState(String(section.height === 'auto' ? 600 : section.height))

  useEffect(() => {
    setWantFixed(false)
    setHeightAck(false)
    setHeightDraft(String(section.height === 'auto' ? 600 : section.height))
  }, [section.id, section.height])

  const patch = (p: Partial<Omit<Section, 'id'>>, label: string) => onChange(updateSection(sections, section.id, p), label)
  const move = (dir: 'left' | 'right' | 'up' | 'down', label: string) => {
    const next = nudge(sections, section.id, dir)
    if (next !== sections) onChange(next, label)
  }

  const commitHeight = () => {
    const n = Number(heightDraft)
    if (!Number.isFinite(n)) return
    const v = Math.min(Math.max(Math.round(n), HEIGHT_MIN), HEIGHT_MAX)
    setHeightDraft(String(v))
    if (v !== section.height) patch({ height: v }, `${name} : hauteur fixe ${v} px`)
  }

  return (
    <div className="space-y-5" data-testid="section-inspector">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="type-label text-[11px] text-ink-3">Section sélectionnée</p>
          <h3 className="text-[17px] font-semibold text-ink truncate">{name}</h3>
          <p className="text-xs text-ink-3">
            Colonne {at.column + 1} · position {at.index + 1}/{at.size}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer shrink-0 min-h-[44px]">
          <input
            type="checkbox"
            className="checkbox"
            checked={section.visible}
            disabled={section.visible && visibleCount <= 1}
            onChange={(e) => patch({ visible: e.target.checked }, `${name} ${e.target.checked ? 'affichée' : 'masquée'}`)}
          />
          Visible
        </label>
      </div>
      {section.visible && visibleCount <= 1 && <p className="text-xs text-warn-ink">Au moins une section doit rester visible.</p>}

      <fieldset>
        <legend className="field-label">Position</legend>
        <div className="grid grid-cols-4 gap-1.5">
          <MoveBtn icon="arrowLeft" label="Gauche" disabled={!canNudge(sections, section.id, 'left')} onClick={() => move('left', `${name} déplacée à gauche`)} />
          <MoveBtn icon="arrowUp" label="Monter" disabled={!canNudge(sections, section.id, 'up')} onClick={() => move('up', `${name} montée`)} />
          <MoveBtn icon="arrowDown" label="Descendre" disabled={!canNudge(sections, section.id, 'down')} onClick={() => move('down', `${name} descendue`)} />
          <MoveBtn icon="arrowRight" label="Droite" disabled={!canNudge(sections, section.id, 'right')} onClick={() => move('right', `${name} déplacée à droite`)} />
        </div>
      </fieldset>

      <fieldset>
        <legend className="field-label">Colonne</legend>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Colonne">
          {Array.from({ length: COLUMN_COUNT }, (_, c) => (
            <Seg
              key={c}
              checked={at.column === c}
              onClick={() => at.column !== c && onChange(moveSection(sections, section.id, c, Number.MAX_SAFE_INTEGER), `${name} placée en colonne ${c + 1}`)}
            >
              {c + 1}
            </Seg>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="field-label">Largeur</legend>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Largeur">
          <Seg checked={section.width === 1} onClick={() => patch({ width: 1 }, `${name} : 1 colonne`)}>1 colonne</Seg>
          <Seg checked={section.width === 2} disabled={lastCol} onClick={() => patch({ width: 2 }, `${name} : 2 colonnes`)}>2 colonnes</Seg>
        </div>
        {lastCol && <p className="mt-1.5 text-xs text-ink-3">2 colonnes impossible dans la dernière colonne (débordement du gabarit TV).</p>}
      </fieldset>

      <Range
        id={`${uid}-font`}
        label="Taille du texte"
        min={FONT_MIN}
        max={FONT_MAX}
        step={0.05}
        value={section.fontScale}
        format={(v) => `${Math.round(v * 100)} %`}
        onChange={(v) => patch({ fontScale: v }, `${name} : texte ${Math.round(v * 100)} %`)}
      />

      <Range
        id={`${uid}-spacing`}
        label="Espacement sous la section"
        min={SPACING_MIN}
        max={SPACING_MAX}
        step={2}
        value={section.spacing}
        format={(v) => `${v} px`}
        onChange={(v) => patch({ spacing: v }, `${name} : espacement ${v} px`)}
      />

      <fieldset>
        <legend className="field-label">Hauteur</legend>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Hauteur">
          <Seg checked={section.height === 'auto' && !wantFixed} onClick={() => (section.height === 'auto' ? setWantFixed(false) : patch({ height: 'auto' }, `${name} : hauteur automatique`))}>
            Automatique
          </Seg>
          <Seg checked={section.height !== 'auto' || wantFixed} onClick={() => setWantFixed(true)}>
            Fixe
          </Seg>
        </div>
        <p className="mt-1.5 text-xs text-ink-3">Recommandé : automatique, la section suit le nombre de produits du Google Sheets.</p>
        {section.height === 'auto' ? (
          wantFixed && (
            <div className="mt-2 alert alert-warn !p-3 text-xs" role="group" aria-label="Confirmation hauteur fixe">
              <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" className="checkbox mt-0.5" checked={heightAck} onChange={(e) => setHeightAck(e.target.checked)} />
                <span>J’ai compris qu’une hauteur fixe peut masquer des produits si le catalogue s’allonge.</span>
              </label>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-2"
                disabled={!heightAck}
                onClick={() => patch({ height: Number(heightDraft) || 600 }, `${name} : hauteur fixe`)}
              >
                Appliquer une hauteur fixe
              </button>
            </div>
          )
        ) : (
          <div className="mt-2 flex items-end gap-2">
            <div className="flex-1">
              <label htmlFor={`${uid}-h`} className="text-xs text-ink-3">Hauteur ({HEIGHT_MIN}–{HEIGHT_MAX} px, viewport TV 1080 px)</label>
              <input
                id={`${uid}-h`}
                type="number"
                inputMode="numeric"
                min={HEIGHT_MIN}
                max={HEIGHT_MAX}
                step={10}
                className="field mt-1"
                value={heightDraft}
                onChange={(e) => setHeightDraft(e.target.value)}
                onBlur={commitHeight}
                onKeyDown={(e) => e.key === 'Enter' && commitHeight()}
              />
            </div>
          </div>
        )}
        {section.height !== 'auto' && (
          <p className="mt-1.5 text-xs text-warn-ink flex items-center gap-1.5">
            <Icon name="alert" className="w-3.5 h-3.5" /> Vérifiez dans l’aperçu qu’aucun produit n’est coupé.
          </p>
        )}
      </fieldset>
    </div>
  )
}

function MoveBtn({ icon, label, disabled, onClick }: { icon: 'arrowLeft' | 'arrowRight' | 'arrowUp' | 'arrowDown'; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-secondary h-11 px-0 flex-col !gap-0.5 text-[11px]" disabled={disabled} onClick={onClick} aria-label={label}>
      <Icon name={icon} className="w-4 h-4" />
      <span aria-hidden="true">{label}</span>
    </button>
  )
}

function Seg({ checked, disabled, onClick, children }: { checked: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled && !checked}
      onClick={onClick}
      className={`btn btn-sm h-10 px-2 ${checked ? 'btn-outline' : 'btn-ghost ring-1 ring-inset ring-metal/30'}`}
    >
      {children}
    </button>
  )
}

function Range({
  id,
  label,
  min,
  max,
  step,
  value,
  format,
  onChange,
}: {
  id: string
  label: string
  min: number
  max: number
  step: number
  value: number
  format: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="field-label !mb-0">{label}</label>
        <span className="tabular text-sm text-amber-ink">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="tv-range w-full mt-2 h-11"
        aria-valuetext={format(value)}
      />
    </div>
  )
}
