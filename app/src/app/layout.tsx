import type { Metadata } from 'next'
import { Geist } from 'next/font/google'
import './globals.css'
import { LangProvider } from '@/context/LangContext'
import AppShell from '@/components/AppShell'
import { Toaster } from '@/components/ui/sonner'
import MasivoShortcut from '@/components/MasivoShortcut'

const geist = Geist({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Framely Studio',
  description: 'AI-powered video storyboard generator',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <body className={`${geist.className} min-h-screen bg-background text-foreground`}>
        <LangProvider>
          <MasivoShortcut />
          <AppShell>{children}</AppShell>
          <Toaster richColors position="bottom-right" />
        </LangProvider>
      </body>
    </html>
  )
}
