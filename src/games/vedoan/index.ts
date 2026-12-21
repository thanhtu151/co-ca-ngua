// Mô-đun game "Vẽ Vời Đoán Ý": luật (GameDef) + mô hình nét vẽ + giao diện
export { VeDoan, VeDoan as default, deadline, strokeKey, remainingMs } from './logic'
export type { VDAction, VDState, FeedItem, Phase } from './logic'
export { chunkStroke, lastGroupOf, normalizeStroke, normalizeStrokes, simplify, strokeGroup } from './strokes'
export type { Stroke, Tool } from './strokes'
export { VeDoanBoard } from './Board'
export type { VeDoanBoardProps } from './Board'
