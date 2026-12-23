// Trang riêng của từng game trong sảnh: giữ tên người chơi, vào ra phòng, rồi hiện trang chủ game hoặc phòng
import { useCallback, useEffect, useMemo, useState } from 'react'
import { IdleNotice } from '../App'
import { getItem, setItem } from '../storage'
import { connectGame, createGameRoom, ensureGameAuth, gameDb, MAX_GSEATS, type GameConn, type GameKind, type GRoom } from '../net/groom'
import { friendlyError, onlineEnabled } from '../net/store'
import { matcher } from '../net/match'
import type { GameInfo } from './games'
import { GameHome } from './GameHome'
import { GameRoom } from './GameRoom'
import { KINDS, seatCount } from './kinds'
import './hub.css'

function getName() {
  return getItem('ccn_name') || ''
}

export function GameApp({ info }: { info: GameInfo & { kind: GameKind } }) {
  const kind = info.kind
  const [name, setName] = useState(getName)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [room, setRoom] = useState<{ conn: GameConn; code: string; me: string } | null>(null)
  const [finding, setFinding] = useState(false)
  const match = useMemo(() => matcher(kind, (o) => seatCount(kind, o as GRoom['opts']), () => gameDb(kind)), [kind])
  const [idle, setIdle] = useState('') // mã phòng vừa tự rời vì bỏ quên
  const myName = name.trim() || 'Người chơi'
  const saveName = (n: string) => {
    setName(n)
    setItem('ccn_name', n)
  }

  const open = useCallback(
    async (code: string) => {
      setErr('')
      setBusy(true)
      try {
        const uid = await ensureGameAuth(kind, code)
        setRoom({ conn: connectGame(kind, code, uid, (old) => ({
            ...old,
            hostId: uid,
            createdAt: Date.now(),
            status: 'lobby',
            opts: { ...old.opts, pub: false, auto: false },
            seats: [{ id: uid, name: getName().trim() || 'Người chơi' }, ...Array(MAX_GSEATS - 1).fill(null)],
            g: undefined,
          })), code, me: uid })
        const url = new URL(location.href)
        url.searchParams.set('room', code)
        history.replaceState(null, '', url)
      } catch (e) {
        setErr(friendlyError(e))
      } finally {
        setBusy(false)
      }
    },
    [kind],
  )

  useEffect(() => {
    document.title = info.name + ' · Sảnh Trò Chơi'
    const code = new URLSearchParams(location.search).get('room')
    if (code && onlineEnabled && getName()) open(code.toUpperCase())
  }, [open, info.name])

  const leave = () => {
    room?.conn.close()
    setRoom(null)
    setIdle('')
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
  }

  const create = (uid: string, pub: boolean) =>
    createGameRoom(kind, uid, (c) => ({
      code: c,
      kind,
      hostId: uid,
      createdAt: Date.now(),
      status: 'lobby',
      seats: [{ id: uid, name: myName }, ...Array(MAX_GSEATS - 1).fill(null)],
      opts: { ...((kind === 'vedoan' ? { rounds: 2, drawSeconds: 80 } : KINDS[kind].defaults || { v: 1 }) as GRoom['opts']), ...(pub ? { pub, auto: true } : {}) },
    }))

  /** Ghép ngẫu nhiên: vào phòng đang chờ, chưa có thì mở phòng để người sau vào. `skip` = phòng vừa rời */
  const quick = async (skip = '') => {
    setErr('')
    setBusy(true)
    setFinding(true)
    try {
      const uid = await ensureGameAuth(kind)
      const code = (await match.join({ id: uid, name: myName }, (o) => o.code !== skip)) || (await create(uid, true))
      await open(code)
    } catch (e) {
      setErr(String((e as Error).message || e))
    } finally {
      setBusy(false)
      setFinding(false)
    }
  }

  if (room) return <GameRoom key={room.code} kind={kind} info={info} conn={room.conn} code={room.code} myId={room.me} myName={myName} onLeave={leave} match={match} onMove={(code) => { room.conn.close(); open(code) }} onRematch={() => { leave(); quick(room.code) }} onIdle={() => { room.conn.close(); setRoom(null); setIdle(room.code) }} />
  if (idle) return <IdleNotice code={idle} busy={busy} err={err} onBack={() => open(idle)} onHome={leave} />

  const urlCode = new URLSearchParams(location.search).get('room') || ''
  return (
    <GameHome
      info={info}
      name={name}
      setName={saveName}
      err={err}
      busy={busy}
      initialCode={urlCode}
      finding={finding}
      onQuick={() => quick()}
      onCreate={async () => {
        setErr('')
        setBusy(true)
        let code = ''
        try {
          const uid = await ensureGameAuth(kind)
          code = await create(uid, false)
        } catch (e) {
          setErr(String((e as Error).message || e))
        } finally {
          setBusy(false)
        }
        if (code) open(code)
      }}
      onJoin={(code) => {
        if (!code.trim()) return setErr('Nhập mã phòng nhé.')
        open(code.trim().toUpperCase())
      }}
    />
  )
}
