import type { IconName } from '@/components/ui/Icon'

export type NavItem = { href: string; label: string; icon: IconName; hint: string }
export type ShellRole = 'supplier' | 'retailer'

// Labels are kept identical to the previous navigation (E2E tests select links by name).
export const NAV: Record<ShellRole, NavItem[]> = {
  supplier: [
    { href: '/supplier', label: 'Dashboard', icon: 'dashboard', hint: 'Vue d’ensemble du réseau' },
    { href: '/supplier/retailers', label: 'Retailers', icon: 'store', hint: 'Comptes et accès des dépôts' },
    { href: '/supplier/products', label: 'Produits', icon: 'box', hint: 'Catalogue et vignettes' },
    { href: '/supplier/consignments', label: 'Livraisons', icon: 'truck', hint: 'Créer, poster, annuler' },
    { href: '/supplier/stocks', label: 'Stocks', icon: 'layers', hint: 'Stock par dépôt' },
    { href: '/supplier/adjustments', label: 'Ajustements', icon: 'adjust', hint: 'Valider les demandes des dépôts' },
    { href: '/supplier/export', label: 'Export', icon: 'download', hint: 'Bilan CSV par période' },
  ],
  retailer: [
    { href: '/retailer/stock', label: 'Stock', icon: 'stock', hint: 'Mon stock en temps réel' },
    { href: '/retailer/sales-report', label: 'Ventes', icon: 'sales', hint: 'Déclarer mes ventes' },
    { href: '/retailer/adjustments', label: 'Ajustements', icon: 'adjust', hint: 'Casse, perte, inventaire' },
    { href: '/retailer/ledger', label: 'Ledger', icon: 'ledger', hint: 'Historique des mouvements' },
  ],
}

// Rubriques placées sous le séparateur du menu fournisseur (outils hors gestion des dépôts).
export const NAV_TOOLS: Record<ShellRole, NavItem[]> = {
  supplier: [
    { href: '/supplier/shop-tv', label: 'Écran du shop', icon: 'tv', hint: 'Prévisualiser et disposer le menu TV' },
  ],
  retailer: [],
}

export function isActive(href: string, pathname: string, role: ShellRole) {
  const root = role === 'supplier' ? '/supplier' : '/retailer'
  return href === root ? pathname === root : pathname.startsWith(href)
}
