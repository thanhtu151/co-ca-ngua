// Mô-đun game "Đoán Bài Hát": luật (GameDef) + kho bài + đàn tổng hợp + giao diện
export { DoanNhac, deadline } from './logic'
export type { DNAction, DNState } from './logic'
export { DoanNhacBoard } from './Board'
export { SoundCheck } from './SoundCheck'
export { setAudioSession, wakeOnTouch } from './synth'
