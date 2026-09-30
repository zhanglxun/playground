import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { collectHayRolls, createHayRolls } from './newZealandHayRolls'
import { classifyCell, isHillCountry } from './newZealandTerrain'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

const none = () => false

describe('牧场草卷', () => {
  it('布点确定，数量稀疏：零散几个，而不是铺满', () => {
    const rolls = collectHayRolls(none)
    expect(collectHayRolls(none)).toEqual(rolls)
    expect(rolls.length).toBeGreaterThanOrEqual(8)
    expect(rolls.length).toBeLessThanOrEqual(60)
    // 三种包裹都出现过：干草、白膜、绿膜。
    expect(new Set(rolls.map((roll) => roll.wrap)).size).toBe(3)
  })

  it('只落在可建、非丘陵的开阔牧场上', () => {
    for (const roll of collectHayRolls(none)) {
      const x = Math.floor((roll.x - ORIGIN_WORLD_X) / CELL_SIZE)
      const y = Math.floor((roll.z - ORIGIN_WORLD_Z) / CELL_SIZE)
      expect(classifyCell(x, y)).toBe('buildable')
      expect(isHillCountry(x, y)).toBe(false)
    }
  })

  it('遵守排除区（溪流走廊）', () => {
    const all = collectHayRolls(none)
    const banned = collectHayRolls((x) => x > 40)
    expect(banned.length).toBeLessThan(all.length)
    for (const roll of banned) expect(roll.x).toBeLessThanOrEqual(40)
  })

  it('是一个实例化批次，草卷坐在地面上而不是埋进去', () => {
    const groundY = NEW_ZEALAND_THEME.world.environment.groundSurfaceY
    const mesh = createHayRolls(groundY, none)
    expect(mesh.count).toBe(collectHayRolls(none).length)
    const position = new THREE.Matrix4()
    mesh.getMatrixAt(0, position)
    expect(position.elements[13]!).toBeGreaterThan(groundY + 0.5)
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  })
})
