// Mô-đun game "Bầu Cua Tết" (xu ảo, không tiền thật): luật (GameDef) + giao diện bàn chơi
export { BauCua, BauCua as default, bankerModeOf, deadline, remainingMs, botMove, bettors, available, payout } from './logic'
export type { BCAction, BCState, BCLast, Phase, BankerMode } from './logic'
export { BauCuaBoard } from './Board'
export { SymArt } from './Art'
export { SEAT_COLORS, SYM_COLORS, SHAKE_MS } from './look'
export type { BauCuaBoardProps } from './Board'
