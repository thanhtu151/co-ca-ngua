// Toạ độ ô cho bàn 3D, gốc ở tâm bàn: dùng chung cho bàn vuông 4 người và bàn lục giác 6 người
import { SPEC4, SPEC6, type Spec } from '../game/engine'
import { LOOP_CELLS, cellOf, gateOwner, ownerOfLoop, startOwner } from '../game/board'
import { gateOwner6, loopPoint, ownerOfLoop6, pointOf6, startOwner6, type Pt } from '../game/board6'

export const HEX_ROT = 90

export interface Geo {
  big: boolean
  spec: Spec
  at(seat: number, horse: number, pos: number): Pt
  loop(g: number): Pt
  gate(g: number): number
  start(g: number): number
  owner(g: number): number
}

export const GEO4: Geo = {
  big: false,
  spec: SPEC4,
  at: (s, h, p) => {
    const c = cellOf(s, h, p)
    return { x: c.c - 8, y: c.r - 8 }
  },
  loop: (g) => ({ x: LOOP_CELLS[g].c - 8, y: LOOP_CELLS[g].r - 8 }),
  gate: gateOwner,
  start: startOwner,
  owner: ownerOfLoop,
}

export const GEO6: Geo = {
  big: true,
  spec: SPEC6,
  at: (s, h, p) => pointOf6(s, h, p, HEX_ROT, false),
  loop: (g) => loopPoint(g, HEX_ROT),
  gate: gateOwner6,
  start: startOwner6,
  owner: ownerOfLoop6,
}
