import AuthGuard from '@/components/AuthGuard'
import AppShell from '@/components/shell/AppShell'

// Role check for every retailer page (same rule as the former per-page guards).
export default function RetailerLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard allowedRoles={['retailer']}>
      <AppShell role="retailer">{children}</AppShell>
    </AuthGuard>
  )
}
