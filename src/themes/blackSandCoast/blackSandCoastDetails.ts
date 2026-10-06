import * as THREE from 'three'
import type { WorldDefinition } from '../types'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { placeLandmark } from '../shared/landmarkPlacement'
import { blackSandHeight } from './blackSandTerrain'
import { gablePrism } from './blackSandGeometry'

/** Small editable coastal landmarks, separate from operating park facilities. */
export function createBlackSandDetails(definition: Readonly<WorldDefinition>) {
  const ctx = new LowPolyModelContext(blackSandHeight)
  const chapel = placeLandmark(new THREE.Group(), definition, 'black-sand-chapel')
  const lookout = placeLandmark(new THREE.Group(), definition, 'black-sand-lookout')
  const farmstead = placeLandmark(new THREE.Group(), definition, 'black-sand-farmstead')
  chapel.name = '红顶海岸小教堂与观浪步道'
  lookout.name = '熔岩观景台'
  farmstead.name = '火山脚下的草皮农舍'
  const white = 0xe7e4d9,
    red = 0x943c35,
    wood = 0xa48058,
    dark = 0x514235
  // Close both gables under the pitched roof; the wall used to stop below the ridge.
  const gableGeometry = new THREE.BufferGeometry()
  gableGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -2.25, 4.65, 3.4, 2.25, 4.65, 3.4, 0, 6.24, 3.4, 2.25, 4.65, -3.4, -2.25, 4.65, -3.4, 0,
        6.24, -3.4,
      ],
      3,
    ),
  )
  gableGeometry.computeVertexNormals()
  const gables = ctx.geometry(gableGeometry)
  const spire = ctx.geometry(new THREE.ConeGeometry(1, 1, 4))
  ctx.onGround(0, 0, () => {
    ctx.add(chapel, ctx.box, 0x696d6b, [0, 0.35, 0], [6.5, 1.6, 9])
    ctx.add(chapel, ctx.box, white, [0, 2.95, 0], [4.5, 3.6, 6.8])
    ctx.add(chapel, gables, white, [0, 0, 0], [1, 1, 1])
    // Pitched roof with a long ridge, separate eaves and bell tower.
    for (const side of [-1, 1]) {
      ctx.add(chapel, ctx.box, red, [side * 1.2, 5.35, 0], [3.15, 0.22, 7.4], [0, 0, -side * 0.66])
      for (const z of [-1.8, 0.5]) {
        ctx.add(chapel, ctx.box, dark, [side * 2.27, 3.1, z], [0.12, 1.45, 0.85])
        ctx.add(
          chapel,
          ctx.box,
          0xffffff,
          [side * 2.34, 3.1, z],
          [0.08, 1.15, 0.59],
          [0, 0, 0],
          ctx.glow,
        )
      }
    }
    ctx.add(chapel, ctx.box, white, [0, 4.05, 2.55], [1.8, 5.8, 1.8])
    ctx.add(chapel, spire, red, [0, 8.05, 2.55], [1.55, 2.4, 1.55], [0, Math.PI / 4, 0])
    ctx.add(chapel, ctx.box, dark, [0, 2.1, 3.49], [0.82, 1.9, 0.12])
    ctx.add(chapel, ctx.box, 0xffffff, [0, 5.95, 3.49], [0.6, 0.9, 0.1], [0, 0, 0], ctx.glow)
    ctx.add(chapel, ctx.box, white, [0, 9.65, 2.55], [0.14, 0.85, 0.14])
    ctx.add(chapel, ctx.box, white, [0, 9.72, 2.55], [0.52, 0.14, 0.14])
    for (let step = 0; step < 3; step++)
      ctx.add(
        chapel,
        ctx.box,
        0x85827a,
        [0, 0.8 - step * 0.22, 4.8 + step * 0.55],
        [2.1, 0.35, 0.65],
      )
  })
  // Individually grounded planks retain their anchors after editor transforms.
  for (let x = -11; x <= 11; x += 0.55) {
    const z = 5.8 + Math.sin(x * 0.1) * 0.6
    ctx.onGround(x, z, () => ctx.add(chapel, ctx.box, wood, [x, 0.17, z], [0.5, 0.18, 1.7]))
  }
  ctx.onGround(7, 4, () => {
    ctx.add(chapel, ctx.box, wood, [7, 0.8, 4], [2.2, 0.18, 0.7])
    ctx.add(chapel, ctx.box, wood, [7, 1.35, 3.7], [2.2, 0.65, 0.12])
    for (const x of [6.2, 7.8]) ctx.add(chapel, ctx.box, dark, [x, 0.4, 4], [0.16, 0.8, 0.6])
  })
  ctx.onGround(0, 0, () => {
    for (let z = -2.7; z <= 2.7; z += 0.45)
      ctx.add(lookout, ctx.box, wood, [0, 1.15, z], [3.8, 0.2, 0.4])
    for (const x of [-1.8, 1.8]) {
      for (const z of x < 0 ? [-2.7, -0.9, 0.9, 2.7] : [-2.7, 0, 2.7])
        ctx.add(lookout, ctx.box, dark, [x, 0.65, z], [0.18, 3.2, 0.18])
      for (const y of [1.7, 2.2]) {
        if (x > 0) ctx.add(lookout, ctx.box, wood, [x, y, 0], [0.12, 0.1, 5.5])
        else
          for (const z of [-1.8, 1.8]) ctx.add(lookout, ctx.box, wood, [x, y, z], [0.12, 0.1, 1.8])
      }
    }
    for (const z of [-2.7, 2.7])
      for (const y of [1.7, 2.2]) ctx.add(lookout, ctx.box, wood, [0, y, z], [3.6, 0.1, 0.12])
    for (const x of [-1.8, 1.8])
      ctx.add(lookout, ctx.box, 0xffffff, [x, 2.45, -2.7], [0.28, 0.3, 0.28], [0, 0, 0], ctx.glow)
  })
  // Landward opening and grounded approach: the viewing deck is no longer fenced shut.
  for (let k = 0; k <= 3; k++) {
    const x = -2 - k * 0.4
    ctx.onGround(x, 0, () =>
      ctx.add(lookout, ctx.box, wood, [x, 0.32 - k * 0.04, 0], [0.39, 0.16, 1.65]),
    )
  }
  // Low coastal planting gives the building a base without introducing tropical trees.
  for (const [cx, cz] of [
    [-4.5, 0.8],
    [4.5, 1.2],
    [4.8, 3.2],
  ] as const) {
    ctx.onGround(cx, cz, () => {
      for (let k = 0; k < 9; k++) {
        const yaw = k * 2.4
        const radius = 0.2 + (k % 3) * 0.23
        ctx.add(
          chapel,
          ctx.shrubLeaf,
          k % 3 === 0 ? 0x889154 : 0x626f42,
          [cx + Math.cos(yaw) * radius, 0.16, cz + Math.sin(yaw) * radius],
          [0.7 + (k % 3) * 0.2, 1.8, 1.5],
          [0, yaw, 0.7],
          ctx.foliage,
        )
      }
      for (let k = 0; k < 3; k++) {
        ctx.add(
          chapel,
          ctx.rock,
          0x5c6163,
          [cx - 0.45 + k * 0.35, 0.1, cz - 0.5],
          [0.3, 0.25, 0.3],
          [0, k, 0],
        )
      }
    })
  }
  ctx.onGround(10, 5, () => {
    ctx.add(chapel, ctx.box, dark, [10, 1, 5], [0.14, 2, 0.14])
    ctx.add(chapel, ctx.box, wood, [10, 1.65, 5], [1.35, 0.38, 0.12])
  })
  buildFarmstead(ctx, farmstead)
  ctx.flush()
  return {
    roots: [chapel, lookout, farmstead],
    update(night: number) {
      ctx.updateGrounding()
      ctx.glow.emissiveIntensity = night * 0.65
    },
    dispose: () => ctx.dispose(),
  }
}

/**
 * 火山脚下的草皮农舍（torfbær）：三栋并排的山墙朝南、草皮压顶的小屋，后半截埋进坡里。
 *
 * 整组坐在火山南麓的缓坡上（不可建地），苔原步道从入口一路走到这里再上山。每栋屋
 * 在自己的正面中点接地，墙体往下多埋 0.8：坡往北抬，屋后自然吃进土里，这正是
 * 草皮屋本来的盖法。局部坐标：+z 朝南（朝默认镜头）。
 */
function buildFarmstead(ctx: LowPolyModelContext, root: THREE.Group) {
  const prism = ctx.geometry(gablePrism())
  const turf = 0x6f8c4a,
    turfDark = 0x56703e,
    sod = 0x5d5848,
    trim = 0xe7e4d9,
    dark = 0x2f2a26
  const houses = [
    { x: -5.2, width: 3.6, depth: 6.4, wall: 1.7, roof: 1.9, front: 0xe7e4d9 },
    { x: -0.9, width: 4.3, depth: 7.2, wall: 2.0, roof: 2.3, front: 0x7a2e28 },
    { x: 3.5, width: 3.4, depth: 6.0, wall: 1.6, roof: 1.8, front: 0xe2ddcf },
  ] as const
  for (const house of houses) {
    const { x, width, depth, wall, roof, front } = house
    const z = 0,
      face = z + depth / 2
    ctx.onGround(x, face, () => {
      // 草皮侧墙和后墙：比正面宽一圈，底部埋进坡里。
      ctx.add(root, ctx.box, sod, [x, (wall - 0.8) / 2, z], [width + 0.7, wall + 0.8, depth])
      // 草皮屋顶：深色底层 + 浅色面层，屋脊沿 z（山墙朝南）。
      ctx.add(
        root,
        prism,
        turfDark,
        [x, wall - 0.05, z],
        [depth + 0.5, roof + 0.12, width + 1.15],
        [0, Math.PI / 2, 0],
      )
      ctx.add(
        root,
        prism,
        turf,
        [x, wall + 0.04, z],
        [depth + 0.3, roof, width + 0.9],
        [0, Math.PI / 2, 0],
      )
      // 木作正面：整面墙 + 山墙三角，白、米白或谷仓红。
      ctx.add(root, ctx.box, front, [x, (wall - 0.8) / 2, face + 0.04], [width, wall + 0.8, 0.12])
      ctx.add(
        root,
        prism,
        front,
        [x, wall - 0.02, face + 0.04],
        [0.12, roof * 0.86, width],
        [0, Math.PI / 2, 0],
      )
      ctx.add(
        root,
        ctx.box,
        front === 0x7a2e28 ? trim : 0x6b5843,
        [x, wall, face + 0.11],
        [width + 0.1, 0.1, 0.06],
      )
      // 门和窗：窗在夜里亮，门是深色木板。
      ctx.add(root, ctx.box, dark, [x - width * 0.18, 0.7, face + 0.11], [0.78, 1.4, 0.05])
      ctx.add(root, ctx.box, trim, [x + width * 0.22, 1.1, face + 0.11], [0.74, 0.62, 0.05])
      ctx.add(
        root,
        ctx.box,
        0xffe2a8,
        [x + width * 0.22, 1.1, face + 0.14],
        [0.56, 0.46, 0.03],
        [0, 0, 0],
        ctx.glow,
      )
      ctx.add(root, ctx.box, trim, [x, wall + roof * 0.42, face + 0.11], [0.42, 0.42, 0.05])
      // 屋脊上一排草簇，草皮顶不是一块光板。
      for (let k = 0; k < 7; k++) {
        const t = -depth / 2 + 0.4 + k * ((depth - 0.8) / 6)
        ctx.add(
          root,
          ctx.shrubLeaf,
          k % 2 ? turf : 0x8aa45e,
          [x, wall + roof + 0.02, z + t],
          [0.5, 1.1, 1.1],
          [0, k * 1.9, 0.9],
          ctx.foliage,
        )
      }
    })
  }
  // 房前一垛泥炭砖和一只木桶。
  ctx.onGround(-8.6, 1.4, () => {
    for (let k = 0; k < 6; k++)
      ctx.add(
        root,
        ctx.box,
        k % 2 ? 0x4a3a2c : 0x55432f,
        [-9 + (k % 3) * 0.42, 0.18 + Math.floor(k / 3) * 0.3, 1.4],
        [0.4, 0.28, 0.9],
      )
  })
  ctx.onGround(-7.6, 3, () => {
    ctx.add(root, ctx.cylinder, 0x6b5843, [-7.6, 0.4, 3], [0.36, 0.8, 0.36])
  })
  // 屋后坡上四只羊：白、奶油、灰、黑，各朝一边低头吃草。
  const sheep = [
    [-6.5, -6.2, 0.4, 0xece6d8],
    [-2.4, -8.0, 2.3, 0xd9d2c0],
    [2.2, -6.8, 4.1, 0x8c8780],
    [5.6, -8.6, 5.6, 0x34302c],
  ] as const
  for (const [sx, sz, yaw, wool] of sheep) {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw)
    ctx.onGround(sx, sz, () => {
      ctx.add(root, ctx.round, wool, [sx, 0.52, sz], [0.36, 0.3, 0.52], [0, yaw, 0])
      ctx.add(
        root,
        ctx.box,
        0x2c2622,
        [sx + fx * 0.52, 0.38, sz + fz * 0.52],
        [0.17, 0.2, 0.26],
        [0.5, yaw, 0],
      )
      for (const [lx, lz] of [
        [-0.15, -0.28],
        [0.15, -0.28],
        [-0.15, 0.28],
        [0.15, 0.28],
      ] as const) {
        const wx = sx + lx * Math.cos(yaw) + lz * fx,
          wz = sz - lx * Math.sin(yaw) + lz * fz
        ctx.add(root, ctx.box, 0x2c2622, [wx, 0.14, wz], [0.07, 0.3, 0.07])
      }
    })
  }
}
