# Design system — Carbon & Amber (Industrial Glass)

Refonte visuelle de Dépôt Supervision, branche `design/carbon-amber` (issue de `release/1.4.0-beta.1`). Aucune règle métier, requête, RPC ni politique RLS n'a été modifiée : seule la couche d'interface change.

## Principes

- **Sombre par défaut**, thème clair en alternative (bascule dans le rail, l'en-tête mobile ou la palette Ctrl K ; choix mémorisé dans `localStorage`, appliqué avant le premier rendu).
- **Une seule couleur d'accent** : l'ambre industriel signale ce qui est interactif ou actif (action principale, entrée de menu active, données). Les couleurs d'état (vert, rouge, jaune) sont réservées aux états et toujours accompagnées d'un libellé ou d'une icône.
- **Matériaux** : verre fumé (`.glass`) à bord métallique usiné, reflet spéculaire sur l'angle supérieur gauche, puits creusés (`.well`) pour les zones de saisie ; fond carbone avec lumière ambiante ambre et trame fine.
- **Une signature** : le filament ambre (barre lumineuse qui glisse sur l'entrée active du menu, courbe des ventes, arête lumineuse des modales). Le reste reste sobre.
- **Mobile d'abord pour les détaillants** : barre d'onglets en bas d'écran, cartes au lieu de tableaux sous 640 px, cibles tactiles ≥ 44 px, barre d'action collante sur la déclaration de ventes.

## Tokens (`src/app/globals.css`, exposés à Tailwind par `tailwind.config.js`)

| Token | Sombre | Clair | Usage |
|-------|--------|-------|-------|
| `canvas` | #06090D Obsidian | #E4E8EC | fond |
| `surface` / `raised` | #0D141C / #18212B | #FAFBFC / #FFFFFF | verre, contrôles |
| `metal` | #66717D | #78828D | arêtes, séparateurs (jamais du texte courant) |
| `ink` / `ink-2` / `ink-3` | #F1F3F5 / #B8C0C9 / #8A96A3 | #0D141C / #343E4A / #525D69 | texte principal / secondaire / discret |
| `amber` / `amber-soft` | #FF8A00 / #FFB347 | idem | remplissages, lumière |
| `amber-ink` | #FFA033 | #964800 | ambre utilisé comme texte |
| `ok`, `crit`, `warn` (+ `-ink`) | #22C55E, #EF4444, #FACC15 | assombris | états |

Les valeurs sont des triplets RVB (`--c-…`) : toute classe Tailwind accepte l'opacité (`bg-amber/10`, `border-metal/25`).

**Contrastes vérifiés par calcul** (WCAG 2.x, script dans le rapport de test) : tout texte ≥ 4,5:1 sur `canvas`, `surface` et `raised` dans les deux thèmes (minimum 5,0:1) ; texte sur bouton ambre 8,4:1 ; texte blanc sur bouton danger ≥ 4,5:1.

## Typographie

Une seule famille variable, **Archivo** (`next/font/google`, axe de largeur `wdth`). La largeur porte la hiérarchie :
- `.type-display` (wdth 118, 750) : titres de page ;
- `.type-numeral` (wdth 112, chiffres tabulaires) : KPI et quantités ;
- `.type-label` (wdth 88) : petites étiquettes ;
- corps en wdth 100.

## Composants

| Composant | Fichier | Rôle |
|-----------|---------|------|
| `AppShell` | `src/components/shell/AppShell.tsx` | rail latéral (≥ 1024 px), en-tête + barre d'onglets (détaillant) ou tiroir (fournisseur) sur mobile, transition de page |
| `CommandPalette` | `src/components/shell/CommandPalette.tsx` | Ctrl/⌘ K : pages, thème, déconnexion ; navigation clavier |
| `nav.ts` | `src/components/shell/nav.ts` | entrées de menu (libellés inchangés, utilisés par les E2E) |
| `HelpBubble` | `src/components/HelpBubble.tsx` | aide contextuelle intégrée au rail et à l'en-tête mobile |
| `PageHeader`, `Panel` | `src/components/ui/` | titre de page (h1), panneau de verre |
| `Kpi`, `AreaChart`, `Sparkline`, `BarList`, `Ring`, `LoadingState`, `SkeletonBlock` | `src/components/ui/charts.tsx` | données et chargement |
| `PointerLight` | `src/components/ui/PointerLight.tsx` | un seul écouteur : lumière qui suit le pointeur sur les surfaces `[data-glow]` |
| `Icon` | `src/components/ui/Icon.tsx` | jeu d'icônes trait 24 px |
| Classes | `globals.css` | `.glass`, `.well`, `.btn-*`, `.field`, `.chip-*`, `.alert-*`, `.table-shell` + `.table-pro`, `.skeleton` |

Les graphiques sont en SVG natif, sans dépendance. Ils n'utilisent que des données déjà chargées par l'application. Chaque graphique est mono-série (une seule teinte ambre), avec valeurs imprimées ou infobulle, et tableau équivalent pour lecteur d'écran (`AreaChart`).

## Mouvement

- Une entrée orchestrée par écran (page qui se dépose, KPI en cascade, courbes qui se tracent, barres qui se remplissent, compteurs animés).
- Réponses aux actions : barre lumineuse du menu, arête ambre au survol des cartes (`[data-glow]`), dialogues et palette qui montent, alertes qui apparaissent.
- Aucun effet permanent. `prefers-reduced-motion` : animations et transitions réduites à ~0, compteurs affichés directement, lumière au pointeur désactivée (et désactivée aussi sur écran tactile).

## Accessibilité

- Focus visible ambre sur tous les éléments, piégeage du focus dans la modale (inchangé), palette en `combobox`/`listbox`.
- Libellés de formulaires reliés (`id`/`htmlFor`) sur les pages refaites.
- États jamais portés par la couleur seule (puce avec libellé, icône, ou point accompagné d'un texte).
- Zoom autorisé (pas de `maximum-scale`), aucun débordement horizontal à 375 px (vérifié par les tests responsive).

## Alignement sur l'image de référence (2026-11-25)

L'image de référence validée par le propriétaire a été reçue après la première passe. Les écarts relevés ont été corrigés :

| Élément de la référence | Implémentation |
|-------------------------|----------------|
| Facette lumineuse en diagonale dans l'angle supérieur droit des cartes | 1re couche de fond de `.glass` (désactivable par `.no-glint` pour les petits éléments) + reflet renforcé sur l'arête du même angle |
| Bordures fines, claires et nettes sur tout le tour | arête métallique plus visible sur les côtés et le bas |
| Cadre de verre extérieur autour du tableau de bord | `.bezel` autour du contenu des pages (≥ 1024 px) |
| Colonnes ambre lumineuses (haut vif, fondu vers le bas, valeur au-dessus) | `ColumnChart` : stock par dépôt (tableau de bord, page Stocks) |
| KPI en deux zones : tuile d'icône, chiffre principal coloré, séparateur vertical, deux chiffres secondaires | `KpiSplit` (tableau de bord fournisseur) ; tuiles `.icon-tile` sur tous les KPI |
| Carte d'explication imbriquée à côté du graphique | carte « Lecture du graphique » du stock par dépôt |
| Sélecteur de période en pilule (« This Year ») | sélecteur 8 / 12 / 26 semaines sur la courbe des ventes |
| Tableau : titre ambre, recherche, séparateurs de colonnes, icônes d'en-tête, quantités ambre, pied « Affichage de 1 à N » + pagination | `Panel accent`, `.table-pro` (séparateurs, `.th-icon`, `.qty-amber`, `.table-footer`, `.page-btn`) ; tableau des dépôts du tableau de bord avec recherche et pagination côté client |
| Bouton contour ambre (« View All → ») | `.btn-outline` (« Tout voir ») |

## Validation (2026-11-24, Node 24.22.3, base Supabase locale vierge)

- `npm run verify:local` : **13/13 étapes OK**, dont build de production, migrations 8/8, RLS 14/14, concurrence 6/6, RPC 20/20 et **Playwright 56/56**. Les 48 tests existants passent sans modification, et la refonte ajoute 8 tests de non-régression (`e2e/supplier.shell.spec.ts`, `e2e/retailer.shell.spec.ts`) :
  - thème mémorisé ;
  - palette Ctrl K (ouverture, filtre, navigation, Échap) ;
  - `aria-current` ;
  - `prefers-reduced-motion` ;
  - tiroir mobile ;
  - barre d'onglets mobile ;
  - aide contextuelle (rail et en-tête mobile).
- Stabilité : tests de la coque rejoués 10 fois, avec 4 workers en parallèle, sur le build de production : 80/80.
- Deux défauts trouvés par ces tests et corrigés :
  - un Ctrl K pressé juste à l'affichage de la page pouvait être perdu ;
  - un Échap pressé juste après la réouverture de la palette pouvait être ignoré.
- Revue visuelle dans Chromium (Playwright) : toutes les pages à 1440 px et 375 px, thèmes sombre et clair, modale, palette, tiroir. Aucun débordement horizontal à 375 px.

## Limites connues

- L'image de référence mentionnée dans la demande n'a pas été reçue : la direction a été construite à partir de la description écrite et de la palette fournie.
- Figma, Context7 et shadcn n'étaient pas utilisables dans cet environnement (authentification requise, projet sans Radix) : composants écrits à la main.
- Le gabarit HTML du PDF d'export garde l'ancienne charte (violet/vert) : la génération du document n'a pas été modifiée.
- Pas de test avec un lecteur d'écran réel ni sur appareil physique.
