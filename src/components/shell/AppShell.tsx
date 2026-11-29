'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import Icon from '@/components/ui/Icon'
import HelpBubble from '@/components/HelpBubble'
import { useTheme } from '@/components/ui/theme'
import { signOut } from '@/lib/auth'
import CommandPalette, { type Command, useCommandHotkey } from './CommandPalette'
import { NAV, NAV_TOOLS, isActive, type NavItem, type ShellRole } from './nav'

const ITEM_H = 44 // px, keep in sync with the nav item height (h-11)
const ITEM_GAP = 4

export default function AppShell({ role, children }: { role: ShellRole; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { theme, toggle } = useTheme()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const items = NAV[role]
  const tools = NAV_TOOLS[role]
  const activeIndex = items.findIndex((i) => isActive(i.href, pathname, role))
  const home = items[0].href

  useCommandHotkey(setPaletteOpen)

  useEffect(() => setDrawerOpen(false), [pathname])

  const logout = useCallback(async () => {
    await signOut()
    router.push('/login')
  }, [router])

  const commands: Command[] = useMemo(
    () => [
      ...[...items, ...tools].map((i) => ({
        id: i.href,
        label: i.label,
        hint: i.hint,
        icon: i.icon,
        group: 'Pages',
        run: () => router.push(i.href),
      })),
      {
        id: 'theme',
        label: theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre',
        icon: theme === 'dark' ? 'sun' : 'moon',
        group: 'Préférences',
        run: toggle,
      },
      { id: 'logout', label: 'Se déconnecter', icon: 'logout', group: 'Session', run: logout },
    ],
    [items, tools, router, theme, toggle, logout]
  )

  const roleLabel = role === 'supplier' ? 'Espace fournisseur' : 'Espace dépôt'

  const navList = (variant: 'rail' | 'drawer') => (
    <ul className="relative flex flex-col" style={{ gap: ITEM_GAP }}>
      {variant === 'rail' && activeIndex >= 0 && (
        // Single light bar that glides to the active entry.
        <li
          aria-hidden="true"
          className="absolute left-0 right-0 rounded-ctrl pointer-events-none transition-transform duration-500 ease-out-expo"
          style={{ height: ITEM_H, transform: `translateY(${activeIndex * (ITEM_H + ITEM_GAP)}px)` }}
        >
          <span className="absolute inset-0 rounded-ctrl bg-gradient-to-r from-amber/[0.16] via-amber/[0.06] to-transparent" />
          <span className="absolute inset-0 rounded-ctrl ring-1 ring-inset ring-amber/25" />
          <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-amber shadow-[0_0_14px_2px_rgb(var(--c-accent)/0.7)]" />
        </li>
      )}
      {items.map((item) => {
        const active = isActive(item.href, pathname, role)
        return (
          <li key={item.href} className="relative">
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`group flex items-center gap-3 h-11 px-3.5 rounded-ctrl text-[14px] transition-colors ${
                active
                  ? 'text-ink font-semibold'
                  : 'text-ink-2 hover:text-ink hover:bg-metal/10'
              } ${variant === 'drawer' && active ? 'bg-amber/10 ring-1 ring-inset ring-amber/25' : ''}`}
            >
              <Icon
                name={item.icon}
                className={`w-[18px] h-[18px] transition-colors ${active ? 'text-amber-ink' : 'text-ink-3 group-hover:text-ink-2'}`}
              />
              {item.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )

  // Rubriques sous le séparateur : surbrillance propre (la barre glissante ne couvre que la liste principale).
  const toolList = (list: NavItem[]) => (
    <ul className="flex flex-col mt-4" style={{ gap: ITEM_GAP }}>
      {list.map((item) => {
        const active = pathname.startsWith(item.href)
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`group relative flex items-center gap-3 h-11 px-3.5 rounded-ctrl text-[14px] transition-colors ${
                active ? 'text-ink font-semibold bg-amber/10 ring-1 ring-inset ring-amber/25' : 'text-ink-2 hover:text-ink hover:bg-metal/10'
              }`}
            >
              {active && <span aria-hidden="true" className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-amber shadow-[0_0_14px_2px_rgb(var(--c-accent)/0.7)]" />}
              <Icon
                name={item.icon}
                className={`w-[18px] h-[18px] transition-colors ${active ? 'text-amber-ink' : 'text-ink-3 group-hover:text-ink-2'}`}
              />
              {item.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )

  const brand = (
    <Link href={home} aria-label="Accueil BouleDogue" className="flex items-center gap-3 rounded-ctrl">
      <span className="relative shrink-0">
        <span className="absolute -inset-1 rounded-full bg-amber/25 blur-md" aria-hidden="true" />
        <Image src="/boule.png" alt="" width={44} height={44} className="relative w-10 h-10 rounded-full ring-1 ring-metal/40" priority />
      </span>
      <span className="leading-tight">
        <span className="block type-display text-[17px] text-ink">BouleDogue</span>
        <span className="block type-label text-[11px] text-ink-3">{roleLabel}</span>
      </span>
    </Link>
  )

  return (
    <div className="min-h-screen lg:pl-[272px]">
      {/* Desktop rail */}
      <aside className="hidden lg:flex fixed z-30 top-3 bottom-3 left-3 w-[252px] glass backdrop-blur-xl flex-col p-4">
        <div className="px-1 pt-1 pb-5">{brand}</div>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="well flex items-center gap-2.5 h-10 px-3 mb-5 text-[13px] text-ink-3 hover:text-ink-2 transition-colors"
        >
          <Icon name="search" className="w-4 h-4" />
          <span>Rechercher</span>
          <kbd className="ml-auto text-[11px] px-1.5 py-0.5 rounded-md border border-metal/35">Ctrl K</kbd>
        </button>

        <nav aria-label="Navigation principale">
          {navList('rail')}
          {/* Séparateur sous Export : rubriques complémentaires (Écran du shop) */}
          {role === 'supplier' && <div className="hairline mt-4" aria-hidden="true" />}
          {tools.length > 0 && toolList(tools)}
        </nav>

        <div className="mt-auto pt-4">
          <div className="hairline mb-3" />
          <HelpBubble variant="rail" />
          <button
            type="button"
            onClick={toggle}
            className="btn btn-ghost w-full justify-start h-10 px-3.5"
            aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="w-[18px] h-[18px]" />
            {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
          </button>
          <button type="button" onClick={logout} className="btn btn-ghost w-full justify-start h-10 px-3.5">
            <Icon name="logout" className="w-[18px] h-[18px]" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-30 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2">
        <div className="glass backdrop-blur-xl rounded-card flex items-center gap-1 pl-2.5 pr-1.5 h-14">
          <div className="mr-auto min-w-0">{brand}</div>
          <HelpBubble variant="header" />
          <button type="button" onClick={() => setPaletteOpen(true)} className="btn btn-ghost w-10 px-0 hidden sm:inline-flex" aria-label="Rechercher">
            <Icon name="search" className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggle}
            className="btn btn-ghost w-10 px-0"
            aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="w-5 h-5" />
          </button>
          {role === 'supplier' ? (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="btn btn-ghost w-10 px-0"
              aria-label="Ouvrir le menu"
              aria-expanded={drawerOpen}
            >
              <Icon name="menu" className="w-5 h-5" />
            </button>
          ) : (
            <button type="button" onClick={logout} className="btn btn-ghost w-10 px-0" aria-label="Déconnexion">
              <Icon name="logout" className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      <main className="relative px-4 sm:px-6 lg:pl-4 lg:pr-6 pt-3 lg:pt-3 pb-28 lg:pb-3">
        {/* Desktop: the page sits inside a glass bezel, like an instrument panel. */}
        <div className="mx-auto max-w-[1320px] lg:bezel lg:min-h-[calc(100vh-1.5rem)]">
          <div key={pathname} className="animate-page-in">
            {children}
          </div>
        </div>
      </main>

      {/* Mobile bottom tab bar (retailer: mobile first) */}
      {role === 'retailer' && (
        <nav
          aria-label="Navigation principale"
          className="lg:hidden fixed z-30 bottom-0 inset-x-0 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
        >
          <ul className="glass backdrop-blur-xl rounded-card grid grid-cols-4 p-1.5">
            {items.map((item) => {
              const active = isActive(item.href, pathname, role)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex flex-col items-center justify-center gap-1 h-14 rounded-ctrl text-[11px] font-medium transition-colors ${
                      active ? 'text-ink bg-amber/10' : 'text-ink-3'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-8 rounded-b-full bg-amber shadow-[0_0_12px_2px_rgb(var(--c-accent)/0.7)]" />
                    )}
                    <Icon name={item.icon} className={`w-5 h-5 ${active ? 'text-amber-ink' : ''}`} />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      )}

      {/* Mobile drawer (supplier) */}
      {role === 'supplier' && drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[60] bg-canvas/70 backdrop-blur-sm animate-scrim-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false)
          }}
          onKeyDown={(e) => e.key === 'Escape' && setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="glass backdrop-blur-xl absolute top-3 bottom-3 left-3 w-[min(300px,calc(100vw-1.5rem))] p-4 flex flex-col overflow-y-auto overscroll-contain animate-[rise_380ms_cubic-bezier(0.16,1,0.3,1)_both]"
          >
            <div className="flex items-center justify-between mb-5">
              {brand}
              <button type="button" onClick={() => setDrawerOpen(false)} className="btn btn-ghost w-10 px-0" aria-label="Fermer le menu" autoFocus>
                <Icon name="close" className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Navigation principale">
              {navList('drawer')}
              <div className="hairline mt-4" aria-hidden="true" />
              {tools.length > 0 && toolList(tools)}
            </nav>
            <div className="mt-auto pt-4">
              <div className="hairline mb-3" />
              <button type="button" onClick={logout} className="btn btn-ghost w-full justify-start h-10 px-3.5">
                <Icon name="logout" className="w-[18px] h-[18px]" />
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
    </div>
  )
}
