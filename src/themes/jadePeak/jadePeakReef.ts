import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_RADII, jadePeakHeight, reefPatchDensity, shapedRadius } from './jadePeakTerrain'

/**
 * 潟湖珊瑚群。
 *
 * 照珊瑚秘湾 `buildReef()` 的做法：**五种完全不同的剪影**按序轮换，而不是一种造型改大小；
 * 六色调色板，靠色差做层次。珊瑚秘湾画面里那些粉紫橙的小点是整张图唯一的暖色点缀，
 * 也是"珊瑚"这个名字的由来。
 *
 * **落位跟着礁斑走**，不是在潟湖里随机撒：珊瑚长在浅礁盘上，深水沟里不该有。
 */

/** 六色：同族多色，靠色差而不是贴图做层次。 */
const CORAL = [0xc387b1, 0x827fb1, 0xc3bd67, 0x79b5a2, 0xce986e, 0x5f9ca4]
/** 珊瑚盘底座的暗绿，把珊瑚和沙底分开。 */
const BASE = 0x5c8478

/**
 * 本主题自备的低分辨率珊瑚件。
 *
 * 珊瑚秘湾的 `reefRim` 是 `TorusGeometry(1, .1, 4, 12)`（96 面），底座用 `sphere`（80 面）——
 * 在它 60 的画幅下值得。这里开场画幅 300，一丛珊瑚只有几个像素，照抄的话光底座就吃掉 5 万面。
 */
function reefGeometries(ctx: LowPolyModelContext) {
  return {
    rim: ctx.geometry(new THREE.TorusGeometry(1, 0.1, 3, 8)),
    base: ctx.geometry(new THREE.SphereGeometry(1, 5, 3)),
    branch: ctx.geometry(new THREE.CylinderGeometry(0.8, 1, 1, 5, 1, true)),
  }
}

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * 一丛珊瑚。`kind` 决定剪影——五种造型差别要足够大，
 * 同一种造型改改大小是看不出"丛"的。
 */
function coralClump(
  ctx: LowPolyModelContext,
  parts: { rim: THREE.BufferGeometry; base: THREE.BufferGeometry; branch: THREE.BufferGeometry },
  root: THREE.Group,
  x: number,
  z: number,
  depth: number,
  seed: number,
  scaleFactor = 1,
) {
  const scale = (0.5 + hash(seed) * 0.6) * scaleFactor
  const colour = CORAL[Math.floor(hash(seed + 1.7) * CORAL.length)]!
  const kind = Math.floor(hash(seed + 3.3) * 5)
  ctx.onGround(
    x,
    z,
    () => {
      // 底座：一块压扁的暗绿礁盘，珊瑚坐在上面才不像插在沙里。
      ctx.add(
        root,
        parts.base,
        BASE,
        [x, -0.1, z],
        [scale * 1.35, 0.2, scale * 1.0],
        [0.18, seed, 0.12],
      )
      switch (kind) {
        case 0: {
          // 叠板珊瑚：三层逐渐收小的圆盘，边缘一圈浅色。
          for (let j = 0; j < 3; j++) {
            const w = scale * (1 - j * 0.18)
            ctx.add(root, ctx.cylinder, colour, [x, 0.12 + j * 0.2, z], [w, 0.07, w])
            if (j === 2)
              ctx.add(
                root,
                parts.rim,
                0xc9d8bd,
                [x, 0.17 + j * 0.2, z],
                [w * 0.85, w * 0.85, 0.2],
                [Math.PI / 2, 0, 0],
              )
          }
          break
        }
        case 1: {
          // 管状海绵：几根空心管，管口压暗——实心锥尖会读成石笋。
          for (let j = 0; j < 4; j++) {
            const dx = Math.cos(j * 2.4) * scale * 0.55,
              dz = Math.sin(j * 2.4) * scale * 0.55
            const h = scale * (0.7 + hash(seed + j) * 0.8)
            ctx.add(
              root,
              ctx.tube,
              colour,
              [x + dx, h * 0.5, z + dz],
              [scale * 0.24, h, scale * 0.24],
              [0, 0, 0],
              ctx.foliage,
            )
            ctx.add(
              root,
              ctx.reefLobe,
              0x2f6b73,
              [x + dx, h - 0.06, z + dz],
              [scale * 0.15, 0.02, scale * 0.15],
            )
          }
          break
        }
        case 2: {
          // 鹿角珊瑚：一主枝加几根斜岔。
          const top = scale * 1.15
          ctx.beam(root, [x, 0, z], [x, top, z], scale * 0.1, colour, parts.branch)
          for (let j = 0; j < 4; j++) {
            const a = j * 1.9 + seed
            const from: [number, number, number] = [x, top * (0.35 + hash(seed + j * 2.3) * 0.4), z]
            ctx.beam(
              root,
              from,
              [
                x + Math.cos(a) * scale * 0.62,
                from[1] + scale * 0.46,
                z + Math.sin(a) * scale * 0.62,
              ],
              scale * 0.07,
              colour,
              parts.branch,
            )
          }
          break
        }
        case 3: {
          // 脑纹珊瑚：一个压扁的球，叠两圈环做沟纹。
          ctx.add(
            root,
            parts.base,
            colour,
            [x, scale * 0.3, z],
            [scale * 0.9, scale * 0.55, scale * 0.8],
          )
          ctx.add(
            root,
            parts.rim,
            0xe2dcc2,
            [x, scale * 0.36, z],
            [scale * 0.72, scale * 0.66, 0.14],
            [Math.PI / 2, 0.4, 0],
          )
          break
        }
        default: {
          // 扇形珊瑚：几片立起来的叶子，朝同一侧张开（迎流面）。
          const facing = hash(seed + 7.1) * Math.PI * 2
          for (let j = 0; j < 3; j++)
            ctx.add(
              root,
              ctx.shrubLeaf,
              colour,
              [x + Math.cos(facing) * j * 0.14, scale * 0.5, z + Math.sin(facing) * j * 0.14],
              [scale * 1.3, scale * 1.3, scale * 1.3],
              [Math.PI / 2 - 0.25, facing + (j - 1) * 0.35, 0],
              ctx.foliage,
            )
          break
        }
      }
    },
    depth,
  )
}

/**
 * 铺满潟湖与礁盘的珊瑚。
 *
 * 用**拒绝采样**：在潟湖环带里撒候选点，只有落在够浅的礁斑上才留下。这样珊瑚自然
 * 聚成丛、深沟里是空的——比按半径均匀排一圈自然得多。
 */
export function buildJadeReef(ctx: LowPolyModelContext, root: THREE.Group): void {
  const { shore, reefEdge } = JADE_RADII
  const parts = reefGeometries(ctx)
  const candidates: { x: number; z: number; depth: number; seed: number; angle: number }[] = []
  for (let i = 0; i < 3600; i++) {
    const seed = i * 5.31
    const angle = hash(seed) * Math.PI * 2
    // sqrt 让候选点在**面积**上均匀，不会全挤在内圈。
    const t = Math.sqrt(hash(seed + 1.9))
    const r = shore + 6 + t * (reefEdge - shore - 4)
    const lobeFactor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const x = Math.cos(angle) * r * lobeFactor,
      z = Math.sin(angle) * r * lobeFactor
    const depth = jadePeakHeight(x, z)
    // 露出水面的不要（那是沙洲），太深的也不要（珊瑚够不到光）。
    if (depth > -0.25 || depth < -3.6) continue
    // 落在礁斑上才留——深沟里不长珊瑚。旁路留得太宽（原来 22% 无条件放行）会把珊瑚
    // 均匀摊满整个潟湖，礁斑的约束就白设了；收到 6%，只当作零星散生。
    if (reefPatchDensity(x, z) < 0.22 && hash(seed + 11.3) > 0.06) continue
    candidates.push({ x, z, depth, seed, angle })
  }

  // 从真实适水点里挑四个礁盘中心，再把邻近点优先编成珊瑚园。
  // 总数仍封顶 420：集中主体使用原本散点的预算，不额外堆面数。
  const used = new Set<number>()
  const gardenAngles = [0.42, 1.84, 3.46, 5.12]
  for (const target of gardenAngles) {
    let center = candidates[0]
    let best = -Infinity
    for (const candidate of candidates) {
      if (candidate.depth > -1.6) continue
      const angularDistance = Math.abs(
        Math.atan2(Math.sin(candidate.angle - target), Math.cos(candidate.angle - target)),
      )
      if (angularDistance > 0.45) continue
      const score = reefPatchDensity(candidate.x, candidate.z) * 2 - angularDistance
      if (score > best) {
        best = score
        center = candidate
      }
    }
    if (!center) continue
    const nearby = candidates
      .map((candidate, index) => ({
        index,
        distance: Math.hypot(candidate.x - center.x, candidate.z - center.z),
      }))
      .filter(
        ({ index, distance }) =>
          !used.has(index) && distance < 12 && candidates[index]!.depth < -1.6,
      )
      .sort((a, b) => a.distance - b.distance)
    for (const { index } of nearby.slice(0, 30)) used.add(index)
  }
  for (const index of used) {
    const { x, z, depth, seed } = candidates[index]!
    coralClump(ctx, parts, root, x, z, depth, seed, Math.min(1.75, -depth / 1.45))
  }
  // 背景礁斑只作陪衬，均匀抽稀，避免前 300 个候选形成采样方向偏置。
  const remaining = candidates.filter((_, index) => !used.has(index))
  const backgroundCount = Math.min(420 - used.size, remaining.length)
  for (let i = 0; i < backgroundCount; i++) {
    const candidate = remaining[Math.floor(((i + 0.5) * remaining.length) / backgroundCount)]!
    coralClump(ctx, parts, root, candidate.x, candidate.z, candidate.depth, candidate.seed)
  }
}
