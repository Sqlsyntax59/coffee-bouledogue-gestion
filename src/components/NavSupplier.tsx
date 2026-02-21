'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const links = [
  { href: '/supplier', label: 'Dashboard' },
  { href: '/supplier/retailers', label: 'Retailers' },
  { href: '/supplier/products', label: 'Produits' },
  { href: '/supplier/consignments', label: 'Livraisons' },
  { href: '/supplier/stocks', label: 'Stocks' },
  { href: '/supplier/export', label: 'Export CSV' },
]

export default function NavSupplier() {
  const pathname = usePathname()

  return (
    <nav className="flex gap-3 mb-6 text-sm flex-wrap bg-bd-card rounded-lg px-4 py-3">
      {links.map(({ href, label }) => {
        const isActive = href === '/supplier'
          ? pathname === '/supplier'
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
