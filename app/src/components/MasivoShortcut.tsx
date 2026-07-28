'use client'
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

// Hidden entry point for Modo Masivo — no link anywhere in the UI. Hold Alt and tap
// Numpad 2,5,2,1,2,3 in order; releasing Alt or pressing any other key resets the buffer.
// Framely has no URL bar (Electron, frameless), so this chord is the only way in.
const SEQUENCE = ['Numpad2', 'Numpad5', 'Numpad2', 'Numpad1', 'Numpad2', 'Numpad3']

export default function MasivoShortcut() {
  const router = useRouter()
  const bufferRef = useRef<string[]>([])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!e.altKey) { bufferRef.current = []; return }
      if (!e.code.startsWith('Numpad')) { bufferRef.current = []; return }
      bufferRef.current.push(e.code)
      if (bufferRef.current.length > SEQUENCE.length) bufferRef.current.shift()
      if (bufferRef.current.length === SEQUENCE.length && bufferRef.current.every((c, i) => c === SEQUENCE[i])) {
        bufferRef.current = []
        router.push('/masivo')
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === 'Alt') bufferRef.current = []
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [router])

  return null
}
