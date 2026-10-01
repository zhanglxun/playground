import * as THREE from 'three'
import { nearestOnPolyline } from '../shared/polygonField'
import { seedUnit as hash } from '../shared/proceduralMath'
import { bayHeadWeight, nearBridge } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 湾头村落：程序化的矮墙大坡顶聚落。
 *
 * 阶段 1 把 Blender 的 `cliff-village` 剥出了网格。原件是 **12 栋完全相同的盒子**
 * （占地 3.25×2.95、墙高 3.35～3.85），摆在 5 单位的规则网格上——墙比占地还高，
 * 俯视一眼就是一排方块。概念图（`outline-01-reference-bay.jpg`）正好相反：
 *
 * - **矮墙大坡顶**：墙高只有占地宽的一半上下，屋顶占掉一半以上的体量。
 * - **簇状而非网格**：沿湾口弧线聚成一团，各栋朝向、进深、层数都不一样。
 * - **一个竖向重音**：钟楼，全村只此一处高耸。
 * - **石基座**：地是斜的，房子不是——每栋自带一圈基座把高差吃掉（建筑版的"连续裙摆"）。
 *
 * 所以这一轮**不照抄原件的占地**（这是用户点名要改的地方），只沿用村落所在的区域。
 * 同材质合并成一份几何，一种材质一次绘制。
 */

/** 地面取样器：由调用方在地形网格到位之后提供，逐栋对真实地形投射。 */
export type GroundSampler = (x: number, z: number) => number

interface Building {
  x: number
  z: number
  /** 沿正面的宽、进深。 */
  w: number
  d: number
  /** 墙高——概念图里只有占地宽的 0.5～0.7 倍，不是原件那样比宽还高。 */
  wall: number
  /** 层数只影响窗户排布，不改高度。 */
  floors: number
  yaw: number
  tower: boolean
}

const INNER: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachInnerEdge
const WET: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachWetEdge

/**
 * 村落各排离沙滩内缘的距离：三道弧形等高线，沿缓坡一层层往上。
 * 第一版四道排到 14.5，房子大、间距松，村子摊满整面坡；概念图的村子紧凑得多，
 * 坡的上半截是橄榄与柏树（用户 2026-10-01 看图后指出）。
 */
export const VILLAGE_ROWS = [3.5, 6.2, 8.9]
/** 每道弧两头各收掉的比例：村子比沙滩略窄，聚成一团。 */
const ARC_TRIM = 0.08

/**
 * 沿缓坡等高线排成几道弧：概念图的村落是一层层落到沙滩的"阶梯剧场"，面朝海湾，
 * 不是横平竖直的方阵。每道弧是沙滩内缘往坡上平移一段距离，沿弧按弧长逐栋排，
 * 偶尔空出一格留给花园和棕榈；钟楼在第二道靠码头一侧。
 */
function layoutVillage(gardens: Array<{ x: number; z: number }> = []): Building[] {
  const buildings: Building[] = []
  // 沙滩内缘上湾头度够高的那段，才是缓坡，才排房子。
  const head: number[] = []
  for (let i = 0; i < Math.min(INNER.length, WET.length); i++) {
    const [x, z] = INNER[i]!
    if (bayHeadWeight(nearestOnPolyline(x!, z!, INNER).t) > 0.9) head.push(i)
  }
  VILLAGE_ROWS.forEach((reach, r) => {
    // 这一道弧的折线：内缘点沿"水线 → 内缘"方向往坡上推 reach。
    const line = head.map((i) => {
      const [ix, iz] = INNER[i]!,
        [wx, wz] = WET[i]!
      const dx = ix! - wx!,
        dz = iz! - wz!
      const l = Math.hypot(dx, dz) || 1
      return { x: ix! + (dx / l) * reach, z: iz! + (dz / l) * reach, sx: -dx / l, sz: -dz / l }
    })
    let s = 0.4 + hash(r * 3.7) * 0.8
    const lengths = line.slice(1).map((p, k) => Math.hypot(p.x - line[k]!.x, p.z - line[k]!.z))
    const total = lengths.reduce((a, b) => a + b, 0)
    const at = (arc: number) => {
      let k = 0
      while (k < lengths.length - 1 && arc > lengths[k]!) arc -= lengths[k++]!
      const t = Math.min(1, arc / (lengths[k] || 1))
      const p = line[k]!,
        q = line[k + 1]!
      return {
        x: p.x + (q.x - p.x) * t,
        z: p.z + (q.z - p.z) * t,
        sx: p.sx + (q.sx - p.sx) * t,
        sz: p.sz + (q.sz - p.sz) * t,
      }
    }
    s += total * ARC_TRIM
    let n = 0
    while (s < total * (1 - ARC_TRIM) - 1) {
      const seed = r * 31.7 + n * 9.13
      n++
      // 屋脊沿局部 X（沿弧）走；面宽 2.2～3.2，进深压在两道弧的间距以内。
      const w = 1.9 + hash(seed + 5.7) * 0.7
      const d = 1.6 + hash(seed + 7.3) * 0.4
      // 约一成空出来：花园、小巷、棕榈。
      if (hash(seed + 1.1) < 0.12) {
        const garden = at(s + w * 0.4)
        gardens.push({ x: garden.x, z: garden.z })
        s += w * 0.8
        continue
      }
      const p = at(s + w / 2)
      // 让开石拱桥的桥头与引桥。
      if (nearBridge(p.x, p.z, 3.4)) {
        s += w
        continue
      }
      const facing = Math.atan2(-p.sx, p.sz) + (hash(seed + 17.1) - 0.5) * 0.16
      const twoFloors = hash(seed + 13.3) > (r === 0 ? 0.7 : 0.5)
      buildings.push({
        x: p.x + (hash(seed + 3.1) - 0.5) * 0.5 * p.sx,
        z: p.z + (hash(seed + 3.1) - 0.5) * 0.5 * p.sz,
        w,
        d,
        wall: twoFloors ? 1.85 + hash(seed + 11.9) * 0.25 : 1.2 + hash(seed + 11.9) * 0.2,
        floors: twoFloors ? 2 : 1,
        yaw: facing,
        tower: false,
      })
      s += w + 0.12 + hash(seed + 19.3) * 0.35
    }
  })
  // 钟楼：第二道弧靠码头一侧，全村唯一的竖向重音。
  const second = buildings.filter((b) => Math.abs(b.wall) > 0 && b.floors >= 1)
  const anchor = second
    .filter((b) => Math.abs(distanceFromInner(b.x, b.z) - VILLAGE_ROWS[1]!) < 1.5)
    .sort((p, q) => q.x - p.x)[1]
  if (anchor) {
    anchor.tower = true
    anchor.w = 2.3
    anchor.d = 2.1
    anchor.wall = 2.2
    anchor.floors = 2
  }
  return buildings
}

function distanceFromInner(x: number, z: number): number {
  return nearestOnPolyline(x, z, INNER).distance
}

/** 村落里空出来的花园格（世界坐标），种棕榈与花。 */
export function villageGardens(): Array<{ x: number; z: number }> {
  const gardens: Array<{ x: number; z: number }> = []
  layoutVillage(gardens)
  return gardens
}

/** 给测试读：村落布局（世界坐标）。 */
export function villageLayout(): ReadonlyArray<Readonly<Building>> {
  return layoutVillage()
}

interface Bucket {
  positions: number[]
  colors: number[]
  indices: number[]
}

const bucket = (): Bucket => ({ positions: [], colors: [], indices: [] })

/** 往 bucket 里压一个带顶点色的凸四边形。 */
function quad(
  target: Bucket,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  colour: THREE.Color,
): void {
  const base = target.positions.length / 3
  for (const point of [a, b, c, d]) {
    target.positions.push(point.x, point.y, point.z)
    target.colors.push(colour.r, colour.g, colour.b)
  }
  // 逆时针为正面。`corners()` 给出的角序（-u-v, +u-v, +u+v, -u+v）按 a→b→c→d 连出来
  // 法线是朝**内**的——墙、屋面、基座顶盖全部里外翻转，正面被背面剔除剔掉，
  // 看到的是盒子内壁，整栋房子就读不出体量。这里反着连。
  target.indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
}

function toGeometry(source: Bucket): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(source.positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(source.colors, 3))
  geometry.setIndex(source.indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** 一栋房子的四个角在世界里的位置。 */
function corners(b: Building, halfW: number, halfD: number, y: number): THREE.Vector3[] {
  const cos = Math.cos(b.yaw),
    sin = Math.sin(b.yaw)
  return [
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
  ].map(([u, v]) => new THREE.Vector3(b.x + u! * cos - v! * sin, y, b.z + u! * sin + v! * cos))
}

export interface VillageParts {
  plaster: THREE.BufferGeometry
  roof: THREE.BufferGeometry
  stone: THREE.BufferGeometry
  glass: THREE.BufferGeometry
}

export function buildVillage(groundAt: GroundSampler): VillageParts {
  const plaster = bucket(),
    roof = bucket(),
    stone = bucket(),
    glass = bucket()
  const colour = new THREE.Color()
  const wallTones = [0xf2ece0, 0xeee6d6, 0xf6f1e6, 0xe9e0cd]
  const roofTones = [0xbe5c36, 0xb2542f, 0xc7663c, 0xb85833, 0xac5130]

  for (const [index, b] of layoutVillage().entries()) {
    const seed = index * 23.7 + b.x * 0.41
    const ground = groundAt(b.x, b.z)
    // 石基座把地面高差吃掉，房子本身永远是平的——建筑版的"连续裙摆"。
    const plinthTop = ground + 0.28 + hash(seed) * 0.22
    const halfW = b.w / 2,
      halfD = b.d / 2

    colour.setHex(0xbdae93).multiplyScalar(0.94 + hash(seed + 2) * 0.1)
    // 往下扎 2.4 个单位：`groundAt()` 只是按 z 拟合的近似，不含 x 向起伏，
    // 浅基座在下坡一侧会整个吊在半空。扎深之后上坡一侧被地形埋掉、下坡一侧自然落地，
    // 露出来的那截正好就是概念图里的挡土基础。
    const plinthLow = corners(b, halfW + 0.1, halfD + 0.1, ground - 2.4)
    const plinthHigh = corners(b, halfW + 0.1, halfD + 0.1, plinthTop)
    for (let s = 0; s < 4; s++)
      quad(
        stone,
        plinthLow[s]!,
        plinthLow[(s + 1) % 4]!,
        plinthHigh[(s + 1) % 4]!,
        plinthHigh[s]!,
        colour,
      )
    quad(stone, plinthHigh[0]!, plinthHigh[1]!, plinthHigh[2]!, plinthHigh[3]!, colour)

    // 墙
    const wallTop = plinthTop + b.wall
    const low = corners(b, halfW, halfD, plinthTop)
    const high = corners(b, halfW, halfD, wallTop)
    const wallHex = wallTones[Math.floor(hash(seed + 4) * wallTones.length)]!
    for (let s = 0; s < 4; s++) {
      // 朝北的墙暗一点，四面一个色会把体积压平。
      colour.setHex(wallHex).multiplyScalar(s === 2 ? 0.9 : s === 0 ? 1.03 : 0.96)
      quad(plaster, low[s]!, low[(s + 1) % 4]!, high[(s + 1) % 4]!, high[s]!, colour)
    }

    // 双坡屋顶：屋脊沿宽度方向，出檐 0.26——大坡顶是这批房子的主体量。
    const eave = 0.16
    // 坡顶和墙体量相当：按**进深**定高，屋面坡度才稳定（约 40～50°）。
    // 地中海的瓦顶坡度缓（约 20～25°）：陡坡顶会把房子读成北欧木屋。
    const ridgeHeight = b.d * (0.3 + hash(seed + 6) * 0.08)
    const eaveLow = corners(b, halfW + eave, halfD + eave, wallTop - 0.06)
    const cos = Math.cos(b.yaw),
      sin = Math.sin(b.yaw)
    const ridgeA = new THREE.Vector3(
      b.x + -(halfW + eave) * cos,
      wallTop + ridgeHeight,
      b.z + -(halfW + eave) * sin,
    )
    const ridgeB = new THREE.Vector3(
      b.x + (halfW + eave) * cos,
      wallTop + ridgeHeight,
      b.z + (halfW + eave) * sin,
    )
    const roofHex = roofTones[Math.floor(hash(seed + 8) * roofTones.length)]!
    colour.setHex(roofHex).multiplyScalar(1.04)
    quad(roof, eaveLow[0]!, eaveLow[1]!, ridgeB, ridgeA, colour)
    colour.setHex(roofHex).multiplyScalar(0.86)
    quad(roof, eaveLow[2]!, eaveLow[3]!, ridgeA, ridgeB, colour)
    // 两端山墙
    colour.setHex(wallHex).multiplyScalar(0.93)
    // 山墙要落在**墙面**上（±halfW），不是出檐外沿（±halfW+eave）——画在外沿上就成了
    // 一片浮在屋顶外侧的白三角。屋脊仍伸到外沿，两端自然形成挑檐。
    const gableLow = corners(b, halfW, halfD, wallTop - 0.02)
    // 屋脊是**水平**线，走到墙面处依然是全高；山墙尖按比例压低就会和屋面脱开一条缝。
    const gableApexA = new THREE.Vector3(
      b.x + -halfW * cos,
      wallTop + ridgeHeight - 0.03,
      b.z + -halfW * sin,
    )
    const gableApexB = new THREE.Vector3(
      b.x + halfW * cos,
      wallTop + ridgeHeight - 0.03,
      b.z + halfW * sin,
    )
    const gables: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
      [gableLow[0]!, gableLow[3]!, gableApexA],
      [gableLow[1]!, gableLow[2]!, gableApexB],
    ]
    for (const gable of gables) {
      const base = plaster.positions.length / 3
      for (const point of gable) {
        plaster.positions.push(point.x, point.y, point.z)
        plaster.colors.push(colour.r, colour.g, colour.b)
      }
      plaster.indices.push(base, base + 1, base + 2)
    }

    // 窗开在**朝湾**那面墙（局部 +v）上。原来开在了 -v，房子朝湾心时 yaw≈0，
    // -v 正好背对镜头，整排窗都在看不见的一侧。
    // 角序照搬 s=2 那面墙（同为 +v 面）已经验证正确的顺序：右下 → 左下 → 左上 → 右上。
    colour.setHex(0x2f6b7a)
    for (let floor = 0; floor < b.floors; floor++) {
      const count = b.w > 3.6 ? 3 : 2
      for (let c = 0; c < count; c++) {
        const u = (c / (count - 1) - 0.5) * (b.w - 1.1)
        const y = plinthTop + (b.wall / (b.floors + 1)) * (floor + 1) - 0.08
        // +v 面上的点，再沿外法线 (-sin, +cos) 推出 0.02 避免与墙共面。
        const px = b.x + u * cos - halfD * sin - sin * 0.02
        const pz = b.z + u * sin + halfD * cos + cos * 0.02
        const hw = 0.2,
          hh = 0.3
        quad(
          glass,
          new THREE.Vector3(px + hw * cos, y - hh, pz + hw * sin),
          new THREE.Vector3(px - hw * cos, y - hh, pz - hw * sin),
          new THREE.Vector3(px - hw * cos, y + hh, pz - hw * sin),
          new THREE.Vector3(px + hw * cos, y + hh, pz + hw * sin),
          colour,
        )
      }
    }

    // 钟楼：全村唯一的竖向重音。
    if (b.tower) {
      const towerTop = wallTop + 4.6
      const t = 0.62
      const tl = corners(b, t, t, plinthTop)
      const th = corners(b, t, t, towerTop)
      colour.setHex(wallHex)
      for (let s = 0; s < 4; s++)
        quad(plaster, tl[s]!, tl[(s + 1) % 4]!, th[(s + 1) % 4]!, th[s]!, colour)
      // 锥顶
      const spire = new THREE.Vector3(b.x, towerTop + 1.5, b.z)
      colour.setHex(0xb44f2c)
      for (let s = 0; s < 4; s++) {
        const base = roof.positions.length / 3
        // 和 `quad()` 反转后的绕序对齐，否则锥面朝内。
        for (const point of [th[(s + 1) % 4]!, th[s]!, spire]) {
          roof.positions.push(point.x, point.y, point.z)
          roof.colors.push(colour.r, colour.g, colour.b)
        }
        roof.indices.push(base, base + 1, base + 2)
      }
    }
  }

  return {
    plaster: toGeometry(plaster),
    roof: toGeometry(roof),
    stone: toGeometry(stone),
    glass: toGeometry(glass),
  }
}
