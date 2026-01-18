'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchMyProfile } from '@/lib/auth'

type AuthGuardProps = {
  children: React.ReactNode
  allowedRoles?: string[]
}

export default function AuthGuard({ children, allowedRoles }: AuthGuardProps) {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    async function checkAuth() {
      try {
        const profile = await fetchMyProfile()
        if (!profile) {
          router.push('/login')
          return
        }
        if (allowedRoles && !allowedRoles.includes(profile.role)) {
          router.push('/')
          return
        }
        setAuthorized(true)
      } catch (err) {
        console.error(err)
        router.push('/login')
      }
    }
    checkAuth()
  }, [router, allowedRoles])

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
          <p className="text-sm text-gray-600">Vérification...</p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
