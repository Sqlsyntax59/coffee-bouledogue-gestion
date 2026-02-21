'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const links = [
  { href: '/retailer/stock', label: 'Stock' },
  { href: '/retailer/sales-report', label: 'Ventes' },
  { href: '/retailer/adjustments', label: 'Ajustements' },
  { href: '/retailer/ledger', label: 'Ledger' },
  { href: '/retailer', label: 'Déclaration (Audit)' },
]

export default function NavRetailer() {
  const pathname = usePathname()

  return (
    <nav className="flex gap-3 mb-6 text-sm flex-wrap bg-bd-card rounded-lg px-4 py-3">
      {links.map(({ href, label }) => {
        const isActive = href === '/retailer'
          ? pathname === '/retailer'
          : pathname.startsWith(href)
        return (
          <Link
            key={href}
            href={href}
            className={isActive
              ? 'text-lime-400 font-semibold'
              : 'text-violet-300 hover:text-white transition-colors'}
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
