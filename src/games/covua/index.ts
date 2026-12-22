// Mô-đun Cờ Vua: luật (engine), máy chơi (ai), ván đấu (logic) và giao diện bàn cờ
export { CoVua, DEFAULT_TIME, LEVELS as CV_LEVELS, SIDES as CV_SIDES, TIMES as CV_TIMES, deadline } from './logic'
export type { CVAction, CVState } from './logic'
export { CoVuaBoard } from './Board'
