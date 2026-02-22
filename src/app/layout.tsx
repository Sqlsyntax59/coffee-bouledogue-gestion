import './globals.css'
import HelpBubble from '@/components/HelpBubble'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import type { Metadata, Viewport } from 'next'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export const metadata: Metadata = {
  title: 'Coffee BouleDogue CBD',
  description: 'Supervision des dépôts CBD',
  manifest: '/manifest.json',
  icons: [
    { rel: 'icon', type: 'image/png', url: '/favicon.png' },
    { rel: 'apple-touch-icon', url: '/apple-touch-icon.png' },
  ],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'BouleDogue',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <HelpBubble />
        <ServiceWorkerRegister />
      </body>
    </html>
  )
}
