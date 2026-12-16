import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createFacilityInstance, type FacilityRotation } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { validateThemePack } from '../validateThemePack'
import { BLACK_SAND_COAST_THEME } from './blackSandCoastTheme'
import {
  BEACH_BREAK,
  BEACH_RUNUP,
  boreDistance,
  BORE_TRAVEL,
  breakDistance,
  buildSurfStrip,
  swashFront,
  swashReach,
  SURF_PERIOD,
  waveHeight,
} from './blackSandSurf'
import {
  GROUND_Y,
  TUNDRA_OUTCROPS,
  VOLCANO,
  beachWeight,
  blackSandBaseHeight,
  blackSandBuildableStats,
  blackSandHeight,
  blackSandSurfaceHeight,
  blackSandTerrainAt,
  coastEdgeAt,
  lavaAt,
  lobe,
  shoreAt,
} from './blackSandTerrain'
import { createBlackSandWorld } from './createBlackSandWorld'
import { SEA_STACKS, headlandColumns, seaStackCentre, seaStackGeometry } from './blackSandBasalt'
import { blackSandRockSpots } from './blackSandRocks'
import { blackSandPlantSpots } from './blackSandFlora'
import { lavaCliffColumns, rivuletPaths } from './blackSandLavaFx'
import { HEADLAND } from './blackSandHeadland'
import { blackSandTrailRoutes, cairnSpots } from './blackSandTrails'
import {
  BOMB_COUNT,
  BOMB_TRAIL,
  BURST_PERIOD,
  SPLASH_COUNT,
  burstPower,
  createCraterLava,
} from './blackSandCraterLava'
import { LAVA_TOWER_ID } from './blackSandFacilities'

const SOUTH = Math.PI / 2
const at = (angle: number, shapedR: number): [number, number] => {
  const r = shapedR * lobe(angle)
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}

describe('黑沙火山岸 · 地形（S1）', () => {
  it('主题包通过校验', () => {
    expect(() => validateThemePack(BLACK_SAND_COAST_THEME)).not.toThrow()
  })

  it('黑沙滩在南岸，石柱岬角那头（西南）收住；北岸是岩岸', () => {
    expect(beachWeight(SOUTH)).toBe(1)
    expect(beachWeight(SOUTH + 0.85)).toBe(0)
    expect(beachWeight(-SOUTH)).toBe(0)
  })

  it('沙滩缓：坡比 > 6:1，靠水线一端更平；岩岸短而陡', () => {
    const run = (shoreAt(SOUTH) - coastEdgeAt(SOUTH)) * lobe(SOUTH)
    expect(run / GROUND_Y).toBeGreaterThan(6)
    const slopeAt = (t: number) => {
      const edge = coastEdgeAt(SOUTH),
        shore = shoreAt(SOUTH)
      const r = edge + (shore - edge) * t
      return blackSandHeight(...at(SOUTH, r - 0.5)) - blackSandHeight(...at(SOUTH, r + 0.5))
    }
    expect(slopeAt(0.9)).toBeLessThan(slopeAt(0.5))
    const rockyRun = (shoreAt(-SOUTH) - coastEdgeAt(-SOUTH)) * lobe(-SOUTH)
    expect(rockyRun).toBeLessThan(10)
  })

  it('南岸外有一道沙坝：离岸 15 单位比 8 单位浅', () => {
    const shore = shoreAt(SOUTH)
    expect(blackSandHeight(...at(SOUTH, shore + 15))).toBeGreaterThan(
      blackSandHeight(...at(SOUTH, shore + 9)),
    )
    expect(blackSandHeight(...at(SOUTH, shore + 15))).toBeLessThan(-0.5)
  })

  it('盾形火山低宽、浅火山口且不可建', () => {
    const rim = blackSandHeight(VOLCANO.x + VOLCANO.rim, VOLCANO.z)
    const floor = blackSandHeight(VOLCANO.x, VOLCANO.z)
    expect(rim).toBeGreaterThan(GROUND_Y + 15)
    expect(rim).toBeLessThan(GROUND_Y + 22)
    expect(floor).toBeLessThan(rim - 3)
    expect(blackSandTerrainAt(VOLCANO.x, VOLCANO.z)).toBe('background')
  })

  it('可建：苔原占陆地六成以上；沙滩、火山都不可建', () => {
    const { ratio, buildable } = blackSandBuildableStats()
    expect(ratio).toBeGreaterThan(0.6)
    expect(buildable).toBeGreaterThan(2500)
    const edge = coastEdgeAt(SOUTH),
      shore = shoreAt(SOUTH)
    expect(blackSandTerrainAt(...at(SOUTH, (edge + shore) / 2))).toBe('background')
    expect(blackSandTerrainAt(...at(SOUTH, edge - 6))).toBe('buildable')
    const [ex, ez] = [-20, 48]
    expect(blackSandTerrainAt(ex, ez)).toBe('buildable')
  })
})

describe('黑沙火山岸 · 白浪（S1）', () => {
  it('冲刷：前 35% 冲上滩，然后退回水线', () => {
    expect(swashReach(0)).toBeCloseTo(0, 5)
    expect(swashReach(0.35)).toBeCloseTo(1, 5)
    expect(swashReach(0.99)).toBeLessThan(0.01)
    // 每道浪大小不一：普通浪在 0.8～1.12 倍冲程之间，且确实各不相同。
    const reaches = [0, 1, 2, 3, 5, 6].map(
      (wave) => -swashFront((wave + 0.35) * SURF_PERIOD, 1, wave),
    )
    for (const reach of reaches) {
      expect(reach).toBeGreaterThan(BEACH_RUNUP * 0.79)
      expect(reach).toBeLessThan(BEACH_RUNUP * 1.13)
    }
    expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(BEACH_RUNUP * 0.08)
    // 每 5 道浪里有一道大浪，冲得更远。
    const big = swashFront(4.35 * SURF_PERIOD, 1)
    expect(big).toBeLessThan(-BEACH_RUNUP * 1.4)
  })

  it('一道浪就是一件事：碎浪与冲刷同一个钟，大浪在更远处碎、冲得更远', () => {
    // 到岸的那一刻（剩余 0 个周期）正好在水线上，冲刷从这一刻开始。
    expect(boreDistance(0)).toBeCloseTo(0, 5)
    expect(boreDistance(BORE_TRAVEL)).toBeGreaterThan(BEACH_BREAK * 0.9)
    // 浅水减速：后半程走的路明显少于前半程。
    const half = boreDistance(BORE_TRAVEL / 2)
    expect(half).toBeLessThan(boreDistance(BORE_TRAVEL) - half)
    // 浪高唯一决定碎浪点与冲程。
    const big = waveHeight(4),
      small = Math.min(...[0, 1, 2, 3].map(waveHeight))
    expect(breakDistance(big)).toBeGreaterThan(breakDistance(small) * 1.5)
    expect(breakDistance(big)).toBeLessThan(BEACH_BREAK * 0.95)
    expect(-swashFront(4.35 * SURF_PERIOD, 1)).toBeCloseTo(BEACH_RUNUP * big, 5)
  })

  it('浪带一圈闭合，沙滩段横跨冲程到沙坝，且不爬上可建地面', () => {
    const { geometry, length } = buildSurfStrip(360, 20)
    expect(length).toBeGreaterThan(400)
    const surf = geometry.getAttribute('surf')
    const position = geometry.getAttribute('position')
    let minBeach = 0,
      maxBeach = 0
    for (let i = 0; i < surf.count; i++) {
      if (surf.getZ(i) > 0.99) {
        minBeach = Math.min(minBeach, surf.getY(i))
        maxBeach = Math.max(maxBeach, surf.getY(i))
      }
      expect(blackSandTerrainAt(position.getX(i), position.getZ(i))).not.toBe('buildable')
    }
    expect(minBeach).toBeLessThan(-BEACH_RUNUP)
    expect(maxBeach).toBeGreaterThan(30)
    geometry.dispose()
  })

  it('世界能建、能跑、能释放；浪材质能编译出着色器', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const surf = world.root.getObjectByName('黑沙白浪 · 碎浪线、冲刷蕾丝与湿光') as THREE.Mesh
    expect(surf).toBeDefined()
    const material = surf.material as THREE.MeshStandardMaterial
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>',
    }
    material.onBeforeCompile(shader as never, undefined as never)
    expect(shader.fragmentShader).toContain('surfFoamField')
    expect(shader.uniforms.surfTime).toBeDefined()
    world.update(12.5)
    world.dispose()
  })
})

describe('黑沙火山岸 · 石柱岬角与海蚀柱（S2）', () => {
  it('岬角：几百根 Voronoi 柱，柱头随地形错落；截面是 4～7 边的凸多边形', () => {
    const columns = headlandColumns()
    expect(columns.length).toBeGreaterThan(200)
    for (const column of columns) {
      expect(column.outline.length).toBeGreaterThanOrEqual(3)
      expect(column.outline.length).toBeLessThanOrEqual(9)
      // Natural cap variation and broken columns stay close to their supporting terrain.
      const surface = blackSandSurfaceHeight(...column.centre)
      expect(column.top).toBeLessThan(surface + 0.85)
      expect(column.top).toBeGreaterThan(surface - 2.1)
    }
    const sides = columns.map((c) => c.outline.length)
    expect(new Set(sides).size).toBeGreaterThanOrEqual(3)
    // 顶上那一圈高出可建地面约 10，外缘落进海里。
    const tops = columns.map((c) => c.top)
    expect(Math.max(...tops)).toBeGreaterThan(GROUND_Y + 8.5)
    expect(Math.min(...tops)).toBeLessThan(0.5)
  })

  it('岬角不可建；只抬高、不压低沙滩', () => {
    const angle = SOUTH + (HEADLAND.east + HEADLAND.west) / 2
    const [x, z] = at(angle, coastEdgeAt(angle) - 4)
    expect(blackSandTerrainAt(x, z)).toBe('background')
    for (let a = HEADLAND.east - 0.05; a < HEADLAND.east + 0.1; a += 0.01)
      for (let r = coastEdgeAt(SOUTH + a); r < shoreAt(SOUTH + a); r += 1) {
        const [px, pz] = at(SOUTH + a, r)
        expect(blackSandSurfaceHeight(px, pz)).toBeGreaterThanOrEqual(
          blackSandBaseHeight(px, pz) - 1e-9,
        )
      }
  })

  it('两根海蚀柱离岸立在深水里，一粗一尖', () => {
    for (const stack of SEA_STACKS) {
      const [cx, cz] = seaStackCentre(stack)
      expect(blackSandHeight(cx, cz)).toBeLessThan(-3)
      const geometry = seaStackGeometry(stack)
      geometry.computeBoundingBox()
      expect(geometry.boundingBox!.max.y).toBeCloseTo(stack.height)
      const positions = geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        expect(Number.isFinite(positions.getX(i) + positions.getY(i) + positions.getZ(i))).toBe(
          true,
        )
      }
      geometry.dispose()
    }
    const [broad, spire] = SEA_STACKS
    expect(broad.size).toBeGreaterThan(spire.size * 1.5)
    expect(spire.height).toBeGreaterThan(broad.height)
  })

  it('植被只长在不可建的绿地上', () => {
    const spots = blackSandPlantSpots()
    expect(spots.length).toBeGreaterThan(300)
    expect(spots.some((s) => s.kind === 'lupine')).toBe(true)
    for (const spot of spots) {
      const [x, , z] = spot.position
      expect(Math.abs(blackSandHeight(x, z) - GROUND_Y) < 0.01).toBe(false)
      for (const dx of [-1, 1])
        for (const dz of [-1, 1]) {
          expect(
            blackSandTerrainAt(x + dx * spot.scale * 0.95, z + dz * spot.scale * 0.95),
          ).not.toBe('buildable')
        }
    }
  })
})

describe('黑沙火山岸 · 熔岩入海（S3）', () => {
  it('熔岩三角洲在东侧、比苔原低、不可建，外缘落进海里', () => {
    const [vx, vz] = [110, 13]
    expect(lavaAt(vx, vz)).toBeGreaterThan(0.9)
    expect(blackSandHeight(vx, vz)).toBeLessThan(GROUND_Y - 0.1)
    expect(blackSandHeight(vx, vz)).toBeGreaterThan(1)
    expect(blackSandTerrainAt(vx, vz)).toBe('background')
  })

  it('三条细流（一条半路分叉）都从三角洲上流过、在崖边入海', () => {
    const paths = rivuletPaths()
    expect(paths).toHaveLength(4)
    for (const path of paths) {
      expect(path.points.length).toBeGreaterThan(30)
      expect(blackSandHeight(...path.mouth)).toBeLessThan(0)
      expect(lavaAt(...path.mouth)).toBeGreaterThan(0.5)
      for (const [x, , z] of path.points) expect(lavaAt(x, z)).toBeGreaterThan(0.5)
    }
    // 低崖有柱子，细流经过处留空。
    expect(lavaCliffColumns(paths).length).toBeGreaterThan(10)
  })

  it('一套实现：亮度跟着光照系统的日照走，白天暗、夜里亮', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const glowMesh = world.root.getObjectByName('海面橙光')!
    world.root.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    world.update(5)
    expect(glowMesh.visible).toBe(false)
    world.root.userData.worldAmbient = { dayFraction: 0.9, daylight: 0.05, fog: 0, rain: 0 }
    world.update(5)
    expect(glowMesh.visible).toBe(true)
    world.dispose()
  })

  it('泛光只在夜里开：白天强度为 0、阈值高过日照白面；入夜强度上来、阈值降到熔岩之下', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    expect(world.glow).toBeDefined()
    world.root.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    world.update(5)
    expect(world.glow!.strength).toBe(0)
    expect(world.glow!.threshold).toBeGreaterThanOrEqual(3.9)
    // 黄昏：日照仍强，阈值必须还在白色表面的线性亮度（~2.3）之上。
    world.root.userData.worldAmbient = { dayFraction: 0.75, daylight: 0.55, fog: 0, rain: 0 }
    world.update(5)
    expect(world.glow!.threshold).toBeGreaterThan(2.5)
    world.root.userData.worldAmbient = { dayFraction: 0.9, daylight: 0.05, fog: 0, rain: 0 }
    world.update(5)
    expect(world.glow!.strength).toBeGreaterThan(0.8)
    expect(world.glow!.threshold).toBeLessThan(1.1)
    world.dispose()
  })
})

describe('黑沙火山岸 · 火山口粒子（细亮点 + 火山弹拖尾）', () => {
  it('每颗火山弹的头和拖尾共用一组随机数、拖尾序号 0…BOMB_TRAIL-1', () => {
    const crater = createCraterLava()
    const mesh = crater.group.getObjectByName('熔岩飞溅、火山弹、火星与热光') as THREE.Mesh
    const geometry = mesh.geometry as THREE.InstancedBufferGeometry
    const seed = geometry.getAttribute('aSeed') as THREE.InstancedBufferAttribute
    const lag = geometry.getAttribute('aLag') as THREE.InstancedBufferAttribute
    for (let bomb = 0; bomb < BOMB_COUNT; bomb += 37) {
      const head = SPLASH_COUNT + bomb * BOMB_TRAIL
      expect(lag.getX(head)).toBe(0)
      for (let k = 1; k < BOMB_TRAIL; k++) {
        expect(lag.getX(head + k)).toBe(k)
        for (let c = 0; c < 4; c++)
          expect(seed.array[(head + k) * 4 + c]).toBe(seed.array[head * 4 + c])
      }
    }
    // 相邻两颗火山弹不同。
    const a = SPLASH_COUNT,
      b = SPLASH_COUNT + BOMB_TRAIL
    expect(seed.array[a * 4]).not.toBe(seed.array[b * 4])
    crater.dispose()
  })
})

describe('黑沙火山岸 · 海岸建筑', () => {
  it('教堂步道和观景台占地均在不可建陆地，远离熔岩', () => {
    // 相对地标位置的占地（教堂、步道、长椅、花丛；观景台与围栏）。地标挪了，占地跟着挪。
    const at = (id: string) =>
      BLACK_SAND_COAST_THEME.world.landmarks.find((landmark) => landmark.id === id)!.position
    const [chx, , chz] = at('black-sand-chapel')
    const [lox, , loz] = at('black-sand-lookout')
    for (const [cx, cz, width, depth] of [
      [chx, chz, 3.25, 4.5],
      [chx, chz + 5.8, 11.25, 1.5],
      [chx + 7, chz + 4, 1.2, 0.5],
      [chx - 4.5, chz + 0.8, 1.3, 1.3],
      [chx + 4.5, chz + 1.2, 1.3, 1.3],
      [chx + 4.8, chz + 3.2, 1.3, 1.3],
      [lox, loz, 2, 3],
      [lox - 2.4, loz, 1, 0.85],
    ]) {
      for (let x = cx! - width!; x <= cx! + width!; x += 1) {
        for (let z = cz! - depth!; z <= cz! + depth!; z += 1) {
          expect(blackSandTerrainAt(x, z)).toBe('background')
          expect(blackSandHeight(x, z)).toBeGreaterThan(0)
          expect(lavaAt(x, z)).toBeLessThan(0.1)
        }
      }
    }
  })
})

describe('黑沙火山岸 · 草稿地标重建', () => {
  it('建筑变换序列化后重建仍采用同一位置、旋转与缩放', () => {
    // Draft themes are not covered by themeRegistry's formal-theme alignment suite.
    const definition = JSON.parse(JSON.stringify(BLACK_SAND_COAST_THEME.world))
    for (const placement of definition.landmarks) {
      if (placement.id === 'black-sand-chapel' || placement.id === 'black-sand-lookout') {
        placement.position[0] -= 1
        placement.rotationY = 0.3
        placement.scale = 0.9
      }
    }
    const world = createBlackSandWorld(definition)
    world.update(3)
    world.root.updateMatrixWorld(true)
    for (const placement of definition.landmarks) {
      const matches: THREE.Object3D[] = []
      world.root.traverse((object) => {
        if (object.userData.sceneElementId === placement.id) matches.push(object)
      })
      expect(matches).toHaveLength(1)
      expect(matches[0]!.getWorldPosition(new THREE.Vector3()).toArray()).toEqual(
        placement.position,
      )
      expect(matches[0]!.rotation.y).toBeCloseTo(placement.rotationY ?? 0)
      expect(matches[0]!.scale.x).toBeCloseTo(placement.scale ?? 1)
    }
    world.dispose()
  })
})

describe('黑沙火山岸 · 水深与资源', () => {
  it('火山材质数据与地形顶点对齐，遮罩不会覆盖平地或水下', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const terrain = world.root.getObjectByName(
      '黑沙火山岸 · 苔原、火山、黑沙滩与海床',
    ) as THREE.Mesh
    const position = terrain.geometry.getAttribute('position')
    const volcanic = terrain.geometry.getAttribute('volcanic')
    expect(volcanic.count).toBe(position.count)
    expect(Array.from(volcanic.array).every(Number.isFinite)).toBe(true)
    let covered = 0
    for (let i = 0; i < position.count; i++) {
      const weight = volcanic.getW(i)
      // w > 0 是露岩一侧（有符号的苔线距离）。火山北坡一直落进海里，所以露岩可以低于
      // 可建地面，但必须在水面以上，且不覆盖可建平地。
      if (weight > 0) {
        covered++
        const y = position.getY(i)
        expect(y).toBeGreaterThan(0)
        expect(Math.abs(y - GROUND_Y)).toBeGreaterThan(1e-4)
        expect(weight).toBeLessThanOrEqual(1)
      }
    }
    expect(covered).toBeGreaterThan(100)
    world.dispose()
  })

  it('水深采样区分陆地和外海，并随世界一起释放且只释放一次', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const sea = world.root.getObjectByName('半透明海面') as THREE.Mesh
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '',
      fragmentShader: '',
    }
    ;(sea.material as THREE.MeshStandardMaterial).onBeforeCompile(
      shader as never,
      undefined as never,
    )
    const texture = shader.uniforms.seaDepth!.value as THREE.DataTexture
    const data = texture.image.data as Uint8Array
    const width = texture.image.width
    expect(data[(128 * width + 128) * 4]).toBe(0)
    expect(data[0]).toBeGreaterThan(180)
    let disposed = 0
    texture.addEventListener('dispose', () => disposed++)
    world.dispose()
    world.dispose()
    expect(disposed).toBe(1)
  })
})

describe('黑沙火山岸 · 苔原岩组', () => {
  it('新增高岸岩组不覆盖可建格，且使用地形高度接地', () => {
    const spots = blackSandRockSpots().filter((spot) => (spot.heightScale ?? 1) > 1)
    expect(spots.length).toBeGreaterThan(10)
    for (const spot of spots) {
      const [x, y, z] = spot.position
      expect(y).toBeCloseTo(blackSandHeight(x, z) - spot.size * 0.3, 6)
      for (let dx = -spot.size * 1.3; dx <= spot.size * 1.3; dx += 1)
        for (let dz = -spot.size * 1.3; dz <= spot.size * 1.3; dz += 1)
          expect(blackSandTerrainAt(x + dx, z + dz)).not.toBe('buildable')
    }
  })

  it('少量内陆岩组占地全部受保护，剩余可建面积仍不少于六成', () => {
    // 每簇五块（内陆风化石，颜色更浅），都在簇心 3.6 以内。
    const spots = blackSandRockSpots().filter((s) => s.pale)
    expect(spots).toHaveLength(TUNDRA_OUTCROPS.length * 5)
    for (const spot of spots)
      expect(
        TUNDRA_OUTCROPS.some(
          ([x, z]) => Math.hypot(spot.position[0] - x, spot.position[2] - z) < 3.6,
        ),
      ).toBe(true)
    for (const spot of spots) {
      for (const dx of [-1, 0, 1])
        for (const dz of [-1, 0, 1]) {
          expect(
            blackSandTerrainAt(
              spot.position[0] + dx * spot.size * 1.3,
              spot.position[2] + dz * spot.size * 1.3,
            ),
          ).toBe('background')
        }
    }
    expect(blackSandBuildableStats().ratio).toBeGreaterThanOrEqual(0.6)
  })
})

describe('黑沙火山岸 · 火山口熔岩湖', () => {
  it('大喷发每 10 秒一阵，强度高低错落：有低的、有中等的、偶尔很高', () => {
    expect(BURST_PERIOD).toBe(10)
    const powers = Array.from({ length: 60 }, (_, i) => burstPower(i))
    expect(powers.filter((p) => p < 0.5).length).toBeGreaterThan(4)
    expect(powers.filter((p) => p > 1.2).length).toBeGreaterThan(3)
    expect(powers.filter((p) => p >= 0.5 && p <= 1.2).length).toBeGreaterThan(25)
    // 相邻两阵不总是一样高。
    expect(new Set(powers.slice(0, 10).map((p) => p.toFixed(2))).size).toBeGreaterThan(7)
  })
})

describe('黑沙火山岸 · 渲染预算', () => {
  // 2026-10-03 实测（M5 Pro / ANGLE Metal / 1536×1024，scripts/bench-black-sand.mjs）：
  // 着色器分支优化后每帧 2.4～3.2 ms，与翡翠孤峰同档；静态成本 34 绘制 / 41 万面 / 15 材质。
  // 这里守静态上界，防止某次改动把绘制次数或面数翻倍；帧耗时看基准脚本。
  it('绘制次数、面数、材质数不超预算', () => {
    const world = createBlackSandWorld(BLACK_SAND_COAST_THEME.world)
    const cost = summarizeSceneCost(world.root)
    // 40 → 48（2026-10-06）：农舍（每种几何一批）和步道各加几次；帧耗时瓶颈在像素着色，
    // 不在绘制次数（设计文档 §15）。
    // 48 → 50（2026-10-13）：火山口熔岩湖（湖面一次 + 飞溅/火星/热光合并成一个粒子网格一次）。
    expect(cost.drawCalls).toBeLessThanOrEqual(50)
    expect(cost.triangles).toBeLessThanOrEqual(450_000)
    // 18 → 19（2026-10-09）：熔岩入海口的炽热光斑是一个独立的加法混合材质。
    // 19 → 21（2026-10-13）：熔岩湖面与熔岩粒子各一个专用着色器。
    expect(cost.materials).toBeLessThanOrEqual(21)
    world.dispose()
  })

  it('任务要的水上设施在岛上有合法位置：码头能跨过沙滩伸进开阔水面', () => {
    const grid = new MapGrid(BLACK_SAND_COAST_THEME.world.mapGrid)
    const occupancy = new MapOccupancy(grid)
    for (const id of ['jet-ski', 'parasail-tow', 'seaplane']) {
      const definition = BLACK_SAND_COAST_THEME.facilities.definitions[id]!
      let valid = 0
      for (let y = 0; y < grid.height; y += 2)
        for (let x = 0; x < grid.width; x += 2)
          for (const rotation of [0, 90] as FacilityRotation[]) {
            const instance = createFacilityInstance('t', definition, { x, y }, rotation)
            if (occupancy.checkFacilityPlacement(instance, definition).valid) valid++
          }
      expect(valid, id).toBeGreaterThan(5)
    }
  })

  it('步道不踩进熔岩、不下海；石堆只立在不可建地上', () => {
    const world = BLACK_SAND_COAST_THEME.world
    for (const route of blackSandTrailRoutes(world))
      for (let i = 1; i < route.length; i++) {
        const [ax, az] = route[i - 1]!,
          [bx, bz] = route[i]!
        for (let t = 0; t <= 1; t += 0.1) {
          const x = ax + (bx - ax) * t,
            z = az + (bz - az) * t
          expect(lavaAt(x, z), `${x},${z}`).toBeLessThan(0.02)
          expect(blackSandHeight(x, z), `${x},${z}`).toBeGreaterThan(0.3)
        }
      }
    // 步道到山脚就收住，不爬上火山（路画在陡坡上读成贴在山体上的折线）。
    for (const route of blackSandTrailRoutes(world))
      for (const [x, z] of route) expect(blackSandHeight(x, z), `${x},${z}`).toBeLessThan(GROUND_Y + 3)
    // 石堆路标原来大都立在上山那段路边；路收到山脚后只剩苔原外缘几座。
    const cairns = cairnSpots(world)
    expect(cairns.length).toBeGreaterThanOrEqual(2)
    for (const [x, z] of cairns) expect(blackSandTerrainAt(x, z)).toBe('background')
  })

  it('草皮农舍坐在火山南麓的不可建坡上，不占苔原', () => {
    const farm = BLACK_SAND_COAST_THEME.world.landmarks!.find(
      ({ id }) => id === 'black-sand-farmstead',
    )!
    const [fx, , fz] = farm.position
    for (let x = fx - 7.5; x <= fx + 5.5; x += 1)
      for (let z = fz - 3.6; z <= fz + 3.6; z += 1)
        expect(blackSandTerrainAt(x, z), `${x},${z}`).toBe('background')
  })

  it('入园门两侧六格是保护格；熔岩观景塔预置在东岸、不可移动不可拆', () => {
    const grid = new MapGrid(BLACK_SAND_COAST_THEME.world.mapGrid)
    const { entrance } = BLACK_SAND_COAST_THEME.world
    for (const dx of [-3, -2, -1, 1, 2, 3])
      expect(grid.getTerrain({ x: entrance.x + dx, y: entrance.y })).toBe('protected')
    const tower = BLACK_SAND_COAST_THEME.initialState.facilities.find(
      ({ id }) => id === LAVA_TOWER_ID,
    )!
    expect(tower).toMatchObject({ movable: false, demolishable: false })
    expect(grid.gridToWorld(tower.gridPosition).x).toBeGreaterThan(70)
  })

  it('设施文案没有遗留环礁、潟湖、孤峰', () => {
    const { presentations } = BLACK_SAND_COAST_THEME.facilities
    for (const [id, presentation] of Object.entries(presentations))
      expect(`${presentation.name}${presentation.description}`, id).not.toMatch(
        /潟湖|环礁|礁湖|孤峰|椰|珊瑚|悉尼|港湾|考拉/,
      )
  })
})
