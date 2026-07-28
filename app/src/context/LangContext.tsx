'use client'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { Language } from '@/types'
import { translations, Translations } from '@/lib/i18n'

interface LangContextType {
  lang: Language
  setLang: (l: Language) => void
  t: (key: keyof Translations) => string
}

const LangContext = createContext<LangContextType>({
  lang: 'es',
  setLang: () => {},
  t: (k) => k as string,
})

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('es')

  useEffect(() => {
    const saved = localStorage.getItem('ui-lang') as Language
    if (saved && ['es', 'en', 'pt'].includes(saved)) setLangState(saved)
  }, [])

  function setLang(l: Language) {
    setLangState(l)
    localStorage.setItem('ui-lang', l)
  }

  function t(key: keyof Translations): string {
    return (translations[lang] as Translations)[key] as string
  }

  return <LangContext.Provider value={{ lang, setLang, t }}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)
