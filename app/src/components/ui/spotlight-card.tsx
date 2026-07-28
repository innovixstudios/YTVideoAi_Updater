'use client'
import React, { useEffect, useRef, ReactNode } from 'react'

interface GlowCardProps {
  children: ReactNode
  className?: string
  style?: React.CSSProperties
  glowColor?: 'blue' | 'purple' | 'green' | 'red' | 'orange'
  onClick?: () => void
}

const glowHue: Record<string, number> = {
  blue: 220, purple: 280, green: 120, red: 0, orange: 30,
}

const GlowCard: React.FC<GlowCardProps> = ({
  children,
  className = '',
  style,
  glowColor = 'blue',
  onClick,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null)
  const hue = glowHue[glowColor]

  useEffect(() => {
    const idle = `rgba(240,244,255,0.08)`
    const el = wrapRef.current
    if (!el) return

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      el.style.backgroundImage = `radial-gradient(180px 180px at ${x}px ${y}px, hsl(${hue} 100% 60% / 0.9), transparent 100%)`
    }
    const onEnter = () => { el.style.transition = 'background-image 0s' }
    const onLeave = () => {
      el.style.backgroundImage = idle
    }

    el.style.backgroundImage = idle
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [hue])

  return (
    <div
      ref={wrapRef}
      className={className}
      style={{
        ...style,
        padding: '1.5px',
        borderRadius: '17.5px',
        backgroundImage: `rgba(240,244,255,0.08)`,
      }}
      onClick={onClick}
    >
      <div style={{ borderRadius: '16px', overflow: 'hidden', position: 'relative', width: '100%', height: '100%' }}>
        {children}
      </div>
    </div>
  )
}

export { GlowCard }
