'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [show, setShow] = useState(false)
  const [isIOS, setIsIOS] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    // Déjà installée ou déjà fermée
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      localStorage.getItem('pwa-install-dismissed')
    ) return

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window.navigator as unknown as { standalone?: boolean }).standalone
    if (ios) {
      setIsIOS(true)
      setShow(true)
      return
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      setShow(true)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const dismiss = () => {
    localStorage.setItem('pwa-install-dismissed', '1')
    setShow(false)
    setDismissed(true)
  }

  const install = async () => {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') setShow(false)
    setDeferredPrompt(null)
  }

  if (!show || dismissed) return null

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 rounded-2xl border border-white/10 bg-[#0e1117] shadow-2xl p-4 flex items-center gap-3 animate-in slide-in-from-bottom-4 duration-300">
      <Image src="/icon-192.png" alt="logo" width={48} height={48} className="rounded-xl flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-white font-semibold text-sm">Installer l&apos;app</p>
        {isIOS ? (
          <p className="text-white/60 text-xs mt-0.5">
            Appuie sur <span className="text-white">Partager</span> puis <span className="text-white">Sur l&apos;écran d&apos;accueil</span>
          </p>
        ) : (
          <p className="text-white/60 text-xs mt-0.5">Accès rapide depuis ton écran d&apos;accueil</p>
        )}
      </div>
      <div className="flex gap-2 flex-shrink-0">
        {!isIOS && (
          <button
            onClick={install}
            className="rounded-lg bg-amber-400 text-black text-xs font-bold px-3 py-1.5 hover:bg-amber-300 transition-colors"
          >
            Installer
          </button>
        )}
        <button
          onClick={dismiss}
          className="rounded-lg bg-white/10 text-white/60 text-xs px-3 py-1.5 hover:bg-white/20 transition-colors"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
