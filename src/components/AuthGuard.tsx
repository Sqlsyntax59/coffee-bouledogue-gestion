'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { fetchMyProfile } from '@/lib/auth'

type AuthGuardProps = {
  children: React.ReactNode
  allowedRoles?: string[]
}

export default function AuthGuard({ children, allowedRoles }: AuthGuardProps) {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)
  const rolesKey = allowedRoles?.join(',') ?? ''

  useEffect(() => {
    const roles = rolesKey ? rolesKey.split(',') : null
    async function checkAuth() {
      try {
        const profile = await fetchMyProfile()
        if (!profile) {
          router.push('/login')
          return
        }
        if (roles && !roles.includes(profile.role)) {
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
  }, [router, rolesKey])

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4 animate-fade">
          <span className="relative">
            <span className="absolute -inset-3 rounded-full bg-amber/20 blur-xl animate-pulse" aria-hidden="true" />
            <Image src="/boule.png" alt="" width={64} height={64} className="relative w-14 h-14 rounded-full ring-1 ring-metal/40" priority />
          </span>
          <p className="type-label text-sm text-ink-3">Vérification de la session…</p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
