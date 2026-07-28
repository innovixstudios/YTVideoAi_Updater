'use client'
import { Clapperboard } from 'lucide-react'

const AC = '#2b7aff'

interface Props {
  open: boolean
  percent: number
  status?: string
}

export default function ExportProgressOverlay({ open, percent, status }: Props) {
  if (!open) return null
  const p = Math.max(0, Math.min(100, percent))
  const ringCircumference = 2 * Math.PI * 54
  const ringOffset = ringCircumference * (1 - p / 100)

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center"
      style={{ background: 'rgba(6,6,10,0.82)', backdropFilter: 'blur(6px)' }}>
      <div className="flex flex-col items-center gap-6 px-10 py-12 rounded-3xl"
        style={{ background: 'rgba(15,15,24,0.9)', border: '1px solid rgba(43,122,255,0.2)', boxShadow: '0 0 80px rgba(43,122,255,0.15)' }}>

        {/* Circular progress ring with pulsing clapperboard icon */}
        <div className="relative w-32 h-32 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full animate-pulse-glow" />
          <svg className="absolute inset-0 -rotate-90" width="128" height="128" viewBox="0 0 128 128">
            <circle cx="64" cy="64" r="54" fill="none" stroke="rgba(240,244,255,0.08)" strokeWidth="6" />
            <circle cx="64" cy="64" r="54" fill="none" stroke={AC} strokeWidth="6" strokeLinecap="round"
              strokeDasharray={ringCircumference} strokeDashoffset={ringOffset}
              style={{ transition: 'stroke-dashoffset 0.3s ease' }} />
          </svg>
          <Clapperboard className="w-10 h-10 animate-pulse" style={{ color: AC }} />
        </div>

        <div className="text-center space-y-1.5">
          <p className="font-black tracking-tighter tabular-nums" style={{ fontSize: '2.75rem', color: '#f0f4ff', lineHeight: 1 }}>
            {p}%
          </p>
          <p className="text-sm font-medium" style={{ color: 'rgba(240,244,255,0.55)' }}>
            {status ?? 'Renderizando video localmente…'}
          </p>
        </div>

        {/* Bar with a moving shimmer highlight */}
        <div className="w-64 h-2 rounded-full overflow-hidden relative" style={{ background: 'rgba(240,244,255,0.08)' }}>
          <div className="h-full rounded-full transition-all duration-300"
            style={{ width: `${p}%`, background: `linear-gradient(90deg, ${AC}, #7ba7ff)` }} />
          {p < 100 && (
            <div className="absolute inset-y-0 w-16 animate-progress-sweep opacity-50"
              style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent)' }} />
          )}
        </div>

        <p className="text-[11px] font-mono" style={{ color: 'rgba(240,244,255,0.25)' }}>
          ffmpeg nativo · corriendo en tu PC
        </p>
      </div>
    </div>
  )
}
