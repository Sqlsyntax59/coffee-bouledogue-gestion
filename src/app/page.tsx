'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { fetchMyProfile } from '@/lib/auth'

export default function HomePage() {
  const router = useRouter()

  useEffect(() => {
    async function redirect() {
      try {
        const profile = await fetchMyProfile()

        if (!profile) {
          router.push('/login')
          return
        }

        if (profile.role === 'admin') {
          router.push('/supplier')
        } else {
          router.push('/retailer/stock')
        }
      } catch (err) {
        console.error('Error during redirect:', err)
        router.push('/login')
      }
    }
    redirect()
  }, [router])

  return (
    <div className="min-h-screen flex items-center justify-center" role="status">
      <p className="type-label text-sm text-ink-3 animate-fade">Redirection...</p>
    </div>
  )
}
