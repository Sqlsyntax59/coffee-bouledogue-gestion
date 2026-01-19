'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { fetchMyProfile } from '@/lib/auth'

export default function HomePage() {
  const router = useRouter()

  useEffect(() => {
    async function redirect() {
      try {
        console.log('Fetching profile...')
        const profile = await fetchMyProfile()
        console.log('Profile:', profile)

        if (!profile) {
          console.log('No profile found, redirecting to login')
          router.push('/login')
          return
        }

        if (profile.role === 'admin') {
          console.log('Admin detected, redirecting to /supplier')
          router.push('/supplier')
        } else {
          console.log('Retailer detected, redirecting to /retailer/stock')
          router.push('/retailer/stock')
        }
      } catch (err) {
        console.error('Error during redirect:', err)
        router.push('/login')
      }
    }
    redirect()
  }, [router])

  return <div className="p-4">Redirection...</div>
}
