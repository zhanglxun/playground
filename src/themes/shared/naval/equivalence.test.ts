import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import baseline from './coralBaseline.json'
import * as oldGeometry from './__fixtures__/freighterGeometry'
import {
  launchGlows as oldLaunchGlows,
  rocketMatrix as oldRocketMatrix,
} from './__fixtures__/launchEffects'
import {
  foamKit,
  sternWakeKit,
  bowWaveKit,
  foamPatchKit,
  parachuteKit,
  capsuleKit,
  capsuleChuteKit,
} from '../../coralArchipelago/blindBox/freighterGeometry'
import { ARCHIPELAGO_LAYOUT } from '../../coralArchipelago/archipelagoGeometry'
import { groundSites } from '../../coralArchipelago/fishing/fishingGrounds'
import { freighterRoute } from '../../coralArchipelago/blindBox/freighterRoute'
import { seededRandom } from '../../coralArchipelago/fishing/fishingSpots'
import { LaunchPad } from '../../coralArchipelago/launchPad/launchSequence'
import { launchGlows, rocketMatrix } from '../../coralArchipelago/launchPad/launchEffects'
import { airdropFall, capsuleFall } from './descent'
import { baselineAirdropFall, baselineCapsuleFall } from './descentBaseline'
import { deriveConstrainedLoopRoute } from './loopRoute'

describe('珊瑚群岛抽取前后数组完全相等', () => {
  it('七种几何及变体的 position / normal / color 前后数组完全相等', () => {
    const kits = {
      foam: foamKit(),
      stern0: sternWakeKit(0),
      stern1: sternWakeKit(1),
      bow: bowWaveKit(),
      patch0: foamPatchKit(0),
      patch3: foamPatchKit(3),
      parachute: parachuteKit(),
      capsule: capsuleKit(),
      chute: capsuleChuteKit(),
    }
    const originals = {
      foam: oldGeometry.foamKit(),
      stern0: oldGeometry.sternWakeKit(0),
      stern1: oldGeometry.sternWakeKit(1),
      bow: oldGeometry.bowWaveKit(),
      patch0: oldGeometry.foamPatchKit(0),
      patch3: oldGeometry.foamPatchKit(3),
      parachute: oldGeometry.parachuteKit(),
      capsule: oldGeometry.capsuleKit(),
      chute: oldGeometry.capsuleChuteKit(),
    }
    for (const [id, kit] of Object.entries(kits)) {
      const g = kit.build()
      g.computeVertexNormals()
      const old = originals[id as keyof typeof originals].build()
      old.computeVertexNormals()
      for (const name of ['position', 'normal', 'color'] as const)
        expect(g.getAttribute(name).array, `${id}/${name}`).toEqual(old.getAttribute(name).array)
      g.dispose()
      old.dispose()
    }
  })
  it('发射粒子位置、颜色、大小与火箭矩阵逐帧前后数组完全相等', () => {
    const pad = new LaunchPad({ x: 10, z: -20 }, seededRandom(4))
    ;(pad as unknown as { wait: number }).wait = 0.05
    const frames: unknown[] = [],
      originalFrames: unknown[] = []
    for (let i = 0; i < 700; i++) {
      pad.update(0.1, { unlocked: true, water: () => true })
      if (i % 37 === 0) {
        const glows: { x: number; y: number; z: number; color: string; size: number }[] = []
        launchGlows(pad, i / 10, glows)
        frames.push({ phase: pad.phase, matrix: rocketMatrix(pad, i / 10).toArray(), glows })
        const oldGlows: typeof glows = []
        oldLaunchGlows(pad, i / 10, oldGlows)
        originalFrames.push({
          phase: pad.phase,
          matrix: oldRocketMatrix(pad, i / 10).toArray(),
          glows: oldGlows,
        })
      }
    }
    expect(frames).toEqual(originalFrames)
  })
  it('货轮环线航点、半径、长度和采样坐标前后数组完全相等', () => {
    const route = freighterRoute(ARCHIPELAGO_LAYOUT, groundSites(ARCHIPELAGO_LAYOUT))
    expect(route.waypoints).toEqual(baseline.route.waypoints)
    expect(route.radii.map((v) => v ?? null)).toEqual(baseline.route.radii)
    expect(route.length).toBe(baseline.route.length)
    expect(Array.from({ length: 20 }, (_, i) => route.poseAt((route.length * i) / 20))).toEqual(
      baseline.route.samples,
    )
  })
  it('空投与回收舱下降曲线及开伞矩阵逐帧前后数组完全相等', () => {
    for (let i = 0; i <= 120; i++) {
      const box = {
        id: 7,
        x: 20,
        z: -10,
        age: i / 10,
        descent: { from: { x: -3, y: 40, z: 9 }, seconds: 10 },
      }
      expect(airdropFall(box)).toEqual(baselineAirdropFall(box))
      const a = capsuleFall(box),
        b = baselineCapsuleFall(box)
      expect(a.capsule.toArray()).toEqual(b.capsule.toArray())
      expect(a.chute.toArray()).toEqual(b.chute.toArray())
    }
  })
})

describe('通用海军共用件', () => {
  it('船首浪随 3–36 长、船宽和速度缩放，静止收起', () => {
    const size = (length: number, width: number, speed = 1) => {
      const g = bowWaveKit({ length, width, speed }).build()
      g.computeBoundingBox()
      const box = g.boundingBox!.getSize(new THREE.Vector3())
      g.dispose()
      return box
    }
    const small = size(3, 1),
      large = size(36, 8),
      stopped = size(3, 1, 0)
    expect(large.z).toBeCloseTo(small.z * 12)
    expect(large.x).toBeCloseTo(small.x * 8)
    expect(stopped.length()).toBe(0)
  })
  it('小尺寸火箭粒子数量可限流且所有点不拉长', () => {
    const pad = new LaunchPad({ x: 10, z: -20 }, seededRandom(4))
    ;(pad as unknown as { wait: number }).wait = 0.05
    while (pad.phase !== 'ignition') pad.update(0.1, { unlocked: true, water: () => true })
    for (let i = 0; i < 20; i++) pad.update(0.1, { unlocked: true, water: () => true })
    const glows: {
      x: number
      y: number
      z: number
      color: string
      size: number
      stretch?: number
    }[] = []
    launchGlows(pad, 12.3, glows, { scale: 0.15, maxParticles: 32 })
    expect(glows.length).toBe(32)
    for (const g of glows) {
      expect(g.stretch ?? 1).toBe(1)
      expect(g.size).toBeLessThan(0.05)
    }
  })
  it('用多边形陆地和最小离岸距离回调推导闭合航线', () => {
    const polygon: [number, number][] = [
      [-10, -10],
      [10, -10],
      [10, 10],
      [-10, 10],
    ]
    const fits = ({ x, z }: { x: number; z: number }) => {
      const inside = x >= -10 && x <= 10 && z >= -10 && z <= 10
      const clearance = Math.hypot(Math.max(Math.abs(x) - 10, 0), Math.max(Math.abs(z) - 10, 0))
      return !inside && clearance >= 5 && polygon.length === 4
    }
    const route = deriveConstrainedLoopRoute({
      center: { x: 0, z: 0 },
      directions: 36,
      radii: [20, 24, 28, 32],
      preferredRadius: 28,
      fits,
    })
    for (let d = 0; d < route.length; d += 2) expect(fits(route.poseAt(d))).toBe(true)
  })
})
