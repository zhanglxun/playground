import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { createJadeFishBodyGeometry, createJadeFishTailGeometry } from './jadePeakEcology'
import { colouredPart, jadeBakedMaterial, mergeParts } from './jadePeakFlora'
import { jadeOverwaterLayout } from './jadePeakOverwater'
import { jadePeakHeight } from './jadePeakTerrain'

/**
 * P6-1～P6-4 渔民生活：钓鱼的人、鱼竿鱼线浮漂、低频咬钩、鱼游向浮漂。
 *
 * **定性**：场景美术，不是可经营设施，没有游客动作也不产生收益。走生态那套"返回 update
 * 函数"的模式，不走设施注册表 + RideAnimation。
 *
 * - 身体烘成一个顶点色几何，**挂进所在地标的组里**（水屋那位跟着水屋在编辑器里挪），
 *   不另开批次以外的逻辑。尺度对齐游客（头顶 1.34）。
 * - 竿、线、浮漂、咬钩的鱼是四个全局实例池，每帧由钓点的世界矩阵推出来。
 * - 鱼线是细长柱体，不用 `Line`——正交相机下线宽不随缩放，拉近会变成头发丝。
 */

const FLOOR = 1.15
const DECK_TOP = FLOOR + 0.095
const SKIN = 0xa9714b
const TROUSERS = 0x3e5a6e
const HAT = 0xd8c186

type Pose = 'seated' | 'standing'

interface Spot {
  pose: Pose
  /** 钓点在其父组局部坐标里的位置与朝向（局部 +z 朝钓线方向）。 */
  local: THREE.Matrix4
  parent: THREE.Object3D
  /** 咬钩周期与相位——几个钓点绝不同时抬竿。 */
  period: number
  offset: number
  shirt: number
}

/** 两种姿态的手的位置（竿的支点），局部坐标。 */
const HANDS: Record<Pose, THREE.Vector3> = {
  seated: new THREE.Vector3(0, 0.5, 0.4),
  standing: new THREE.Vector3(0, 0.84, 0.36),
}
const ROD_LENGTH = 3
/**
 * 所有钓点同一个周期、相位均分。第一版用 47 和 53 秒"错开"，互质的周期迟早会对齐——
 * 20 分钟里两人同时扬竿 10 次，正是要避免的那种整齐划一。
 */
const BITE_PERIOD = 50
/** 地面上指向默认镜头的方向（镜头在 [235,197,-170]、焦点 [15,0,-15]）。 */
const TOWARD_CAMERA = new THREE.Vector2(220, -155).normalize()
const REST_PITCH = 0.62

function figureGeometry(ctx: LowPolyModelContext, pose: Pose, shirt: number): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1)
  const ball = new THREE.IcosahedronGeometry(1, 1)
  const limb = new THREE.CylinderGeometry(1, 1, 1, 6)
  const hat = new THREE.ConeGeometry(1, 1, 12)
  const parts: THREE.BufferGeometry[] = []
  const at = (
    source: THREE.BufferGeometry,
    color: number,
    position: [number, number, number],
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ) =>
    parts.push(
      colouredPart(
        source,
        color,
        new THREE.Matrix4().compose(
          new THREE.Vector3(...position),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
          new THREE.Vector3(...scale),
        ),
      ),
    )
  const beam = (from: THREE.Vector3, to: THREE.Vector3, radius: number, color: number) => {
    const delta = to.clone().sub(from)
    parts.push(
      colouredPart(
        limb,
        color,
        new THREE.Matrix4().compose(
          from.clone().add(to).multiplyScalar(0.5),
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            delta.clone().normalize(),
          ),
          new THREE.Vector3(radius, delta.length(), radius),
        ),
      ),
    )
  }

  const hand = HANDS[pose]
  if (pose === 'seated') {
    // 坐在露台边沿：大腿平伸到沿口，小腿垂下去——脚悬在水面上方，不是平伸在空中。
    at(box, TROUSERS, [0, 0.09, 0], [0.36, 0.16, 0.3])
    for (const side of [-1, 1]) {
      beam(
        new THREE.Vector3(side * 0.1, 0.08, 0),
        new THREE.Vector3(side * 0.1, 0.08, 0.44),
        0.07,
        TROUSERS,
      )
      beam(
        new THREE.Vector3(side * 0.1, 0.08, 0.44),
        new THREE.Vector3(side * 0.11, -0.36, 0.5),
        0.06,
        TROUSERS,
      )
      at(box, SKIN, [side * 0.11, -0.42, 0.55], [0.1, 0.07, 0.18])
    }
    at(limb, shirt, [0, 0.43, 0.02], [0.17, 0.46, 0.15], [0.16, 0, 0])
    at(ball, SKIN, [0, 0.8, 0.07], [0.16, 0.17, 0.16])
    at(hat, HAT, [0, 0.98, 0.06], [0.36, 0.2, 0.36], [0.1, 0, 0])
    for (const side of [-1, 1])
      beam(
        new THREE.Vector3(side * 0.19, 0.62, 0.03),
        new THREE.Vector3(side * 0.06, hand.y, hand.z - 0.04),
        0.05,
        shirt,
      )
  } else {
    for (const side of [-1, 1]) at(box, TROUSERS, [side * 0.1, 0.23, 0], [0.13, 0.46, 0.14])
    at(box, TROUSERS, [0, 0.5, 0], [0.34, 0.14, 0.24])
    at(limb, shirt, [0, 0.74, 0], [0.18, 0.46, 0.16])
    at(ball, SKIN, [0, 1.12, 0.02], [0.17, 0.18, 0.17])
    at(hat, HAT, [0, 1.3, 0.02], [0.38, 0.2, 0.38])
    for (const side of [-1, 1])
      beam(
        new THREE.Vector3(side * 0.2, 0.94, 0),
        new THREE.Vector3(side * 0.06, hand.y, hand.z - 0.04),
        0.055,
        shirt,
      )
  }
  ;[box, ball, limb, hat].forEach((g) => g.dispose())
  return mergeParts(ctx, parts, '渔民')
}

/** 竿：局部原点在手上，沿 +z 伸出。竹色 + 几道深色缠线，末端一点红。 */
function rodGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const shaft = new THREE.CylinderGeometry(0.012, 0.034, ROD_LENGTH + 0.35, 5)
  shaft.rotateX(Math.PI / 2)
  parts.push(
    colouredPart(
      shaft,
      0xc6ad6a,
      new THREE.Matrix4().makeTranslation(0, 0, (ROD_LENGTH - 0.35) / 2),
    ),
  )
  const wrap = new THREE.CylinderGeometry(0.042, 0.042, 0.06, 5)
  wrap.rotateX(Math.PI / 2)
  for (const z of [-0.2, 0.9, 1.9])
    parts.push(colouredPart(wrap, 0x5a3b26, new THREE.Matrix4().makeTranslation(0, 0, z)))
  const hands = new THREE.IcosahedronGeometry(0.055, 0)
  for (const x of [-0.05, 0.05])
    parts.push(
      colouredPart(hands, SKIN, new THREE.Matrix4().makeTranslation(x, 0, x > 0 ? 0.12 : -0.05)),
    )
  ;[shaft, wrap, hands].forEach((g) => g.dispose())
  return mergeParts(ctx, parts, '鱼竿')
}

/** 浮漂：上红下白，中间一圈细腰，顶上一根小天线。 */
function floatGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  const top = new THREE.SphereGeometry(0.09, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)
  const bottom = new THREE.SphereGeometry(0.09, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  const antenna = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 4)
  const parts = [
    colouredPart(top, 0xd8412f, new THREE.Matrix4()),
    colouredPart(bottom, 0xf3efe4, new THREE.Matrix4()),
    colouredPart(antenna, 0xd8412f, new THREE.Matrix4().makeTranslation(0, 0.15, 0)),
  ]
  ;[top, bottom, antenna].forEach((g) => g.dispose())
  return mergeParts(ctx, parts, '浮漂')
}

function biteFishGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  const body = createJadeFishBodyGeometry()
  const tail = createJadeFishTailGeometry()
  const parts = [
    colouredPart(body, 0x9fb8b0, new THREE.Matrix4()),
    colouredPart(tail, 0x8aa39b, new THREE.Matrix4().makeTranslation(0, 0, -0.95)),
  ]
  body.dispose()
  tail.dispose()
  return mergeParts(ctx, parts, '咬钩的鱼')
}

/**
 * 一次咬钩的时间线（秒，按周期末尾倒数）：
 *
 *     …空等… | 鱼游近 12s | 试探 3s | 吞钩 1s | 扬竿 0.6s | 遛鱼 2.9s | 放生复位 1.5s |
 *
 * 大部分时间什么都不发生，这是故意的：一直在动的钓鱼人和静止雕像一样假。
 */
export function jadeBiteState(time: number, period: number, offset: number) {
  const u = (((time + offset) % period) + period) % period
  const left = period - u
  const smooth = THREE.MathUtils.smoothstep
  // 0 = 竿静置；1 = 扬竿到最高。
  let lift = 0
  // 浮漂下沉量（正数往下）。
  let dip = 0
  // 0 = 浮漂在原位；1 = 被拉到脚下。
  let reel = 0
  // 鱼：-1 = 不在场；0～1 = 游近进度；1 = 在浮漂下；2 = 上钩被拽；3 = 放生逃走进度。
  let fish = -1
  if (left <= 20 && left > 8) fish = smooth(20 - left, 0, 12)
  if (left <= 8 && left > 5) {
    fish = 1
    dip = Math.max(0, Math.sin((8 - left) * 9)) * 0.05
  } else if (left <= 5 && left > 4) {
    fish = 1
    dip = smooth(5 - left, 0, 0.6) * 0.18
    lift = -0.12 * smooth(5 - left, 0, 1)
  } else if (left <= 4 && left > 3.4) {
    fish = 2
    lift = smooth(4 - left, 0, 0.6)
    dip = 0.18 * (1 - smooth(4 - left, 0, 0.4))
    reel = smooth(4 - left, 0, 0.6) * 0.35
  } else if (left <= 3.4 && left > 1.5) {
    fish = 2
    lift = 1 + Math.sin(time * 14) * 0.05
    reel = 0.35 + smooth(3.4 - left, 0, 1.9) * 0.45
  } else if (left <= 1.5) {
    const back = smooth(1.5 - left, 0, 1.5)
    fish = 2 + back
    lift = 1 - back
    reel = 0.8 * (1 - back)
  }
  return { u, left, lift, dip, reel, fish }
}

export function buildJadeFishers(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  overwaterRoot: THREE.Group,
): (time: number) => void {
  const { route, houses } = jadeOverwaterLayout()
  const spots: Spot[] = []

  // 1) 露台朝向默认镜头的那栋水屋，靠左侧沿口坐着（梯口留给下水）。跟着水屋地标走。
  //    第一版固定坐水屋 1，结果它的露台背对镜头，人被屋顶挡得只剩一根竿。
  const facing = houses
    .map((entry, index) => {
      const object = overwaterRoot.children.find(
        (o) => o.userData.sceneElementId === `jade-waterhouse-${index + 1}`,
      )
      const yaw = entry.yaw + (object?.rotation.y ?? 0)
      return {
        entry,
        object,
        score: Math.sin(yaw) * TOWARD_CAMERA.x + Math.cos(yaw) * TOWARD_CAMERA.y,
      }
    })
    .filter((candidate) => candidate.object)
    .sort((a, b) => b.score - a.score)[0]
  const house = facing?.object
  if (house && facing) {
    const { yaw } = facing.entry
    const u = -1.85,
      v = 3.92
    const local = new THREE.Vector3(
      u * Math.cos(yaw) + v * Math.sin(yaw),
      DECK_TOP,
      -u * Math.sin(yaw) + v * Math.cos(yaw),
    )
    spots.push({
      pose: 'seated',
      local: new THREE.Matrix4().compose(
        local,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
        new THREE.Vector3(1, 1, 1),
      ),
      parent: house,
      period: BITE_PERIOD,
      offset: 11,
      shirt: 0x4f6d8f,
    })
  }

  // 2) 主桥第二个转角平台，站在外沿、朝两段桥夹角的外侧抛竿。浮桥不是可移动地标。
  const corner = route[2]!
  const outward = corner
    .clone()
    .sub(route[1]!)
    .normalize()
    .add(corner.clone().sub(route[3]!).normalize())
    .normalize()
  const stand = corner.clone().addScaledVector(outward, 1.05)
  spots.push({
    pose: 'standing',
    local: new THREE.Matrix4().compose(
      new THREE.Vector3(stand.x, DECK_TOP, stand.y),
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.atan2(outward.x, outward.y),
      ),
      new THREE.Vector3(1, 1, 1),
    ),
    parent: overwaterRoot,
    period: BITE_PERIOD,
    offset: 11 + BITE_PERIOD / 2,
    shirt: 0xb8583e,
  })

  // 身体挂进父组：水屋挪了，人跟着挪；静态批次自动处理。
  const material = jadeBakedMaterial(ctx)
  for (const spot of spots) {
    const position = new THREE.Vector3(),
      quaternion = new THREE.Quaternion(),
      scale = new THREE.Vector3()
    spot.local.decompose(position, quaternion, scale)
    const euler = new THREE.Euler().setFromQuaternion(quaternion)
    ctx.add(
      spot.parent,
      figureGeometry(ctx, spot.pose, spot.shirt),
      0xffffff,
      [position.x, position.y, position.z],
      [1, 1, 1],
      [euler.x, euler.y, euler.z],
      material,
    )
  }

  const group = new THREE.Group()
  group.name = '渔民 · 竿、线、浮漂与咬钩的鱼'
  root.add(group)
  const pool = (geometry: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const mesh = new THREE.InstancedMesh(geometry, mat, spots.length)
    mesh.name = name
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const rods = pool(rodGeometry(ctx), material, '渔民 · 鱼竿')
  const lineGeometry = ctx.geometry(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true))
  const lines = pool(lineGeometry, ctx.solid, '渔民 · 鱼线')
  lines.castShadow = false
  const floats = pool(floatGeometry(ctx), material, '渔民 · 浮漂')
  const fishes = pool(biteFishGeometry(ctx), material, '渔民 · 咬钩的鱼')
  const white = new THREE.Color(0xf4f1e6)
  spots.forEach((_, i) => lines.setColorAt(i, white))

  const world = new THREE.Matrix4()
  const rodMatrix = new THREE.Matrix4()
  const tip = new THREE.Vector3()
  const hand = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const restFloat = new THREE.Vector3()
  const floatPos = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const zero = new THREE.Vector3()

  return (elapsed: number) => {
    const time = Number.isFinite(elapsed) ? elapsed : 0
    spots.forEach((spot, i) => {
      spot.parent.updateWorldMatrix(true, false)
      world.multiplyMatrices(spot.parent.matrixWorld, spot.local)
      const state = jadeBiteState(time, spot.period, spot.offset)
      // 静置时的慢摆：不是雕像，也不是一直在动。
      const pitch = REST_PITCH + Math.sin(time * 0.37 + i * 2) * 0.03 + state.lift * 0.55
      const sway = Math.sin(time * 0.23 + i) * 0.04
      rodMatrix
        .makeTranslation(HANDS[spot.pose].x, HANDS[spot.pose].y, HANDS[spot.pose].z)
        .multiply(
          new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-pitch, sway, 0, 'YXZ')),
        )
      matrix.multiplyMatrices(world, rodMatrix)
      rods.setMatrixAt(i, matrix)
      tip.set(0, 0, ROD_LENGTH).applyMatrix4(matrix)
      hand.copy(HANDS[spot.pose]).applyMatrix4(world)

      // 浮漂静置在竿梢外 0.7 的水面上；上钩后被往脚下拽。
      forward.set(0, 0, 1).transformDirection(world).setY(0).normalize()
      const restTip = new THREE.Vector3(0, 0, ROD_LENGTH).applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(
          world,
          new THREE.Matrix4()
            .makeTranslation(HANDS[spot.pose].x, HANDS[spot.pose].y, HANDS[spot.pose].z)
            .multiply(new THREE.Matrix4().makeRotationX(-REST_PITCH)),
        ),
      )
      restFloat.set(restTip.x, 0, restTip.z).addScaledVector(forward, 0.7)
      const bob = Math.sin(time * 1.8 + i * 3) * 0.015
      floatPos.copy(restFloat).lerp(new THREE.Vector3(hand.x, 0, hand.z), state.reel)
      floatPos.y = 0.02 + bob - state.dip
      floats.setMatrixAt(
        i,
        matrix.compose(floatPos, quaternion.identity(), new THREE.Vector3(1, 1, 1)),
      )

      // 鱼线：竿梢 → 浮漂。
      const span = floatPos.clone().sub(tip)
      matrix.compose(
        tip.clone().addScaledVector(span, 0.5),
        quaternion.setFromUnitVectors(up, span.clone().normalize()),
        new THREE.Vector3(0.012, span.length(), 0.012),
      )
      lines.setMatrixAt(i, matrix)

      // 咬钩的鱼：从外侧深处游来，停在浮漂下；上钩后跟着浮漂被拽；放生时掉头窜走。
      const seabed = jadePeakHeight(floatPos.x, floatPos.z)
      const depth = Math.min(-0.35, Math.max(seabed + 0.35, -0.7))
      let size = 0.42
      const fishPos = new THREE.Vector3()
      let heading = 0
      if (state.fish < 0) {
        size = 0
      } else if (state.fish <= 1) {
        const from = restFloat
          .clone()
          .addScaledVector(forward, 5)
          .add(new THREE.Vector3(2, 0, -1.5))
        fishPos.copy(from).lerp(restFloat, state.fish)
        fishPos.y = depth - 0.25 * (1 - state.fish)
        const dir = restFloat.clone().sub(from)
        heading = Math.atan2(dir.x, dir.z) + Math.sin(time * 3) * 0.15 * (1 - state.fish)
      } else if (state.fish <= 2) {
        fishPos.set(floatPos.x, Math.max(depth, floatPos.y - 0.3), floatPos.z)
        heading = Math.atan2(forward.x, forward.z) + Math.sin(time * 16) * 0.5
      } else {
        const away = state.fish - 2
        fishPos.copy(floatPos).addScaledVector(forward, away * 6)
        fishPos.y = depth - away * 0.5
        heading = Math.atan2(forward.x, forward.z)
        size *= 1 - away
      }
      fishes.setMatrixAt(
        i,
        size > 0
          ? matrix.compose(
              fishPos,
              quaternion.setFromEuler(new THREE.Euler(0, heading, 0)),
              new THREE.Vector3(size, size, size),
            )
          : matrix.compose(zero, quaternion.identity(), zero),
      )
    })
    for (const mesh of [rods, lines, floats, fishes]) mesh.instanceMatrix.needsUpdate = true
  }
}
