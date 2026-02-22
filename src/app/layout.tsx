import './globals.css'
import HelpBubble from '@/components/HelpBubble'

export const metadata = {
  title: 'Coffee BouleDogue CBD',
  description: 'Supervision des dépôts',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <HelpBubble />
      </body>
    </html>
  )
}
