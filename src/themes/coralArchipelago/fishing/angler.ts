import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LowPolyModelContext, Vec3 } from '../../shared/lowPolyModelContext'
import type { FishLook } from '../../shared/boatFishing'
import { createCatchFish } from './fishModels'

/**
 * 船上的钓鱼人（对标参考视频 探索9）：宽檐草帽系深棕帽带、棕发、白衬衫、蓝背带裤、
 * 棕靴，坐在小艇后排长凳上，双手握竿。
 *
 * 低面做法与珊瑚秘湾一致（方块、八边柱、低细分球），配色取珊瑚秘湾的木色、深棕与
 * 白墙米色。整个人拆成四个刚体——腿、上身、双臂、钓竿——每个刚体的零件合成一张带
 * 顶点色的网格，四次绘制。动作全部是 `ANGLER_POSES` 里的数据（规划 §9 第 7 条：
 * 人物动作用数据描述），每帧只做「朝目标姿势平滑靠拢 + 叠加抖动/摇轮」。
 */

/** 一个姿势：几个关节角（弧度）和两个开关。 */
export interface AnglerPose {
  /** 上身前倾（+）/ 后仰（-）。 */
  lean: number
  /** 上身左右扭（+ 向左舷）。 */
  twist: number
  /** 双臂抬放：0 = 双手在胸前，+ 往下放，- 往上举。 */
  arms: number
  /** 钓竿：0 = 竖直，+ 往前倒向水面，- 往后扛过肩。 */
  rod: number
  /** 摇轮幅度（收线）。 */
  crank: number
  /** 竿梢抖动幅度（鱼在咬、在挣扎）。 */
  shake: number
  rodVisible: boolean
  holdingFish: boolean
}

const pose = (values: Partial<AnglerPose>): AnglerPose => ({
  lean: 0.05,
  twist: 0,
  arms: 0.1,
  rod: 0.9,
  crank: 0,
  shake: 0,
  rodVisible: true,
  holdingFish: false,
  ...values,
})

export const ANGLER_POSES = {
  /** 开船：钓竿收着，双手放在膝上。 */
  rest: pose({ arms: 0.55, rod: 0, rodVisible: false }),
  /** 停在钓点上：竿子斜斜拿着。 */
  ready: pose({ arms: 0.2, rod: 0.65 }),
  /** 力度条拉满时的蓄力：竿扛过肩、上身后仰。蓄力姿势按力度在 ready 与它之间插值。 */
  windup: pose({ lean: -0.18, arms: -0.65, rod: -0.75 }),
  /** 甩出去的那一下。 */
  cast: pose({ lean: 0.22, arms: 0.15, rod: 1.3 }),
  wait: pose({}),
  nibble: pose({ shake: 0.07 }),
  /** 真咬钩：竿梢被拽下去。 */
  bite: pose({ lean: 0.16, arms: 0.25, rod: 1.2, shake: 0.12 }),
  reel: pose({ lean: -0.05, arms: -0.05, rod: 0.45, crank: 1 }),
  /** 鱼在冲：人被往前拽，竿梢乱抖。 */
  run: pose({ lean: 0.2, arms: 0.05, rod: 0.8, crank: 0.35, shake: 0.14 }),
  /** 顶住了：后仰、扭向反方向（扭向由 `anglerPose` 按方向补上）。 */
  counter: pose({ lean: -0.22, arms: -0.15, rod: 0.35, crank: 0.7, shake: 0.05 }),
  /** 钓到了：双手把鱼举过头顶。 */
  hold: pose({ lean: -0.38, arms: -1.2, rod: 0, rodVisible: false, holdingFish: true }),
  wave: pose({ lean: -0.05, arms: -1.3, rodVisible: false, holdingFish: false }),
  /** 没钓到：竿垂下来，人有点泄气。 */
  slump: pose({ lean: 0.24, arms: 0.4, rod: 0.25 }),
} satisfies Record<string, AnglerPose>

/** 钓鱼画面告诉钓鱼人此刻在干什么。 */
export type AnglerCue =
  | {
      kind:
        'rest' | 'ready' | 'cast' | 'wait' | 'nibble' | 'bite' | 'reel' | 'hold' | 'wave' | 'slump'
    }
  | { kind: 'windup'; power: number }
  /** 鱼往 `run`（画面左 -1 / 右 1）冲；`countering` 时人扭向反方向顶住。 */
  | { kind: 'run'; run: -1 | 1; countering: boolean }

const NUMERIC = ['lean', 'twist', 'arms', 'rod', 'crank', 'shake'] as const

/** 动作 → 目标姿势（纯函数，可单测）。 */
export function anglerPose(cue: AnglerCue): AnglerPose {
  switch (cue.kind) {
    case 'windup': {
      const t = THREE.MathUtils.clamp(cue.power, 0, 1)
      const out = { ...ANGLER_POSES.ready }
      for (const key of NUMERIC)
        out[key] = THREE.MathUtils.lerp(ANGLER_POSES.ready[key], ANGLER_POSES.windup[key], t)
      return out
    }
    case 'run':
      return cue.countering
        ? // 画面左右和船上左右不是一回事，这里只要「扭向反方向」读得出来就行。
          { ...ANGLER_POSES.counter, twist: cue.run * 0.35 }
        : { ...ANGLER_POSES.run, twist: -cue.run * 0.15 }
    default:
      return ANGLER_POSES[cue.kind]
  }
}

const STRAW = 0xead39a,
  HAT_BAND = 0x7a4a2b,
  HAIR = 0x6b4128,
  SKIN = 0xf2c7a0,
  SHIRT = 0xf3eee2,
  OVERALLS = 0x4a78b8,
  BOOTS = 0x6e4a2e,
  ROD = 0xd4a866,
  GRIP = 0x7a4a2b,
  REEL = 0x435558,
  EYES = 0x2a2320

/** 长凳顶面在船体局部坐标里的位置（`coveAssets.ts` `buildBoat` 后排长凳 y 0.29 + 0.07）。 */
const SEAT: Vec3 = [0, 0.36, -0.62]
/** 竿子从握把底到竿梢的长度。 */
const ROD_LENGTH = 2.1
/** 双手（钓竿枢轴）在双臂组里的位置。 */
const HANDS: Vec3 = [0, -0.08, 0.42]

type Part = readonly [THREE.BufferGeometry, number, Vec3, Vec3?, Vec3?]

/** 把一组零件烘成一张顶点色网格：同一刚体的零件只占一次绘制。 */
function bake(ctx: LowPolyModelContext, parts: readonly Part[], material: THREE.Material) {
  const matrix = new THREE.Matrix4()
  const geometries = parts.map(([template, color, position, scale = [1, 1, 1], rotation]) => {
    const geometry = template.index ? template.toNonIndexed() : template.clone()
    geometry.deleteAttribute('uv')
    matrix.compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0]))),
      new THREE.Vector3(...scale),
    )
    geometry.applyMatrix4(matrix)
    const tint = new THREE.Color(color)
    const colors = new Float32Array(geometry.attributes.position!.count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([tint.r, tint.g, tint.b], i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geometry
  })
  const merged = ctx.geometry(mergeGeometries(geometries, false)!)
  geometries.forEach((geometry) => geometry.dispose())
  const mesh = new THREE.Mesh(merged, material)
  mesh.castShadow = true
  return mesh
}

/** 两点之间一截方条（手臂）：长轴是 y。 */
function segment(
  ctx: LowPolyModelContext,
  from: Vec3,
  to: Vec3,
  thickness: number,
  color: number,
): Part {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to)
  const direction = b.clone().sub(a)
  const rotation = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    ),
  )
  return [
    ctx.box,
    color,
    a.add(b).multiplyScalar(0.5).toArray() as unknown as Vec3,
    [thickness, direction.length(), thickness],
    [rotation.x, rotation.y, rotation.z],
  ]
}

export interface Angler {
  readonly root: THREE.Group
  /** 船体局部坐标里朝 `facing`（0 = 船头）转身，并朝 `cue` 的姿势平滑靠拢。 */
  update(
    t: number,
    dt: number,
    cue: AnglerCue,
    facing: number,
    fishLook?: FishLook,
    fishLength?: number,
  ): void
  /** 竿梢的世界坐标。 */
  rodTip(target: THREE.Vector3): THREE.Vector3
  /** 双手的世界坐标（钓上来的鱼落到这里）。 */
  hands(target: THREE.Vector3): THREE.Vector3
}

export function createAngler(ctx: LowPolyModelContext, boat: THREE.Object3D): Angler {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87 }),
  )
  const root = new THREE.Group()
  root.name = 'Boat angler'
  root.position.set(...SEAT)
  boat.add(root)

  // 腿：坐着，大腿往前平伸，小腿垂到船底，靴尖朝前。
  const legs = bake(
    ctx,
    [
      [ctx.box, OVERALLS, [0, 0.06, 0], [0.34, 0.12, 0.26]],
      ...[-1, 1].flatMap((side): Part[] => [
        [ctx.box, OVERALLS, [side * 0.085, 0.07, 0.17], [0.12, 0.11, 0.3]],
        [ctx.box, OVERALLS, [side * 0.085, -0.1, 0.31], [0.11, 0.3, 0.11]],
        [ctx.box, BOOTS, [side * 0.085, -0.23, 0.35], [0.12, 0.08, 0.19]],
      ]),
    ],
    material,
  )
  root.add(legs)

  const torso = new THREE.Group()
  torso.position.set(0, 0.1, 0)
  root.add(torso)
  torso.add(
    bake(
      ctx,
      [
        [ctx.box, SHIRT, [0, 0.17, 0], [0.32, 0.32, 0.22]],
        // 背带裤的胸片和两条背带。
        [ctx.box, OVERALLS, [0, 0.1, 0.112], [0.24, 0.19, 0.03]],
        [ctx.box, OVERALLS, [-0.085, 0.25, 0.112], [0.05, 0.14, 0.03]],
        [ctx.box, OVERALLS, [0.085, 0.25, 0.112], [0.05, 0.14, 0.03]],
        // 背后：腰上一截背带裤、两条背带交叉成 X——默认镜头多半看到的是背影。
        [ctx.box, OVERALLS, [0, 0.06, -0.112], [0.3, 0.11, 0.03]],
        [ctx.box, OVERALLS, [0, 0.21, -0.114], [0.05, 0.26, 0.03], [0, 0, 0.6]],
        [ctx.box, OVERALLS, [0, 0.21, -0.116], [0.05, 0.26, 0.03], [0, 0, -0.6]],
        [ctx.round, SKIN, [0, 0.46, 0], [0.15, 0.15, 0.15]],
        [ctx.box, EYES, [-0.05, 0.47, 0.142], [0.026, 0.038, 0.02]],
        [ctx.box, EYES, [0.05, 0.47, 0.142], [0.026, 0.038, 0.02]],
        // 棕发从帽檐下露出来：后脑一团、两鬓各一小块。
        [ctx.round, HAIR, [0, 0.45, -0.045], [0.155, 0.125, 0.135]],
        [ctx.round, HAIR, [-0.12, 0.43, 0.01], [0.05, 0.07, 0.07]],
        [ctx.round, HAIR, [0.12, 0.43, 0.01], [0.05, 0.07, 0.07]],
        // 宽檐草帽：帽檐比肩还宽，读得出剪影。
        [ctx.cylinder, STRAW, [0, 0.555, 0], [0.31, 0.03, 0.31]],
        [ctx.cylinder, HAT_BAND, [0, 0.6, 0], [0.155, 0.045, 0.155]],
        [ctx.cylinder, STRAW, [0, 0.66, 0], [0.145, 0.09, 0.145]],
      ],
      material,
    ),
  )

  const arms = new THREE.Group()
  arms.position.set(0, 0.3, 0)
  torso.add(arms)
  const elbows = [-1, 1].map((side) => [side * 0.19, -0.12, 0.1] as Vec3)
  const armMeshes = [-1, 1].map((side, i) => {
    const mesh = bake(
      ctx,
      [
        segment(ctx, [side * 0.19, 0.02, 0], elbows[i]!, 0.1, SHIRT),
        segment(ctx, elbows[i]!, [side * 0.045, HANDS[1], HANDS[2]], 0.085, SKIN),
        [ctx.round, SKIN, [side * 0.04, HANDS[1], HANDS[2]], [0.05, 0.05, 0.05]],
      ],
      material,
    )
    arms.add(mesh)
    return mesh
  })

  // 钓竿：枢轴在双手，握把在手下，竿身朝 +y。
  const rod = new THREE.Group()
  rod.position.set(...HANDS)
  arms.add(rod)
  rod.add(
    bake(
      ctx,
      [
        segment(ctx, [0, -0.2, 0], [0, 0.12, 0], 0.05, GRIP),
        [ctx.box, REEL, [0, 0.02, -0.05], [0.06, 0.07, 0.07]],
        segment(ctx, [0, 0.12, 0], [0, ROD_LENGTH, 0], 0.028, ROD),
      ],
      material,
    ),
  )

  // 举起来的鱼：按鱼种的模型（`fishModels.ts`），横在双手上、头朝人的左手边。
  const fish = createCatchFish(ctx, 'Held catch')
  fish.group.position.set(0, HANDS[1] + 0.06, HANDS[2] + 0.1)
  arms.add(fish.group)
  let held: FishLook | null = null,
    heldFor = 0

  const current: AnglerPose = { ...ANGLER_POSES.rest }
  const tip = new THREE.Vector3(0, ROD_LENGTH, 0)
  let facing = 0

  return {
    root,
    update(t, dt, cue, targetFacing, fishLook, fishLength = 0.75) {
      const target = anglerPose(cue)
      // 指数平滑：任何帧率下同样的追赶速度，没有阶梯。
      const k = 1 - Math.exp(-dt * 9)
      for (const key of NUMERIC) current[key] += (target[key] - current[key]) * k
      current.rodVisible = target.rodVisible
      current.holdingFish = target.holdingFish
      const turn = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing))
      facing += turn * (1 - Math.exp(-dt * 5))

      const shake = current.shake * (Math.sin(t * 31) * 0.6 + Math.sin(t * 17.3) * 0.4)
      const crank = current.crank * Math.sin(t * 11)
      root.rotation.y = facing
      torso.position.y = 0.1 + (cue.kind === 'hold' ? Math.sin(t * 5) * 0.018 : 0)
      torso.rotation.set(current.lean + crank * 0.02, current.twist, 0)
      arms.rotation.set(current.arms + crank * 0.08, 0, crank * 0.04)
      armMeshes[0]!.rotation.x = cue.kind === 'wave' ? 1.6 : 0
      armMeshes[1]!.rotation.z = cue.kind === 'wave' ? 0.25 + Math.sin(t * 9) * 0.25 : 0
      rod.rotation.set(current.rod + shake, 0, shake * 0.4)
      rod.visible = current.rodVisible
      const holding = current.holdingFish && fishLook ? fishLook : null
      if (holding !== held) {
        fish.show(holding, fishLength)
        held = holding
        heldFor = 0
      }
      if (held) {
        heldFor += dt
        // 刚出水的鱼还在扑腾；刺鲀举起来以后鼓成球。
        fish.group.rotation.set(
          -current.arms - current.lean + Math.sin(t * 8) * 0.06,
          Math.PI / 2,
          0,
        )
        fish.animate(t * 14, 1.2, held.inflates ? Math.min(1, heldFor / 0.6) : 0)
      }
    },
    rodTip(target) {
      rod.updateWorldMatrix(true, false)
      return target.copy(tip).applyMatrix4(rod.matrixWorld)
    },
    hands(target) {
      arms.updateWorldMatrix(true, false)
      return target.set(...HANDS).applyMatrix4(arms.matrixWorld)
    },
  }
}
