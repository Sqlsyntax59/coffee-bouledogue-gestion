'use client'

/**
 * useOfflineSync.ts
 * Hook React pour gérer la file d'attente offline.
 * - Détecte navigator.onLine
 * - Expose pendingCount + isOnline
 * - Rejoue automatiquement la queue au retour réseau (via callback replay)
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { listPending, removeOp, incrementRetry, type PendingOp } from '@/lib/offlineQueue'
import { supabase } from '@/lib/supabaseClient'

const MAX_RETRIES = 3

async function replayOp(op: PendingOp): Promise<boolean> {
  try {
    if (op.type === 'sales_report') {
      const { error } = await supabase.rpc('create_sales_report', op.payload as Parameters<typeof supabase.rpc>[1])
      if (error) throw error
    } else if (op.type === 'adjustment') {
      const { error } = await supabase.rpc('create_adjustment', op.payload as Parameters<typeof supabase.rpc>[1])
      if (error) throw error
    }
    return true
  } catch {
    return false
  }
}

export function useOfflineSync(onSynced?: () => void) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [pendingCount, setPendingCount] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const syncingRef = useRef(false)

  async function refreshCount() {
    const { countPending } = await import('@/lib/offlineQueue')
    const n = await countPending()
    setPendingCount(n)
  }

  const flushQueue = useCallback(async () => {
    if (syncingRef.current) return
    syncingRef.current = true
    setSyncing(true)
    try {
      const ops = await listPending()
      if (ops.length === 0) return

      let synced = 0
      for (const op of ops) {
        if (op.retries >= MAX_RETRIES) {
          // Abandon après 3 tentatives
          await removeOp(op.id!)
          continue
        }
        const ok = await replayOp(op)
        if (ok) {
          await removeOp(op.id!)
          synced++
        } else {
          await incrementRetry(op.id!)
        }
      }
      await refreshCount()
      if (synced > 0) onSynced?.()
    } finally {
      syncingRef.current = false
      setSyncing(false)
    }
  }, [onSynced])

  useEffect(() => {
    // Charge le count initial
    refreshCount()

    function handleOnline() {
      setIsOnline(true)
      flushQueue()
    }
    function handleOffline() {
      setIsOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [flushQueue])

  return { isOnline, pendingCount, syncing, refreshCount, flushQueue }
}
