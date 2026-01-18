'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AuthGuard from '@/components/AuthGuard'
import { supabase } from '@/lib/supabaseClient'
import { signOut } from '@/lib/auth'

export default function ExportPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <ExportContent />
    </AuthGuard>
  )
}

function ExportContent() {
  const router = useRouter()
  const [retailers, setRetailers] = useState<any[]>([])
  const [retailerId, setRetailerId] = useState('')
  const [period, setPeriod] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const { data: r } = await supabase.from('retailers').select('*').order('name')
        setRetailers(r || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingData(false)
      }
    }
    load()

    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    setPeriod(`${yyyy}-${mm}`)
  }, [])

  async function handleExport() {
    setMessage('')
    setLoading(true)
    if (!retailerId || !period) {
      setMessage('Veuillez sélectionner un retailer et une période')
      setLoading(false)
      return
    }

    try {
      // Use new ledger-based RPC
      const { data, error } = await supabase.rpc('ledger_statement_lines', {
        p_retailer_id: retailerId,
        p_period: period,
      })

      if (error) throw error

      if (!data || data.length === 0) {
        setMessage('Aucune donnée disponible')
        return
      }

      // Generate CSV with ledger columns
      const headers = [
        'sku',
        'name',
        'delivered_in_period',
        'sold_in_period',
        'adjustments_in_period',
        'net_delta_in_period',
        'stock_end_period'
      ]
      const rows = data.map((row: any) =>
        headers.map((h) => `"${row[h] ?? ''}"`).join(',')
      )
      const csv = [headers.join(','), ...rows].join('\n')

      // Download
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `statement_${retailerId}_${period}.csv`
      link.click()
      URL.revokeObjectURL(url)

      setMessage('✓ Export CSV réussi')
      setTimeout(() => setMessage(''), 3000)
    } catch (err: any) {
      console.error(err)
      setMessage(`Erreur: ${err.message || 'Échec de l\'export'}`)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    await signOut()
    router.push('/login')
  }

  if (loadingData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
          <p className="text-sm text-gray-600">Chargement...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-4xl mx-auto bg-white p-6 rounded shadow">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Export CSV (Ledger)</h1>
          <button
            onClick={handleLogout}
            className="text-sm text-blue-600 hover:underline"
          >
            Déconnexion
          </button>
        </div>

        <div className="bg-blue-50 border border-blue-200 p-3 rounded mb-4">
          <p className="text-sm text-blue-800">
            ✓ Export basé sur le ledger (source de vérité). Inclut: livraisons, ventes, ajustements, stock fin de période.
          </p>
        </div>

        <nav className="flex gap-4 mb-6 text-sm flex-wrap">
          <Link href="/supplier" className="text-blue-600 hover:underline">Dashboard</Link>
          <Link href="/supplier/retailers" className="text-blue-600 hover:underline">Retailers</Link>
          <Link href="/supplier/products" className="text-blue-600 hover:underline">Produits</Link>
          <Link href="/supplier/consignments" className="text-blue-600 hover:underline">Livraisons</Link>
          <Link href="/supplier/stocks" className="text-blue-600 hover:underline">Stocks</Link>
          <Link href="/supplier/export" className="text-blue-600 font-semibold">Export CSV</Link>
        </nav>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Retailer</label>
            <select
              value={retailerId}
              onChange={(e) => setRetailerId(e.target.value)}
              className="w-full border px-3 py-2 rounded"
            >
              <option value="">-- Sélectionner --</option>
              {retailers.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Période (YYYY-MM)</label>
            <input
              type="text"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              pattern="\d{4}-\d{2}"
              className="w-full border px-3 py-2 rounded"
            />
          </div>

          {message && (
            <p className={`text-sm ${message.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
              {message}
            </p>
          )}

          <button
            onClick={handleExport}
            disabled={loading}
            className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? (
              <>
                <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Export...
              </>
            ) : (
              'Télécharger CSV'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
