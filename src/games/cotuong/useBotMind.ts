// Máy điều khiển phòng nghĩ nước đi thay ghế máy, trên luồng nền; không mở được luồng nền thì tính gọn tại chỗ
import { useEffect, useRef } from 'react'
import { quickMove } from './ai'
import { plies, type CTAction, type CTState } from './logic'
import type { Move } from './rules'
import { pace } from '../../lib/pace'

/** Nghĩ như người: khai cuộc đi nhanh, về sau lâu hơn */
const thinkMs = (ply: number, key: number) => (ply < 8 ? pace(1200, 2800, ply, key) : pace(1600, 5000, ply, key))
const RETRY_MS = 5000

export function useBotMind(o: { state: CTState | null; act(seat: number, a: CTAction): void; getNow(): number }) {
  const live = useRef(o)
  useEffect(() => {
    live.current = o
  })
  const s = o.state
  const thinking = !!s && !s.over && s.bots.includes(s.players[s.cur])
  const key = thinking ? `${s.cur}:${s.level}:${s.moves}` : ''
  useEffect(() => {
    const st = live.current.state
    if (!key || !st) return
    const seat = st.players[st.cur], moves = st.moves, level = st.level, ply = plies(st)
    const from = Date.now()
    let stop = false
    let worker: Worker | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = (m: Move) => {
      if (stop) return
      live.current.act(seat, { t: 'move', from: m.from, to: m.to, ply, now: live.current.getNow() })
      timer = setTimeout(() => send(m), RETRY_MS) // mạng trục trặc thì gửi lại
    }
    const done = (m: Move | null) => {
      if (!stop && m) timer = setTimeout(() => send(m), Math.max(0, thinkMs(ply, from) - (Date.now() - from)))
    }
    const local = () => done(quickMove(moves, level, Math.random))
    try {
      worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e: MessageEvent<{ move: Move | null }>) => done(e.data.move)
      worker.onerror = () => {
        worker?.terminate()
        worker = null
        local()
      }
      worker.postMessage({ id: ply, moves, level })
    } catch {
      local()
    }
    return () => {
      stop = true
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [key])
}
