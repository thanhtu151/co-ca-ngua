// Máy điều khiển phòng cầm bút thay ghế máy: gửi nét theo kịch bản trong bot.ts, qua đúng đường nét vẽ của người chơi
import { useEffect, useRef } from 'react'
import { loadDoodles, planArt, type ArtPlan, type DoodleBook } from './bot'
import { strokeKey, type VDState } from './logic'
import type { Stroke } from './strokes'

export interface BotArtistArgs {
  /** trạng thái ván khi máy này phải cầm bút thay; null thì nghỉ */
  state: VDState | null
  strokes: Stroke[]
  preload: boolean
  getNow(): number
  add(s: Stroke): void
  remove(ids: string[]): void
}

export function useBotArtist(args: BotArtistArgs) {
  const live = useRef(args)
  useEffect(() => {
    live.current = args
  })
  const { preload } = args
  useEffect(() => {
    if (preload) loadDoodles().catch(() => {})
  }, [preload])

  const active = args.state?.phase === 'draw'
  const turn = args.state ? strokeKey(args.state) + args.state.t0 : ''
  useEffect(() => {
    if (!active) return
    let plan: ArtPlan | null = null
    let stop = false
    let redo: boolean | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    const sent = new Set<string>()
    const gone = new Set<string>()
    const ready = (b: DoodleBook) => {
      const s = live.current.state
      if (!stop && s) plan = planArt(s, s.drawer, b)
    }
    const load = () =>
      loadDoodles().then(ready, () => {
        if (!stop) retry = setTimeout(load, 2000)
      })
    load()
    const iv = setInterval(() => {
      const { state: s, strokes, getNow, add, remove } = live.current
      if (!plan || !s || s.phase !== 'draw') return
      const t = getNow() - s.t0
      if (t >= s.dur) return
      const have = new Set(strokes.map((x) => x.id))
      const drop = (ids: string[]) => {
        const now = ids.filter((id) => have.has(id) && !gone.has(id))
        now.forEach((id) => gone.add(id))
        if (now.length) remove(now)
      }
      if (redo === null && t >= plan.redoAt) redo = plan.again.length > 0 && (s.gotOrder.length === 0 || strokes.some((x) => x.id.startsWith(plan!.prefix)))
      if (redo) drop(plan.first.map((x) => x.stroke.id))
      for (const st of redo ? plan.again : plan.first) {
        if (st.at > t) break
        const id = st.stroke.id
        if (st.undoAt !== undefined && t >= st.undoAt) {
          drop([id])
          continue
        }
        if (sent.has(id) || have.has(id)) continue
        sent.add(id)
        add(st.stroke)
      }
    }, 100)
    return () => {
      stop = true
      clearTimeout(retry)
      clearInterval(iv)
    }
  }, [active, turn])
}
