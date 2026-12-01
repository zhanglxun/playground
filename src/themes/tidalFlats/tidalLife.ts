import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { createRandom } from './tidalCreeks'
import { exposedFor, type TideState } from './tidalTide'
import {
  ISLET,
  baseHeight,
  creekCarve,
  dikeZ,
  flatLength,
  flatU,
  marshEnd,
  tidalHeight,
  zoneWeights,
} from './tidalTerrain'

/**
 * 潮汐滩涂的生物（T4）：沿水线觅食的白鹭与鹬群、退潮后满地挥钳的招潮蟹。
 *
 * 它们都不是"摆在那里"的装饰，而是**跟着潮水走**：鸟永远站在水线上（涨潮时一路往岸边
 * 退，落潮时跟着水往外走），蟹只在泥露出水面一阵之后才从洞里出来。玩家盯着它们看，
 * 就看得出潮水在动——这也是"引导不靠读字"。
 *
 * 数量少（几十只鸟、几百只蟹），每帧在 CPU 上改实例矩阵就够，不需要纯着色器粒子。
 */

function coloured(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const c = new THREE.Color(hex)
  const colours = new Float32Array(g.getAttribute('position').count * 3)
  for (let i = 0; i < colours.length; i += 3) c.toArray(colours, i)
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  g.deleteAttribute('uv')
  return g
}

function part(
  geometry: THREE.BufferGeometry,
  hex: number,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry {
  return coloured(geometry, hex).applyMatrix4(matrix)
}

const at = (x: number, y: number, z: number, rx = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z)

/** 白鹭：脚底在原点、朝 +z。约 1.0 高（儿童向比例，比真实的略大，远景才看得见）。 */
function egretGeometry(): THREE.BufferGeometry {
  const white = 0xf4f1ea,
    leg = 0x2c2a28,
    beak = 0xe0b43a
  const body = new THREE.OctahedronGeometry(1, 0)
  body.scale(0.17, 0.16, 0.36)
  return mergeGeometries([
    part(body, white, at(0, 0.62, 0, -0.25)),
    part(new THREE.BoxGeometry(0.06, 0.38, 0.06), white, at(0, 0.86, 0.26, 0.45)),
    part(new THREE.OctahedronGeometry(0.07, 0), white, at(0, 1.03, 0.36)),
    part(new THREE.ConeGeometry(0.025, 0.2, 4), beak, at(0, 1.02, 0.5, Math.PI / 2)),
    part(new THREE.BoxGeometry(0.025, 0.5, 0.025), leg, at(-0.05, 0.25, 0)),
    part(new THREE.BoxGeometry(0.025, 0.5, 0.025), leg, at(0.05, 0.25, 0.02)),
  ])!
}

/** 鹬：小、圆、背褐腹白，短腿。 */
function sandpiperGeometry(): THREE.BufferGeometry {
  const back = new THREE.OctahedronGeometry(1, 0)
  back.scale(0.1, 0.07, 0.17)
  const belly = new THREE.OctahedronGeometry(1, 0)
  belly.scale(0.09, 0.06, 0.15)
  return mergeGeometries([
    part(back, 0x8a7d6c, at(0, 0.26, 0, -0.1)),
    part(belly, 0xe8e2d4, at(0, 0.22, 0.01)),
    part(new THREE.OctahedronGeometry(0.055, 0), 0x8a7d6c, at(0, 0.32, 0.15)),
    part(new THREE.ConeGeometry(0.015, 0.12, 4), 0x2c2a28, at(0, 0.3, 0.24, Math.PI / 2 + 0.3)),
    part(new THREE.BoxGeometry(0.018, 0.2, 0.018), 0x3a3530, at(-0.03, 0.1, 0)),
    part(new THREE.BoxGeometry(0.018, 0.2, 0.018), 0x3a3530, at(0.03, 0.1, 0)),
  ])!
}

interface Bird {
  /** 沿岸位置（世界 x）。 */
  x: number
  /** 这条横断面上，从盐沼外缘起每 0.5 一个采样的地面高度（不含潮沟）。 */
  profile: Float32Array
  startZ: number
  /** 相对水线的站位：正值站在水里（白鹭），负值站在湿泥上（鹬）。 */
  offset: number
  phase: number
  kind: 'egret' | 'sandpiper'
}

const PROFILE_STEP = 0.5

/** 横断面上的水线（世界 z）：从岸边往海走，第一个低于潮位的点。没有就返回横断面末端。 */
export function waterlineZ(profile: Float32Array, startZ: number, level: number): number {
  for (let i = 1; i < profile.length; i++) {
    if (profile[i]! >= level) continue
    const a = profile[i - 1]!,
      b = profile[i]!
    const t = a === b ? 0 : (a - level) / (a - b)
    return startZ + (i - 1 + t) * PROFILE_STEP
  }
  return startZ + (profile.length - 1) * PROFILE_STEP
}

function birdProfile(x: number): { profile: Float32Array; startZ: number } {
  const startZ = dikeZ(x) + marshEnd(x)
  const n = Math.ceil((flatLength(x) * 1.05) / PROFILE_STEP)
  const profile = new Float32Array(n)
  // 不含潮沟：水线沿着泥滩的大坡走，鸟不会一下子跳进潮沟里。
  for (let i = 0; i < n; i++) profile[i] = baseHeight(x, startZ + i * PROFILE_STEP)
  return { profile, startZ }
}

export function createBirds(): Bird[] {
  const random = createRandom(303)
  const birds: Bird[] = []
  // 白鹭单独散开，一只一段岸；鹬成群，一群十来只挤在一起。
  for (let k = 0; k < 14; k++) {
    const x = -160 + k * 23 + (random() - 0.5) * 12
    if (Math.abs(x - ISLET.x) < ISLET.shelf + 4) continue
    birds.push({
      x,
      ...birdProfile(x),
      offset: 0.6 + random() * 1.4,
      phase: random() * 10,
      kind: 'egret',
    })
  }
  for (const flockX of [-138, -74, -8, 46, 132]) {
    const size = 9 + Math.floor(random() * 6)
    for (let k = 0; k < size; k++) {
      const x = flockX + (random() - 0.5) * 9
      birds.push({
        x,
        ...birdProfile(x),
        offset: -0.4 - random() * 2.2,
        phase: random() * 10,
        kind: 'sandpiper',
      })
    }
  }
  return birds
}

/** 招潮蟹：上段泥滩与潮沟两岸。 */
export function crabPositions(): { x: number; z: number; red: boolean }[] {
  const random = createRandom(616)
  const result: { x: number; z: number; red: boolean }[] = []
  for (let tries = 0; tries < 30000 && result.length < 460; tries++) {
    const x = -170 + random() * 340
    const z = dikeZ(x) + marshEnd(x) + random() * 50
    const u = flatU(x, z)
    if (u < 0 || u > 0.4) continue
    if (zoneWeights(x, z).mud < 0.8 || creekCarve(x, z) > 0.04) continue
    // 成片：蟹群聚在一片片泥上，不是均匀撒开。
    if (Math.sin(x * 0.11 + Math.cos(z * 0.13) * 2) < 0.1 + random() * 0.5) continue
    result.push({ x, z, red: random() < 0.6 })
  }
  return result
}

export interface TidalLife {
  group: THREE.Group
  update(state: TideState, time: number): void
  dispose(): void
  /** 测试用：每只鸟当前的世界位置与种类。 */
  birdPositions(): { x: number; y: number; z: number; kind: Bird['kind']; visible: boolean }[]
}

export function createTidalLife(): TidalLife {
  const group = new THREE.Group()
  group.name = '滩涂生物'
  const birds = createBirds()
  const material = new THREE.MeshStandardMaterial({
    name: '滩涂生物',
    vertexColors: true,
    roughness: 0.8,
    flatShading: true,
  })
  const egretGeo = egretGeometry()
  const piperGeo = sandpiperGeometry()
  const egrets = new THREE.InstancedMesh(
    egretGeo,
    material,
    birds.filter((b) => b.kind === 'egret').length,
  )
  const pipers = new THREE.InstancedMesh(
    piperGeo,
    material,
    birds.filter((b) => b.kind === 'sandpiper').length,
  )
  egrets.name = '白鹭'
  pipers.name = '鹬群'

  const crabs = crabPositions()
  const crabBodyGeo = coloured(new THREE.BoxGeometry(0.3, 0.09, 0.22), 0xffffff)
  crabBodyGeo.translate(0, 0.05, 0)
  const clawGeo = coloured(new THREE.BoxGeometry(0.2, 0.07, 0.07), 0xefe1b8)
  clawGeo.translate(0.1, 0, 0)
  const crabMaterial = new THREE.MeshStandardMaterial({
    name: '招潮蟹',
    vertexColors: true,
    roughness: 0.6,
  })
  const crabBodies = new THREE.InstancedMesh(crabBodyGeo, crabMaterial, crabs.length)
  const crabClaws = new THREE.InstancedMesh(clawGeo, crabMaterial, crabs.length)
  crabBodies.name = '招潮蟹'
  crabClaws.name = '招潮蟹的大钳'
  const random = createRandom(909)
  const colour = new THREE.Color()
  const crabBase = crabs.map((crab, i) => {
    crabBodies.setColorAt(
      i,
      colour.setHex(crab.red ? 0xc8553a : 0x5a4636).multiplyScalar(0.85 + random() * 0.3),
    )
    crabClaws.setColorAt(i, colour.setHex(0xffffff))
    return {
      ...crab,
      y: tidalHeight(crab.x, crab.z),
      yaw: random() * Math.PI * 2,
      phase: random() * 20,
    }
  })
  for (const mesh of [egrets, pipers, crabBodies, crabClaws]) {
    mesh.castShadow = mesh === egrets
    mesh.frustumCulled = false
    group.add(mesh)
  }

  const m = new THREE.Matrix4(),
    claw = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3(),
    rot = new THREE.Matrix4(),
    placed = new THREE.Matrix4()
  const UP = new THREE.Vector3(0, 1, 0)
  const current: { x: number; y: number; z: number; kind: Bird['kind']; visible: boolean }[] = []

  return {
    group,
    update(state, time) {
      current.length = 0
      let egret = 0,
        piper = 0
      for (const bird of birds) {
        const line = waterlineZ(bird.profile, bird.startZ, state.level)
        // 沿岸慢慢踱步：一个很慢的来回，鹬群比白鹭快。
        const speed = bird.kind === 'egret' ? 0.08 : 0.22
        const x = bird.x + Math.sin(time * speed + bird.phase) * (bird.kind === 'egret' ? 1.5 : 0.8)
        const z = line + bird.offset + Math.sin(time * speed * 1.3 + bird.phase * 2) * 0.3
        const y = tidalHeight(x, z)
        // 站进潮沟或者水太深就不画（鸟不会浮在水上）。
        const visible =
          creekCarve(x, z) < 0.12 && state.level - y < (bird.kind === 'egret' ? 0.35 : 0.05)
        // 啄食：每隔几秒低头一下。
        const peck =
          Math.max(0, Math.sin(time * (bird.kind === 'egret' ? 0.9 : 2.4) + bird.phase)) ** 6
        const facing =
          Math.sin(time * 0.05 + bird.phase) * 1.2 + (bird.kind === 'egret' ? Math.PI : 0)
        e.set(peck * 0.7, facing, 0, 'YXZ')
        q.setFromEuler(e)
        p.set(x, y - 0.03, z)
        s.setScalar(visible ? 1 : 0)
        m.compose(p, q, s)
        if (bird.kind === 'egret') egrets.setMatrixAt(egret++, m)
        else pipers.setMatrixAt(piper++, m)
        current.push({ x, y, z, kind: bird.kind, visible })
      }
      egrets.instanceMatrix.needsUpdate = true
      pipers.instanceMatrix.needsUpdate = true

      crabBase.forEach((crab, i) => {
        // 泥露出水面一阵（约半小时）之后蟹才出洞；涨潮前缩回去。
        const out = THREE.MathUtils.smoothstep(exposedFor(crab.y, state.theta), 0.15, 0.35)
        const dry = THREE.MathUtils.smoothstep(crab.y - state.level, 0.02, 0.1)
        const scale = out * dry
        // 横着走两步、停一停。
        const walk = Math.sin(time * 0.35 + crab.phase) * 0.25
        q.setFromAxisAngle(UP, crab.yaw)
        p.set(crab.x + Math.cos(crab.yaw) * walk, crab.y, crab.z - Math.sin(crab.yaw) * walk)
        s.setScalar(scale * 1.15)
        m.compose(p, q, s)
        crabBodies.setMatrixAt(i, m)
        // 大钳：间歇地举起来挥。
        const wave = Math.max(0, Math.sin(time * 1.1 + crab.phase)) ** 3
        claw.makeTranslation(0.13, 0.1, 0.06).multiply(rot.makeRotationZ(0.2 + wave * 1.1))
        crabClaws.setMatrixAt(i, placed.copy(m).multiply(claw))
      })
      crabBodies.instanceMatrix.needsUpdate = true
      crabClaws.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const g of [egretGeo, piperGeo, crabBodyGeo, clawGeo]) g.dispose()
      material.dispose()
      crabMaterial.dispose()
    },
    birdPositions: () => current.map((b) => ({ ...b })),
  }
}
