'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabaseClient'
import PageHeader from '@/components/ui/PageHeader'
import Panel from '@/components/ui/Panel'
import Icon from '@/components/ui/Icon'
import { SkeletonBlock } from '@/components/ui/charts'

type AdjustmentRequest = {
  id: string
  retailer_id: string
  retailer_name: string
  product_id: string
  product_name: string
  product_sku: string
  qty_delta: number
  reason: string
  requested_at: string
}

export default function SupplierAdjustmentsPage() {
  const [requests, setRequests] = useState<AdjustmentRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [processing, setProcessing] = useState<Record<string, boolean>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase.rpc('pending_adjustment_requests')
      if (error) throw error
      setRequests((data as AdjustmentRequest[]) ?? [])
    } catch (err) {
      console.error('Erreur chargement demandes:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function decide(requestId: string, approve: boolean) {
    setProcessing((prev) => ({ ...prev, [requestId]: true }))
    try {
      const { error } = await supabase.rpc('decide_adjustment', {
        p_request_id: requestId,
        p_approve: approve,
        p_note: notes[requestId] ?? '',
      })
      if (error) throw error
      await load()
    } catch (err) {
      console.error('Erreur décision:', err)
    } finally {
      setProcessing((prev) => ({ ...prev, [requestId]: false }))
    }
  }

  return (
    <div className="animate-rise space-y-6">
      <PageHeader
        title="Demandes d'ajustement"
        description="Validez ou refusez les demandes d'ajout de stock des revendeurs."
      />

      {loading ? (
        <Panel>
          <div className="panel-body space-y-4">
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} className="h-20 rounded-panel" />
            ))}
          </div>
        </Panel>
      ) : requests.length === 0 ? (
        <Panel>
          <div className="panel-body flex items-center gap-3 text-sm text-gray-500">
            <Icon name="check" className="h-5 w-5 text-green-500" />
            Aucune demande en attente
          </div>
        </Panel>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => {
            const isPositive = req.qty_delta > 0
            const busy = processing[req.id] ?? false

            return (
              <Panel key={req.id}>
                <div className="panel-body space-y-3">
                  {/* En-tête demande */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Icon name="store" className="h-4 w-4 text-gray-400" />
                        <span className="font-medium text-sm">{req.retailer_name}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Icon name="box" className="h-4 w-4 text-gray-400" />
                        <span>{req.product_name}</span>
                        <span className="chip">{req.product_sku}</span>
                      </div>
                    </div>
                    <div className="text-right space-y-0.5">
                      <div
                        className={`text-lg font-bold ${
                          isPositive ? 'text-green-600' : 'text-red-600'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {req.qty_delta} unités
                      </div>
                      <div className="text-xs text-gray-400">
                        {new Date(req.requested_at).toLocaleDateString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Raison */}
                  {req.reason && (
                    <div className="well text-sm text-gray-700">
                      <span className="text-gray-400 mr-1">Motif :</span>
                      {req.reason}
                    </div>
                  )}

                  {/* Note optionnelle + actions */}
                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    <div className="flex-1 min-w-[180px]">
                      <label className="field-label" htmlFor={`note-${req.id}`}>
                        Note (optionnelle)
                      </label>
                      <input
                        id={`note-${req.id}`}
                        type="text"
                        className="field w-full"
                        placeholder="Commentaire..."
                        value={notes[req.id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        disabled={busy}
                      />
                    </div>
                    <div className="flex gap-2 pb-0.5">
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => decide(req.id, true)}
                        disabled={busy}
                      >
                        {busy ? (
                          '…'
                        ) : (
                          <>
                            <Icon name="check" className="h-3.5 w-3.5" />
                            Approuver
                          </>
                        )}
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => decide(req.id, false)}
                        disabled={busy}
                      >
                        {busy ? (
                          '…'
                        ) : (
                          <>
                            <Icon name="trash" className="h-3.5 w-3.5" />
                            Refuser
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </Panel>
            )
          })}
        </div>
      )}
    </div>
  )
}
