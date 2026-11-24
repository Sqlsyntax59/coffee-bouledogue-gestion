'use client'

import { useState, useRef, useEffect, useId } from 'react'
import { usePathname } from 'next/navigation'
import Icon from '@/components/ui/Icon'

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

/**
 * Contextual help for the current page, built into the app shell:
 * `rail` = entry in the desktop sidebar (popover opens to the right),
 * `header` = icon button in the mobile top bar (popover drops below).
 */
export default function HelpBubble({ variant }: { variant: 'rail' | 'header' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  const popId = useId()

  const text = helpTexts[pathname] || null

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (!text) return null

  return (
    <div ref={ref} className={variant === 'rail' ? 'relative' : ''}>
      {variant === 'rail' ? (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="btn btn-ghost w-full justify-start h-10 px-3.5"
          aria-expanded={open}
          aria-controls={popId}
        >
          <Icon name="info" className="w-[18px] h-[18px]" />
          Aide sur cette page
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="btn btn-ghost w-10 px-0"
          aria-label="Aide"
          aria-expanded={open}
          aria-controls={popId}
        >
          <Icon name="info" className="w-5 h-5" />
        </button>
      )}
      {open && (
        <div
          id={popId}
          role="note"
          className={`glass backdrop-blur-xl z-50 !rounded-card p-4 text-sm leading-relaxed text-ink-2 animate-dialog-in ${
            variant === 'rail'
              ? 'absolute bottom-0 left-[calc(100%+18px)] w-80'
              : 'fixed top-[76px] right-3 left-3 sm:left-auto sm:w-80'
          }`}
        >
          <span className="flex items-center gap-2 mb-1.5 text-[13px] font-semibold text-ink">
            <Icon name="info" className="w-4 h-4 text-amber-ink" /> Aide
          </span>
          {text}
        </div>
      )}
    </div>
  )
}
