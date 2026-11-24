import AuthGuard from '@/components/AuthGuard'
import AppShell from '@/components/shell/AppShell'

// Role check for every supplier page (same rule as the former per-page guards).
export default function SupplierLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard allowedRoles={['admin']}>
      <AppShell role="supplier">{children}</AppShell>
    </AuthGuard>
  )
}
