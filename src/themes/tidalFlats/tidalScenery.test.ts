import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { TIDAL_FLATS_THEME } from './tidalFlatsTheme'
import {
  BOARDWALK_PATH,
  PAVILION,
  deckHeightAt,
  distanceToBoardwalk,
  reedPositions,
  stakePositions,
  suaedaPositions,
} from './tidalScenery'
import { GROUND_Y, HIGH_TIDE, creekCarve, marshEnd, shoreAt, tidalHeight } from './tidalTerrain'

describe('竹桩阵', () => {
  const stakes = stakePositions()
  it('有长列也有蛎桩田', () => {
    expect(stakes.filter((s) => s.height > 2).length).toBeGreaterThan(120)
    expect(stakes.filter((s) => s.height < 1.2).length).toBeGreaterThan(80)
  })
  it('不插在潮沟里、不挡栈道', () => {
    for (const s of stakes) {
      expect(creekCarve(s.x, s.z)).toBeLessThan(0.04)
      expect(distanceToBoardwalk(s.x, s.z)).toBeGreaterThan(3)
    }
  })
  it('高桩露出高潮位，能看到水渍线', () => {
    for (const s of stakes.filter((s) => s.height > 2))
      expect(tidalHeight(s.x, s.z) + s.height).toBeGreaterThan(HIGH_TIDE + 0.5)
  })
})

describe('栈道与观潮亭', () => {
  it('从海堤顶出发，离开海堤后桥面一直高于高潮位 1 米以上', () => {
    const [x0, z0] = BOARDWALK_PATH[0]!
    expect(deckHeightAt(x0, z0)).toBeCloseTo(GROUND_Y, 1)
    for (let i = 1; i < BOARDWALK_PATH.length; i++) {
      const [x, z] = BOARDWALK_PATH[i]!
      expect(deckHeightAt(x, z)).toBeGreaterThan(HIGH_TIDE + 1)
      expect(deckHeightAt(x, z)).toBeGreaterThan(tidalHeight(x, z) + 0.4)
    }
  })
  it('观潮亭伸出盐沼、站在泥滩上', () => {
    expect(shoreAt(PAVILION.x, PAVILION.z)).toBeGreaterThan(marshEnd(PAVILION.x) + 5)
  })
})

describe('盐沼植被', () => {
  it('碱蓬在盐沼红带与外缘先锋带里，不长进潮沟', () => {
    const tufts = suaedaPositions()
    expect(tufts.length).toBeGreaterThan(1500)
    for (const t of tufts) {
      expect(creekCarve(t.x, t.z)).toBeLessThan(0.05)
      expect(shoreAt(t.x, t.z)).toBeLessThan(marshEnd(t.x) + 9)
    }
  })
  it('芦苇贴着海堤脚', () => {
    const reeds = reedPositions()
    expect(reeds.length).toBeGreaterThan(500)
    for (const r of reeds) expect(shoreAt(r.x, r.z)).toBeLessThan(4.2 + 0.18 * (marshEnd(r.x) - 4))
  })
})

describe('小岛灯塔', () => {
  it('夜里灯室亮起来', () => {
    const world = TIDAL_FLATS_THEME.createWorld(TIDAL_FLATS_THEME.world)
    const glass = () => {
      let found: THREE.MeshStandardMaterial | undefined
      world.root.traverse((o) => {
        if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === '灯室')
          found = o.material
      })
      return found!
    }
    world.root.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    world.update(1)
    const day = glass().emissiveIntensity
    world.root.userData.worldAmbient = { dayFraction: 0.95, daylight: 0, fog: 0, rain: 0 }
    world.update(2)
    expect(glass().emissiveIntensity).toBeGreaterThan(day + 1.5)
    world.dispose()
  })
})
