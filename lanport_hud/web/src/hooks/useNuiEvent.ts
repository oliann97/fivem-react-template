import { useEffect, useRef } from 'react'

/** 订阅客户端 SendNuiMessage 下发的 { type, data } 消息。 */
export function useNuiEvent<T = unknown>(type: string, handler: (data: T) => void): void {
  const saved = useRef(handler)
  saved.current = handler

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const payload = event.data as { type?: string; data?: T } | undefined
      if (!payload || payload.type !== type) return
      saved.current(payload.data as T)
    }

    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [type])
}
