'use client'
import { useEffect, useState } from 'react'
import { useLang } from '@/context/LangContext'
import { Config, STTProvider } from '@/types'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { Eye, EyeOff, Save, Mic, Loader2, Download, CheckCircle2 } from 'lucide-react'
import { consumeNdjsonStream } from '@/lib/ndjson-stream'

const AC = '#2b7aff'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'
const CARD = 'rgba(240,244,255,0.025)'

const GEMINI_TEXT_MODELS = ['gemini-2.5-flash','gemini-2.5-pro','gemini-2.0-flash-lite']
const GEMINI_IMAGEN_MODELS = ['gemini-2.5-flash-image','gemini-2.5-flash-preview-05-20','gemini-3.1-flash-image','imagen-3.0-generate-001','imagen-3.0-fast-generate-001']

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-mono mb-1.5" style={{ color: MUTED }}>{children}</p>
}

function DarkInput({ type = 'text', value, onChange, placeholder, className = '' }: {
  type?: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  placeholder?: string; className?: string
}) {
  return (
    <input type={type} value={value} onChange={onChange} placeholder={placeholder}
      className={`w-full h-10 px-3 rounded-xl border outline-none text-sm transition-colors ${className}`}
      style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT, colorScheme: 'dark' }}
      onFocus={e => (e.currentTarget.style.borderColor = AC)}
      onBlur={e => (e.currentTarget.style.borderColor = BORDER)} />
  )
}

export default function ApisPage() {
  const { t } = useLang()
  const [config, setConfig] = useState<Config>({
    geminiApiKey: '', elevenLabsApiKey: '', deepseekApiKey: '', textProvider: 'gemini',
    geminiTextModel: 'gemini-2.5-flash', geminiImagenModel: 'gemini-2.5-flash-image',
    promptGuion: null, promptMiniaturas: null, promptVideo: null,
    sttProvider: 'gemini', ttsProvider: 'elevenlabs',
  })
  const [showGemini, setShowGemini] = useState(false)
  const [showEleven, setShowEleven] = useState(false)
  const [showDeepseek, setShowDeepseek] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sherpaSttInstalled, setSherpaSttInstalled] = useState<boolean | null>(null)
  const [sherpaSttBusy, setSherpaSttBusy] = useState(false)
  const [sherpaSttProgress, setSherpaSttProgress] = useState(0)

  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(setConfig)
    fetch('/api/stt/sherpa-status').then(r => r.json()).then(d => setSherpaSttInstalled(d.installed)).catch(() => {})
  }, [])

  async function downloadSherpaStt() {
    setSherpaSttBusy(true)
    setSherpaSttProgress(0)
    try {
      const res = await fetch('/api/local-tts/download', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine: 'sherpa-stt' }),
      })
      if (!res.ok) throw new Error('Error al descargar')
      let failed: string | null = null
      await consumeNdjsonStream(res, evt => {
        if (evt.type === 'progress' && typeof evt.percent === 'number') setSherpaSttProgress(evt.percent as number)
        else if (evt.type === 'error') failed = String(evt.error)
      })
      if (failed) throw new Error(failed)
      toast.success('Modelo de transcripción local descargado')
      setSherpaSttInstalled(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al descargar')
    } finally {
      setSherpaSttBusy(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    const res = await fetch('/api/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config),
    })
    setSaving(false)
    if (res.ok) toast.success(t('configGuardada'))
    else toast.error(t('errorGenerar'))
  }

  return (
    <div className="space-y-5">

      {/* Gemini */}
      <div id="gemini-section" className="rounded-2xl border p-6 scroll-mt-8" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm" style={{ background: 'rgba(66,133,244,0.15)' }}>🤖</div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>Gemini API</p>
            <p className="text-xs" style={{ color: MUTED }}>Google · Guión + imágenes</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <FieldLabel>API Key</FieldLabel>
            <div className="relative">
              <DarkInput type={showGemini ? 'text' : 'password'}
                value={config.geminiApiKey}
                onChange={e => setConfig({ ...config, geminiApiKey: e.target.value })}
                placeholder="AIza..." className="pr-10" />
              <button type="button" onClick={() => setShowGemini(!showGemini)}
                className="absolute right-3 top-2.5 opacity-40 hover:opacity-100 transition-opacity">
                {showGemini ? <EyeOff className="w-4 h-4" style={{ color: TXT }} /> : <Eye className="w-4 h-4" style={{ color: TXT }} />}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>Modelo de texto</FieldLabel>
              <Select value={config.geminiTextModel ?? 'gemini-2.5-flash'}
                onValueChange={v => setConfig({ ...config, geminiTextModel: v })}>
                <SelectTrigger className="h-10 rounded-xl border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT }}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GEMINI_TEXT_MODELS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <FieldLabel>Modelo de imágenes</FieldLabel>
              <Select value={config.geminiImagenModel ?? 'gemini-2.5-flash-image'}
                onValueChange={v => setConfig({ ...config, geminiImagenModel: v })}>
                <SelectTrigger className="h-10 rounded-xl border text-sm" style={{ background: 'rgba(240,244,255,0.04)', borderColor: BORDER, color: TXT }}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GEMINI_IMAGEN_MODELS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {/* DeepSeek */}
      <div id="deepseek-section" className="rounded-2xl border p-6 scroll-mt-8" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm" style={{ background: 'rgba(77,107,254,0.15)' }}>🐋</div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>DeepSeek API</p>
            <p className="text-xs" style={{ color: MUTED }}>Alternativa económica para todo el texto (guión, prompts, SEO)</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <FieldLabel>API Key</FieldLabel>
            <div className="relative">
              <DarkInput type={showDeepseek ? 'text' : 'password'}
                value={config.deepseekApiKey ?? ''}
                onChange={e => setConfig({ ...config, deepseekApiKey: e.target.value })}
                placeholder="sk-..." className="pr-10" />
              <button type="button" onClick={() => setShowDeepseek(!showDeepseek)}
                className="absolute right-3 top-2.5 opacity-40 hover:opacity-100 transition-opacity">
                {showDeepseek ? <EyeOff className="w-4 h-4" style={{ color: TXT }} /> : <Eye className="w-4 h-4" style={{ color: TXT }} />}
              </button>
            </div>
          </div>
          <div>
            <FieldLabel>Proveedor de texto</FieldLabel>
            <p className="text-xs mb-3" style={{ color: 'rgba(240,244,255,0.25)' }}>Quién genera guiones, metadatos, prompts de imagen/video y SEO. Las imágenes y el audio no cambian.</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'gemini', icon: '🤖', label: 'Gemini', desc: 'Google · multimodal' },
                { id: 'deepseek', icon: '🐋', label: 'DeepSeek', desc: 'deepseek-chat · más barato, sin filtros estrictos' },
              ] as Array<{ id: 'gemini' | 'deepseek'; icon: string; label: string; desc: string }>).map(opt => {
                const active = (config.textProvider ?? 'gemini') === opt.id
                return (
                  <button key={opt.id} onClick={() => setConfig({ ...config, textProvider: opt.id })}
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{ background: active ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: active ? AC : BORDER }}>
                    <p className="text-sm font-bold mb-1" style={{ color: active ? AC : TXT }}>{opt.icon} {opt.label}</p>
                    <p className="text-[11px]" style={{ color: MUTED }}>{opt.desc}</p>
                  </button>
                )
              })}
            </div>
            {config.textProvider === 'deepseek' && !config.deepseekApiKey && (
              <p className="text-[11px] mt-2" style={{ color: '#f59e0b' }}>⚠️ Agrega tu API key de DeepSeek para usarlo — sin key se seguirá usando Gemini.</p>
            )}
          </div>
        </div>
      </div>

      {/* ElevenLabs */}
      <div id="elevenlabs-section" className="rounded-2xl border p-6 scroll-mt-8" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(245,158,11,0.15)' }}>
            <Mic className="w-4 h-4" style={{ color: '#f59e0b' }} />
          </div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>ElevenLabs API</p>
            <p className="text-xs" style={{ color: MUTED }}>TTS ultra-realista</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <FieldLabel>API Key</FieldLabel>
            <div className="relative">
              <DarkInput type={showEleven ? 'text' : 'password'}
                value={config.elevenLabsApiKey}
                onChange={e => setConfig({ ...config, elevenLabsApiKey: e.target.value })}
                placeholder="sk_..." className="pr-10" />
              <button type="button" onClick={() => setShowEleven(!showEleven)}
                className="absolute right-3 top-2.5 opacity-40 hover:opacity-100 transition-opacity">
                {showEleven ? <EyeOff className="w-4 h-4" style={{ color: TXT }} /> : <Eye className="w-4 h-4" style={{ color: TXT }} />}
              </button>
            </div>
          </div>
          <div>
            <FieldLabel>Transcripción de audio (STT)</FieldLabel>
            <p className="text-xs mb-3" style={{ color: 'rgba(240,244,255,0.25)' }}>Proveedor para sincronizar planos con el audio generado</p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'gemini', icon: '🤖', label: 'Gemini', desc: 'Gratis · timestamps por oración' },
                { id: 'elevenlabs', icon: '🎙️', label: 'ElevenLabs', desc: '~$0.007/video · por palabra' },
                { id: 'whisper', icon: '🖥️', label: 'Whisper local', desc: 'Gratis · local · ~150MB' },
                { id: 'sherpa', icon: '📡', label: 'Local offline (nuevo)', desc: 'Gratis · 100% local · sin internet · ~460MB' },
              ] as Array<{ id: STTProvider; icon: string; label: string; desc: string }>).map(opt => {
                const active = (config.sttProvider ?? 'gemini') === opt.id
                return (
                  <button key={opt.id} onClick={() => setConfig({ ...config, sttProvider: opt.id })}
                    className="p-3 rounded-xl border text-left transition-all"
                    style={{ background: active ? 'rgba(43,122,255,0.1)' : 'rgba(240,244,255,0.02)', borderColor: active ? AC : BORDER }}>
                    <p className="text-sm font-bold mb-1" style={{ color: active ? AC : TXT }}>{opt.icon} {opt.label}</p>
                    <p className="text-[11px]" style={{ color: MUTED }}>{opt.desc}</p>
                  </button>
                )
              })}
            </div>
            {config.sttProvider === 'sherpa' && (
              <div className="mt-3 p-3 rounded-xl border flex items-center justify-between gap-3" style={{ background: 'rgba(240,244,255,0.02)', borderColor: BORDER }}>
                {sherpaSttInstalled === null ? (
                  <p className="text-xs" style={{ color: MUTED }}>Verificando...</p>
                ) : sherpaSttInstalled ? (
                  <p className="text-xs flex items-center gap-1.5" style={{ color: '#22c55e' }}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Modelo descargado — no necesita API key ni internet.
                  </p>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs" style={{ color: MUTED }}>Modelo no descargado (~460MB, una sola vez).</p>
                      {sherpaSttBusy && (
                        <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(240,244,255,0.08)' }}>
                          <div className="h-full transition-all" style={{ width: `${sherpaSttProgress}%`, background: AC }} />
                        </div>
                      )}
                    </div>
                    <button onClick={downloadSherpaStt} disabled={sherpaSttBusy}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border shrink-0 disabled:opacity-40 hover:opacity-80"
                      style={{ borderColor: 'rgba(43,122,255,0.35)', color: AC, background: 'rgba(43,122,255,0.08)' }}>
                      {sherpaSttBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      {sherpaSttBusy ? `${sherpaSttProgress}%` : 'Descargar'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* HuggingFace */}
      <div id="huggingface-section" className="rounded-2xl border p-6 scroll-mt-8" style={{ background: CARD, borderColor: BORDER }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm" style={{ background: 'rgba(255,200,0,0.1)' }}>🧠</div>
          <div>
            <p className="font-bold text-sm" style={{ color: TXT }}>HuggingFace API</p>
            <p className="text-xs" style={{ color: MUTED }}>Parallax 3D · depth-anything-v2</p>
          </div>
        </div>
        <FieldLabel>API Key</FieldLabel>
        <DarkInput type="password" value={config.huggingFaceApiKey ?? ''}
          onChange={e => setConfig({ ...config, huggingFaceApiKey: e.target.value })}
          placeholder="hf_..." />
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
