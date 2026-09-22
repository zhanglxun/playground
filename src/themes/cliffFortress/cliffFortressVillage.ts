import * as THREE from 'three'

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

/** 湾内水面中心——各栋朝着它开门。 */
const BAY_CENTRE = new THREE.Vector2(3, 26)

/** 地面取样器：由调用方在地形网格到位之后提供，逐栋对真实地形投射。 */
export type GroundSampler = (x: number, z: number) => number

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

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

/**
 * 沿湾口弧线聚成一团。原件是 5 单位的规则网格，这里改成三道带子、逐栋抖动，
 * 并且越靠水边越密——概念图里码头一侧是挤在一起的，内陆一侧松散。
 */
function layoutVillage(): Building[] {
  const buildings: Building[] = []
  // 三道带子的进深位置（z），从内陆到水边；每道给不同的栋数和密度。
  const rows = [
    { z: -5.6, count: 7, spread: 13.5, centre: 0.5 },
    { z: -1.8, count: 8, spread: 14.5, centre: 1.2 },
    { z: 1.9, count: 8, spread: 13.5, centre: 2.4 },
    { z: 5.4, count: 6, spread: 11.0, centre: 3.4 },
  ]
  rows.forEach((row, r) => {
    for (let i = 0; i < row.count; i++) {
      const seed = r * 31.7 + i * 9.13
      const t = row.count === 1 ? 0 : i / (row.count - 1) - 0.5
      const x = row.centre + t * row.spread * 2 + (hash(seed) - 0.5) * 2.2
      const z = row.z + (hash(seed + 3.1) - 0.5) * 2.4
      // 屋脊沿局部 X 走，所以 w 必须是长边。但长宽比要压在 1.4 以内：
      // 4.8×2.3 那种细长条会把屋面拉成一块又长又薄的板，整栋读不出体量，
      // 只剩"一块白板斜靠着一块红板"。
      const d = 2.5 + hash(seed + 7.3) * 0.7
      const w = d * (1.05 + hash(seed + 5.7) * 0.35)
      // 朝向按**整排**算，不逐栋算：逐栋朝湾心会让相邻两栋的屋脊斜着交叉，
      // 允许轻微交叠时屋面就会互相穿插，露出一片细长切片。同排趋同、只抖 ±7°，
      // 屋脊基本平行，交叠处也只是并排而已——这也正是连排房屋该有的样子。
      const facing =
        Math.atan2(BAY_CENTRE.x - row.centre, BAY_CENTRE.y - row.z) +
        (hash(seed + 17.1) - 0.5) * 0.24
      // 抖动会让相邻两栋叠在一起，墙直接从别人屋顶里穿出来，所以要剔重。
      // 但半径必须用**内切**而不是外接：外接半径对 4.8×2.6 的房子是 2.7，
      // 两栋就要隔开 5.5，比行距还大——整整三排会被判为重叠全部丢掉（只剩 10 栋）。
      // 内切半径下允许轻微交叠，那正是概念图里连排房屋的样子。
      const radius = Math.min(w, d) / 2
      const clash = buildings.some(
        (other) =>
          Math.hypot(other.x - x, other.z - z) < radius + Math.min(other.w, other.d) / 2 + 0.45,
      )
      if (clash) continue
      buildings.push({
        x,
        z,
        w,
        d,
        // 墙高给**绝对尺度**，不跟占地长边走：跟着长边走的话，长边 4.8 的房子墙就有 3.4，
        // 而屋脊只有 1.0，坡顶会被压成一条线——原件"太高"也正是这个毛病。
        // 概念图里一层约 1.4、两层约 2.1，屋顶再占掉差不多同样的高度。
        wall:
          hash(seed + 13.3) > 0.55
            ? 1.72 + hash(seed + 11.9) * 0.3
            : 1.15 + hash(seed + 11.9) * 0.28,
        floors: hash(seed + 13.3) > 0.55 ? 2 : 1,
        yaw: facing,
        tower: false,
      })
    }
  })
  // 钟楼：全村唯一的竖向重音，放在靠码头那一侧，和概念图一致。
  buildings.push({ x: 11.4, z: 0.6, w: 3.4, d: 3.0, wall: 2.4, floors: 2, yaw: -0.45, tower: true })
  return buildings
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
    const eave = 0.12
    // 坡顶和墙体量相当：按**进深**定高，屋面坡度才稳定（约 40～50°）。
    const ridgeHeight = b.d * (0.5 + hash(seed + 6) * 0.14)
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
