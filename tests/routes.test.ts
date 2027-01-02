import { describe, expect, it } from 'vitest'
import { HOMOT_PATH } from '../src/games/homot/name'
import { isHubHost, routeFor } from '../src/hub/games'

const kind = (r: ReturnType<typeof routeFor>) => (r.page === 'game' ? r.info.kind : r.page)

describe('định tuyến sảnh', () => {
  it('tên miền cũ giữ "/" là cờ cá ngựa', () => {
    expect(isHubHost('co-ca-ngua-lilac.vercel.app')).toBe(false)
    expect(isHubHost('localhost')).toBe(false)
    expect(kind(routeFor('/', '', 'co-ca-ngua-lilac.vercel.app'))).toBe('cangua')
    expect(kind(routeFor('/', '?room=ABCD', 'co-ca-ngua-lilac.vercel.app'))).toBe('cangua')
  })
  it('tên miền sảnh mở sảnh ở "/"', () => {
    expect(isHubHost('sanh-game.vercel.app')).toBe(true)
    expect(kind(routeFor('/', '', 'sanh-game.vercel.app'))).toBe('hub')
    expect(kind(routeFor('/', '?room=ABCD', 'sanh-game.vercel.app'))).toBe('cangua')
  })
  it('đường dẫn riêng chạy trên mọi tên miền', () => {
    for (const h of ['co-ca-ngua-lilac.vercel.app', 'sanh-game.vercel.app']) {
      expect(kind(routeFor('/sanh', '', h))).toBe('hub')
      expect(kind(routeFor('/admin', '', h))).toBe('admin')
      expect(kind(routeFor('/co-ca-ngua/', '', h))).toBe('cangua')
      expect(kind(routeFor('/o-an-quan', '', h))).toBe('oanquan')
      expect(kind(routeFor(HOMOT_PATH, '', h))).toBe('homot')
      // link cũ trước các lần đổi tên
      for (const p of ['/ho-mot', '/chiec-la-cuoi-cung']) {
        expect(kind(routeFor(p, '', h))).toBe('homot')
        expect(kind(routeFor(p + '/', '?room=ABCD', h))).toBe('homot')
      }
      expect(kind(routeFor('/bau-cua', '', h))).toBe('baucua')
      expect(routeFor('/banh-mi/', '', h).page).toBe('solo')
      expect(kind(routeFor('/keo-co', '', h))).toBe('keoco')
      expect(kind(routeFor('/xi-dach', '', h))).toBe('xidach')
      expect(kind(routeFor('/dat-bom', '', h))).toBe('datbom')
      expect(kind(routeFor('/tat-lon', '', h))).toBe('tatlon')
      expect(kind(routeFor('/ban-sung-nuoc', '', h))).toBe('sungnuoc')
      expect(kind(routeFor('/nam-muoi', '', h))).toBe('nammuoi')
      expect(kind(routeFor('/cuop-co', '', h))).toBe('cuopco')
      expect(kind(routeFor('/nhay-bao-bo', '', h))).toBe('baobo')
      expect(kind(routeFor('/cau-long', '', h))).toBe('caulong')
      expect(kind(routeFor('/ti-phu', '', h))).toBe('tiphu')
      expect(kind(routeFor('/co-vua', '', h))).toBe('covua')
      expect(kind(routeFor('/ban-cung', '', h))).toBe('bancung')
      expect(kind(routeFor('/co-tuong', '', h))).toBe('cotuong')
      expect(kind(routeFor('/co-ca-ro', '', h))).toBe('caro')
      expect(kind(routeFor('/lo-to', '', h))).toBe('loto')
      expect(kind(routeFor('/ban-bi', '', h))).toBe('banbi')
      expect(kind(routeFor('/doan-nhac', '', h))).toBe('hub') // đã gỡ khỏi sảnh
      expect(kind(routeFor('/ma-soi', '', h))).toBe('masoi')
      expect(kind(routeFor('/ve-doan', '', h))).toBe('vedoan')
      expect(kind(routeFor('/gian-diep', '', h))).toBe('giandiep')
    }
  })
})
