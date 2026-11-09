import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import {
  CHAINS,
  ENEMIES,
  LIMITS,
  TIERS,
  canBuildOn,
  type ChainId,
  type TierId,
  type ActId,
  type WeaponKind,
  type EnemyKind,
  type PadDef,
} from './defenseData'
import { PADS } from './defensePads'
import { enemyPose, type DefenseEvent, type DefenseSim } from './defenseSim'
import { seaMap, type SeaMap } from './map/seaMap'
import { buildRoute, routePose } from './routes'
import { COMMANDER } from './defenseData'
import { paint } from './models/legacy'
import { ESCORT_MODELS, MOTHERSHIP_MODELS, PIRATE_CREW, getBoatModel } from './models'
import { getTierModel } from './tierModels'
import type { TierModel } from './models/contract'
import { bowWaveKit, foamPatchKit } from '../../shared/naval/geometry'
import { GROUND_Y } from '../cliffFortressLand'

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

interface TowerNode {
  group: THREE.Group
  head: THREE.Mesh
  ruin: THREE.Mesh
  padPlate: THREE.Mesh
  base: THREE.Mesh
}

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
    for (const g of [ship.hull, ship.rig, ship.flag]) g.dispose()
    ship = next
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
    dim: plateMat(0x7f8a8c, 0.18),
    taken: plateMat(0xd8e2e4, 0.35),
    ruin: plateMat(0xff5a3c, 0.95),
    selected: plateMat(0xffe27a, 1),
    armed: plateMat(0x7dffa0, 1),
  }
  // 链级模型按需取（缺的是灰盒占位，Codex 在注册表里交付后自动换成正式模型）。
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
  // 工事血条：一个实例化批次（受伤的才显示），不再每个炮位一份网格与材质。
  const towerBars = new THREE.InstancedMesh(
    barGeo,
    track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    PADS.length,
  )
  towerBars.count = 0
  towerBars.frustumCulled = false
  towerBars.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(PADS.length * 3).fill(1),
    3,
  )
  towerBars.name = '工事血条'
  root.add(towerBars)
  const nodes = new Map<string, TowerNode>()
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
  const makeNode = (pad: PadDef): TowerNode => {
    const group = new THREE.Group()
    group.name = `炮位 ${pad.id}`
    group.position.set(pad.x, GROUND_Y + (pad.lift ?? 0), pad.z)
    group.scale.setScalar(pad.scale ?? 1)
    const padPlate = new THREE.Mesh(plateGeo, plateMats.free)
    padPlate.position.y = PAD_DECAL.lift
    group.add(padPlate)
    const base = new THREE.Mesh(emptyGeo, vertexMat)
    base.castShadow = true
    base.receiveShadow = true
    group.add(base)
    const head = new THREE.Mesh(emptyGeo, vertexMat)
    head.castShadow = true
    group.add(head)
    const ruin = new THREE.Mesh(ruinGeo, vertexMat)
    ruin.position.y = 0.1
    ruin.castShadow = true
    group.add(ruin)
    root.add(group)
    return { group, head, ruin, padPlate, base }
  }
  for (const pad of PADS) nodes.set(pad.id, makeNode(pad))

  // ---- 敌人：每种一个实例化批次，外加一批血条 ----
  const boatModels = new Map(
    (Object.keys(ENEMIES) as EnemyKind[]).map((id) => [id, getBoatModel(id)]),
  )
  const enemyMeshes = {} as Record<EnemyKind, THREE.InstancedMesh>
  for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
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
  const enemyBars = new THREE.InstancedMesh(
    barGeo,
    track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    MAX_ENEMIES,
  )
  enemyBars.count = 0
  enemyBars.frustumCulled = false
  enemyBars.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(MAX_ENEMIES * 3).fill(1),
    3,
  )
  enemyBars.name = '海盗血条'
  root.add(enemyBars)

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
        if (e.type === 'shot' && (e.weapon === 'shell' || e.weapon === 'bullet')) {
          burst(e.x, GROUND_Y + e.y, e.z, 8, [1, 0.85, 0.5], 4, 3)
          burst(e.x, GROUND_Y + e.y, e.z, 5, [0.75, 0.75, 0.75], 2, 1.4)
        } else if (e.type === 'enemyShot') {
          burst(e.x, 1.2, e.z, 4, e.weapon === 'shell' ? [1, 0.65, 0.2] : [0.9, 0.8, 0.55], 1, 0.5)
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
        else if (e.type === 'raid') burst(e.x, WATER_Y + 3, e.z, 16, [1, 0.8, 0.25], 6, 3)
        else if (e.type === 'towerHit') {
          const node = nodes.get(e.padId)
          if (node)
            burst(
              node.group.position.x,
              node.group.position.y + 2.2,
              node.group.position.z,
              10,
              [1, 0.6, 0.25],
              3,
              2,
            )
        } else if (e.type === 'towerDown') {
          const node = nodes.get(e.padId)
          if (node)
            burst(
              node.group.position.x,
              node.group.position.y + 1.6,
              node.group.position.z,
              28,
              [0.35, 0.33, 0.3],
              5,
              3,
            )
        }
      }
    },
    update(sim, extra, dt, selectedPad, armed) {
      const state = sim.state
      const c = state.commander
      refreshDashes(
        c.act,
        c.prongs.map((p) => p.corridor),
      )
      const time = performance.now() / 1000
      {
        const m = state.mothership
        const ahead = m.s + m.v * extra
        const a = map.ringPoint(ahead),
          b = map.ringPoint(ahead + 2)
        const target = Math.atan2(-(b.z - a.z), b.x - a.x)
        // 环线是平滑闭合曲线、只朝前开，船头跟着切线慢慢转（大船转向慢）。
        if (!Number.isFinite(shipYaw)) shipYaw = target
        const diff = Math.atan2(Math.sin(target - shipYaw), Math.cos(target - shipYaw))
        shipYaw += diff * Math.min(1, dt * 0.9)
        const bob = Math.sin(time * 0.6) * 0.06
        mothership.position.set(
          a.x + m.inshoreDir[0] * m.inshore,
          WATER_Y + bob,
          a.z + m.inshoreDir[1] * m.inshore,
        )
        mothership.rotation.set(
          Math.sin(time * 0.45) * 0.008,
          shipYaw,
          Math.sin(time * 0.37) * 0.014,
        )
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
          tmpP.set(x, WATER_Y + 0.1 + Math.sin(time * 1.6 + k * 2.1) * 0.07, z)
          tmpS.setScalar(1)
          emesh.setMatrixAt(emesh.count++, m4.compose(tmpP, tmpQ, tmpS))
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
      let hurtBars = 0
      for (const pad of PADS) {
        const node = nodes.get(pad.id)!
        const tower = state.towers.get(pad.id)
        const selected = selectedPad === pad.id
        const free =
          pad.site === 'block'
            ? plateMats.freeBlock
            : pad.site === 'high'
              ? plateMats.freeHigh
              : plateMats.free
        node.padPlate.material = selected
          ? plateMats.selected
          : tower
            ? tower.state === 'ruin'
              ? plateMats.ruin
              : plateMats.taken
            : armed
              ? canBuildOn(armed, pad.site)
                ? plateMats.armed
                : plateMats.dim
              : free
        const alive = tower?.state === 'ok'
        node.base.visible = alive === true
        node.ruin.visible = tower?.state === 'ruin'
        node.head.visible = false
        if (alive && tower) {
          const model = modelOf(tower.kind)
          node.base.geometry = model.base
          if (model.head) {
            node.head.visible = true
            node.head.geometry = model.head
            node.head.rotation.y = -tower.angle
            // 后坐力：炮头沿炮管反方向缩一点。
            const back = tower.recoil * 0.35
            node.head.position.set(
              -Math.cos(tower.angle) * back,
              model.headY,
              -Math.sin(tower.angle) * back,
            )
          }
        }
        if (tower && tower.state === 'ok' && tower.hp < tower.maxHp) {
          const f = Math.max(0.02, tower.hp / tower.maxHp)
          const scale = pad.scale ?? 1
          tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
          tmpP.set(pad.x, GROUND_Y + (pad.lift ?? 0) + 5.2 * scale, pad.z)
          tmpS.set(f * scale, scale, scale)
          towerBars.setMatrixAt(hurtBars, m4.compose(tmpP, tmpQ, tmpS))
          towerBars.setColorAt(hurtBars, color.setRGB(1 - f * 0.8, 0.25 + f * 0.65, 0.2))
          hurtBars++
        }
        if (selected) {
          rangeRing.visible = true
          const range = tower
            ? sim.statsOf(tower).range
            : armed
              ? CHAINS[armed].tiers[0]!.range
              : TIERS.arrow.range
          rangeRing.scale.setScalar(Math.max(1, range))
          rangeRing.position.set(pad.x, GROUND_Y + (pad.lift ?? 0) + 0.25, pad.z)
        }
      }
      towerBars.count = hurtBars
      towerBars.instanceMatrix.needsUpdate = true
      if (towerBars.instanceColor) towerBars.instanceColor.needsUpdate = true
      // 敌人
      const counts = Object.fromEntries(Object.keys(ENEMIES).map((k) => [k, 0])) as Record<
        EnemyKind,
        number
      >
      let bars = 0
      const t = performance.now() / 1000
      for (const enemy of state.enemies) {
        if (counts[enemy.kind] >= MAX_ENEMIES) continue
        const def = ENEMIES[enemy.kind]
        const ahead =
          enemy.alive && !enemy.landed && enemy.wait <= 0
            ? Math.min(enemy.route.length, enemy.s + enemy.speed * extra)
            : enemy.s
        const pose = enemyPose(enemy, ahead)
        const yaw = Math.atan2(-pose.dz, pose.dx)
        const bob = Math.sin(t * 2.2 + enemy.id * 1.7) * 0.07
        const sink = enemy.alive ? 0 : enemy.sink
        tmpQ.setFromAxisAngle(yAxis, yaw)
        if (def.gun && enemy.alive) {
          const firing = Math.max(0, 1 - (def.gun.interval - enemy.gunCooldown) / 0.22)
          if (firing > 0)
            tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, firing * 0.1))
        }
        if (sink > 0) tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, sink * 0.7))
        tmpP.set(pose.x, WATER_Y + 0.1 + bob - sink * 1.6, pose.z)
        tmpS.setScalar(1)
        const mesh = enemyMeshes[enemy.kind]
        const i = counts[enemy.kind]++
        mesh.setMatrixAt(i, m4.compose(tmpP, tmpQ, tmpS))
        const hurtFrac = enemy.hp / enemy.maxHp
        if (enemy.flash > 0) color.setRGB(2.2, 1.6, 1.1)
        else if (enemy.role === 'scout')
          color.setRGB(1.35, 1.25, 0.55) // 侦察船：发黄，一眼认得出来
        else color.setRGB(1, 0.55 + hurtFrac * 0.45, 0.55 + hurtFrac * 0.45)
        mesh.setColorAt(i, color)
        if (enemy.alive && hurtFrac < 0.999 && bars < MAX_ENEMIES) {
          tmpQ.setFromAxisAngle(yAxis, Math.PI / 4)
          tmpP.set(pose.x, WATER_Y + boatModels.get(enemy.kind)!.mast[1], pose.z)
          tmpS.set(Math.max(0.05, hurtFrac) * 0.7, 1, 1)
          enemyBars.setMatrixAt(bars, m4.compose(tmpP, tmpQ, tmpS))
          enemyBars.setColorAt(bars, color.setRGB(1 - hurtFrac * 0.8, 0.25 + hurtFrac * 0.65, 0.2))
          bars++
        }
      }
      for (const kind of Object.keys(enemyMeshes) as EnemyKind[]) {
        const mesh = enemyMeshes[kind]
        mesh.count = counts[kind]
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      enemyBars.count = bars
      enemyBars.instanceMatrix.needsUpdate = true
      if (enemyBars.instanceColor) enemyBars.instanceColor.needsUpdate = true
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
      // 特效
      let n = 0
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i]!
        f.life += dt
        if (f.life >= f.max) {
          fx.splice(i, 1)
          continue
        }
        f.vy -= 14 * dt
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
      towerBars.dispose()
      for (const mesh of Object.values(enemyMeshes)) mesh.dispose()
      enemyBars.dispose()
      dots.dispose()
      gateRings.dispose()
      for (const g of [ship.hull, ship.rig, ship.flag, escortModel.geometry]) g.dispose()
      crewMeshes.forEach((m) => m.dispose())
      trailMesh.dispose()
      emesh.dispose()
      Object.values(projectileMeshes).forEach((m) => m.dispose())
      root.removeFromParent()
      root.clear()
    },
  }
}
