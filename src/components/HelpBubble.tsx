'use client'

import { useState, useRef, useEffect } from 'react'
import { usePathname } from 'next/navigation'

const helpTexts: Record<string, string> = {
  '/retailer/stock': 'Votre stock en temps réel, calculé automatiquement. Il se met à jour après chaque livraison, déclaration de ventes ou ajustement.',
  '/retailer/sales-report': 'Déclarez les quantités vendues par produit sur une période. Chaque période ne peut avoir qu\'un seul rapport. La quantité vendue ne peut pas dépasser le stock disponible.',
  '/retailer/adjustments': 'Corrigez le stock en cas de casse, perte ou erreur d\'inventaire. Négatif = perte, positif = ajout. Raison obligatoire.',
  '/retailer/ledger': 'Historique complet de tous les mouvements de stock : livraisons, ventes, corrections. Filtrez par date.',
  '/retailer': 'Snapshot mensuel optionnel pour comparer votre stock physique réel avec celui calculé par le système.',
  '/supplier': 'Vue d\'ensemble de tous les retailers : stocks actuels et statut des déclarations mensuelles.',
  '/supplier/retailers': 'Gérez les accès des retailers. Préférez la désactivation à la suppression.',
  '/supplier/products': 'Gérez le catalogue (SKU + nom). Désactivez un produit sans affecter l\'historique. Suppression impossible si des mouvements existent.',
  '/supplier/consignments': 'Workflow : DRAFT → POSTED → optionnel CANCELLED. Seul POSTED crédite le stock. Une annulation fait un reversal automatique.',
  '/supplier/stocks': 'Stock total par retailer actif. Cliquez pour voir le détail par produit ou accéder au ledger.',
  '/supplier/export': 'Téléchargez un bilan consolidé par retailer et période : livraisons, ventes, ajustements, stock final.',
}

export default function HelpBubble() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()

  const text = helpTexts[pathname] || null

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  if (!text) return null

  return (
    <div ref={ref} className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50">
      <button
        onClick={() => setOpen(!open)}
        className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-violet-600 text-white text-lg sm:text-xl font-bold hover:bg-violet-700 transition-colors shadow-lg shadow-violet-500/30"
        aria-label="Aide"
      >
        ?
      </button>
      {open && (
        <div className="absolute bottom-12 sm:bottom-14 right-0 w-72 sm:w-80 max-w-[calc(100vw-2rem)] bg-bd-card text-gray-200 text-sm rounded-lg shadow-lg shadow-violet-500/20 p-3 sm:p-4 border border-violet-500/30">
          {text}
        </div>
      )}
    </div>
  )
}
