import './globals.css'
import { Archivo } from 'next/font/google'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import InstallPrompt from '@/components/InstallPrompt'
import PointerLight from '@/components/ui/PointerLight'
import type { Metadata, Viewport } from 'next'

// One variable family; the width axis does the typographic work
// (expanded for display and figures, condensed for labels).
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  display: 'swap',
  variable: '--font-archivo',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#06090D' },
    { media: '(prefers-color-scheme: light)', color: '#E4E8EC' },
  ],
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

// Applies the saved theme before first paint (dark by default) to avoid a flash.
const themeInit = `try{var t=localStorage.getItem('ds-theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t}}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="dark" className={archivo.variable} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://mxurtekutgnagwlmrgqv.supabase.co" />
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        {children}
        <PointerLight />
        <ServiceWorkerRegister />
        <InstallPrompt />
      </body>
    </html>
  )
}
