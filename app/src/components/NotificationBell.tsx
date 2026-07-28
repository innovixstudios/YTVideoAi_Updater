'use client'
import { useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { playCompletionSound } from '@/lib/sound-alert'

const AC = '#2b7aff'
const MAX_ITEMS = 20

interface NotificationItem {
  title: string
  body: string
  at: number
}

type FramelyBridge = {
  notifications?: { onNotification: (cb: (payload: NotificationItem) => void) => () => void }
}

export default function NotificationBell() {
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const bridge = (window as unknown as { framely?: FramelyBridge }).framely
    const unsubscribe = bridge?.notifications?.onNotification(payload => {
      setItems(prev => [payload, ...prev].slice(0, MAX_ITEMS))
      setUnread(prev => prev + 1)
      playCompletionSound()
    })
    return () => unsubscribe?.()
  }, [])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Only meaningful inside the Electron desktop build — the web bridge is what feeds it, so
  // there's nothing to show (and nothing to click) in a plain browser tab.
  const isElectron = typeof window !== 'undefined' && !!(window as unknown as { framely?: FramelyBridge }).framely
  if (!isElectron) return null

  function toggle() {
    setOpen(o => !o)
    if (!open) setUnread(0)
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} title="Notificaciones"
        className="relative p-2 rounded-lg transition-all hover:opacity-80" style={{ color: 'rgba(240,244,255,0.5)' }}>
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center"
            style={{ background: '#ef4444', color: '#fff' }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-72 rounded-xl border shadow-2xl max-h-80 overflow-y-auto"
          style={{ background: '#0f0f1a', borderColor: 'rgba(240,244,255,0.08)' }}>
          {items.length === 0 ? (
            <p className="text-xs text-center py-6 px-4" style={{ color: 'rgba(240,244,255,0.3)' }}>Sin notificaciones todavía</p>
          ) : (
            items.map((item, i) => (
              <div key={i} className="px-3 py-2.5 border-b last:border-b-0" style={{ borderColor: 'rgba(240,244,255,0.06)' }}>
                <p className="text-xs font-semibold" style={{ color: AC }}>{item.title}</p>
                <p className="text-xs mt-0.5" style={{ color: 'rgba(240,244,255,0.5)' }}>{item.body}</p>
                <p className="text-[10px] font-mono mt-1" style={{ color: 'rgba(240,244,255,0.2)' }}>
                  {new Date(item.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
