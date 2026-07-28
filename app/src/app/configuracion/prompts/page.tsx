'use client'
import { useEffect, useState } from 'react'
import { useLang } from '@/context/LangContext'
import { Config } from '@/types'
import { toast } from 'sonner'
import { Save, FileText, Image as ImageIcon, Loader2 } from 'lucide-react'
import { DEFAULT_PROMPT_GUION, DEFAULT_PROMPT_MINIATURAS } from '@/lib/defaults'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

function DarkTextarea({ value, onChange, placeholder, rows = 6 }: {
  value: string; onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void
  placeholder?: string; rows?: number
}) {
  return (
    <textarea value={value} onChange={onChange} placeholder={placeholder} rows={rows}
      className="w-full px-3 py-2.5 rounded-xl border outline-none text-xs font-mono resize-y transition-colors"
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => (e.currentTarget.style.borderColor = AC)}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

function GhostBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all hover:opacity-80"
      style={{ background: 'rgba(240,244,255,0.05)', color: MUTED, border: `1px solid ${BORDER}` }}>
      {children}
    </button>
  )
}

export default function PromptsPage() {
  const { t } = useLang()
  const [config, setConfig] = useState<Config>({
    geminiApiKey: '', elevenLabsApiKey: '',
    geminiTextModel: 'gemini-2.5-flash', geminiImagenModel: 'gemini-2.5-flash-image',
    promptGuion: null, promptMiniaturas: null, promptVideo: null,
    sttProvider: 'gemini', ttsProvider: 'elevenlabs',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(setConfig)
  }, [])

  async function handleSave() {
    setSaving(true)
    const res = await fetch('/api/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config),
    })
    setSaving(false)
    if (res.ok) toast.success(t('configGuardada'))
    else toast.error(t('errorGenerar'))
  }

  const promptGuionValue = config.promptGuion ?? DEFAULT_PROMPT_GUION
  const promptMiniaturasValue = config.promptMiniaturas ?? DEFAULT_PROMPT_MINIATURAS

  return (
    <div className="space-y-5">

      {/* Guión */}
      <div className="rounded-2xl border p-6" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>Prompt de guión</p>
            <p className="text-xs" style={{ color: MUTED }}>
              Usa{' '}
              <code className="px-1.5 py-0.5 rounded text-[11px]" style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
                [INSERTA AQUÍ LA IDEA CENTRAL...]
              </code>{' '}
              para la idea del video
            </p>
          </div>
        </div>
        <DarkTextarea value={promptGuionValue} rows={22}
          onChange={e => setConfig({ ...config, promptGuion: e.target.value })} />
        <div className="flex gap-2 mt-3">
          <GhostBtn onClick={() => setConfig({ ...config, promptGuion: DEFAULT_PROMPT_GUION })}>
            Restaurar default
          </GhostBtn>
          <GhostBtn onClick={() => setConfig({ ...config, promptGuion: null })}>
            Limpiar
          </GhostBtn>
        </div>
      </div>

      {/* Miniaturas */}
      <div className="rounded-2xl border p-6" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(43,122,255,0.12)', color: AC }}>
            <ImageIcon className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>Prompt de miniaturas</p>
            <p className="text-xs" style={{ color: MUTED }}>
              Usa{' '}
              <code className="px-1.5 py-0.5 rounded text-[11px]" style={{ background: 'rgba(43,122,255,0.15)', color: AC }}>
                [INSERTA AQUÍ LA HISTORIA EN UNA FRASE]
              </code>
            </p>
          </div>
        </div>
        <DarkTextarea value={promptMiniaturasValue} rows={22}
          onChange={e => setConfig({ ...config, promptMiniaturas: e.target.value })} />
        <div className="flex gap-2 mt-3">
          <GhostBtn onClick={() => setConfig({ ...config, promptMiniaturas: DEFAULT_PROMPT_MINIATURAS })}>
            Restaurar default
          </GhostBtn>
          <GhostBtn onClick={() => setConfig({ ...config, promptMiniaturas: null })}>
            Limpiar
          </GhostBtn>
        </div>
      </div>

      {/* Save */}
      <div className="flex justify-end pt-2">
        <button onClick={handleSave} disabled={saving}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all hover:opacity-90 active:scale-95 disabled:opacity-40"
          style={{ background: AC, color: '#fff' }}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>
    </div>
  )
}
