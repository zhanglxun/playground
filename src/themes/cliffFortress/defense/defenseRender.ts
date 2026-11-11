import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import {
  CHAINS,
  ECONOMY,
  ENEMIES,
  LIMITS,
  OBSTACLES,
  TIERS,
  canBuildOn,
  type ChainId,
  type ObstacleKind,
  type TierId,
  type ActId,
  type WeaponKind,
  type EnemyKind,
  type WingKind,
} from './defenseData'
import { PADS } from './defensePads'
import type { LogisticsState } from './defenseLogistics'
import { HQ_POSITION, walkY } from './defenseMarch'
import { GROUND_SPACING, buildableCells } from './defensePads'
import { enemyPose, type DefenseEvent, type DefenseSim } from './defenseSim'
import { seaMap, type SeaMap } from './map/seaMap'
import { buildRoute, routePose } from './routes'
import { COMMANDER } from './defenseData'
import { paint } from './models/legacy'
import {
  AIR_MODELS,
  ESCORT_MODELS,
  MOTHERSHIP_MODELS,
  OBSTACLE_MODELS,
  PIRATE_CREW,
  SOLDIER_MODELS,
  getBoatModel,
} from './models'
import { getTierModel } from './tierModels'
import {
  carGeometry,
  crateGeometry,
  packGeometry,
  patrolBoatGeometry,
  wreckMarkerGeometry,
} from './defenseUnitModels'
import type { AirUnitModel, SeaObstacleModel, TierModel } from './models/contract'
import { bowWaveKit, foamPatchKit } from '../../shared/naval/geometry'
import { GROUND_Y, cliffHeightAt } from '../cliffFortressLand'

/**
 * 海防塔防的渲染层：只读 `DefenseSim`，不回写。
 *
 * 绘制次数很省：每种敌人一个实例化批次、炮弹一批、航线虚线一批、特效点云一批，
 * 炮位与工事各自是少量固定网格（8 个炮位）。粒子保持细圆点（~4px），不做拖尾和光晕。
 */

const MAX_ENEMIES = LIMITS.enemies
const MAX_SHELLS = LIMITS.projectiles
const MAX_FX = LIMITS.particles
const WATER_Y = 0

// Compatibility exports retained for the existing MVP geometry checks.
export { towerBaseGeometry, towerHeadGeometry } from './models/legacy'
export function boatGeometry(kind: EnemyKind): THREE.BufferGeometry {
  return getBoatModel(kind).geometry
}

/**
 * 炮位地面贴花：六边形描边 + 淡填充（顶点色带透明度，填充中心更淡）。颜色与整体透明度
 * 由状态材质给，几何只管形状。平放在 y = 0，摆的时候抬高一点，再加 polygonOffset。
 */
function padDecalGeometry(radius: number, rim: number): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const corner = (r: number, k: number) => {
    const a = (Math.PI / 3) * k
    return [r * Math.sin(a), 0, r * Math.cos(a)]
  }
  const push = (p: number[], alpha: number) => {
    positions.push(...p)
    colors.push(1, 1, 1, alpha)
  }
  const inner = radius - rim
  const tick = inner - 0.32
  for (let k = 0; k < 6; k++) {
    const a0 = corner(radius, k),
      a1 = corner(radius, k + 1),
      b0 = corner(inner, k),
      b1 = corner(inner, k + 1)
    // 描边（逆时针朝上，法向 +y）。
    push(a0, 1)
    push(a1, 1)
    push(b0, 1)
    push(b0, 1)
    push(a1, 1)
    push(b1, 1)
    // 填充：中心几乎透明，往外渐浓。
    push([0, 0, 0], 0.08)
    push(b0, 0.38)
    push(b1, 0.38)
    // 角上一道内描边短线，让六边形更像"刻在地上的工位"。
    const c0 = corner(tick, k)
    const c1 = corner(tick - 0.16, k)
    const side = [Math.cos((Math.PI / 3) * k) * 0.06, 0, -Math.sin((Math.PI / 3) * k) * 0.06]
    const p = [c0[0]! + side[0]!, 0, c0[2]! + side[2]!],
      q = [c0[0]! - side[0]!, 0, c0[2]! - side[2]!],
      r = [c1[0]! + side[0]!, 0, c1[2]! + side[2]!],
      s = [c1[0]! - side[0]!, 0, c1[2]! - side[2]!]
    push(p, 0.8)
    push(q, 0.8)
    push(r, 0.8)
    push(r, 0.8)
    push(q, 0.8)
    push(s, 0.8)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  g.computeVertexNormals()
  return g
}

/** 航线上一小段虚线：沿 +x 的细长短划，平放在水面上。 */
function laneDashGeometry(length: number, width: number): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(length, width).rotateX(-Math.PI / 2)
}

/** 炮位贴花：外接半径、描边宽、比台面抬高多少（局部单位，随炮位 scale 缩放）。 */
export const PAD_DECAL = { radius: 2.6, rim: 0.22, lift: 0.1 } as const

/** 航线虚线：短划长、宽、间距（弧长等距）与透明度。 */
export const LANE_DASH = { length: 0.75, width: 0.12, spacing: 1.5, opacity: 0.3 } as const

/** 走廊虚线每一划的位置与朝向（沿航向），起点留 4、终点留 3 给登陆环；`corridor` 是走廊下标。 */
export function laneDashes(
  map: SeaMap = seaMap(),
): { x: number; z: number; yaw: number; corridor: number }[] {
  const out: { x: number; z: number; yaw: number; corridor: number }[] = []
  map.corridors.forEach((corridor, index) => {
    const route = buildRoute(corridor.id, corridor.points)
    for (let s = 4; s < route.length - 3; s += LANE_DASH.spacing) {
      const p = routePose(route, s)
      out.push({ x: p.x, z: p.z, yaw: Math.atan2(-p.dz, p.dx), corridor: index })
    }
  })
  return out
}

/** 母船甲板小船的格位：模型给 12 个，幕末高潮满载到 24 艘时叠第二层。 */
export function mothershipDeckSlots(
  slots: readonly (readonly [number, number, number])[],
  capacity: number,
): (readonly [number, number, number])[] {
  return Array.from({ length: capacity }, (_, i) => {
    const [x, y, z] = slots[i % slots.length]!
    return [x, y + Math.floor(i / slots.length) * 0.6, z] as const
  })
}

/** 登陆口外的浅滩沙洲：一块中间略高出水面、四周没入水下的低平沙丘（水面把边缘自然切出岸线）。 */
export function shoalGeometry(map: SeaMap): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const c = new THREE.Color()
  const push = (x: number, y: number, z: number, hex: number) => {
    positions.push(x, y, z)
    c.setHex(hex)
    colors.push(c.r, c.g, c.b)
  }
  const N = 16
  for (const gate of map.gates) {
    if (gate.id === 'beach') continue // 海湾沙滩本来就是沙滩
    // 朝陆地的方向（离障碍距离下降最快的方向）：沙洲往岸边那一侧偏，连着崖脚。
    const e = 0.5
    const gx = map.clearance(gate.x + e, gate.z) - map.clearance(gate.x - e, gate.z)
    const gz = map.clearance(gate.x, gate.z + e) - map.clearance(gate.x, gate.z - e)
    const gl = Math.hypot(gx, gz) || 1
    const cx = gate.x - (gx / gl) * 1.6,
      cz = gate.z - (gz / gl) * 1.6
    const ring = (k: number, f: number) => {
      const a = (k / N) * Math.PI * 2
      const wobble = 0.82 + 0.3 * Math.abs(Math.sin(k * 2.7 + gate.x))
      const r = 5 * wobble * f
      return [cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.8] as const
    }
    for (let k = 0; k < N; k++) {
      const [ax, az] = ring(k, 0.5),
        [bx, bz] = ring(k + 1, 0.5)
      const [Ax, Az] = ring(k, 1),
        [Bx, Bz] = ring(k + 1, 1)
      // 顶面（朝上绕序）：中心 → 内圈；内圈 → 外圈（没入水下）。
      push(cx, 0.24, cz, 0xe8d8a6)
      push(bx, 0.14, bz, 0xdcc994)
      push(ax, 0.14, az, 0xdcc994)
      push(ax, 0.14, az, 0xd2bf8a)
      push(Bx, -0.45, Bz, 0x8fb7a2)
      push(Ax, -0.45, Az, 0x8fb7a2)
      push(ax, 0.14, az, 0xd2bf8a)
      push(bx, 0.14, bz, 0xd2bf8a)
      push(Bx, -0.45, Bz, 0x8fb7a2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/** 留在水面上的碎白沫：池子大小、每丛活几秒、母船每航行多远留一批（与珊瑚群岛货轮一致）。 */
const TRAIL = 120
const TRAIL_LIFE = 13
const TRAIL_SPACING = 1.1
const ESCORT_TRAIL_SPACING = 1.8
const BOAT_TRAIL_SPACING = 2.2

/** 经济单位批次的实例容量（逻辑上限之上留余量）；艇上货物最多叠 5 个。 */
export const UNIT_CAP = { packs: 12, cars: 12, boats: 8, crates: 24, wrecks: 16 } as const
export const CARGO_MAX = 5
/** 补给包寿命最后这么多秒开始闪烁；打捞点顶灯每秒闪几次。 */
const PACK_BLINK = 12
const WRECK_FLASH_HZ = 0.8
/** 艇上货物的格位（艇局部坐标，缩小的小箱码在前甲板，第 5 个叠在上面）。 */
const CARGO_SLOTS: readonly (readonly [number, number, number])[] = [
  [1.7, 0.62, -0.32],
  [1.7, 0.62, 0.32],
  [1.15, 0.62, -0.32],
  [1.15, 0.62, 0.32],
  [1.42, 0.9, 0],
]

function ruinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const rocks = [
    [-0.9, 0.5, 0.2, 0.8],
    [0.7, 0.4, -0.6, 0.7],
    [0.1, 0.35, 0.9, 0.6],
    [0.4, 0.8, 0.1, 0.5],
  ] as const
  rocks.forEach(([x, y, z, r], i) => {
    const g = new THREE.DodecahedronGeometry(r, 0)
    g.scale(1, 0.7, 1)
    g.rotateY(i * 1.3)
    g.translate(x, y, z)
    parts.push(paint(g, i % 2 ? 0x4a4a46 : 0x66625a))
  })
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** 一个位此刻在世界里的位置（工事受击 / 垮塌的粒子用）。 */
interface PadSpot {
  x: number
  y: number
  z: number
}
/** 工事实例批次的容量：固定位 + 工事上限 + 当前选中的一格，留一点余量。 */
export const TOWER_BATCH_CAP = LIMITS.towers + 12

interface Fx {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  max: number
  r: number
  g: number
  b: number
  /** 重力（向下为正）；缺省 14。烟是负的（慢慢往上飘）。 */
  grav?: number
}

export interface DefenseRenderer {
  root: THREE.Group
  /** `extra`：距上一次逻辑步过去的游戏秒数（外推用）；`dt`：本帧游戏秒数（特效用）。 */
  update(
    sim: DefenseSim,
    extra: number,
    dt: number,
    selectedPad: string | null,
    armed: ChainId | null,
  ): void
  pushEvents(events: readonly DefenseEvent[]): void
  dispose(): void
}

export function createDefenseRenderer(): DefenseRenderer {
  const root = new THREE.Group()
  root.name = '海防塔防'
  let disposed = false
  const disposables: { dispose(): void }[] = []
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }

  const vertexMat = track(
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }),
  )

  // ---- 航线：沿线一条细虚线（顺航向的短划，弧长等距），终点一个细双环 ----
  const dotGeo = track(laneDashGeometry(LANE_DASH.length, LANE_DASH.width))
  const dotMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe7c2,
      transparent: true,
      opacity: LANE_DASH.opacity,
      depthWrite: false,
    }),
  )
  const map = seaMap()
  const dashes = laneDashes(map)
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, dashes.length)
  const m4 = new THREE.Matrix4()
  {
    const q = new THREE.Quaternion()
    const one = new THREE.Vector3(1, 1, 1)
    const up = new THREE.Vector3(0, 1, 0)
    const p = new THREE.Vector3()
    dashes.forEach((d, i) => {
      q.setFromAxisAngle(up, d.yaw)
      dots.setMatrixAt(i, m4.compose(p.set(d.x, WATER_Y + 0.35, d.z), q, one))
    })
  }
  dots.instanceMatrix.needsUpdate = true
  dots.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(dashes.length * 3).fill(1),
    3,
  )
  dots.frustumCulled = false
  dots.name = '航线虚线'
  // 只显示本幕开放登陆口的走廊；母船选定的那条（们）亮一些。按状态变化才重写。
  let dashKey = ''
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  const refreshDashes = (act: number, targets: readonly (string | null)[]) => {
    const key = `${act}|${targets.join(',')}`
    if (key === dashKey) return
    dashKey = key
    const q = new THREE.Quaternion()
    const one = new THREE.Vector3(1, 1, 1)
    const up = new THREE.Vector3(0, 1, 0)
    const p = new THREE.Vector3()
    const c = new THREE.Color()
    dashes.forEach((d, i) => {
      const corridor = map.corridors[d.corridor]!
      const gate = map.gates.find((g) => g.id === corridor.gate)!
      if (gate.act > act) {
        dots.setMatrixAt(i, zero)
        return
      }
      q.setFromAxisAngle(up, d.yaw)
      const hot = targets.includes(corridor.id)
      dots.setMatrixAt(i, m4.compose(p.set(d.x, WATER_Y + 0.35, d.z), q, one))
      dots.setColorAt(i, hot ? c.setRGB(2.4, 1.1, 0.7) : c.setRGB(1, 1, 1))
    })
    dots.instanceMatrix.needsUpdate = true
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true
    map.gates.forEach((gate, i) =>
      gateRings.setMatrixAt(
        i,
        gate.act <= act ? m4.makeTranslation(gate.x, WATER_Y + 0.4, gate.z) : zero,
      ),
    )
    gateRings.instanceMatrix.needsUpdate = true
  }
  root.add(dots)
  const ringGeo = track(
    mergeGeometries([
      new THREE.RingGeometry(1.86, 2.04, 32),
      new THREE.RingGeometry(0.62, 0.74, 20),
    ])!.rotateX(-Math.PI / 2),
  )
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff6a4a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  )
  // 登陆口的细双环：一个实例化批次，按幕显示开放的那几个。
  const gateRings = new THREE.InstancedMesh(ringGeo, ringMat, map.gates.length)
  gateRings.frustumCulled = false
  gateRings.name = '登陆口'
  root.add(gateRings)
  const shoals = new THREE.Mesh(track(shoalGeometry(map)), vertexMat)
  shoals.receiveShadow = true
  shoals.name = '登陆口浅滩'
  root.add(shoals)

  // ---- 海盗母船（Codex B0 模型）、甲板上的待放小船、船首浪与船尾浪 ----
  // 母船按幕换船：第一幕古代福船式、第二幕西式风帆炮舰、第三幕改装货轮（Codex B0.1 三艘）。
  let era: ActId = 1
  let ship = MOTHERSHIP_MODELS[1]()
  const mothership = new THREE.Group()
  mothership.name = '海盗母船'
  root.add(mothership)
  const hull = new THREE.Mesh(ship.hull, vertexMat)
  hull.castShadow = true
  hull.name = '母船船身'
  const rig = new THREE.Mesh(ship.rig, vertexMat)
  rig.castShadow = true
  rig.name = '母船帆索'
  const flag = new THREE.Mesh(ship.flag, vertexMat)
  flag.position.set(...ship.flagPivot)
  flag.name = '骷髅旗'
  mothership.add(hull, rig, flag)
  // 帆（1.18.3 R4 / M-R4）：模型把帆从 `rig` 里分出来时单独一个网格，帆烧光时藏起来；契约里是可选字段，没给就没有这个网格。
  let sailMesh: THREE.Mesh | null = null
  const fitSails = () => {
    if (sailMesh) mothership.remove(sailMesh)
    sailMesh = null
    const g = ship.sails
    if (!g) return
    sailMesh = new THREE.Mesh(g, vertexMat)
    sailMesh.castShadow = true
    sailMesh.name = '母船帆'
    mothership.add(sailMesh)
  }
  fitSails()
  let motherSink = 0
  /** 护卫舰上一帧的位置与朝向（开火特效找炮口用）。 */
  const escortPoses: { x: number; z: number; yaw: number }[] = []
  /** 一次开火的炮口世界坐标：护卫舰按最近一艘的 `guns`，导弹按母船的 `missiles`；没给就用事件的位置。 */
  const muzzlePoints = (x: number, z: number, missile: boolean): { x: number; y: number; z: number }[] => {
    if (missile) {
      if (!ship.missiles?.length) return [{ x, y: 6, z }]
      mothership.updateMatrixWorld(true)
      return ship.missiles.map(([px, py, pz]) => mothership.localToWorld(new THREE.Vector3(px, py, pz)))
    }
    let pose: (typeof escortPoses)[number] | undefined
    let best = Infinity
    for (const p of escortPoses) {
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < best) {
        best = d
        pose = p
      }
    }
    if (!pose || best > 12 || !escortModel.guns?.length) return [{ x, y: 2, z }]
    const c = Math.cos(pose.yaw),
      sn = Math.sin(pose.yaw)
    // 绕 Y 转 yaw：x' = x·cos + z·sin，z' = −x·sin + z·cos（与 Object3D.rotation.y 一致）。
    return escortModel.guns.map(([gx, gy, gz]) => ({
      x: pose.x + gx * c + gz * sn,
      y: WATER_Y + gy,
      z: pose.z - gx * sn + gz * c,
    }))
  }
  /** 这一帧要画血条的大船（母船、护卫舰）：w 是血条宽度倍数。 */
  const shipBars: { x: number; z: number; y: number; f: number; w: number }[] = []
  let halfL = ship.length / 2,
    halfW = ship.width / 2
  let deckSlots = mothershipDeckSlots(ship.deckSlots, COMMANDER.climaxStockMax)
  const deckBoats = new THREE.InstancedMesh(
    track(getBoatModel('skiff').geometry),
    vertexMat,
    COMMANDER.climaxStockMax,
  )
  deckBoats.count = 0
  deckBoats.frustumCulled = false
  deckBoats.name = '母船甲板小船'
  mothership.add(deckBoats)
  const placeDeckBoats = () => {
    const q = new THREE.Quaternion()
    const scale = new THREE.Vector3(0.8, 0.8, 0.8)
    const p = new THREE.Vector3()
    deckSlots.forEach(([x, y, z], i) =>
      deckBoats.setMatrixAt(i, m4.compose(p.set(x, y, z), q, scale)),
    )
    deckBoats.instanceMatrix.needsUpdate = true
  }
  placeDeckBoats()
  // 甲板上的海盗船员：三种姿势各一批实例（站岗瞭望 / 举刀 / 拉缆），站位由母船模型给；动画在这里做。
  const crew = PIRATE_CREW()
  const crewMeshes = crew.figures.map((geometry, i) => {
    const mesh = new THREE.InstancedMesh(track(geometry), vertexMat, 16)
    mesh.count = 0
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.name = `海盗船员/${i}`
    mothership.add(mesh)
    return mesh
  })
  const CREW_SCALE = 1.5
  /** 换幕时换一艘船：旧几何释放，新几何、旗位、甲板格位、船长船宽一起换。 */
  const setEra = (act: ActId) => {
    const next = MOTHERSHIP_MODELS[act]()
    for (const g of [ship.hull, ship.rig, ship.flag, ship.sails]) g?.dispose()
    ship = next
    fitSails()
    era = act
    hull.geometry = ship.hull
    rig.geometry = ship.rig
    flag.geometry = ship.flag
    flag.position.set(...ship.flagPivot)
    halfL = ship.length / 2
    halfW = ship.width / 2
    deckSlots = mothershipDeckSlots(ship.deckSlots, COMMANDER.climaxStockMax)
    placeDeckBoats()
  }
  // 船首浪：共用件是 +z 朝前的单位浪，套一层转 90° 的枢轴变成 +x 朝前；按航速伸缩，停下就收掉。
  const bowPivot = new THREE.Group()
  bowPivot.rotation.y = Math.PI / 2
  mothership.add(bowPivot)
  const bowWave = new THREE.Mesh(track(bowWaveKit().build()), vertexMat)
  bowWave.name = '母船船首浪'
  bowPivot.add(bowWave)
  // 尾浪：和珊瑚群岛货轮同一个做法——每航行一小段，在船尾和船舷边「留」下几丛碎白沫，
  // 留在世界坐标里慢慢散开、缩小、消失，而不是一块粘在船尾的硬板。
  const trailMesh = new THREE.InstancedMesh(track(foamPatchKit(0).build()), vertexMat, TRAIL)
  trailMesh.count = TRAIL
  trailMesh.frustumCulled = false
  trailMesh.name = '尾浪白沫'
  root.add(trailMesh)
  const trail = Array.from({ length: TRAIL }, () => ({
    on: false,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    size: 1,
    age: 0,
  }))
  let trailNext = 0
  let trailCount = 0
  let trailTravel = 0
  let wakeSpeed = 0
  const spawnFoam = (
    x: number,
    z: number,
    yaw: number,
    along: number,
    across: number,
    size: number,
    outward: number,
  ) => {
    const fx = Math.cos(yaw),
      fz = -Math.sin(yaw)
    const rx = Math.sin(yaw),
      rz = Math.cos(yaw)
    const slot = trail[trailNext]!
    trailNext = (trailNext + 1) % TRAIL
    slot.x = x + fx * along + rx * across
    slot.z = z + fz * along + rz * across
    slot.vx = rx * outward
    slot.vz = rz * outward
    const h = Math.sin(trailCount * 127.1 + 311.7) * 43758.5453
    slot.yaw = (h - Math.floor(h)) * Math.PI * 2
    slot.size = size
    slot.age = 0
    slot.on = true
    trailCount++
  }
  let shipYaw = NaN
  // ---- 护卫舰：一个小批次，按时代换船模（Codex B0.1：古代哨船 / 双桅炮船 / 武装渔船） ----
  let escortModel = ESCORT_MODELS[1]()
  let escortEra: ActId = 1
  const emesh = new THREE.InstancedMesh(escortModel.geometry, vertexMat, 4)
  emesh.count = 0
  emesh.castShadow = true
  emesh.frustumCulled = false
  emesh.name = '护卫舰'
  root.add(emesh)
  const escortView: { yaw: number; lat: number; travel: number }[] = []

  // ---- 炮位与工事 ----
  const plateGeo = track(padDecalGeometry(PAD_DECAL.radius, PAD_DECAL.rim))
  const plateMat = (color: number, opacity: number) =>
    track(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        vertexColors: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
  // 状态靠色相区分：空位按位类型着色（塔位青、高地位紫、拦截位琥珀）、已占灰白（只剩描边，
  // 炮台压在上面）、废墟红、选中金、已选好工事待落位绿（呼吸）；选了工事后不能建的位变暗。
  const plateMats = {
    free: plateMat(0x4fd6e4, 0.85),
    freeHigh: plateMat(0xb69cff, 0.85),
    freeBlock: plateMat(0xf2b04a, 0.85),
    freeDepot: plateMat(0x3fd9a0, 0.85),
    freeDock: plateMat(0x2f5fc8, 0.9),
    dim: plateMat(0x7f8a8c, 0.18),
    taken: plateMat(0xd8e2e4, 0.35),
    ruin: plateMat(0xff5a3c, 0.95),
    selected: plateMat(0xffe27a, 1),
    armed: plateMat(0x7dffa0, 1),
  }
  // 链级模型按需取（缺的是灰盒占位，Codex 在注册表里交付后自动换成正式模型）。
  const dockYaws = new Map<string, number>()
  const dockYaw = (sim: DefenseSim, pad: (typeof PADS)[number]): number => {
    let yaw = dockYaws.get(pad.id)
    if (yaw === undefined) {
      const water = sim.map.nearestWater(pad.x, pad.z, 14)
      yaw = water ? Math.atan2(-(water[1] - pad.z), water[0] - pad.x) : 0
      dockYaws.set(pad.id, yaw)
    }
    return yaw
  }
  const towerModels = new Map<TierId, TierModel>()
  const modelOf = (id: TierId): TierModel => {
    let m = towerModels.get(id)
    if (!m) {
      m = getTierModel(id)
      track(m.base)
      if (m.head) track(m.head)
      towerModels.set(id, m)
    }
    return m
  }
  // 还没放工事的炮位用的空几何（必须带 position 属性，否则遍历场景的检查会读到 undefined）。
  const emptyGeo = track(new THREE.BufferGeometry())
  emptyGeo.setAttribute('position', new THREE.Float32BufferAttribute([], 3))
  const ruinGeo = track(ruinGeometry())
  const barGeo = track(new THREE.BoxGeometry(3, 0.28, 0.1))
  // 血条（工事 + 海盗船）：一个实例化批次，工事的排在前面，受伤的才显示。
  // 两类血条本来各占一次绘制，合并后给 1.18.0 E2 的经济单位腾出一次绘制。
  // 末尾留 32 格给海障（1.18.3 R3：每个海位一条血条）。
  const barCap = PADS.length + MAX_ENEMIES + 33
  const healthBars = new THREE.InstancedMesh(
    barGeo,
    track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    barCap,
  )
  healthBars.count = 0
  healthBars.frustumCulled = false
  healthBars.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(barCap * 3).fill(1),
    3,
  )
  healthBars.name = '血条'
  root.add(healthBars)
  const padSpots = new Map<string, PadSpot>()
  const ringRangeGeo = track(new THREE.RingGeometry(0.995, 1, 64).rotateX(-Math.PI / 2))
  const ringRangeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe27a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  )
  const rangeRing = new THREE.Mesh(ringRangeGeo, ringRangeMat)
  rangeRing.visible = false
  rangeRing.name = '射程圈'
  root.add(rangeRing)
  /**
   * 工事按「级」实例化（1.18.3 §14.3）：以前每个位各有贴花 / 底座 / 炮头 / 废墟四个网格，
   * 57 座工事就是约 171 次绘制；现在
   * - 贴花：每种状态材质一个批次（状态带不同的透明度，实例颜色表达不了，所以按材质分批；同屏通常 3–4 种）；
   * - 废墟：一个批次；
   * - 底座、炮头：每个级各一个批次，**用到才创建**，炮头每帧写实例矩阵（朝向 + 后坐力）。
   * 绘制次数 = 在场的不同级数 × 2 + 贴花状态数 + 1，与工事座数无关。拾取走射线与台面求交，不依赖这些网格。
   */
  const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow: boolean) => {
    const mesh = new THREE.InstancedMesh(geo, mat, TOWER_BATCH_CAP)
    mesh.name = name
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.castShadow = shadow
    mesh.receiveShadow = shadow
    root.add(mesh)
    return mesh
  }
  type PlateState = keyof typeof plateMats
  const plateBatches = Object.fromEntries(
    (Object.keys(plateMats) as PlateState[]).map((k) => [
      k,
      batch(plateGeo, plateMats[k], `工事/贴花/${k}`, false),
    ]),
  ) as Record<PlateState, THREE.InstancedMesh>
  const ruinBatch = batch(ruinGeo, vertexMat, '工事/废墟', true)
  const baseBatches = new Map<TierId, THREE.InstancedMesh>()
  const headBatches = new Map<TierId, THREE.InstancedMesh>()
  const tierBatch = (
    map: Map<TierId, THREE.InstancedMesh>,
    id: TierId,
    geo: THREE.BufferGeometry,
    label: string,
  ) => {
    let mesh = map.get(id)
    if (!mesh) {
      mesh = batch(geo, vertexMat, `工事/${label}/${id}`, true)
      map.set(id, mesh)
    }
    return mesh
  }
  const put = (mesh: THREE.InstancedMesh) => {
    if (mesh.count >= TOWER_BATCH_CAP) return
    mesh.setMatrixAt(mesh.count++, m4.compose(tmpP, tmpQ, tmpS))
  }
  /**
   * 海障（1.18.3 R3）：每种 × 完好 / 砸坏各一个批次，用到才创建；模型走 Codex 的 `OBSTACLE_MODELS`
   * （水线 y = 0、沿 +x 横向展开），转到海位的 `yaw` 横跨走廊。没注册的种类用一段灰盒。
   */
  const obstacleModels = new Map<ObstacleKind, SeaObstacleModel>()
  const obstacleModel = (kind: ObstacleKind): SeaObstacleModel => {
    let m = obstacleModels.get(kind)
    if (!m) {
      const build = Object.hasOwn(OBSTACLE_MODELS, kind) ? OBSTACLE_MODELS[kind] : undefined
      if (build) m = build()
      else {
        const geometry = paint(new THREE.BoxGeometry(6, 0.8, 0.6).translate(0, 0.2, 0), 0x6b7d8c)
        m = { geometry, broken: null, length: 6, width: 0.6, height: 0.6 }
      }
      track(m.geometry)
      if (m.broken) track(m.broken)
      obstacleModels.set(kind, m)
    }
    return m
  }
  const obstacleBatches = new Map<string, THREE.InstancedMesh>()
  const obstacleBatch = (kind: ObstacleKind, broken: boolean): THREE.InstancedMesh | null => {
    const key = `${kind}/${broken ? '砸坏' : '完好'}`
    let mesh = obstacleBatches.get(key)
    if (!mesh) {
      const model = obstacleModel(kind)
      const geo = broken ? model.broken : model.geometry
      // 砸坏后没有残骸模型（水雷炸了就没了）：不画。
      if (!geo) return null
      mesh = batch(geo, vertexMat, `海障/${key}`, false)
      obstacleBatches.set(key, mesh)
    }
    return mesh
  }
  const towerBatches = () => [
    ...Object.values(plateBatches),
    ruinBatch,
    ...baseBatches.values(),
    ...headBatches.values(),
    ...obstacleBatches.values(),
  ]

  // ---- 可建区域：选了工事之后，所有还能落位的格子铺一层淡绿（一个实例化批次） ----
  const cellList = buildableCells()
  const cellGeo = track(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2))
  const cellMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x7dffa0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  const cellMesh = new THREE.InstancedMesh(cellGeo, cellMat, Math.max(1, cellList.length))
  cellMesh.name = '可建区域'
  cellMesh.count = 0
  cellMesh.visible = false
  cellMesh.frustumCulled = false
  root.add(cellMesh)
  let cellKey = ''
  const refreshCells = (towerPads: readonly { x: number; z: number }[], key: string) => {
    if (key === cellKey) return
    cellKey = key
    let n = 0
    for (const cell of cellList) {
      if (towerPads.some((t) => Math.hypot(t.x - cell.x, t.z - cell.z) < GROUND_SPACING - 1e-6))
        continue
      cellMesh.setMatrixAt(
        n++,
        m4.compose(tmpP.set(cell.x, GROUND_Y + 0.12, cell.z), tmpQ.identity(), tmpS.setScalar(1)),
      )
    }
    cellMesh.count = n
    cellMesh.instanceMatrix.needsUpdate = true
  }

  // ---- 敌人：每种一个实例化批次，外加一批血条 ----
  // 船才有船模型；登陆兵（`ground`）单独用船员小人，见下面的 `marineMesh`。
  const boatKinds = (Object.keys(ENEMIES) as EnemyKind[]).filter((k) => !ENEMIES[k].ground)
  // 空中单位走 Codex 的 `AIR_MODELS`（机腹为原点）；没注册的用灰盒。机体进敌人批次，
  // 1.18.3 R6：旋翼 / 螺旋桨单独一个批次，按 `rotorPivot`、`rotorAxis` 每帧转（见 `airRotors`）。
  // `mast[1]` 借来当血条高度；`hardpoint` 放枪口火光。
  const airRotors = new Map<
    string,
    { mesh: THREE.InstancedMesh; pivot: THREE.Vector3; axis: THREE.Vector3; speed: number }
  >()
  const airHardpoints = new Map<string, THREE.Vector3>()
  const rotorBatch = (id: string, m: AirUnitModel, cap: number) => {
    airHardpoints.set(id, new THREE.Vector3(...m.hardpoint))
    if (!m.rotor || !m.rotorPivot) {
      m.rotor?.dispose()
      return
    }
    const mesh = new THREE.InstancedMesh(track(m.rotor), vertexMat, cap)
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.name = `旋翼/${id}`
    root.add(mesh)
    airRotors.set(id, {
      mesh,
      pivot: new THREE.Vector3(...m.rotorPivot),
      axis: m.rotorAxis === 'y' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0),
      // 直升机旋翼慢一点（看得清桨叶），螺旋桨快。
      speed: m.rotorAxis === 'y' ? 16 : 34,
    })
  }
  /** 上一帧的模拟状态：事件特效要按单位 id 找飞机（挂点火光）。 */
  let lastState: DefenseSim['state'] | null = null
  const rotorQ = new THREE.Quaternion()
  const rotorM = new THREE.Matrix4()
  const rotorT = new THREE.Matrix4()
  /** 把旋翼画在机体矩阵 `body` 上：机体 × 平移到轴心 × 绕轴转。 */
  const placeRotor = (id: string, body: THREE.Matrix4, t: number, phase: number) => {
    const r = airRotors.get(id)
    if (!r || r.mesh.count >= r.mesh.instanceMatrix.count) return
    rotorQ.setFromAxisAngle(r.axis, t * r.speed + phase)
    rotorT.makeRotationFromQuaternion(rotorQ).setPosition(r.pivot)
    r.mesh.setMatrixAt(r.mesh.count++, rotorM.multiplyMatrices(body, rotorT))
  }
  const airModel = (id: EnemyKind) => {
    const build = Object.hasOwn(AIR_MODELS, id) ? AIR_MODELS[id] : undefined
    if (!build) {
      const geometry = new THREE.BoxGeometry(2, 1, 1).translate(0, 0.5, 0)
      geometry.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(
          new Float32Array(geometry.getAttribute('position').count * 3).fill(0.55),
          3,
        ),
      )
      return { geometry: geometry.toNonIndexed(), mast: [0, 1.4, 0] as const }
    }
    const m = build()
    rotorBatch(id, m, MAX_ENEMIES)
    return { geometry: m.body, mast: [0, m.height + 0.6, 0] as const }
  }
  const boatModels = new Map<
    EnemyKind,
    { geometry: THREE.BufferGeometry; mast: readonly number[] }
  >(boatKinds.map((id) => [id, ENEMIES[id].domain === 'air' ? airModel(id) : getBoatModel(id)]))
  const enemyMeshes = {} as Record<EnemyKind, THREE.InstancedMesh>
  for (const kind of boatKinds) {
    const geo = track(boatModels.get(kind)!.geometry)
    const mesh = new THREE.InstancedMesh(geo, vertexMat, MAX_ENEMIES)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.name = `海盗/${ENEMIES[kind].name}`
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_ENEMIES * 3).fill(1),
      3,
    )
    enemyMeshes[kind] = mesh
    root.add(mesh)
  }

  // 登陆兵：甲板船员的举刀小人（姿势 1），一个实例化批次。
  const marineMesh = new THREE.InstancedMesh(crew.figures[1]!, vertexMat, MAX_ENEMIES)
  marineMesh.count = 0
  marineMesh.frustumCulled = false
  marineMesh.castShadow = true
  marineMesh.name = '海盗/登陆兵'
  marineMesh.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(MAX_ENEMIES * 3).fill(1),
    3,
  )
  root.add(marineMesh)
  const MARINE_SCALE = 1.25
  // 1.18.3 R5：登陆兵变种（盾兵、工兵、重装兵）各一个批次，模型走 Codex 的 `SOLDIER_MODELS`（行进姿势）；
  // 没注册的退回普通登陆兵的小人。用到才显示。
  const soldierFigure = (id: string, pose: 0 | 1 | 2): THREE.BufferGeometry => {
    const build = Object.hasOwn(SOLDIER_MODELS, id) ? SOLDIER_MODELS[id] : undefined
    if (!build) return crew.figures[Math.min(pose, crew.figures.length - 1)]!
    const model = build()
    model.figures.forEach((g, i) => (i === pose ? track(g) : g.dispose()))
    return model.figures[pose]!
  }
  const groupMesh = (geo: THREE.BufferGeometry, name: string, cap: number) => {
    const mesh = new THREE.InstancedMesh(geo, vertexMat, cap)
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const variantMeshes: Partial<Record<EnemyKind, THREE.InstancedMesh>> = {}
  for (const kind of ['shieldman', 'engineer', 'heavy'] as const) {
    const mesh = groupMesh(soldierFigure(kind, 1), `海盗/${ENEMIES[kind].name}`, MAX_ENEMIES)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENEMIES * 3).fill(1), 3)
    variantMeshes[kind] = mesh
  }
  // 1.18.3 R5：我方守备队士兵（民兵 / 火枪兵 / 机枪手，站岗与攻击两种姿势）与战斗艇，各一个小批次。
  const GUARD_OF: Partial<Record<TierId, string>> = {
    militia: 'guard1',
    musketeers: 'guard2',
    mgsquad: 'guard3',
  }
  const guardMeshes = new Map<string, THREE.InstancedMesh>()
  for (const [tier, id] of Object.entries(GUARD_OF))
    for (const pose of [0, 2] as const)
      guardMeshes.set(`${tier}/${pose}`, groupMesh(soldierFigure(id!, pose), `守备队/${tier}/${pose}`, 24))
  const fleetMeshes = new Map<string, THREE.InstancedMesh>()
  for (const kind of ['guardboat', 'gunsloop', 'torpedoboat'] as const)
    fleetMeshes.set(kind, groupMesh(track(getBoatModel(kind).geometry), `舰队/${kind}`, 4))
  // 1.18.3 R6：我方航空队（双翼机、直升机），机体与旋翼各一个小批次。
  const PLANE_MODEL: Record<WingKind, string> = { biplane: 'ourbiplane', heli: 'ourheli' }
  // 同时最多画几架（每种）：4 座机场就满了，再多的不画（面数预算贴线，见 defenseRender.test 最坏情形）。
  const PLANE_CAP = 4
  const planeMeshes = new Map<string, THREE.InstancedMesh>()
  for (const [wing, id] of Object.entries(PLANE_MODEL)) {
    const m = AIR_MODELS[id]!()
    planeMeshes.set(wing, groupMesh(track(m.body), `航空队/${wing}`, PLANE_CAP))
    rotorBatch(id, m, PLANE_CAP)
  }
  /** 飞机的挂点在世界里的位置（枪口火光）。 */
  const hardpointWorld = (id: string, x: number, y: number, z: number, yaw: number) => {
    const hp = airHardpoints.get(id)
    if (!hp) return { x, y, z }
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    return { x: x + hp.x * c + hp.z * s, y: y + hp.y, z: z - hp.x * s + hp.z * c }
  }
  const planeY = (u: { x: number; z: number; alt?: number }) =>
    Math.max(GROUND_Y + (u.alt ?? 0), walkY(u.x, u.z) + 0.25 + Math.min(u.alt ?? 0, 1))

  // ---- 炮弹 ----
  const projectileMeshes = {} as Record<WeaponKind, THREE.InstancedMesh>
  const shellMat = track(new THREE.MeshStandardMaterial({ vertexColors: false, roughness: 0.6 }))
  const projectileKinds: WeaponKind[] = ['arrow', 'bolt', 'shell', 'bullet']
  for (const kind of projectileKinds) {
    let geo: THREE.BufferGeometry
    if (kind === 'shell') geo = new THREE.SphereGeometry(0.3, 6, 4)
    else if (kind === 'bullet') geo = new THREE.BoxGeometry(1.0, 0.09, 0.09)
    else {
      const shaft = new THREE.BoxGeometry(kind === 'bolt' ? 1.8 : 1.3, 0.09, 0.09)
      const tip = new THREE.ConeGeometry(kind === 'bolt' ? 0.22 : 0.16, 0.4, 4)
      tip.rotateZ(-Math.PI / 2).translate(kind === 'bolt' ? 1 : 0.75, 0, 0)
      geo = mergeGeometries([shaft, tip])!
      shaft.dispose()
      tip.dispose()
    }
    const mesh = new THREE.InstancedMesh(track(geo), shellMat, MAX_SHELLS)
    mesh.name = `弹道/${kind}`
    mesh.count = 0
    mesh.frustumCulled = false
    projectileMeshes[kind] = mesh
    root.add(mesh)
  }

  // ---- 经济单位（1.18.0 E2）：补给包 / 巡逻车 / 巡逻艇 / 战利品箱（含艇上货物）/ 打捞点，各一个实例化批次 ----
  // 共用 vertexMat，不新增材质；没有实例的批次 visible=false（预算按可见网格算）。
  const unitBatch = (geo: THREE.BufferGeometry, cap: number, name: string, shadow: boolean) => {
    const mesh = new THREE.InstancedMesh(track(geo), vertexMat, cap)
    mesh.count = 0
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.castShadow = shadow
    mesh.name = name
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3)
    root.add(mesh)
    return mesh
  }
  const packMesh = unitBatch(packGeometry(), UNIT_CAP.packs, '补给包', false)
  const carMesh = unitBatch(carGeometry(), UNIT_CAP.cars, '巡逻车', true)
  const boatMesh = unitBatch(patrolBoatGeometry(), UNIT_CAP.boats, '巡逻艇', true)
  const crateMesh = unitBatch(
    crateGeometry(),
    UNIT_CAP.crates + UNIT_CAP.boats * CARGO_MAX,
    '战利品箱',
    false,
  )
  const wreckMesh = unitBatch(wreckMarkerGeometry(), UNIT_CAP.wrecks, '打捞点', false)
  // 「可以点」的提示圈：非战斗阶段，每只漂着的战利品箱外面一圈缓缓呼吸的金色细环。
  const crateRingMesh = new THREE.InstancedMesh(
    track(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xffe27a,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    ),
    UNIT_CAP.crates,
  )
  crateRingMesh.frustumCulled = false
  crateRingMesh.count = 0
  crateRingMesh.name = '可打捞提示'
  root.add(crateRingMesh)
  interface UnitView {
    x: number
    z: number
    yaw: number
    speed: number
    bounce: number
    travel: number
  }
  const carViews = new Map<string, UnitView>()
  const boatViews = new Map<string, UnitView>()
  const hashYaw = (id: number) => {
    const h = Math.sin(id * 91.7 + 3.1) * 43758.5453
    return (h - Math.floor(h)) * Math.PI * 2
  }
  const smoothView = (
    views: Map<string, UnitView>,
    id: string,
    x: number,
    z: number,
    dx: number,
    dz: number,
    dt: number,
    turn: number,
  ): UnitView => {
    let v = views.get(id)
    if (!v) {
      v = { x, z, yaw: Math.atan2(-dz, dx), speed: 0, bounce: 0, travel: 0 }
      views.set(id, v)
      return v
    }
    const k = Math.min(1, dt * 10)
    const nx = v.x + (x - v.x) * k,
      nz = v.z + (z - v.z) * k
    if (dt > 0) v.speed += (Math.hypot(nx - v.x, nz - v.z) / dt - v.speed) * Math.min(1, dt * 6)
    v.x = nx
    v.z = nz
    if (Math.hypot(dx, dz) > 0.01) {
      const want = Math.atan2(-dz, dx)
      const d = Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw))
      v.yaw += d * Math.min(1, dt * turn)
    }
    v.bounce = Math.max(0, v.bounce - dt)
    return v
  }
  const unitM = new THREE.Matrix4()
  const unitLocal = new THREE.Matrix4()
  const unitQ = new THREE.Quaternion()
  const unitQ2 = new THREE.Quaternion()
  const unitP = new THREE.Vector3()
  const unitS = new THREE.Vector3()
  const unitColor = new THREE.Color()
  const xAxis = new THREE.Vector3(1, 0, 0)
  const finishBatch = (mesh: THREE.InstancedMesh, count: number) => {
    mesh.count = count
    mesh.visible = count > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  const updateLogistics = (
    L: Readonly<LogisticsState>,
    dt: number,
    time: number,
    collectable: boolean,
  ) => {
    // 补给包：地上的小包；出现时弹出，寿命末段闪烁变暗并缩小。
    let n = 0
    for (const pack of L.packs) {
      if (n >= UNIT_CAP.packs) break
      const left = ECONOMY.pack.life - pack.age
      const pop = Math.min(1, pack.age / 0.35)
      let scale = 1 - (1 - pop) * (1 - pop)
      let shade = 1
      if (left < PACK_BLINK) {
        const rate = 2.5 + (PACK_BLINK - left) * 0.5
        shade = Math.sin(time * Math.PI * 2 * rate) > -0.2 ? 1 : 0.4
        scale *= 0.85 + 0.15 * Math.max(0, left / PACK_BLINK)
      }
      unitQ.setFromAxisAngle(yAxis, hashYaw(pack.id))
      unitP.set(pack.x, GROUND_Y + 0.02, pack.z)
      unitS.setScalar(Math.max(0.001, scale))
      packMesh.setMatrixAt(n, unitM.compose(unitP, unitQ, unitS))
      packMesh.setColorAt(n, unitColor.setRGB(shade, shade, shade))
      n++
    }
    finishBatch(packMesh, n)
    // 巡逻车：在补给站里（home）不画；朝向跟着速度方向，收包时弹一下。
    n = 0
    const seenCars = new Set<string>()
    for (const car of L.cars) {
      if (car.mode === 'home') continue
      if (n >= UNIT_CAP.cars) break
      seenCars.add(car.id)
      const v = smoothView(carViews, car.id, car.x, car.z, car.dx, car.dz, dt, 8)
      const hop = v.bounce > 0 ? Math.abs(Math.sin((1 - v.bounce / 0.5) * Math.PI * 2)) * 0.25 : 0
      unitQ.setFromAxisAngle(yAxis, v.yaw)
      unitP.set(
        v.x,
        cliffHeightAt(v.x, v.z) + 0.02 + hop + Math.sin(time * 9 + n) * 0.02 * Math.min(1, v.speed),
        v.z,
      )
      unitS.setScalar(1)
      carMesh.setMatrixAt(n, unitM.compose(unitP, unitQ, unitS))
      carMesh.setColorAt(n, unitColor.setRGB(1, 1, 1))
      n++
    }
    for (const id of carViews.keys()) if (!seenCars.has(id)) carViews.delete(id)
    finishBatch(carMesh, n)
    // 战利品箱（先画水面上的，再接艇上的货物）：漂着、起伏；寿命最后 15% 下沉、变暗、缩小。
    let crates = 0
    let rings = 0
    for (const crate of L.crates) {
      if (crates >= UNIT_CAP.crates) break
      const u = Math.min(1, crate.age / ECONOMY.loot.life)
      const sink = Math.max(0, (u - 0.85) / 0.15)
      unitQ.setFromAxisAngle(yAxis, hashYaw(crate.id))
      unitQ.multiply(unitQ2.setFromAxisAngle(zAxis, Math.sin(time * 1.3 + crate.id) * 0.08))
      unitQ.multiply(unitQ2.setFromAxisAngle(xAxis, Math.sin(time * 1.1 + crate.id * 2) * 0.06))
      unitP.set(
        crate.x,
        WATER_Y + 0.08 + Math.sin(time * 1.6 + crate.id * 1.3) * 0.09 - sink * 0.7,
        crate.z,
      )
      unitS.setScalar(1 - sink * 0.3)
      crateMesh.setMatrixAt(crates, unitM.compose(unitP, unitQ, unitS))
      if (collectable && sink < 0.5) {
        // 提示圈：贴水面，随呼吸微微放大缩小；箱子快沉时不再提示。
        unitP.set(crate.x, WATER_Y + 0.2, crate.z)
        unitS.setScalar(2.05 + Math.sin(time * 3 + crate.id) * 0.16)
        crateRingMesh.setMatrixAt(rings++, unitM.compose(unitP, unitQ2.identity(), unitS))
      }
      const shade = 1 - sink * 0.55
      crateMesh.setColorAt(crates, unitColor.setRGB(shade, shade, shade))
      crates++
    }
    crateRingMesh.count = rings
    crateRingMesh.instanceMatrix.needsUpdate = true
    // 巡逻艇 + 艇上货物（复用战利品箱几何、缩小后码在前甲板）。
    n = 0
    let total = crates
    const seenBoats = new Set<string>()
    for (const boat of L.boats) {
      if (boat.mode === 'docked') continue
      if (n >= UNIT_CAP.boats) break
      seenBoats.add(boat.id)
      const v = smoothView(boatViews, boat.id, boat.x, boat.z, boat.dx, boat.dz, dt, 3)
      const collecting = boat.mode === 'collect'
      // 收集时：船尾吊杆放下去捞——整船随节拍轻轻点头、横倾。
      const pitch = collecting ? Math.sin(time * 3.2 + n) * 0.07 : Math.sin(time * 1.5 + n) * 0.02
      const roll = collecting
        ? Math.sin(time * 2.1 + n) * 0.05
        : Math.sin(time * 1.1 + n * 2) * 0.015
      unitQ.setFromAxisAngle(yAxis, v.yaw)
      unitQ.multiply(unitQ2.setFromAxisAngle(zAxis, pitch))
      unitQ.multiply(unitQ2.setFromAxisAngle(xAxis, roll))
      unitP.set(v.x, WATER_Y + 0.1 + Math.sin(time * 1.7 + n * 2) * 0.05, v.z)
      unitS.setScalar(1)
      const hullM = unitM.compose(unitP, unitQ, unitS)
      boatMesh.setMatrixAt(n, hullM)
      boatMesh.setColorAt(n, unitColor.setRGB(1, 1, 1))
      const cargo = Math.min(CARGO_MAX, boat.cargo.length)
      for (let k = 0; k < cargo; k++) {
        const slot = CARGO_SLOTS[k]!
        unitLocal.compose(
          unitP.set(slot[0], slot[1], slot[2]),
          unitQ2.identity(),
          unitS.setScalar(0.38),
        )
        crateMesh.setMatrixAt(total, unitLocal.premultiply(hullM))
        crateMesh.setColorAt(total, unitColor.setRGB(1, 1, 1))
        total++
      }
      // 尾浪：走起来才留沫（共用尾浪池）。
      v.travel += v.speed * dt
      if (v.speed > 0.8 && v.travel >= BOAT_TRAIL_SPACING) {
        v.travel = 0
        spawnFoam(v.x, v.z, v.yaw, -3, 0, 0.7, 0)
        spawnFoam(v.x, v.z, v.yaw, -2.2, -0.9, 0.42, -0.25)
        spawnFoam(v.x, v.z, v.yaw, -2.2, 0.9, 0.42, 0.25)
      }
      n++
    }
    for (const id of boatViews.keys()) if (!seenBoats.has(id)) boatViews.delete(id)
    finishBatch(boatMesh, n)
    finishBatch(crateMesh, total)
    // 打捞点：激活的才画（浮标 + 断桅），顶灯按固定频率闪；已捞过的不画。
    n = 0
    for (const wreck of L.wrecks) {
      if (!wreck.active || wreck.done) continue
      if (n >= UNIT_CAP.wrecks) break
      unitQ.setFromAxisAngle(yAxis, hashYaw(wreck.id + 7))
      unitQ.multiply(unitQ2.setFromAxisAngle(zAxis, Math.sin(time * 1.2 + wreck.id) * 0.06))
      unitP.set(wreck.x, WATER_Y + Math.sin(time * 1.4 + wreck.id) * 0.08, wreck.z)
      unitS.setScalar(1)
      wreckMesh.setMatrixAt(n, unitM.compose(unitP, unitQ, unitS))
      const on = (time * WRECK_FLASH_HZ + wreck.id * 0.37) % 1 < 0.2
      const lit = on ? 1.9 : 0.85
      wreckMesh.setColorAt(n, unitColor.setRGB(lit, lit, lit))
      n++
    }
    finishBatch(wreckMesh, n)
  }

  // ---- 特效点云（细圆点） ----
  const fxPos = new Float32Array(MAX_FX * 3)
  const fxCol = new Float32Array(MAX_FX * 3)
  const fxGeo = track(new THREE.BufferGeometry())
  fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3))
  fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3))
  fxGeo.setDrawRange(0, 0)
  const fxMat = track(
    new THREE.PointsMaterial({
      size: 4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  )
  fxMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif (length(gl_PointCoord - vec2(0.5)) > 0.5) discard;',
    )
  }
  const fxPoints = new THREE.Points(fxGeo, fxMat)
  fxPoints.frustumCulled = false
  fxPoints.name = '特效'
  root.add(fxPoints)
  const fx: Fx[] = []
  const burst = (
    x: number,
    y: number,
    z: number,
    count: number,
    rgb: readonly [number, number, number],
    up: number,
    spread: number,
  ) => {
    for (let i = 0; i < count && fx.length < MAX_FX; i++) {
      const a = (i / count) * Math.PI * 2 + i * 0.37
      const sp = spread * (0.4 + ((i * 7) % 5) / 5)
      fx.push({
        x,
        y,
        z,
        vx: Math.cos(a) * sp,
        vy: up * (0.6 + ((i * 3) % 4) / 4),
        vz: Math.sin(a) * sp,
        life: 0,
        max: 0.6 + ((i * 5) % 4) * 0.12,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
      })
    }
  }

  let smokeAcc = 0
  const ember = (x: number, y: number, z: number): Fx => ({
    x: x + (Math.random() - 0.5) * 1.2,
    y,
    z: z + (Math.random() - 0.5) * 1.2,
    vx: (Math.random() - 0.5) * 0.8,
    vy: 1.6 + Math.random() * 1.4,
    vz: (Math.random() - 0.5) * 0.8,
    life: 0,
    max: 0.6 + Math.random() * 0.4,
    r: 1,
    g: 0.42 + Math.random() * 0.25,
    b: 0.12,
    grav: 1.5,
  })

  const tmpQ = new THREE.Quaternion()
  const tmpS = new THREE.Vector3()
  const tmpP = new THREE.Vector3()
  const yAxis = new THREE.Vector3(0, 1, 0)
  const zAxis = new THREE.Vector3(0, 0, 1)
  const color = new THREE.Color()

  return {
    root,
    pushEvents(events) {
      for (const e of events) {
        if (e.type === 'income') {
          // 收入反馈：只在有位置的收入处给一小团细圆点（不拖尾、不加光晕）；passive 没有位置不画。
          if (e.x === undefined || e.z === undefined) continue
          const n = 6 + Math.min(8, Math.round(e.amount / 8))
          if (e.source === 'pack') {
            burst(e.x, GROUND_Y + 0.9, e.z, n, [1, 0.82, 0.3], 3.2, 1.6)
            // 离得最近的巡逻车弹一下（收包动作）。
            let best: UnitView | null = null,
              bestD = 36
            for (const v of carViews.values()) {
              const d = (v.x - e.x) ** 2 + (v.z - e.z) ** 2
              if (d < bestD) {
                bestD = d
                best = v
              }
            }
            if (best) (best as UnitView).bounce = 0.5
          } else if (e.source === 'salvage')
            burst(e.x, WATER_Y + 1.1, e.z, n, [0.4, 0.9, 1], 3.4, 1.8)
          else if (e.source === 'passive')
            burst(e.x, GROUND_Y + 0.9, e.z, n, [0.55, 1, 0.5], 3, 1.4)
          continue
        }
        if (e.type === 'shot' && (e.plane !== undefined || e.enemy !== undefined)) {
          // 1.18.3 R6：飞机开火——火光放在模型的挂点上（细圆点，不加烟）。
          const u = e.plane !== undefined ? lastState?.units.find((x) => x.id === e.plane) : undefined
          const en = e.enemy !== undefined ? lastState?.enemies.find((x) => x.id === e.enemy) : undefined
          let at = { x: e.x, y: GROUND_Y + e.y, z: e.z }
          if (u) at = hardpointWorld(PLANE_MODEL[u.type as WingKind], u.x, planeY(u), u.z, u.yaw)
          else if (en) {
            const p = enemyPose(en)
            at = hardpointWorld(en.kind, p.x, GROUND_Y + e.y, p.z, Math.atan2(-p.dz, p.dx))
          }
          burst(at.x, at.y, at.z, 5, [1, 0.85, 0.5], 3, 1.2)
        } else if (e.type === 'shot' && (e.weapon === 'shell' || e.weapon === 'bullet')) {
          burst(e.x, GROUND_Y + e.y, e.z, 8, [1, 0.85, 0.5], 4, 3)
          burst(e.x, GROUND_Y + e.y, e.z, 5, [0.75, 0.75, 0.75], 2, 1.4)
        } else if (e.type === 'salvo') {
          // 1.18.3 R6 指挥链齐射：作战中心上空一圈金色细点（号令信号）。
          burst(e.x, GROUND_Y + 6, e.z, 14, [1, 0.85, 0.35], 5, 1.6)
        } else if (e.type === 'enemyShot') {
          burst(e.x, 1.2, e.z, 4, e.weapon === 'shell' ? [1, 0.65, 0.2] : [0.9, 0.8, 0.55], 1, 0.5)
        } else if (e.type === 'broadside' && (e.small || e.missile)) {
          // 1.18.3 R4 / M-R4：护卫舰的小舷炮从两舷炮位冒火光，决战导弹从第三幕母船的导弹点冒（模型没给就从船中心）。
          for (const p of muzzlePoints(e.x, e.z, !!e.missile))
            burst(p.x, p.y, p.z, e.missile ? 8 : 5, e.missile ? [1, 0.55, 0.2] : [1, 0.8, 0.45], 3, 1.2)
        } else if (e.type === 'broadside') {
          // 舷炮：母船舷侧一团细小的火光与烟（保持细圆点，不拖尾）。
          burst(e.x, 3, e.z, 8, [1, 0.8, 0.45], 3, 2)
          burst(e.x, 3, e.z, 5, [0.7, 0.7, 0.7], 1.6, 1.4)
        } else if (e.type === 'blast') {
          // 火船自爆：火球 + 黑烟，范围比炮弹命中大。
          burst(e.x, WATER_Y + 1.2, e.z, 22, [1, 0.55, 0.15], 8, 3.6)
          burst(e.x, WATER_Y + 1.6, e.z, 14, [0.26, 0.25, 0.24], 4, 2)
        } else if (e.type === 'splash') {
          if (e.weapon !== 'shell') {
            burst(e.x, WATER_Y + 0.5, e.z, 5, e.hit ? [0.8, 0.65, 0.4] : [0.7, 0.9, 1], 2, 1)
          } else if (e.hit) {
            // 命中：火球 + 黑烟 + 碎片，比落水更猛。
            burst(e.x, WATER_Y + 1, e.z, 16, [1, 0.72, 0.2], 7, 3.4)
            burst(e.x, WATER_Y + 1.4, e.z, 10, [1, 0.35, 0.12], 5, 2.2)
            burst(e.x, WATER_Y + 1.6, e.z, 10, [0.28, 0.27, 0.26], 3.4, 1.6)
          } else burst(e.x, WATER_Y + 0.3, e.z, 12, [0.9, 0.97, 1], 6, 2.4)
        } else if (e.type === 'kill') {
          burst(e.x, WATER_Y + 0.5, e.z, 18, [0.7, 0.88, 1], 5, 2.4)
          burst(e.x, WATER_Y + 0.6, e.z, 14, [0.55, 0.38, 0.22], 6, 3.4)
        } else if (e.type === 'landed') burst(e.x, WATER_Y + 1, e.z, 14, [1, 0.35, 0.3], 4, 3)
        else if (e.type === 'raid')
          // 总部被攻击：红色火星溅在总部台座上；船在滩头洗劫：金色。
          if (e.hq) burst(e.x, GROUND_Y + 2, e.z, 12, [1, 0.3, 0.2], 5, 3)
          else burst(e.x, WATER_Y + 3, e.z, 16, [1, 0.8, 0.25], 6, 3)
        else if (e.type === 'towerHit') {
          const node = padSpots.get(e.padId)
          if (node) burst(node.x, node.y + 2.2, node.z, 10, [1, 0.6, 0.25], 3, 2)
        } else if (e.type === 'broadsideReady') {
          // 舷炮预备（R4.5）：舷侧先冒一小团灰烟，提示"要开炮了"。
          burst(e.x, 3, e.z, 10, [0.62, 0.62, 0.6], 1.2, 1.6)
        } else if (e.type === 'harass') {
          // 反舰导弹骚扰命中母船（R4.3）：火光 + 甲板碎片。
          burst(e.x, 4, e.z, 18, [1, 0.6, 0.2], 6, 3)
          burst(e.x, 4.5, e.z, 10, [0.45, 0.33, 0.22], 5, 2.6)
        } else if (e.type === 'shipSunk') {
          // 护卫舰 / 母船沉没（R4）：大团水花与浓烟，母船更大。
          const k = e.mother ? 2.2 : 1
          burst(e.x, WATER_Y + 1, e.z, Math.round(24 * k), [0.75, 0.9, 1], 6 * k, 3.4 * k)
          burst(e.x, WATER_Y + 2, e.z, Math.round(16 * k), [0.3, 0.29, 0.28], 4, 2.4 * k)
        } else if (e.type === 'obstacleBroken') {
          // 海障被砸开：木屑与水花（细圆点）。
          burst(e.x, WATER_Y + 0.8, e.z, 16, [0.55, 0.4, 0.24], 4, 3)
          burst(e.x, WATER_Y + 0.4, e.z, 10, [0.85, 0.95, 1], 5, 2)
        } else if (e.type === 'towerDown') {
          const node = padSpots.get(e.padId)
          if (node) burst(node.x, node.y + 1.6, node.z, 28, [0.35, 0.33, 0.3], 5, 3)
        }
      }
    },
    update(sim, extra, dt, selectedPad, armed) {
      const state = sim.state
      lastState = state
      const c = state.commander
      refreshDashes(
        c.act,
        // 没有侦察设施时，出击之前不把主攻航线标红（1.18.3 §7.3）。
        sim.targetKnown() ? c.prongs.map((p) => p.corridor) : [],
      )
      const time = performance.now() / 1000
      updateLogistics(state.logistics, dt, time, sim.canCollectCrates())
      {
        const m = state.mothership
        // 决战里母船可能掉头走近路（`dir = -1`）：船头朝航向。
        const ahead = m.s + m.dir * m.v * extra
        let a = map.ringPoint(ahead),
          b = map.ringPoint(ahead + 2 * m.dir)
        // 决战（1.18.3 R4.4）：开进登陆口的泊位时沿走廊走，船头一直朝里（退出来是倒车）。
        let inshore = m.inshore
        if (m.berth) {
          const k = map.corridors.find((x) => x.id === m.berth!.corridor)
          if (k) {
            const route = buildRoute(k.id, k.points)
            const p = routePose(route, m.berth.d)
            const q = routePose(route, Math.min(route.length, m.berth.d + 2))
            a = { x: p.x, z: p.z }
            b = q.x === p.x && q.z === p.z ? { x: p.x + Math.cos(shipYaw), z: p.z - Math.sin(shipYaw) } : q
            inshore = 0
          }
        }
        const target = Math.atan2(-(b.z - a.z), b.x - a.x)
        // 环线是平滑闭合曲线、只朝前开，船头跟着切线慢慢转（大船转向慢）。
        if (!Number.isFinite(shipYaw)) shipYaw = target
        const diff = Math.atan2(Math.sin(target - shipYaw), Math.cos(target - shipYaw))
        shipYaw += diff * Math.min(1, dt * 0.9)
        const bob = Math.sin(time * 0.6) * 0.06
        // 决战里船体打到零：慢慢侧倾下沉（R4.4）。
        if (state.phase === 'victory' && m.hp <= 0) motherSink = Math.min(1, motherSink + dt / 6)
        else motherSink = 0
        mothership.position.set(
          a.x + m.inshoreDir[0] * inshore,
          WATER_Y + bob - motherSink * 9,
          a.z + m.inshoreDir[1] * inshore,
        )
        mothership.rotation.set(
          Math.sin(time * 0.45) * 0.008 + motherSink * 0.5,
          shipYaw,
          Math.sin(time * 0.37) * 0.014 + motherSink * 0.15,
        )
        // 帆被烧光（R4.1）：模型把帆单独给出时藏起来；没给就维持原样（契约里是可选字段）。
        if (sailMesh) sailMesh.visible = m.sails > 0.02
        shipBars.length = 0
        if (m.hp < m.maxHp && m.hp > 0)
          shipBars.push({
            x: mothership.position.x,
            z: mothership.position.z,
            y: 15,
            f: m.hp / m.maxHp,
            w: 3,
          })
        rig.rotation.x = Math.sin(time * 0.7) * 0.012
        flag.rotation.y = Math.sin(time * 2.1) * 0.25
        if (era !== c.act) setEra(c.act)
        deckBoats.count = Math.min(m.stock, deckSlots.length)
        // 船员：各站各的位，轻轻晃动；集结与出击时更忙（举刀的挥动、拉缆的前后）。
        {
          const busy = c.phase === 'muster' || c.phase === 'assault' ? 1 : 0.35
          const counts = crewMeshes.map(() => 0)
          const slots = ship.crewSlots ?? []
          slots.forEach((slot, i) => {
            const pose = Math.min(slot.pose, crewMeshes.length - 1)
            const mesh = crewMeshes[pose]!
            if (counts[pose]! >= 16) return
            const swing = Math.sin(time * (1.4 + (i % 3) * 0.4) + i * 1.7)
            const turn = pose === 0 ? Math.sin(time * 0.35 + i) * 0.5 : swing * 0.18 * busy
            tmpQ.setFromAxisAngle(yAxis, slot.facing + turn)
            tmpP.set(
              slot.at[0],
              slot.at[1] + (pose === 1 ? Math.abs(swing) * 0.12 * busy : 0),
              slot.at[2],
            )
            tmpS.setScalar(CREW_SCALE)
            mesh.setMatrixAt(counts[pose]!++, m4.compose(tmpP, tmpQ, tmpS))
          })
          crewMeshes.forEach((mesh, i) => {
            mesh.count = counts[i]!
            mesh.instanceMatrix.needsUpdate = true
          })
        }
        // 浪的大小跟着平滑过的真实航速（模拟里的 v），停下来慢慢收掉。
        if (dt > 0) wakeSpeed += (m.v - wakeSpeed) * (1 - Math.exp(-dt * 1.5))
        const ratio = Math.min(1.6, wakeSpeed / COMMANDER.cruiseSpeed)
        trailTravel += wakeSpeed * dt
        if (ratio > 0.12 && trailTravel >= TRAIL_SPACING) {
          trailTravel = 0
          const k = 0.6 + 0.5 * Math.min(1, ratio)
          const jitter = Math.sin(trailCount * 1.7) * 0.6
          spawnFoam(a.x, a.z, shipYaw, -halfL + 0.2, -1.4, 1.15 * k, -0.18)
          spawnFoam(a.x, a.z, shipYaw, -halfL + 0.2, 1.4, 1.15 * k, 0.18)
          spawnFoam(a.x, a.z, shipYaw, -halfL - 1.2, jitter, 1.4 * k, 0)
          spawnFoam(a.x, a.z, shipYaw, halfL * 0.45, -halfW - 0.4, 0.8 * k, -0.3)
          spawnFoam(a.x, a.z, shipYaw, halfL * 0.45, halfW + 0.4, 0.8 * k, 0.3)
        }
        bowWave.visible = ratio > 0.04
        if (bowWave.visible) {
          const pulse = 1 + 0.06 * Math.sin(time * 2.3)
          bowPivot.position.y = -bob
          bowWave.position.set(0, 0.06, halfL + 0.9)
          bowWave.scale.set((5 + ratio * 2) * pulse, 1, 5 + 7 * Math.min(1, ratio))
        }

        // 护卫舰：编队时在母船后面左右错开，脱离编队后走中线；船头跟着航向慢慢转。
        if (escortEra !== c.act) {
          escortModel.geometry.dispose()
          escortModel = ESCORT_MODELS[c.act]()
          emesh.geometry = escortModel.geometry
          escortEra = c.act
        }
        emesh.count = 0
        m.escorts.forEach((e, k) => {
          // 被击沉的护卫舰（R4.2）：下沉动画放完就不画。
          if (e.sunk && e.sink >= 1) return
          const view = (escortView[k] ??= { yaw: NaN, lat: 0, travel: 0 })
          const es = e.s + (e.mode === 'station' ? 0 : e.dir * e.v * extra)
          const p = map.ringPoint(es),
            q = map.ringPoint(es + e.dir * 2)
          const want = Math.atan2(-(q.z - p.z), q.x - p.x)
          if (!Number.isFinite(view.yaw)) view.yaw = want
          if (e.v > 0.05 || e.mode === 'follow') {
            const d = Math.atan2(Math.sin(want - view.yaw), Math.cos(want - view.yaw))
            view.yaw += d * Math.min(1, dt * 1.4)
          }
          const latTarget = e.mode === 'follow' ? (k % 2 ? -7 : 7) : 0
          view.lat += (latTarget - view.lat) * Math.min(1, dt * 0.4)
          const tx = (q.x - p.x) / 2,
            tz = (q.z - p.z) / 2
          const x = p.x - tz * view.lat * e.dir,
            z = p.z + tx * view.lat * e.dir
          tmpQ.setFromAxisAngle(yAxis, view.yaw)
          tmpP.set(x, WATER_Y + 0.1 + Math.sin(time * 1.6 + k * 2.1) * 0.07 - e.sink * 4, z)
          tmpS.setScalar(1)
          emesh.setMatrixAt(emesh.count++, m4.compose(tmpP, tmpQ, tmpS))
          if (!e.sunk && e.hp < e.maxHp) shipBars.push({ x, z, y: 6, f: e.hp / e.maxHp, w: 1 })
          escortPoses[k] = { x, z, yaw: view.yaw }
          view.travel += e.v * dt
          if (e.v > 0.4 && view.travel >= ESCORT_TRAIL_SPACING) {
            view.travel = 0
            const L = escortModel.length
            spawnFoam(x, z, view.yaw, -L * 0.5, 0, 0.75, 0)
            spawnFoam(x, z, view.yaw, L * 0.25, -escortModel.width * 0.4, 0.45, -0.25)
            spawnFoam(x, z, view.yaw, L * 0.25, escortModel.width * 0.4, 0.45, 0.25)
          }
        })
        emesh.instanceMatrix.needsUpdate = true

        // 留在水面上的白沫：慢慢散开、缩小，到寿命就收掉。
        trail.forEach((slot, i) => {
          if (!slot.on) {
            trailMesh.setMatrixAt(i, zero)
            return
          }
          slot.age += dt
          const u = slot.age / TRAIL_LIFE
          if (u >= 1) {
            slot.on = false
            trailMesh.setMatrixAt(i, zero)
            return
          }
          slot.x += slot.vx * dt
          slot.z += slot.vz * dt
          const sc = slot.size * (0.55 + 1.1 * Math.sqrt(u)) * (1 - u * u)
          tmpQ.setFromAxisAngle(yAxis, slot.yaw + slot.age * 0.1)
          tmpP.set(slot.x, WATER_Y + 0.04 + (i % 6) * 0.004, slot.z)
          tmpS.setScalar(sc)
          trailMesh.setMatrixAt(i, m4.compose(tmpP, tmpQ, tmpS))
        })
        trailMesh.instanceMatrix.needsUpdate = true
      }
      // 炮位 / 工事
      rangeRing.visible = false
      // 已选好工事、等着点空位时，空位贴花轻轻呼吸，提示"点这里落位"。
      if (armed) plateMats.armed.opacity = 0.7 + 0.3 * Math.sin(performance.now() / 260)
      let bars = 0
      // 要画的位：固定位 + 已经建了工事的地面位 + 当前选中的格子；其它地面位的节点不留。
      const present = new Set<string>(PADS.map((p) => p.id))
      for (const id of state.towers.keys()) present.add(id)
      if (selectedPad) present.add(selectedPad)
      padSpots.clear()
      for (const mesh of towerBatches()) mesh.count = 0
      // 可建区域覆盖层：只在选了工事等着落位时显示；已建工事周围放不下的格子不画。
      // 海障链建在海位上，不铺地面的可建格。
      cellMesh.visible = !!armed && armed !== 'obstacle'
      if (cellMesh.visible) {
        const taken = [...state.towers.keys()].flatMap((id) => sim.getPad(id) ?? [])
        refreshCells(taken, [...state.towers.keys()].join('|'))
      }
      for (const id of present) {
        const pad = sim.getPad(id)
        // 海位在下面单独画（贴在水面上）。
        if (!pad || pad.site === 'sea') continue
        const scale = pad.scale ?? 1
        const y = GROUND_Y + (pad.lift ?? 0)
        padSpots.set(id, { x: pad.x, y, z: pad.z })
        const tower = state.towers.get(pad.id)
        const selected = selectedPad === pad.id
        const plate: PlateState = selected
          ? 'selected'
          : tower
            ? tower.state === 'ruin'
              ? 'ruin'
              : 'taken'
            : armed
              ? canBuildOn(armed, pad.site)
                ? 'armed'
                : 'dim'
              : pad.site === 'dock'
                ? 'freeDock'
                : 'free'
        tmpS.setScalar(scale)
        tmpQ.identity()
        tmpP.set(pad.x, y + PAD_DECAL.lift * scale, pad.z)
        put(plateBatches[plate])
        if (tower?.state === 'ruin') {
          tmpP.set(pad.x, y + 0.1 * scale, pad.z)
          put(ruinBatch)
        }
        if (tower?.state === 'ok') {
          const model = modelOf(tower.kind)
          // 码头（Codex 的 C-c 模型，栈桥沿 +x 伸出）：转到朝最近的水面，按位置算一次。
          if (pad.site === 'dock') tmpQ.setFromAxisAngle(yAxis, dockYaw(sim, pad))
          tmpP.set(pad.x, y, pad.z)
          put(tierBatch(baseBatches, tower.kind, model.base, '底座'))
          if (model.head) {
            // 后坐力：炮头沿炮管反方向缩一点。
            const back = tower.recoil * 0.35 * scale
            tmpQ.setFromAxisAngle(yAxis, -tower.angle)
            tmpP.set(
              pad.x - Math.cos(tower.angle) * back,
              y + model.headY * scale,
              pad.z - Math.sin(tower.angle) * back,
            )
            put(tierBatch(headBatches, tower.kind, model.head, '炮头'))
          }
        }
        if (tower && tower.state === 'ok' && tower.hp < tower.maxHp) {
          const f = Math.max(0.02, tower.hp / tower.maxHp)
          tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
          tmpP.set(pad.x, GROUND_Y + (pad.lift ?? 0) + 5.2 * scale, pad.z)
          tmpS.set(f * scale, scale, scale)
          healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
          healthBars.setColorAt(bars, color.setRGB(1 - f * 0.8, 0.25 + f * 0.65, 0.2))
          bars++
        }
        if (selected) {
          rangeRing.visible = true
          const range = tower
            ? sim.statsOf(tower).range
            : armed
              ? armed === 'obstacle'
                ? 0
                : CHAINS[armed].tiers[0]!.range
              : TIERS.arrow.range
          rangeRing.scale.setScalar(Math.max(1, range))
          rangeRing.position.set(pad.x, GROUND_Y + (pad.lift ?? 0) + 0.25, pad.z)
        }
      }
      // 海位与海障（1.18.3 R3）：空海位只在选了海障链时提示（平时海面上不铺一片圈）；
      // 砸坏的留着断桩 / 断索和红色贴花，提示"这里要修"。
      for (const pad of sim.seaPads) {
        const ob = state.obstacles.get(pad.id)
        const selected = selectedPad === pad.id
        padSpots.set(pad.id, { x: pad.x, y: WATER_Y, z: pad.z })
        tmpS.setScalar(1)
        tmpQ.identity()
        if (selected || ob?.broken || (armed === 'obstacle' && !ob)) {
          const plate: PlateState = selected ? 'selected' : ob ? 'ruin' : 'armed'
          tmpP.set(pad.x, WATER_Y + 0.12, pad.z)
          put(plateBatches[plate])
        }
        if (ob) {
          const mesh = obstacleBatch(ob.kind, ob.broken)
          if (mesh) {
            tmpQ.setFromAxisAngle(yAxis, pad.yaw)
            tmpP.set(pad.x, WATER_Y + Math.sin(time * 0.9 + pad.x * 0.3) * 0.04, pad.z)
            put(mesh)
          }
          if (!ob.broken && ob.hp < ob.maxHp && bars < barCap) {
            const f = Math.max(0.02, ob.hp / ob.maxHp)
            tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
            tmpP.set(pad.x, WATER_Y + 2.6, pad.z)
            tmpS.set(f, 1, 1)
            healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
            healthBars.setColorAt(bars, color.setRGB(1 - f * 0.8, 0.25 + f * 0.65, 0.2))
            bars++
          }
        }
        if (selected) {
          // 选中海位：圈出海障的作用范围（暗桩减速、铁索拦船、水雷触发都按它）。
          rangeRing.visible = true
          rangeRing.scale.setScalar(OBSTACLES[ob?.kind ?? 'stakes'].radius)
          rangeRing.position.set(pad.x, WATER_Y + 0.25, pad.z)
        }
      }
      for (const mesh of towerBatches()) {
        mesh.visible = mesh.count > 0
        mesh.instanceMatrix.needsUpdate = true
      }
      // 敌人
      const counts = Object.fromEntries(Object.keys(ENEMIES).map((k) => [k, 0])) as Record<
        EnemyKind,
        number
      >
      let marines = 0
      let plain = 0
      for (const m of Object.values(variantMeshes)) m!.count = 0
      for (const r of airRotors.values()) r.mesh.count = 0
      const t = performance.now() / 1000
      for (const enemy of state.enemies) {
        const def = ENEMIES[enemy.kind]
        if (def.ground) {
          // 登陆兵：还没下船（排队中）的不画；走路带轻微起伏，死了就倒下。
          if (marines >= MAX_ENEMIES || (enemy.alive && enemy.wait > 0)) continue
          const walking = enemy.alive && !enemy.landed
          const ahead = walking
            ? Math.min(enemy.route.length, enemy.s + enemy.speed * extra)
            : enemy.s
          const pose = enemyPose(enemy, ahead)
          const sink = enemy.alive ? 0 : enemy.sink
          tmpQ.setFromAxisAngle(yAxis, Math.atan2(-pose.dz, pose.dx))
          if (sink > 0) tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, sink * 1.45))
          const hop = walking ? Math.abs(Math.sin(t * 9 + enemy.id * 1.3)) * 0.18 : 0
          tmpP.set(pose.x, walkY(pose.x, pose.z) + hop - sink * 0.5, pose.z)
          tmpS.setScalar(MARINE_SCALE)
          const frac = enemy.hp / enemy.maxHp
          if (enemy.flash > 0) color.setRGB(2.2, 1.6, 1.1)
          else color.setRGB(1, 0.6 + frac * 0.4, 0.6 + frac * 0.4)
          const variant = variantMeshes[enemy.kind]
          if (variant) {
            variant.setMatrixAt(variant.count, m4.compose(tmpP, tmpQ, tmpS))
            variant.setColorAt(variant.count++, color)
          } else {
            marineMesh.setMatrixAt(plain, m4.compose(tmpP, tmpQ, tmpS))
            marineMesh.setColorAt(plain++, color)
          }
          marines++
          if (enemy.alive && frac < 0.999 && bars < barCap) {
            tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
            tmpP.set(pose.x, walkY(pose.x, pose.z) + 2.3, pose.z)
            tmpS.set(Math.max(0.05, frac) * 0.45, 1, 1)
            healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
            healthBars.setColorAt(bars, color.setRGB(1 - frac * 0.8, 0.25 + frac * 0.65, 0.2))
            bars++
          }
          continue
        }
        if (counts[enemy.kind] >= MAX_ENEMIES) continue
        // 空中单位：还在母船上等出击的不画；飞在台面以上 `altitude`，被击落就往下掉。
        const air = def.domain === 'air'
        if (air && enemy.alive && enemy.wait > 0) continue
        const ahead =
          enemy.alive && enemy.fleeing
            ? Math.max(0, enemy.s - enemy.speed * extra)
            : enemy.alive && !enemy.landed && enemy.wait <= 0
              ? Math.min(enemy.route.length, enemy.s + enemy.speed * extra)
              : enemy.s
        const pose = enemyPose(enemy, ahead)
        // 抢够了掉头的船是倒着沿航线走，船头要朝着退去的方向。
        const yaw = enemy.fleeing ? Math.atan2(pose.dz, -pose.dx) : Math.atan2(-pose.dz, pose.dx)
        const bob = Math.sin(t * 2.2 + enemy.id * 1.7) * 0.07
        const sink = enemy.alive ? 0 : enemy.sink
        tmpQ.setFromAxisAngle(yAxis, yaw)
        if (def.gun && enemy.alive) {
          const firing = Math.max(0, 1 - (def.gun.interval - enemy.gunCooldown) / 0.22)
          if (firing > 0)
            tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, firing * 0.1))
        }
        if (sink > 0) tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, sink * 0.7))
        const flyY = GROUND_Y + (def.altitude ?? 8) * (1 - sink) + bob * 3
        tmpP.set(pose.x, air ? flyY : WATER_Y + 0.1 + bob - sink * 1.6, pose.z)
        tmpS.setScalar(1)
        const mesh = enemyMeshes[enemy.kind]
        const i = counts[enemy.kind]++
        mesh.setMatrixAt(i, m4.compose(tmpP, tmpQ, tmpS))
        // 旋翼：被击落的停转（往下掉时不再转）。
        if (air) placeRotor(enemy.kind, m4, enemy.alive ? t : 0, enemy.id)
        const hurtFrac = enemy.hp / enemy.maxHp
        if (enemy.flash > 0) color.setRGB(2.2, 1.6, 1.1)
        else if (enemy.role === 'scout')
          color.setRGB(1.35, 1.25, 0.55) // 侦察船：发黄，一眼认得出来
        else color.setRGB(1, 0.55 + hurtFrac * 0.45, 0.55 + hurtFrac * 0.45)
        mesh.setColorAt(i, color)
        if (enemy.alive && hurtFrac < 0.999 && bars < barCap) {
          tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
          tmpP.set(pose.x, (air ? flyY : WATER_Y) + boatModels.get(enemy.kind)!.mast[1]!, pose.z)
          tmpS.set(Math.max(0.05, hurtFrac) * 0.7, 1, 1)
          healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
          healthBars.setColorAt(bars, color.setRGB(1 - hurtFrac * 0.8, 0.25 + hurtFrac * 0.65, 0.2))
          bars++
        }
      }
      for (const kind of Object.keys(enemyMeshes) as EnemyKind[]) {
        const mesh = enemyMeshes[kind]
        mesh.count = counts[kind]
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      // 总部耐久条：挂在要塞中央指挥台上方，掉血了才出现。
      if (state.coreHp < state.coreMax && bars < barCap) {
        const frac = Math.max(0.02, state.coreHp / state.coreMax)
        tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
        tmpP.set(HQ_POSITION[0], GROUND_Y + 11.5, HQ_POSITION[1])
        tmpS.set(frac * 1.6, 1.6, 1.6)
        healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
        healthBars.setColorAt(bars, color.setRGB(1 - frac * 0.8, 0.25 + frac * 0.65, 0.2))
        bars++
      }
      marineMesh.count = plain
      marineMesh.instanceMatrix.needsUpdate = true
      for (const m of Object.values(variantMeshes)) {
        m!.visible = m!.count > 0
        m!.instanceMatrix.needsUpdate = true
        if (m!.instanceColor) m!.instanceColor.needsUpdate = true
      }
      // 1.18.3 R5：守备队士兵、战斗艇。
      for (const m of [...guardMeshes.values(), ...fleetMeshes.values(), ...planeMeshes.values()]) m.count = 0
      for (const u of state.units) {
        if (u.down > 0) continue
        if (u.role === 'plane') {
          // 1.18.3 R6：我方飞机。飞着的双翼机朝转弯内侧压一点坡度；停在机坪上的直升机旋翼慢转。
          const mesh = planeMeshes.get(u.type)
          if (!mesh || mesh.count >= PLANE_CAP) continue
          const y = planeY(u)
          tmpQ.setFromAxisAngle(yAxis, u.yaw)
          if (u.type === 'biplane' && (u.alt ?? 0) > 2)
            tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(xAxis, -0.35))
          tmpP.set(u.x, y, u.z)
          tmpS.setScalar(1)
          m4.compose(tmpP, tmpQ, tmpS)
          mesh.setMatrixAt(mesh.count++, m4)
          const id = PLANE_MODEL[u.type as WingKind]
          placeRotor(id, m4, (u.alt ?? 0) > 0.2 ? t : t * 0.15, u.id)
          if (u.hp < u.maxHp && bars < barCap) {
            const f = u.hp / u.maxHp
            tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
            tmpP.set(u.x, y + 3, u.z)
            tmpS.set(Math.max(0.05, f) * 0.6, 1, 1)
            healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
            healthBars.setColorAt(bars++, color.setRGB(0.3, 0.75, 0.85))
          }
          continue
        }
        if (u.role === 'soldier') {
          const mesh = guardMeshes.get(`${u.type}/${u.fighting ? 2 : 0}`)
          if (!mesh || mesh.count >= 24) continue
          tmpQ.setFromAxisAngle(yAxis, u.yaw)
          tmpP.set(u.x, walkY(u.x, u.z), u.z)
          tmpS.setScalar(MARINE_SCALE)
          mesh.setMatrixAt(mesh.count++, m4.compose(tmpP, tmpQ, tmpS))
          if (u.hp < u.maxHp && bars < barCap) {
            const f = u.hp / u.maxHp
            tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
            tmpP.set(u.x, walkY(u.x, u.z) + 2.3, u.z)
            tmpS.set(Math.max(0.05, f) * 0.45, 1, 1)
            healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
            healthBars.setColorAt(bars++, color.setRGB(0.3, 0.75, 0.85))
          }
        } else {
          const mesh = fleetMeshes.get(u.type)
          if (!mesh || mesh.count >= 4) continue
          tmpQ.setFromAxisAngle(yAxis, u.yaw)
          tmpP.set(u.x, WATER_Y + 0.05 + Math.sin(t * 1.7 + u.id) * 0.05, u.z)
          tmpS.setScalar(1)
          mesh.setMatrixAt(mesh.count++, m4.compose(tmpP, tmpQ, tmpS))
          if (u.hp < u.maxHp && bars < barCap) {
            const f = u.hp / u.maxHp
            tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
            tmpP.set(u.x, WATER_Y + 4, u.z)
            tmpS.set(Math.max(0.05, f), 1, 1)
            healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
            healthBars.setColorAt(bars++, color.setRGB(0.3, 0.75, 0.85))
          }
        }
      }
      for (const m of [...guardMeshes.values(), ...fleetMeshes.values(), ...planeMeshes.values()]) {
        m.visible = m.count > 0
        m.instanceMatrix.needsUpdate = true
      }
      for (const r of airRotors.values()) {
        r.mesh.visible = r.mesh.count > 0
        r.mesh.instanceMatrix.needsUpdate = true
      }
      if (marineMesh.instanceColor) marineMesh.instanceColor.needsUpdate = true
      // 母船、护卫舰的血条（1.18.3 R4）：画在船的上空，母船的宽一些。
      for (const b of shipBars) {
        if (bars >= barCap) break
        tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
        tmpP.set(b.x, WATER_Y + b.y, b.z)
        tmpS.set(Math.max(0.03, b.f) * b.w, b.w > 1 ? 1.6 : 1, 1)
        healthBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
        healthBars.setColorAt(bars, color.setRGB(0.75, 0.2 + b.f * 0.3, 0.2))
        bars++
      }
      healthBars.count = bars
      healthBars.instanceMatrix.needsUpdate = true
      if (healthBars.instanceColor) healthBars.instanceColor.needsUpdate = true
      // Both sides use bounded instance pools. Arrows/bolts follow the tangent of their arc.
      const projectileCounts: Record<WeaponKind, number> = {
        arrow: 0,
        bolt: 0,
        shell: 0,
        bullet: 0,
      }
      for (const shell of state.shells) {
        const sc = projectileCounts[shell.weapon]
        if (sc >= MAX_SHELLS) continue
        const p = Math.min(1, (shell.t + extra) / shell.duration)
        const dx = shell.ex - shell.sx,
          dz = shell.ez - shell.sz
        const arc = shell.weapon === 'shell' ? 7 : shell.weapon === 'bullet' ? 0.3 : 2.2
        const y0 = GROUND_Y + shell.sy,
          y1 = GROUND_Y + shell.ey
        tmpP.set(
          shell.sx + dx * p,
          y0 + (y1 - y0) * p + Math.sin(Math.PI * p) * arc,
          shell.sz + dz * p,
        )
        tmpQ.setFromUnitVectors(
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(dx, y1 - y0 + Math.PI * Math.cos(Math.PI * p) * arc, dz).normalize(),
        )
        tmpS.setScalar(1)
        const mesh = projectileMeshes[shell.weapon]
        mesh.setMatrixAt(sc, m4.compose(tmpP, tmpQ, tmpS))
        mesh.setColorAt(
          sc,
          color.setHex(shell.targetPad ? 0xd35a38 : shell.weapon === 'shell' ? 0x30302c : 0xf4de99),
        )
        projectileCounts[shell.weapon]++
      }
      for (const kind of projectileKinds) {
        const mesh = projectileMeshes[kind]
        mesh.count = projectileCounts[kind]
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      // 烟幕与燃烧（1.18.3 R3）：都是细圆点（约 4 像素），靠数量撑出一团，不做拖尾和光晕片。
      // 烟：灰白点在烟圈里慢慢往上飘；被侦察看穿的烟偏淡、带一点青，提示"已经看穿"。
      smokeAcc += dt * 36 * state.smokes.length
      while (smokeAcc >= 1 && fx.length < MAX_FX) {
        smokeAcc -= 1
        const smoke = state.smokes[Math.floor(Math.random() * state.smokes.length)]!
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * smoke.radius
        const shade = smoke.revealed ? [0.62, 0.74, 0.78] : [0.72, 0.72, 0.7]
        const k = 0.85 + Math.random() * 0.3
        fx.push({
          x: smoke.x + Math.cos(a) * r,
          y: WATER_Y + 0.4 + Math.random() * 2.4,
          z: smoke.z + Math.sin(a) * r,
          vx: (Math.random() - 0.5) * 0.6,
          vy: 0.3 + Math.random() * 0.4,
          vz: (Math.random() - 0.5) * 0.6,
          life: 0,
          max: 2.2 + Math.random() * 1.2,
          r: shade[0]! * k,
          g: shade[1]! * k,
          b: shade[2]! * k,
          grav: -0.2,
        })
      }
      if (smokeAcc > 4) smokeAcc = 0
      // 燃烧：被火攻链点着的船、被海盗点着的木构工事，冒橙红火星。
      for (const enemy of state.enemies) {
        if (!enemy.alive || !enemy.burning || fx.length >= MAX_FX) continue
        if (Math.random() > dt * 12) continue
        const p = enemyPose(enemy)
        fx.push(ember(p.x, WATER_Y + 0.9, p.z))
      }
      for (const tower of state.towers.values()) {
        if (!tower.burning || tower.state !== 'ok' || fx.length >= MAX_FX) continue
        if (Math.random() > dt * 10) continue
        const spot = padSpots.get(tower.padId)
        if (spot) fx.push(ember(spot.x, spot.y + 1.6, spot.z))
      }
      // 特效
      let n = 0
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i]!
        f.life += dt
        if (f.life >= f.max) {
          fx.splice(i, 1)
          continue
        }
        f.vy -= (f.grav ?? 14) * dt
        f.x += f.vx * dt
        f.y += f.vy * dt
        f.z += f.vz * dt
      }
      for (const f of fx) {
        if (n >= MAX_FX) break
        const fade = 1 - f.life / f.max
        fxPos.set([f.x, Math.max(f.y, WATER_Y + 0.05), f.z], n * 3)
        fxCol.set(
          [f.r * (0.5 + fade * 0.5), f.g * (0.5 + fade * 0.5), f.b * (0.5 + fade * 0.5)],
          n * 3,
        )
        n++
      }
      fxGeo.setDrawRange(0, n)
      fxGeo.attributes.position!.needsUpdate = true
      fxGeo.attributes.color!.needsUpdate = true
    },
    dispose() {
      if (disposed) return
      disposed = true
      disposables.forEach((d) => d.dispose())
      healthBars.dispose()
      ;[packMesh, carMesh, boatMesh, crateMesh, wreckMesh, crateRingMesh].forEach((m) =>
        m.dispose(),
      )
      for (const mesh of Object.values(enemyMeshes)) mesh.dispose()
      // 1.18.3 R6：旋翼与我方飞机批次（几何已经在 `track` 里释放）。
      for (const r of airRotors.values()) r.mesh.dispose()
      for (const m of planeMeshes.values()) m.dispose()
      dots.dispose()
      gateRings.dispose()
      for (const g of [ship.hull, ship.rig, ship.flag, ship.sails, escortModel.geometry])
        g?.dispose()
      crewMeshes.forEach((m) => m.dispose())
      trailMesh.dispose()
      emesh.dispose()
      Object.values(projectileMeshes).forEach((m) => m.dispose())
      root.removeFromParent()
      root.clear()
    },
  }
}
