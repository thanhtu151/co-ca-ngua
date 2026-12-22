// Luồng nền cho máy chơi cờ tướng, để màn hình không khựng lúc máy nghĩ
import { think } from './ai'

self.onmessage = (e: MessageEvent<{ id: number; moves: string; level: number }>) => {
  const { id, moves, level } = e.data
  self.postMessage({ id, move: think(moves, level, Math.random).move })
}
