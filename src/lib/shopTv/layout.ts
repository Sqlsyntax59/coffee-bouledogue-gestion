/**
 * Modèle de disposition du menu TV (contrat COFFEE-TV-INTEGRATION.md §2/3).
 * Module pur, partagé entre le navigateur (éditeur) et les routes serveur (validation).
 * Ne contient aucun secret ni appel réseau.
 */

export const COLUMN_COUNT = 4
export const ID_RE = /^[a-z0-9_-]{1,64}$/
export const LABEL_MAX = 80
export const HEIGHT_MIN = 60
export const HEIGHT_MAX = 4000
export const FONT_MIN = 0.8
export const FONT_MAX = 1.3
export const SPACING_MIN = 0
export const SPACING_MAX = 40
export const MAX_SECTIONS = 64

export type SectionHeight = 'auto' | number

export type Section = {
  id: string
  label?: string
  column: number
  order: number
  width: 1 | 2
  height: SectionHeight
  visible: boolean
  fontScale: number
  spacing: number
}

/** Thèmes de fond du menu TV (contrat API : VALID_THEMES du VPS). null = fond habituel. */
export const THEMES = [
  { id: 'noel', label: 'Noël' },
  { id: 'halloween', label: 'Halloween' },
  { id: 'valentin', label: 'Saint-Valentin' },
  { id: 'anniversaire', label: 'Anniversaire' },
  { id: 'irlandais', label: 'Irlandais (Saint-Patrick)' },
  { id: 'tropical', label: 'Tropical' },
] as const

export type Theme = (typeof THEMES)[number]['id']

export function isTheme(v: unknown): v is Theme {
  return typeof v === 'string' && THEMES.some((t) => t.id === v)
}

export function themeLabel(t: Theme | null | undefined): string {
  return THEMES.find((x) => x.id === t)?.label ?? 'Aucun (fond habituel)'
}

export type Layout = {
  version?: number
  updatedAt?: string | null
  sections: Section[]
  theme?: Theme | null
}

export type Category = { id: string; label: string }

export const SECTION_DEFAULTS = {
  width: 1 as const,
  height: 'auto' as const,
  visible: true,
  fontScale: 1,
  spacing: 0,
}

const ALLOWED_KEYS = new Set(['id', 'label', 'column', 'order', 'width', 'height', 'visible', 'fontScale', 'spacing'])

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export type ValidationResult = { ok: true; sections: Section[] } | { ok: false; errors: string[] }

/**
 * Validation stricte, alignée sur validate_layout() du VPS : types, bornes, id unique,
 * width=2 interdit en colonne 3, au moins une section visible. Les champs optionnels
 * absents reçoivent les valeurs par défaut du contrat. Retourne une copie normalisée.
 */
export function validateSections(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!Array.isArray(input)) return { ok: false, errors: ['« sections » doit être une liste'] }
  if (input.length === 0) return { ok: false, errors: ['La disposition doit contenir au moins une section'] }
  if (input.length > MAX_SECTIONS) return { ok: false, errors: [`Trop de sections (max ${MAX_SECTIONS})`] }

  const seen = new Set<string>()
  const out: Section[] = []

  input.forEach((raw, i) => {
    const where = `Section ${i + 1}`
    if (!isObj(raw)) {
      errors.push(`${where} : objet attendu`)
      return
    }
    for (const k of Object.keys(raw)) if (!ALLOWED_KEYS.has(k)) errors.push(`${where} : champ inconnu « ${k} »`)

    const id = raw.id
    if (typeof id !== 'string' || !ID_RE.test(id)) {
      errors.push(`${where} : identifiant invalide`)
      return
    }
    const name = `Section « ${id} »`
    if (seen.has(id)) errors.push(`${name} : identifiant dupliqué`)
    seen.add(id)

    let label: string | undefined
    if (raw.label !== undefined) {
      if (typeof raw.label !== 'string' || raw.label.length > LABEL_MAX) errors.push(`${name} : libellé invalide (${LABEL_MAX} caractères max)`)
      else label = raw.label
    }

    const column = raw.column
    if (!Number.isInteger(column) || (column as number) < 0 || (column as number) >= COLUMN_COUNT) {
      errors.push(`${name} : colonne invalide (0 à ${COLUMN_COUNT - 1})`)
    }
    const order = raw.order
    if (!isNum(order)) errors.push(`${name} : ordre invalide`)

    const width = raw.width ?? SECTION_DEFAULTS.width
    if (width !== 1 && width !== 2) errors.push(`${name} : largeur 1 ou 2 uniquement`)
    else if (width === 2 && column === COLUMN_COUNT - 1) errors.push(`${name} : largeur 2 interdite dans la dernière colonne`)

    const height = raw.height ?? SECTION_DEFAULTS.height
    if (height !== 'auto' && !(isNum(height) && height >= HEIGHT_MIN && height <= HEIGHT_MAX)) {
      errors.push(`${name} : hauteur « auto » ou ${HEIGHT_MIN} à ${HEIGHT_MAX} px`)
    }

    const visible = raw.visible ?? SECTION_DEFAULTS.visible
    if (typeof visible !== 'boolean') errors.push(`${name} : visibilité invalide`)

    const fontScale = raw.fontScale ?? SECTION_DEFAULTS.fontScale
    if (!isNum(fontScale) || fontScale < FONT_MIN || fontScale > FONT_MAX) errors.push(`${name} : taille du texte ${FONT_MIN} à ${FONT_MAX}`)

    const spacing = raw.spacing ?? SECTION_DEFAULTS.spacing
    if (!isNum(spacing) || spacing < SPACING_MIN || spacing > SPACING_MAX) errors.push(`${name} : espacement ${SPACING_MIN} à ${SPACING_MAX} px`)

    out.push({
      id,
      ...(label !== undefined ? { label } : {}),
      column: column as number,
      order: order as number,
      width: width as 1 | 2,
      height: height as SectionHeight,
      visible: visible as boolean,
      fontScale: fontScale as number,
      spacing: spacing as number,
    })
  })

  if (errors.length === 0 && !out.some((s) => s.visible)) errors.push('Au moins une section doit rester visible')
  return errors.length ? { ok: false, errors } : { ok: true, sections: out }
}

/** Lecture tolérante d'une réponse layout du VPS. Renvoie null si inexploitable. */
export function parseLayout(input: unknown): Layout | null {
  if (!isObj(input)) return null
  const res = validateSections(input.sections)
  if (!res.ok) return null
  return {
    version: isNum(input.version) ? input.version : undefined,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : null,
    sections: res.sections,
    // Valeur inconnue (moteur plus récent) : traitée comme « aucun thème » plutôt que de rejeter la disposition
    theme: isTheme(input.theme) ? input.theme : null,
  }
}

/** Accepte `[...]` ou `{ categories: [...] }`, éléments chaîne ou `{ id, label }`. */
export function parseCategories(input: unknown): Category[] | null {
  const list = Array.isArray(input) ? input : isObj(input) && Array.isArray(input.categories) ? input.categories : null
  if (!list) return null
  const out: Category[] = []
  for (const c of list) {
    if (typeof c === 'string' && ID_RE.test(c)) out.push({ id: c, label: c })
    else if (isObj(c) && typeof c.id === 'string' && ID_RE.test(c.id)) {
      out.push({ id: c.id, label: typeof c.label === 'string' && c.label ? c.label.slice(0, LABEL_MAX) : c.id })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Modèle éditeur : 4 colonnes, chacune une pile ordonnée.
// ---------------------------------------------------------------------------

/** Piles par colonne, triées par `order` (tri stable, comme le moteur TV). */
export function toColumns(sections: Section[]): Section[][] {
  const cols: Section[][] = Array.from({ length: COLUMN_COUNT }, () => [])
  sections
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.order - b.s.order || a.i - b.i)
    .forEach(({ s }) => cols[Math.min(Math.max(s.column, 0), COLUMN_COUNT - 1)].push(s))
  return cols
}

/**
 * Recalcule column/order depuis les piles. Numérotation par rang puis par colonne
 * (1re carte de chaque colonne, puis 2e…) : c'est le schéma de layout.default.json
 * (fleurs 0, pre-roules 1, resines 2, huiles 3, bonbons 4, infusions 5), qui garantit
 * que le placement « dense » du moteur respecte l'empilement voulu.
 */
export function fromColumns(cols: Section[][]): Section[] {
  const out: Section[] = []
  const depth = Math.max(0, ...cols.map((c) => c.length))
  let order = 0
  for (let row = 0; row < depth; row++) {
    for (let col = 0; col < cols.length; col++) {
      const s = cols[col][row]
      if (s) out.push({ ...s, column: col, order: order++, width: col === COLUMN_COUNT - 1 ? 1 : s.width })
    }
  }
  return out
}

export function normalize(sections: Section[]): Section[] {
  return fromColumns(toColumns(sections))
}

/** Déplace une section vers une colonne et une position (index dans la pile cible). */
export function moveSection(sections: Section[], id: string, toColumn: number, toIndex: number): Section[] {
  const cols = toColumns(sections)
  let moving: Section | undefined
  for (const col of cols) {
    const i = col.findIndex((s) => s.id === id)
    if (i >= 0) moving = col.splice(i, 1)[0]
  }
  if (!moving) return sections
  const target = Math.min(Math.max(Math.round(toColumn), 0), COLUMN_COUNT - 1)
  const idx = Math.min(Math.max(Math.round(toIndex), 0), cols[target].length)
  cols[target].splice(idx, 0, moving)
  return fromColumns(cols)
}

export function locate(sections: Section[], id: string): { column: number; index: number; size: number } | null {
  const cols = toColumns(sections)
  for (let c = 0; c < cols.length; c++) {
    const i = cols[c].findIndex((s) => s.id === id)
    if (i >= 0) return { column: c, index: i, size: cols[c].length }
  }
  return null
}

/** Déplacement relatif (commandes clavier / boutons). Dans une nouvelle colonne, la section garde son rang si possible. */
export function nudge(sections: Section[], id: string, dir: 'left' | 'right' | 'up' | 'down'): Section[] {
  const at = locate(sections, id)
  if (!at) return sections
  if (dir === 'up') return at.index === 0 ? sections : moveSection(sections, id, at.column, at.index - 1)
  if (dir === 'down') return at.index >= at.size - 1 ? sections : moveSection(sections, id, at.column, at.index + 1)
  const col = at.column + (dir === 'left' ? -1 : 1)
  if (col < 0 || col >= COLUMN_COUNT) return sections
  return moveSection(sections, id, col, at.index)
}

export function canNudge(sections: Section[], id: string, dir: 'left' | 'right' | 'up' | 'down'): boolean {
  const at = locate(sections, id)
  if (!at) return false
  if (dir === 'up') return at.index > 0
  if (dir === 'down') return at.index < at.size - 1
  if (dir === 'left') return at.column > 0
  return at.column < COLUMN_COUNT - 1
}

export function updateSection(sections: Section[], id: string, patch: Partial<Omit<Section, 'id'>>): Section[] {
  return normalize(sections.map((s) => (s.id === id ? clampSection({ ...s, ...patch }) : s)))
}

/** Ramène une section dans les bornes du contrat (utilisé par les réglages de l'éditeur). */
export function clampSection(s: Section): Section {
  const column = Math.min(Math.max(Math.round(s.column), 0), COLUMN_COUNT - 1)
  const width: 1 | 2 = s.width === 2 && column < COLUMN_COUNT - 1 ? 2 : 1
  const height: SectionHeight =
    s.height === 'auto' ? 'auto' : Math.min(Math.max(Math.round(Number(s.height) || HEIGHT_MIN), HEIGHT_MIN), HEIGHT_MAX)
  const fontScale = Math.round(Math.min(Math.max(s.fontScale, FONT_MIN), FONT_MAX) * 100) / 100
  const spacing = Math.round(Math.min(Math.max(s.spacing, SPACING_MIN), SPACING_MAX))
  return { ...s, column, width, height, fontScale, spacing }
}

/** Ajoute en bas de la colonne la plus courte les catégories du catalogue absentes de la disposition. */
export function withMissingCategories(sections: Section[], categories: Category[]): Section[] {
  const known = new Set(sections.map((s) => s.id))
  const missing = categories.filter((c) => !known.has(c.id))
  if (missing.length === 0) return sections
  const cols = toColumns(sections)
  for (const c of missing) {
    const shortest = cols.reduce((best, col, i) => (col.length < cols[best].length ? i : best), 0)
    cols[shortest].push({ id: c.id, label: c.label, column: shortest, order: 0, ...SECTION_DEFAULTS })
  }
  return fromColumns(cols)
}

/** Empreinte stable (indépendante de l'ordre des clés et de l'ordre du tableau) pour comparer deux dispositions. */
export function fingerprint(sections: Section[]): string {
  return JSON.stringify(
    normalize(sections)
      .map((s) => [s.id, s.label ?? null, s.column, s.order, s.width, s.height, s.visible, s.fontScale, s.spacing])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  )
}

export function sameLayout(a: Section[] | null | undefined, b: Section[] | null | undefined): boolean {
  if (!a || !b) return !a && !b
  return fingerprint(a) === fingerprint(b)
}

/** Compare disposition ET thème (absent = null). */
export function sameContent(
  a: { sections: Section[]; theme?: Theme | null } | null | undefined,
  b: { sections: Section[]; theme?: Theme | null } | null | undefined
): boolean {
  if (!a || !b) return !a && !b
  return (a.theme ?? null) === (b.theme ?? null) && sameLayout(a.sections, b.sections)
}

/** Jeton de version d'un brouillon distant : updatedAt si fourni par le VPS, sinon empreinte du contenu. */
export function revisionOf(layout: Layout | null): string | null {
  if (!layout) return null
  return layout.updatedAt ? `t:${layout.updatedAt}` : `f:${layout.theme ?? '-'}:${fingerprint(layout.sections)}`
}

/** Libellé d'affichage : libellé de la section, sinon celui du catalogue, sinon l'id. */
export function labelOf(s: Section, categories: Category[]): string {
  return s.label || categories.find((c) => c.id === s.id)?.label || s.id
}

/** Message prêt pour postMessage (§8, étendu au thème — mission 4). */
export function previewMessage(sections: Section[], theme: Theme | null = null) {
  return { type: 'coffee-layout-preview' as const, sections: normalize(sections), theme }
}
