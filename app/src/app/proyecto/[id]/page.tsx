'use client'
import { useEffect, useState, use } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/context/LangContext'
import { Proyecto } from '@/types'
import { ArrowLeft, CheckCircle, Lock } from 'lucide-react'
import Link from 'next/link'
import Paso1View from './Paso1View'
import PasoSEOView from './PasoSEOView'
import PasoMiniaturasView from './PasoMiniaturasView'
import Paso2View from './Paso2View'
import Paso3View from './Paso3View'
import Paso4View from './Paso4View'
import PasoTranscriptView from './PasoTranscriptView'
import PasoVideoPromptsView from './PasoVideoPromptsView'
import PasoVeoSFragmentosView from './PasoVeoSFragmentosView'
import PasoVeoSAudioView from './PasoVeoSAudioView'
import PasoVeoSPromptsView from './PasoVeoSPromptsView'
import PasoVeoSEditorView from './PasoVeoSEditorView'
import PasoVeoSVarFragmentosView from './PasoVeoSVarFragmentosView'
import PasoVeoSVarAudioView from './PasoVeoSVarAudioView'
import PasoVeoSVarPromptsView from './PasoVeoSVarPromptsView'
import PasoVeoSVarEditorView from './PasoVeoSVarEditorView'
import PasoVeoSContinuidadFragmentosView from './PasoVeoSContinuidadFragmentosView'
import PasoVeoSContinuidadAudioView from './PasoVeoSContinuidadAudioView'
import PasoVeoSContinuidadPromptsView from './PasoVeoSContinuidadPromptsView'
import PasoVeoSContinuidadEditorView from './PasoVeoSContinuidadEditorView'
import PasoVeoSDramaFragmentosView from './PasoVeoSDramaFragmentosView'
import PasoVeoSDramaPromptsView from './PasoVeoSDramaPromptsView'
import PasoVeoSDramaEditorView from './PasoVeoSDramaEditorView'
import PasoShortsView from './PasoShortsView'
import CostWidget from '@/components/CostWidget'
import { useAsistenteView } from '@/lib/asistente-context'

const AC = '#2b7aff'
const BG = '#06060a'
const TXT = '#f0f4ff'
const MUTED = 'rgba(240,244,255,0.38)'
const BORDER = 'rgba(240,244,255,0.07)'

// pasoSEO/pasoMiniaturas are optional — they never gate any other step (see stepUnlocked below,
// both are always true there) — the user can jump straight to the editor without touching them.
type StepKey = 'paso1' | 'pasoSEO' | 'pasoMiniaturas' | 'paso2' | 'pasoT' | 'paso3' | 'pasoV' | 'paso4' | 'pasoShorts'
const STEPS: StepKey[] = ['paso1', 'pasoSEO', 'pasoMiniaturas', 'paso2', 'pasoT', 'paso3', 'pasoV', 'paso4', 'pasoShorts']

const STEP_META: Record<StepKey, { num: number; label: string }> = {
  paso1: { num: 1, label: 'Guión' },
  pasoSEO: { num: 2, label: 'SEO' },
  pasoMiniaturas: { num: 3, label: 'Miniaturas' },
  paso2: { num: 4, label: 'Audio' },
  pasoT: { num: 5, label: 'División' },
  paso3: { num: 6, label: 'Imágenes' },
  pasoV: { num: 7, label: 'Prompts Video' },
  paso4: { num: 8, label: 'Video' },
  pasoShorts: { num: 9, label: 'Shorts' },
}

// VEO S: script → fixed ~8s fragments → per-fragment audio → per-fragment image/video prompts →
// editor (import externally-generated video clips, matched to fragments by numeric order).
// pasoSEO/pasoMiniaturas same as classic — optional, never gate anything else.
type VeoSStepKey = 'paso1' | 'pasoSEO' | 'pasoMiniaturas' | 'pasoFrag' | 'pasoAud' | 'pasoPrompts' | 'pasoEditor' | 'pasoShorts'
const VEOS_STEPS: VeoSStepKey[] = ['paso1', 'pasoSEO', 'pasoMiniaturas', 'pasoFrag', 'pasoAud', 'pasoPrompts', 'pasoEditor', 'pasoShorts']
const VEOS_STEP_META: Record<VeoSStepKey, { num: number; label: string }> = {
  paso1: { num: 1, label: 'Guión' },
  pasoSEO: { num: 2, label: 'SEO' },
  pasoMiniaturas: { num: 3, label: 'Miniaturas' },
  pasoFrag: { num: 4, label: 'Fragmentos' },
  pasoAud: { num: 5, label: 'Voz/Audio' },
  pasoPrompts: { num: 6, label: 'Prompts' },
  pasoEditor: { num: 7, label: 'Editor' },
  pasoShorts: { num: 8, label: 'Shorts' },
}

export default function ProyectoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t } = useLang()
  const router = useRouter()
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeStep, setActiveStep] = useState<StepKey>('paso1')
  const [activeVeoSStep, setActiveVeoSStep] = useState<VeoSStepKey>('paso1')
  const [costRefresh, setCostRefresh] = useState(0)

  const isVariable = proyecto?.modo === 'variable'
  const isContinuidad = proyecto?.modo === 'continuidad'
  const isDrama = proyecto?.modo === 'drama'
  const isVeoS = proyecto?.modo === 'veoS' || isVariable || isContinuidad || isDrama
  const veosData = isContinuidad ? proyecto?.continuidad : isVariable ? proyecto?.veoSVariable : isDrama ? proyecto?.drama : proyecto?.veoS
  // Drama has no audio/TTS step (Veo 3.1 bakes the voice into the video itself) — hidden from
  // the step navigator entirely rather than shown as a pass-through no-op step.
  const veosSteps = isDrama ? VEOS_STEPS.filter(s => s !== 'pasoAud') : VEOS_STEPS
  const stepMeta = isVeoS ? VEOS_STEP_META[activeVeoSStep] : STEP_META[activeStep]
  useAsistenteView(
    proyecto ? `Editando el proyecto "${proyecto.nombre}"` : 'Cargando un proyecto',
    proyecto ? `Modo ${isDrama ? 'Drama/Diálogos' : isContinuidad ? 'Continuidad' : isVariable ? 'Variable' : isVeoS ? 'VEO S' : 'Clásico'} · Paso ${stepMeta.num}/${(isVeoS ? veosSteps : STEPS).length}: ${stepMeta.label}` : undefined
  )

  useEffect(() => { fetchProyecto() }, [id])

  async function fetchProyecto() {
    const res = await fetch(`/api/projects/${id}`)
    if (!res.ok) { router.push('/'); return }
    const data: Proyecto = await res.json()
    setProyecto(data)
    if (data.modo === 'veoS' || data.modo === 'variable' || data.modo === 'continuidad' || data.modo === 'drama') {
      const d = data.modo === 'continuidad' ? data.continuidad : data.modo === 'variable' ? data.veoSVariable : data.modo === 'drama' ? data.drama : data.veoS
      if (!data.paso1?.guionAprobado) setActiveVeoSStep('paso1')
      else if (!d?.fragmentos?.length) setActiveVeoSStep('pasoFrag')
      else if (!d.fragmentos.every(f => f.audioGenerado)) setActiveVeoSStep('pasoAud')
      else if (!d.promptsGenerados) setActiveVeoSStep('pasoPrompts')
      else setActiveVeoSStep('pasoEditor')
    } else {
      const statusMap: Record<string, StepKey> = {
        paso1: 'paso1',
        paso2: 'paso3',
        paso3: 'paso2',
        paso4: 'paso4',
        completado: 'paso4',
      }
      setActiveStep(statusMap[data.status] ?? 'paso1')
    }
    setLoading(false)
  }

  function onUpdate(updated: Proyecto) {
    setProyecto(updated)
    setCostRefresh(r => r + 1)
  }

  const audioGenerado = !!proyecto?.paso3?.audioGenerado
  const transcriptAprobado = !!proyecto?.paso3?.transcriptAprobado
  const imagenesGeneradas = (proyecto?.paso2?.imagenesVisuales?.filter(i => i.imagenGenerada).length ?? 0) > 0

  const planosGenerados = (proyecto?.paso2?.imagenesVisuales?.length ?? 0) > 0
  const videoPromptsGenerados = (proyecto?.paso2?.videoPrompts?.length ?? 0) > 0

  const seoListo = (proyecto?.paso1?.titulosSEO?.length ?? 0) > 0
  const miniaturasListas = (proyecto?.paso1?.conceptosMiniaturas ?? []).some(c => c.imagenGenerada)

  const stepsDone: Record<StepKey, boolean> = {
    paso1: !!proyecto?.paso1?.guionAprobado,
    pasoSEO: seoListo,
    pasoMiniaturas: miniaturasListas,
    paso2: audioGenerado,
    pasoT: transcriptAprobado,
    paso3: imagenesGeneradas,
    pasoV: videoPromptsGenerados,
    paso4: !!proyecto?.paso4?.videoGenerado,
    pasoShorts: (proyecto?.shortsCandidatos ?? []).some(c => c.exportado),
  }
  const stepUnlocked: Record<StepKey, boolean> = {
    paso1: true,
    // Optional — never gated by guion approval or anything else, so the user can peek at
    // SEO/thumbnails (or skip them entirely) independently of the main pipeline's progress.
    pasoSEO: true,
    pasoMiniaturas: true,
    paso2: !!proyecto?.paso1?.guionAprobado,
    pasoT: audioGenerado,
    paso3: transcriptAprobado,
    pasoV: planosGenerados,
    paso4: imagenesGeneradas,
    // Shorts reuses the already-finished export — only makes sense once it exists.
    pasoShorts: !!proyecto?.paso4?.videoGenerado,
  }

  const guionAprobado = !!proyecto?.paso1?.guionAprobado
  const fragmentosListos = (veosData?.fragmentos?.length ?? 0) > 0
  const audioFragmentosListo = !!veosData?.fragmentos?.length && veosData.fragmentos.every(f => f.audioGenerado)
  const promptsListos = !!veosData?.promptsGenerados

  const veoSStepsDone: Record<VeoSStepKey, boolean> = {
    paso1: guionAprobado,
    pasoSEO: seoListo,
    pasoMiniaturas: miniaturasListas,
    pasoFrag: fragmentosListos,
    pasoAud: audioFragmentosListo,
    pasoPrompts: promptsListos,
    pasoEditor: !!veosData?.fragmentos?.length && veosData.fragmentos.every(f => f.videoImportado),
    pasoShorts: (proyecto?.shortsCandidatos ?? []).some(c => c.exportado),
  }
  const veoSStepUnlocked: Record<VeoSStepKey, boolean> = {
    paso1: true,
    pasoSEO: true,
    pasoMiniaturas: true,
    pasoFrag: guionAprobado,
    pasoAud: fragmentosListos,
    // Prompts only need the fragment text/duration (already set at fragmentación) — the actual
    // narration audio file isn't read by prompt generation at all, so there's no real
    // dependency forcing audio first. Letting users jump here right after fragmentar means they
    // can review/adjust image & video prompts while deciding on a voice, instead of being stuck
    // waiting on a TTS generation that has nothing to do with the prompts themselves.
    pasoPrompts: fragmentosListos,
    // Editor is different — the editor's own timeline/timing IS driven by the real audio
    // duration, so it stays gated on audio actually being generated. Prompts are optional there
    // too: users who generate video clips externally without using the in-app prompts must still
    // be able to reach the editor to import and match those clips.
    pasoEditor: audioFragmentosListo,
    pasoShorts: !!veosData?.fragmentos?.length && veosData.fragmentos.every(f => f.videoImportado),
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: BG }}>
      <div className="space-y-4 w-full max-w-3xl px-6">
        <div className="h-8 w-64 rounded-xl animate-pulse" style={{ background: 'rgba(240,244,255,0.06)' }} />
        <div className="h-64 rounded-2xl animate-pulse" style={{ background: 'rgba(240,244,255,0.04)' }} />
      </div>
    </div>
  )

  if (!proyecto) return null

  return (
    <div className="min-h-screen" style={{ background: BG, color: TXT }}>
      <div className="w-full px-6 py-8 space-y-8" style={{ maxWidth: '98vw', marginLeft: 'auto', marginRight: 'auto' }}>

        {/* Header */}
        <div className="flex items-start gap-4">
          <Link href="/dashboard"
            className="flex items-center gap-1.5 text-sm mt-1 shrink-0 transition-opacity opacity-40 hover:opacity-100"
            style={{ color: TXT }}>
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-black text-3xl tracking-tighter truncate" style={{ lineHeight: 1 }}>
              {proyecto.nombre}
            </h1>
            <p className="text-sm mt-1 line-clamp-1" style={{ color: MUTED }}>{proyecto.idea}</p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono shrink-0" style={{ color: 'rgba(240,244,255,0.25)' }}>
            <span>{proyecto.duracionSegundos}s</span>
            <span>·</span>
            <span>{proyecto.aspectRatio}</span>
            <span>·</span>
            <span className="uppercase">{proyecto.idioma}</span>
          </div>
        </div>

        {/* Step navigator */}
        <div className="flex items-center w-full">
          {(isVeoS ? veosSteps : STEPS).map((step, i, arr) => {
            const meta = isVeoS ? VEOS_STEP_META[step as VeoSStepKey] : STEP_META[step as StepKey]
            const done = isVeoS ? veoSStepsDone[step as VeoSStepKey] : stepsDone[step as StepKey]
            const isActive = isVeoS ? activeVeoSStep === step : activeStep === step
            const isLocked = isVeoS ? !veoSStepUnlocked[step as VeoSStepKey] : !stepUnlocked[step as StepKey]
            const isLast = i === arr.length - 1

            return (
              <div key={step} className={`flex items-center ${!isLast ? 'flex-1' : ''}`}>
                {/* Step circle + label */}
                <button
                  onClick={() => { if (isLocked) return; isVeoS ? setActiveVeoSStep(step as VeoSStepKey) : setActiveStep(step as StepKey) }}
                  disabled={isLocked}
                  className="flex flex-col items-center gap-1 group shrink-0"
                  style={{ cursor: isLocked ? 'not-allowed' : 'pointer' }}>
                  <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all"
                    style={{
                      background: done ? 'rgba(34,197,94,0.15)' : isActive ? 'rgba(43,122,255,0.15)' : 'transparent',
                      borderColor: done ? '#22c55e' : isActive ? AC : isLocked ? 'rgba(240,244,255,0.1)' : BORDER,
                      color: done ? '#22c55e' : isActive ? AC : isLocked ? 'rgba(240,244,255,0.2)' : MUTED,
                    }}>
                    {done ? <CheckCircle className="w-3.5 h-3.5" /> : isLocked ? <Lock className="w-2.5 h-2.5" /> : meta.num}
                  </div>
                  <span className="text-[9px] font-medium hidden sm:block"
                    style={{ color: done ? '#22c55e' : isActive ? AC : isLocked ? 'rgba(240,244,255,0.2)' : MUTED }}>
                    {meta.label}
                  </span>
                </button>

                {/* Connector line stretches */}
                {!isLast && (
                  <div className="flex-1 h-px mx-2" style={{ background: done ? 'rgba(34,197,94,0.3)' : BORDER }} />
                )}
              </div>
            )
          })}
        </div>

        {/* Divider */}
        <div className="h-px w-full" style={{ background: BORDER }} />

        {/* Step content */}
        <div>
          {isVeoS ? (
            <>
              {activeVeoSStep === 'paso1' && (
                <Paso1View proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoFrag')} />
              )}
              {activeVeoSStep === 'pasoSEO' && (
                <PasoSEOView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeVeoSStep === 'pasoMiniaturas' && (
                <PasoMiniaturasView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeVeoSStep === 'pasoFrag' && (
                isDrama
                  ? <PasoVeoSDramaFragmentosView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoPrompts')} />
                  : isContinuidad
                    ? <PasoVeoSContinuidadFragmentosView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoAud')} />
                    : isVariable
                      ? <PasoVeoSVarFragmentosView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoAud')} />
                      : <PasoVeoSFragmentosView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoAud')} />
              )}
              {activeVeoSStep === 'pasoAud' && (
                isContinuidad
                  ? <PasoVeoSContinuidadAudioView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoPrompts')} />
                  : isVariable
                    ? <PasoVeoSVarAudioView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoPrompts')} />
                    : <PasoVeoSAudioView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoPrompts')} />
              )}
              {activeVeoSStep === 'pasoPrompts' && (
                isDrama
                  ? <PasoVeoSDramaPromptsView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoEditor')} />
                  : isContinuidad
                    ? <PasoVeoSContinuidadPromptsView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoEditor')} />
                    : isVariable
                      ? <PasoVeoSVarPromptsView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoEditor')} />
                      : <PasoVeoSPromptsView proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveVeoSStep('pasoEditor')} />
              )}
              {activeVeoSStep === 'pasoEditor' && (
                isDrama
                  ? <PasoVeoSDramaEditorView proyecto={proyecto} onUpdate={onUpdate} />
                  : isContinuidad
                    ? <PasoVeoSContinuidadEditorView proyecto={proyecto} onUpdate={onUpdate} />
                    : isVariable
                      ? <PasoVeoSVarEditorView proyecto={proyecto} onUpdate={onUpdate} />
                      : <PasoVeoSEditorView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeVeoSStep === 'pasoShorts' && (
                <PasoShortsView proyecto={proyecto} onUpdate={onUpdate} />
              )}
            </>
          ) : (
            <>
              {activeStep === 'paso1' && (
                <Paso1View proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveStep('paso2')} />
              )}
              {activeStep === 'pasoSEO' && (
                <PasoSEOView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeStep === 'pasoMiniaturas' && (
                <PasoMiniaturasView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeStep === 'paso2' && (
                <Paso3View
                  proyecto={proyecto}
                  onUpdate={(p) => {
                    onUpdate(p)
                    if (p.paso3?.audioGenerado) setActiveStep('pasoT')
                  }}
                />
              )}
              {activeStep === 'pasoT' && (
                <PasoTranscriptView
                  proyecto={proyecto}
                  onUpdate={onUpdate}
                  onApproved={() => setActiveStep('paso3')}
                />
              )}
              {activeStep === 'paso3' && (
                <Paso2View proyecto={proyecto} onUpdate={onUpdate} onNext={() => setActiveStep('paso4')} />
              )}
              {activeStep === 'pasoV' && (
                <PasoVideoPromptsView proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeStep === 'paso4' && (
                <Paso4View proyecto={proyecto} onUpdate={onUpdate} />
              )}
              {activeStep === 'pasoShorts' && (
                <PasoShortsView proyecto={proyecto} onUpdate={onUpdate} />
              )}
            </>
          )}
        </div>
      </div>

      <CostWidget proyectoId={id} refreshTrigger={costRefresh} />
    </div>
  )
}
