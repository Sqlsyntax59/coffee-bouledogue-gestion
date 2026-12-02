import { test, expect } from '@playwright/test'
import {
  canNudge,
  clampSection,
  isTheme,
  sameContent,
  themeLabel,
  fingerprint,
  locate,
  moveSection,
  normalize,
  nudge,
  parseCategories,
  parseLayout,
  previewMessage,
  revisionOf,
  sameLayout,
  toColumns,
  updateSection,
  validateSections,
  withMissingCategories,
  type Section,
} from '../../src/lib/shopTv/layout'

/** Tests unitaires purs (aucun navigateur, aucun réseau) du modèle src/lib/shopTv/layout.ts. */

const DEFAULT: Section[] = [
  { id: 'fleurs', column: 0, order: 0, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'pre-roules', column: 1, order: 1, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'resines', column: 2, order: 2, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'huiles', column: 3, order: 3, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'bonbons', column: 2, order: 4, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
  { id: 'infusions', column: 3, order: 5, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 },
]
const ids = (cols: Section[][]) => cols.map((c) => c.map((s) => s.id))
const errorsOf = (input: unknown) => {
  const r = validateSections(input)
  return r.ok ? [] : r.errors
}

test.describe('validateSections — contrat §2/3', () => {
  test('accepte layout.default.json tel quel', () => {
    expect(validateSections(DEFAULT).ok).toBe(true)
  })

  test('complète les champs optionnels avec les valeurs par défaut', () => {
    const r = validateSections([{ id: 'fleurs', column: 0, order: 0 }])
    expect(r.ok && r.sections[0]).toEqual({ id: 'fleurs', column: 0, order: 0, width: 1, height: 'auto', visible: true, fontScale: 1, spacing: 0 })
  })

  test('colonnes 0 à 3 uniquement, entières', () => {
    expect(errorsOf([{ ...DEFAULT[0], column: 4 }]).join()).toContain('colonne')
    expect(errorsOf([{ ...DEFAULT[0], column: -1 }]).join()).toContain('colonne')
    expect(errorsOf([{ ...DEFAULT[0], column: 1.5 }]).join()).toContain('colonne')
  })

  test('largeur 1 ou 2, et 2 interdit en colonne 3', () => {
    expect(errorsOf([{ ...DEFAULT[0], width: 3 }]).join()).toContain('largeur')
    expect(errorsOf([{ ...DEFAULT[3], width: 2 }]).join()).toContain('dernière colonne')
    expect(validateSections([{ ...DEFAULT[2], width: 2 }]).ok).toBe(true)
  })

  test('hauteur auto ou 60 à 4000', () => {
    expect(validateSections([{ ...DEFAULT[0], height: 60 }]).ok).toBe(true)
    expect(validateSections([{ ...DEFAULT[0], height: 4000 }]).ok).toBe(true)
    expect(errorsOf([{ ...DEFAULT[0], height: 59 }]).join()).toContain('hauteur')
    expect(errorsOf([{ ...DEFAULT[0], height: 4001 }]).join()).toContain('hauteur')
    expect(errorsOf([{ ...DEFAULT[0], height: '100px' }]).join()).toContain('hauteur')
  })

  test('fontScale 0.8–3, spacing 0–40', () => {
    expect(errorsOf([{ ...DEFAULT[0], fontScale: 0.79 }]).join()).toContain('texte')
    expect(errorsOf([{ ...DEFAULT[0], fontScale: 3.01 }]).join()).toContain('texte')
    expect(errorsOf([{ ...DEFAULT[0], fontScale: 1.3 }]).join()).toEqual('')
    expect(errorsOf([{ ...DEFAULT[0], fontScale: 2 }]).join()).toEqual('')
    expect(errorsOf([{ ...DEFAULT[0], fontScale: 3 }]).join()).toEqual('')
    expect(errorsOf([{ ...DEFAULT[0], spacing: 41 }]).join()).toContain('espacement')
    expect(errorsOf([{ ...DEFAULT[0], spacing: -1 }]).join()).toContain('espacement')
  })

  test('identifiants valides et uniques', () => {
    expect(errorsOf([{ ...DEFAULT[0], id: 'Fleurs!' }]).join()).toContain('identifiant')
    expect(errorsOf([DEFAULT[0], { ...DEFAULT[1], id: 'fleurs' }]).join()).toContain('dupliqué')
  })

  test('au moins une section visible', () => {
    expect(errorsOf(DEFAULT.map((s) => ({ ...s, visible: false })))).toContain('Au moins une section doit rester visible')
  })

  test('refuse champs inconnus, types incorrects et listes vides', () => {
    expect(errorsOf([{ ...DEFAULT[0], evil: '<script>' }]).join()).toContain('inconnu')
    expect(errorsOf([{ ...DEFAULT[0], visible: 'yes' }]).join()).toContain('visibilité')
    expect(errorsOf([])).not.toHaveLength(0)
    expect(errorsOf('nope')).not.toHaveLength(0)
    expect(errorsOf([{ ...DEFAULT[0], label: 'x'.repeat(81) }]).join()).toContain('libellé')
  })
})

test.describe('conversion des déplacements en column/order', () => {
  test('toColumns reproduit l’empilement par défaut', () => {
    expect(ids(toColumns(DEFAULT))).toEqual([['fleurs'], ['pre-roules'], ['resines', 'bonbons'], ['huiles', 'infusions']])
  })

  test('normalize conserve exactement layout.default.json (ordre par rang puis par colonne)', () => {
    expect(normalize(DEFAULT)).toEqual(DEFAULT)
  })

  test('moveSection : vers une autre colonne, à une position', () => {
    const next = moveSection(DEFAULT, 'infusions', 0, 0)
    expect(ids(toColumns(next))).toEqual([['infusions', 'fleurs'], ['pre-roules'], ['resines', 'bonbons'], ['huiles']])
    expect(validateSections(next).ok).toBe(true)
    // ordres uniques et cohérents
    expect(new Set(next.map((s) => s.order)).size).toBe(next.length)
  })

  test('moveSection : réordonnancement vertical dans une colonne', () => {
    const next = moveSection(DEFAULT, 'bonbons', 2, 0)
    expect(ids(toColumns(next))[2]).toEqual(['bonbons', 'resines'])
  })

  test('moveSection borne les indices et colonnes', () => {
    const next = moveSection(DEFAULT, 'fleurs', 9, 99)
    expect(locate(next, 'fleurs')).toEqual({ column: 3, index: 2, size: 3 })
  })

  test('une section large déplacée en colonne 4 repasse en largeur 1', () => {
    const wide = updateSection(DEFAULT, 'resines', { width: 2 })
    expect(wide.find((s) => s.id === 'resines')!.width).toBe(2)
    const moved = moveSection(wide, 'resines', 3, 0)
    expect(moved.find((s) => s.id === 'resines')!.width).toBe(1)
    expect(validateSections(moved).ok).toBe(true)
  })

  test('nudge / canNudge : gauche, droite, haut, bas et limites', () => {
    expect(canNudge(DEFAULT, 'fleurs', 'left')).toBe(false)
    expect(canNudge(DEFAULT, 'huiles', 'right')).toBe(false)
    expect(canNudge(DEFAULT, 'fleurs', 'up')).toBe(false)
    expect(canNudge(DEFAULT, 'resines', 'down')).toBe(true)
    expect(nudge(DEFAULT, 'fleurs', 'left')).toBe(DEFAULT)
    expect(locate(nudge(DEFAULT, 'bonbons', 'up'), 'bonbons')).toMatchObject({ column: 2, index: 0 })
    expect(locate(nudge(DEFAULT, 'bonbons', 'left'), 'bonbons')).toMatchObject({ column: 1, index: 1 })
  })
})

test.describe('réglages bornés', () => {
  test('clampSection ramène dans les bornes', () => {
    const s = clampSection({ ...DEFAULT[0], column: 3, width: 2, fontScale: 4, spacing: 99, height: 10 })
    expect(s).toMatchObject({ column: 3, width: 1, fontScale: 3, spacing: 40, height: 60 })
  })
})

test.describe('détection des modifications et restauration locale', () => {
  test('sameLayout ignore l’ordre du tableau et des clés', () => {
    const shuffled = [...DEFAULT].reverse().map(({ id, ...rest }) => ({ ...rest, id }))
    expect(sameLayout(DEFAULT, shuffled)).toBe(true)
    expect(fingerprint(DEFAULT)).toBe(fingerprint(shuffled))
  })

  test('toute modification est détectée', () => {
    expect(sameLayout(DEFAULT, updateSection(DEFAULT, 'fleurs', { fontScale: 1.1 }))).toBe(false)
    expect(sameLayout(DEFAULT, updateSection(DEFAULT, 'bonbons', { visible: false }))).toBe(false)
    expect(sameLayout(DEFAULT, moveSection(DEFAULT, 'bonbons', 2, 0))).toBe(false)
  })

  test('revenir à la référence enregistrée annule la différence', () => {
    const edited = moveSection(updateSection(DEFAULT, 'fleurs', { spacing: 10 }), 'huiles', 0, 1)
    expect(sameLayout(edited, DEFAULT)).toBe(false)
    const restored = normalize(DEFAULT)
    expect(sameLayout(restored, DEFAULT)).toBe(true)
  })

  test('revisionOf : updatedAt prioritaire, sinon empreinte', () => {
    expect(revisionOf({ updatedAt: '2026-11-29T02:46:00Z', sections: DEFAULT })).toBe('t:2026-11-29T02:46:00Z')
    expect(revisionOf({ sections: DEFAULT })).toMatch(/^f:/)
    expect(revisionOf(null)).toBeNull()
  })
})

test.describe('lecture tolérante des réponses VPS', () => {
  test('parseCategories accepte plusieurs formes', () => {
    expect(parseCategories({ categories: [{ id: 'fleurs', label: 'Fleurs' }] })).toEqual([{ id: 'fleurs', label: 'Fleurs' }])
    expect(parseCategories(['fleurs'])).toEqual([{ id: 'fleurs', label: 'fleurs' }])
    expect(parseCategories({ nope: 1 })).toBeNull()
    expect(parseCategories([{ id: 'BAD ID' }])).toEqual([])
  })

  test('parseLayout rejette un layout invalide', () => {
    expect(parseLayout({ sections: DEFAULT, updatedAt: 'x' })?.sections).toHaveLength(6)
    expect(parseLayout({ sections: [{ ...DEFAULT[3], width: 2 }] })).toBeNull()
    expect(parseLayout(null)).toBeNull()
  })

  test('withMissingCategories ajoute les nouvelles catégories du catalogue', () => {
    const next = withMissingCategories(DEFAULT, [{ id: 'fleurs', label: 'Fleurs' }, { id: 'nouveau', label: 'Nouveau' }])
    expect(next).toHaveLength(7)
    expect(locate(next, 'nouveau')).toMatchObject({ column: 0 })
    expect(validateSections(next).ok).toBe(true)
  })

  test('previewMessage respecte la structure §8', () => {
    const m = previewMessage(DEFAULT)
    expect(m.type).toBe('coffee-layout-preview')
    expect(m.sections).toEqual(DEFAULT)
  })
})

test.describe('thème de fond (mission 4)', () => {
  test('isTheme : seules les 6 valeurs du contrat VPS', () => {
    for (const t of ['noel', 'halloween', 'valentin', 'anniversaire', 'irlandais', 'tropical']) expect(isTheme(t)).toBe(true)
    for (const t of ['martien', 'Noel', '', null, undefined, 1]) expect(isTheme(t)).toBe(false)
    expect(themeLabel(null)).toContain('Aucun')
    expect(themeLabel('noel')).toBe('Noël')
  })

  test('parseLayout lit le thème, et tolère une valeur inconnue (→ aucun thème)', () => {
    expect(parseLayout({ sections: DEFAULT, theme: 'noel' })?.theme).toBe('noel')
    expect(parseLayout({ sections: DEFAULT })?.theme).toBeNull()
    expect(parseLayout({ sections: DEFAULT, theme: 'martien' })?.theme).toBeNull()
  })

  test('sameContent compare aussi le thème ; absent = null', () => {
    expect(sameContent({ sections: DEFAULT, theme: null }, { sections: DEFAULT })).toBe(true)
    expect(sameContent({ sections: DEFAULT, theme: 'noel' }, { sections: DEFAULT, theme: null })).toBe(false)
    expect(sameContent({ sections: DEFAULT, theme: 'noel' }, { sections: [...DEFAULT].reverse(), theme: 'noel' })).toBe(true)
  })

  test('révision par empreinte et message d’aperçu incluent le thème', () => {
    expect(revisionOf({ sections: DEFAULT, theme: 'noel' })).not.toBe(revisionOf({ sections: DEFAULT, theme: null }))
    expect(previewMessage(DEFAULT, 'halloween').theme).toBe('halloween')
    expect(previewMessage(DEFAULT).theme).toBeNull()
  })
})
