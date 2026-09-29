import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  createFacilityInstance,
  type FacilityInstance,
  type FacilityRotation,
} from '../../domain/facilities/Facility'
import { resolveWaterfrontRoute } from '../../domain/facilities/Waterfront'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'
import { FACILITY_MODEL_REGISTRY } from '../../rendering/facilities/facilityModels/facilityModelRegistry'
import { applyRideAnimation } from '../../rendering/facilities/facilityModels/facilityModelRuntime'
import type { FacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelTypes'
import { resolveFacilityWaterfront } from '../../rendering/facilities/facilityWaterfront'
import { pierDeckHeightAt } from '../../rendering/facilities/facilityModels/waterfrontDock'
import { rideAnimationCycleSeconds } from '../../rendering/facilities/motionProfiles'
import { GROUND_Y, jadePeakHeight } from './jadePeakTerrain'
import { JADE_PEAK_THEME } from './jadePeakTheme'

/**
 * 翡翠孤峰水上设施的端到端几何闸门：在**真实地形**上，把每一种水上设施放到一批合法
 * 位置，用游戏同一个 builder 建出来，逐帧走完一整圈动画，检查它们真的在水上。
 *
 * 为什么要这么重：码头朝向、航道位置、飞行路线全由摆放位置现算，任何一处坐标换算写反
 * （局部/世界偏航、设施旋转、航道原点），画面上就是"船在沙滩上开""飞机从山里钻出来"，
 * 而所有"有没有报错"的检查都照样通过——翡翠孤峰的鱼群第一版就是这样静默地游在礁外。
 */

const grid = new MapGrid(JADE_PEAK_THEME.world.mapGrid)
const occupancy = new MapOccupancy(grid)
const definitions = JADE_PEAK_THEME.facilities.definitions
const WATER_Y = JADE_PEAK_THEME.world.environment.waterLevel
const IDS = ['jet-ski', 'parasail-tow', 'seaplane'] as const

function validPlacements(id: string): FacilityInstance[] {
  const definition = definitions[id]!
  const result: FacilityInstance[] = []
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++)
      for (const rotation of [0, 90, 180, 270] as FacilityRotation[]) {
        const instance = createFacilityInstance('t', definition, { x, y }, rotation)
        if (occupancy.checkFacilityPlacement(instance, definition).valid) result.push(instance)
      }
  return result
}

/** 和 `PlacedFacilityRenderer` 同样的摆放与码头换算，建出一台设施。 */
function build(id: string, instance: FacilityInstance) {
  const definition = definitions[id]!
  const route = resolveWaterfrontRoute(grid, instance, definition)!
  const waterfront = resolveFacilityWaterfront(
    grid,
    instance,
    definition,
    WATER_Y - GROUND_Y,
    JADE_PEAK_THEME.world.waterMarkers,
  )!
  const parts = FACILITY_MODEL_REGISTRY[definition.modelKey]!({
    definition,
    worldWidth: definition.footprint.width * grid.cellSize,
    worldDepth: definition.footprint.height * grid.cellSize,
    facilityId: 't',
    flightRange: definition.flightRange ?? 0,
    waterfront,
  })
  parts.group.position.set(route.center.x, GROUND_Y, route.center.z)
  parts.group.rotation.y = THREE.MathUtils.degToRad(-instance.rotation)
  parts.group.updateMatrixWorld(true)
  return { parts, route, waterfront }
}

/** 所有在水面上活动的部件（飞机、快艇、伞、每台水上摩托）。 */
function movers(parts: FacilityModelParts): THREE.Object3D[] {
  const root = parts.animatedRoot!
  if (root.name === 'Tow Parasail') return [root.getObjectByName('Tow Boat')!]
  if (root.name === 'Jet Ski Fleet') return [...root.children]
  // 容器根本身不动：名字对不上就等于没检查，宁可直接失败。
  if (root.children.length > 0 && root.name.startsWith('Jet Ski'))
    throw new Error(`未识别的水上摩托动画根：${root.name}`)
  return [root]
}

/** 部件原点以下的吃水深度（与各 builder 里的 `draft` / 浮筒原点一致）。 */
function draftOf(mover: THREE.Object3D): number {
  if (mover.name === 'Seaplane') return 0.1
  if (mover.name === 'Tow Boat') return 0.26
  return 0.16
}

function sampleCycle(parts: FacilityModelParts, visit: (t: number) => void): void {
  const animation = parts.animation!
  const cycle = rideAnimationCycleSeconds(animation) ?? 60
  for (let t = 0; t <= cycle; t += 0.25) {
    applyRideAnimation(parts.animatedRoot!, animation, t)
    parts.group.updateMatrixWorld(true)
    visit(t)
  }
}

describe('翡翠孤峰水上设施', () => {
  it.each(IDS)('%s 沿海岸有足够多的合法位置，内陆一律判"需要临海"', (id) => {
    const placements = validPlacements(id)
    expect(placements.length).toBeGreaterThan(150)
    const definition = definitions[id]!
    // 山脚内侧的平坦海岸带：占地本身合法，但伸不出码头。
    const inland = createFacilityInstance('t', definition, { x: 88 + 30, y: 88 }, 0)
    expect(occupancy.checkPlacement([{ x: 118, y: 88 }]).valid).toBe(true)
    expect(occupancy.checkFacilityPlacement(inland, definition)).toMatchObject({
      valid: false,
      reason: 'needs-waterfront',
    })
  })

  it.each(IDS)('%s 的码头甲板处处压在沙面之上', (id) => {
    for (const instance of validPlacements(id).filter((_, i) => i % 7 === 0)) {
      const { route, waterfront } = build(id, instance)
      for (let d = route.pierStart; d <= route.dock; d += 0.5) {
        const x = route.center.x + Math.sin(route.heading) * d
        const z = route.center.z + Math.cos(route.heading) * d
        const deck = GROUND_Y + pierDeckHeightAt(waterfront, d)
        expect(deck, `${id}@${instance.gridPosition.x},${instance.gridPosition.y}`).toBeGreaterThan(
          Math.max(WATER_Y, jadePeakHeight(x, z)) + 0.08,
        )
      }
    }
  })

  it.each(IDS)('%s 贴水活动的部件全程在够深的开阔水面上', (id) => {
    const failures: string[] = []
    for (const instance of validPlacements(id).filter((_, i) => i % 9 === 0)) {
      const { parts } = build(id, instance)
      const probe = new THREE.Vector3()
      sampleCycle(parts, (t) => {
        for (const mover of movers(parts)) {
          mover.getWorldPosition(probe)
          const onWater = probe.y < WATER_Y + 0.5
          if (!onWater) continue
          const depth = WATER_Y - jadePeakHeight(probe.x, probe.z)
          const cell = grid.worldToGrid({ x: probe.x, z: probe.z })
          const terrain = cell ? grid.getTerrain(cell) : 'water'
          // 按各自吃水判：浮筒 0.1、水上摩托 0.16、快艇 0.26，再留 0.02。
          if (depth < draftOf(mover) + 0.02 || terrain !== 'water')
            failures.push(
              `${id}@${instance.gridPosition.x},${instance.gridPosition.y},${instance.rotation} ` +
                `t=${t} ${mover.name} depth=${depth.toFixed(2)} ${terrain}`,
            )
        }
      })
      disposeFacilityModelParts(parts)
    }
    expect(failures.slice(0, 8)).toEqual([])
  })

  it('水上飞机绕岛飞一整圈：巡航段离岛心 100～170，空中离地形始终有余量', () => {
    const failures: string[] = []
    const orbitRadii: number[] = []
    for (const instance of validPlacements('seaplane').filter((_, i) => i % 9 === 0)) {
      const { parts } = build('seaplane', instance)
      const probe = new THREE.Vector3()
      sampleCycle(parts, (t) => {
        parts.animatedRoot!.getWorldPosition(probe)
        // 开阔水面上贴水飞是离水/触水那几秒，本来就该低；只有飞到露出水面的地形
        // （沙洲、海岸）上方时才要求余量。
        const terrain = jadePeakHeight(probe.x, probe.z)
        if (probe.y > WATER_Y + 0.5 && terrain > WATER_Y - 0.2 && probe.y - terrain < 1.2)
          failures.push(`clearance t=${t} ${(probe.y - terrain).toFixed(2)}`)
        // 升空（离水 3 以上）之后不得飞进岛的范围——停在码头、贴水滑行时本来就靠岸。
        if (probe.y > WATER_Y + 3 && Math.hypot(probe.x, probe.z) < 90)
          failures.push(`over island t=${t}`)
        if (probe.y > WATER_Y + 15) orbitRadii.push(Math.hypot(probe.x, probe.z))
      })
      disposeFacilityModelParts(parts)
    }
    expect(failures.slice(0, 8)).toEqual([])
    expect(Math.min(...orbitRadii)).toBeGreaterThan(100)
    expect(Math.max(...orbitRadii)).toBeLessThan(172)
  })

  it('拖曳伞的伞始终在水面之上，放出时高过艇', () => {
    const [instance] = validPlacements('parasail-tow')
    const { parts } = build('parasail-tow', instance!)
    const sail = parts.animatedRoot!.getObjectByName('Tow Sail')!
    const boat = parts.animatedRoot!.getObjectByName('Tow Boat')!
    const sailAt = new THREE.Vector3()
    const boatAt = new THREE.Vector3()
    let highest = -Infinity
    sampleCycle(parts, () => {
      sail.getWorldPosition(sailAt)
      boat.getWorldPosition(boatAt)
      expect(sailAt.y).toBeGreaterThan(WATER_Y + 0.3)
      highest = Math.max(highest, sailAt.y - boatAt.y)
    })
    expect(highest).toBeGreaterThan(7)
    disposeFacilityModelParts(parts)
  })

  it.each([
    ['jet-ski', 45],
    ['parasail-tow', 60],
  ] as const)('%s 沿海岸远足：多数位置离码头最远超过 %s', (id, expected) => {
    const reaches: number[] = []
    for (const instance of validPlacements(id).filter((_, i) => i % 9 === 0)) {
      const { parts } = build(id, instance)
      const mover = movers(parts)[0]!
      const start = new THREE.Vector3()
      const probe = new THREE.Vector3()
      parts.group.updateMatrixWorld(true)
      mover.getWorldPosition(start)
      let farthest = 0
      sampleCycle(parts, () => {
        mover.getWorldPosition(probe)
        farthest = Math.max(farthest, probe.distanceTo(start))
      })
      reaches.push(farthest)
      disposeFacilityModelParts(parts)
    }
    reaches.sort((a, b) => a - b)
    expect(reaches[reaches.length >> 1]).toBeGreaterThan(expected)
  })

  it.each(['jet-ski', 'parasail-tow'] as const)('%s 越过礁环开到外海，且绕开潟湖里的浮标', (id) => {
    const markers = JADE_PEAK_THEME.world.waterMarkers!
    const farthest: number[] = []
    let closestMarker = Infinity
    for (const instance of validPlacements(id).filter((_, i) => i % 9 === 0)) {
      const { parts } = build(id, instance)
      const probe = new THREE.Vector3()
      let far = 0
      sampleCycle(parts, () => {
        for (const mover of movers(parts)) {
          mover.getWorldPosition(probe)
          far = Math.max(far, Math.hypot(probe.x, probe.z))
          for (const [x, z] of markers)
            closestMarker = Math.min(closestMarker, Math.hypot(probe.x - x, probe.z - z))
        }
      })
      farthest.push(far)
      disposeFacilityModelParts(parts)
    }
    farthest.sort((a, b) => a - b)
    // 礁环外缘约 148：多数位置要开出去。
    expect(farthest[farthest.length >> 1]).toBeGreaterThan(150)
    // 浮标半径约 1、艇半宽约 0.5：中心距 3.5 以上就是明显绕开。
    expect(closestMarker).toBeGreaterThan(3.5)
  })
})
