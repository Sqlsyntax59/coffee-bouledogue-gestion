'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { previewMessage, type Section, type Theme } from '@/lib/shopTv/layout'

/**
 * Prévisualisation réelle : le moteur TV du VPS est chargé tel quel dans une iframe,
 * dans un viewport interne fixe 1920×1080 mis à l'échelle (le moteur voit toujours un écran TV,
 * même sur smartphone : ses colonnes ne basculent pas en mode mobile).
 *
 * En édition (`sections` non null), la disposition locale est transmise par postMessage
 * (§8 du contrat), avec une origine cible explicite — jamais "*".
 */
export const TV_W = 1920
export const TV_H = 1080
const THROTTLE_MS = 150
// Renvoi périodique de secours, uniquement pour un moteur sans accusé de réception (ancienne
// version qui pouvait écraser l'aperçu en relisant layout.draft.json). Le moteur corrigé
// (mission 4) conserve l'aperçu et répond « coffee-layout-preview-ack » : le renvoi s'arrête.
const KEEPALIVE_MS = 2_500
const LOAD_SLOW_MS = 15_000

export type TvPreviewHandle = { reload: () => void; element: HTMLDivElement | null }

type Props = {
  src: string
  targetOrigin: string
  sections: Section[] | null
  theme?: Theme | null
  title: string
  onStatus?: (s: { loaded: boolean; slow: boolean; acked: boolean; lastSentAt: number | null }) => void
}

const TvPreview = forwardRef<TvPreviewHandle, Props>(function TvPreview({ src, targetOrigin, sections, theme = null, title, onStatus }, ref) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [scale, setScale] = useState(0)
  const [nonce, setNonce] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)
  const [acked, setAcked] = useState(false)
  const [lastSentAt, setLastSentAt] = useState<number | null>(null)
  const sectionsRef = useRef(sections)
  const themeRef = useRef(theme)
  const loadedRef = useRef(false)
  const lastSendRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  sectionsRef.current = sections
  themeRef.current = theme

  useImperativeHandle(ref, () => ({
    reload: () => setNonce((n) => n + 1),
    get element() {
      return wrapRef.current
    },
  }))

  // Mise à l'échelle proportionnelle du viewport 1920×1080
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      setScale(Math.min(r.width / TV_W, r.height / TV_H))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const send = useCallback(() => {
    const win = frameRef.current?.contentWindow
    const current = sectionsRef.current
    if (!win || !loadedRef.current || !current) return
    win.postMessage(previewMessage(current, themeRef.current), targetOrigin)
    lastSendRef.current = Date.now()
    setLastSentAt(lastSendRef.current)
  }, [targetOrigin])

  // Envoi limité en fréquence pendant les manipulations (envoi immédiat puis « trailing »)
  useEffect(() => {
    if (!sections || !loaded) return
    const wait = THROTTLE_MS - (Date.now() - lastSendRef.current)
    if (timerRef.current) clearTimeout(timerRef.current)
    if (wait <= 0) send()
    else timerRef.current = setTimeout(send, wait)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [sections, theme, loaded, send])

  useEffect(() => {
    if (!sections || !loaded || acked) return
    const t = setInterval(send, KEEPALIVE_MS)
    return () => clearInterval(t)
  }, [sections, loaded, acked, send])

  // Accusé de réception optionnel (proposé à Hermes) : n'est pris en compte que depuis l'origine du moteur
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== targetOrigin || ev.source !== frameRef.current?.contentWindow) return
      if (ev.data && typeof ev.data === 'object' && (ev.data as { type?: unknown }).type === 'coffee-layout-preview-ack') setAcked(true)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [targetOrigin])

  // Rechargement (src ou bouton Actualiser)
  useEffect(() => {
    loadedRef.current = false
    setLoaded(false)
    setSlow(false)
    setAcked(false)
    const t = setTimeout(() => setSlow(true), LOAD_SLOW_MS)
    return () => clearTimeout(t)
  }, [src, nonce])

  useEffect(() => {
    onStatus?.({ loaded, slow, acked, lastSentAt })
  }, [loaded, slow, acked, lastSentAt, onStatus])

  return (
    <div
      ref={wrapRef}
      className="tv-frame relative w-full aspect-video overflow-hidden rounded-card bg-black ring-1 ring-metal/40 shadow-[0_20px_60px_-30px_rgb(0_0_0/0.9)]"
      data-testid="tv-preview"
      data-loaded={loaded ? 'true' : 'false'}
    >
      {scale > 0 && (
        <iframe
          key={`${src}#${nonce}`}
          ref={frameRef}
          src={src}
          title={title}
          width={TV_W}
          height={TV_H}
          // allow-same-origin : le moteur doit garder sa propre origine pour lire ses CSV/JSON
          // et pour que l'origine cible du postMessage corresponde. Aucun accès à notre origine.
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="strict-origin"
          loading="eager"
          tabIndex={-1}
          onLoad={() => {
            loadedRef.current = true
            setLoaded(true)
            setSlow(false)
          }}
          className="absolute left-1/2 top-1/2 border-0 pointer-events-none origin-center"
          style={{ width: TV_W, height: TV_H, transform: `translate(-50%, -50%) scale(${scale})` }}
        />
      )}
      {!loaded && (
        <div className="absolute inset-0 grid place-items-center bg-canvas/60" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-3 text-center px-6">
            <span className="w-8 h-8 rounded-full border-2 border-amber/30 border-t-amber animate-spin" aria-hidden="true" />
            <p className="text-sm text-ink-2">{slow ? 'Le menu TV met du temps à répondre…' : 'Chargement du menu TV…'}</p>
          </div>
        </div>
      )}
    </div>
  )
})

export default TvPreview
