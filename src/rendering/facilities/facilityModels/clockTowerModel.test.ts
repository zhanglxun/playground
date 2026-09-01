import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import { CLOCK_TOWER_FACILITY_MODELS, createClockTowerModel } from './clockTowerModel'
import { disposeFacilityModelParts } from './facilityModelCtx'
import { tickFacilityModel } from './facilityModelRuntime'

const TOWER = FACILITY_DEFINITIONS['clock-tower']!
const GRID_CELL_SIZE = 2
const build = () => createClockTowerModel({ worldWidth: TOWER.footprint.width * GRID_CELL_SIZE })

describe('clock tower facility model', () => {
  it('registers under the modelKey the facility definition names', () => {
    expect(CLOCK_TOWER_FACILITY_MODELS[TOWER.modelKey]).toBeDefined()
  })

  it('stands tall enough to work as a wayfinding landmark', () => {
    // Its whole reason to exist is being visible from across the park, so
    // height is the one property worth locking down.
    const parts = build()
    const box = new THREE.Box3().setFromObject(parts.group)
    expect(box.max.y).toBeGreaterThan(9)
    disposeFacilityModelParts(parts)
  })

  it('carries a dial on all four sides', () => {
    // A clock has no counter or door, so no side is "the front" — a tower
    // that only tells the time one way is useless as a landmark.
    const parts = build()
    const dials = parts.group.getObjectByName('Clock Tower Dials')!
    const faceCentres = dials.children.filter(
      (child) =>
        child instanceof THREE.Mesh &&
        child.geometry instanceof THREE.CylinderGeometry &&
        child.geometry.parameters.height < 0.15,
    )
    const sides = new Set(
      faceCentres.map((mesh) => `${Math.sign(mesh.position.x)}:${Math.sign(mesh.position.z)}`),
    )
    expect(sides.size).toBe(4)
    disposeFacilityModelParts(parts)
  })

  it('lights its dials after dark, and only after dark', () => {
    const parts = build()
    expect(parts.nightGlow).not.toBeNull()
    // A public facility never reports `running`, so `idleFactor` alone gates
    // the glow — 1 makes it a pure night light.
    expect(parts.nightGlow!.idleFactor).toBe(1)

    tickFacilityModel(parts, 0.016, false, 1, 1)
    expect(parts.nightGlow!.lanternMaterial!.emissiveIntensity).toBeGreaterThan(0.1)
    tickFacilityModel(parts, 0.016, false, 0, 1)
    expect(parts.nightGlow!.lanternMaterial!.emissiveIntensity).toBeCloseTo(0, 10)
    disposeFacilityModelParts(parts)
  })

  it('points its hands at the in-game time on all four faces', () => {
    const parts = build()
    expect(parts.clockDials).toHaveLength(4)

    // 06:00 → 分针指 12（0），时针指 6（半圈）。
    tickFacilityModel(parts, 0, false, 1, 1, 6 / 24)
    for (const dial of parts.clockDials) {
      expect(dial.minute.rotation.z).toBeCloseTo(0, 6)
      expect(Math.abs(dial.hour.rotation.z)).toBeCloseTo(Math.PI, 6)
    }

    // 15:30 → 分针半圈；时针在 3 与 4 之间（3.5/12 圈）。
    tickFacilityModel(parts, 0, false, 1, 1, 15.5 / 24)
    for (const dial of parts.clockDials) {
      expect(Math.abs(dial.minute.rotation.z)).toBeCloseTo(Math.PI, 6)
      expect(dial.hour.rotation.z).toBeCloseTo(-((3.5 / 12) * Math.PI * 2), 6)
    }
    disposeFacilityModelParts(parts)
  })

  it('runs the hands whether or not the facility reports running', () => {
    // 公共设施永远不会进入 running（FacilitySystem 要求批次非空），所以指针
    // 若走 RideAnimation 就永远不动 —— 这正是它单独一个数据槽的原因。
    const parts = build()
    // 注意取同半天内的两个时刻：12 小时表盘上 09:00 与 21:00 时针角度相同。
    tickFacilityModel(parts, 0, false, 1, 1, 9 / 24)
    const parked = parts.clockDials[0]!.hour.rotation.z
    tickFacilityModel(parts, 0, false, 1, 1, 14 / 24)
    expect(parts.clockDials[0]!.hour.rotation.z).not.toBeCloseTo(parked, 6)
    disposeFacilityModelParts(parts)
  })

  it('is static — a public facility never reports running, so animation would never play', () => {
    const parts = build()
    expect(parts.animation).toBeNull()
    expect(parts.animatedRoot).toBeNull()
    expect(parts.followTarget).toBeNull()
    disposeFacilityModelParts(parts)
  })

  it('releases every tracked resource on dispose', () => {
    const parts = build()
    expect(() => disposeFacilityModelParts(parts)).not.toThrow()
    expect(parts.nightGlow).toBeNull()
  })
})
