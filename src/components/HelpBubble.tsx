'use client'

import { useState, useRef, useEffect } from 'react'

export default function HelpBubble({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  return (
    <div ref={ref} className="relative inline-block ml-2">
      <button
        onClick={() => setOpen(!open)}
        className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 transition-colors"
        aria-label="Aide"
      >
        ?
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-50 w-72 bg-bd-card text-gray-200 text-sm rounded-lg shadow-lg shadow-violet-500/20 p-3 border border-violet-500/30">
          {text}
        </div>
      )}
    </div>
  )
}
