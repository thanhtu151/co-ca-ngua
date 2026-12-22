// Mô-đun game "Vẽ Vời Đoán Ý": luật (GameDef) + mô hình nét vẽ + giao diện
export { VeDoan, VeDoan as default, deadline, strokeKey, remainingMs, USED_MAX as VD_USED_MAX } from './logic'
export type { VDAction, VDState, FeedItem, Phase } from './logic'
export { chunkStroke, lastGroupOf, normalizeStroke, normalizeStrokes, simplify, strokeGroup } from './strokes'
export type { Stroke, Tool } from './strokes'
export { botMove, inkOf } from './bot'
export { useBotArtist } from './useBotArtist'
export { VeDoanBoard } from './Board'
export type { VeDoanBoardProps } from './Board'
