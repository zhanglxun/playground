import * as THREE from 'three'

import {
  createDecorationModelCtx,
  disposeDecorationModelCtx,
  trackGeometry,
  trackMaterial,
  type DecorationModelCtx,
} from './DecorationModelCtx'
import type { DecorationModelBuilder } from './decorationModelRegistry'

/**
 * 热带环礁乐园 · 海湾度假区（M12 批次 D，§6.2）的六件装饰。
 *
 * ## 为什么这里的装饰要比别的主题大一圈
 *
 * 环礁主题的相机 `viewHeight: 200`（`atollLagoonTheme.ts`），是其余主题
 * （悉尼/广州/埃及/新西兰的 76–100）的两倍多——这张图要同时装下主岛、礁湖和
 * 三座外岛。镜头远一倍，按新西兰的尺寸（1×1 装饰主体 0.8–1.2 世界单位）建出
 * 来的东西在屏幕上只剩几个像素，度假区的沙滩氛围完全堆不起来。
 *
 * 所以本文件统一放大：**1×1 格装饰主体 1.6–2.4 世界单位，2×1 格（热带花门）
 * 长边到 3 左右**。坐标仍按顺手的比例写，最后用 `group.scale` 推到目标区间。
 *
 * ## 配色
 *
 * 沙 / 柚木 / 白是底色，珊瑚粉红、橙、紫和海蓝做点缀；本区没有夜间发光件，
 * 夜里的亮度全部交给酒店与道路照明（§6.1 的亮度分级）。
 */

const CORAL_PINK = 0xf07f7f
const CORAL_ORANGE = 0xf2a154
const CORAL_PURPLE = 0x9b7bc4
const SAND = 0xe8d5a8
const TEAK = 0xa8763e
const SEA_BLUE = 0x3fb8c8
const SHELL_WHITE = 0xf6f4ee

function addMesh(
  ctx: DecorationModelCtx,
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
  position: readonly [number, number, number],
  rotation?: readonly [number, number, number],
): THREE.Mesh {
  trackGeometry(ctx, geometry)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  if (rotation) mesh.rotation.set(...rotation)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

function solidMaterial(
  ctx: DecorationModelCtx,
  color: number,
  extra?: Partial<THREE.MeshStandardMaterialParameters>,
) {
  return trackMaterial(ctx, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }))
}

function staticModel(
  name: string,
  build: (ctx: DecorationModelCtx, group: THREE.Group) => void,
  scale: number,
): DecorationModelBuilder {
  return () => {
    const ctx = createDecorationModelCtx()
    const group = new THREE.Group()
    group.name = name
    build(ctx, group)
    group.scale.setScalar(scale)
    const disposed = { value: false }
    return {
      group,
      dispose() {
        if (disposed.value) return
        disposed.value = true
        disposeDecorationModelCtx(ctx)
      },
    }
  }
}

/** 棕榈叶：一圈斜插的扁锥，各自带一点随机下垂——所有装饰的棕榈共用这套画法。 */
function addPalmCrown(
  ctx: DecorationModelCtx,
  parent: THREE.Object3D,
  center: readonly [number, number, number],
  frondLength: number,
  frondMaterial: THREE.MeshStandardMaterial,
  seed = 0,
): void {
  const frondCount = 7
  for (let index = 0; index < frondCount; index += 1) {
    const angle = (index / frondCount) * Math.PI * 2 + seed
    // 叶片长度交替，冠幅才不会像一把规整的伞。
    const length = frondLength * (index % 2 === 0 ? 1 : 0.82)
    // droop 越大叶片越平，交错取值让冠层有厚度而不是一个平面。
    const droop = 0.95 + (index % 3) * 0.16
    const frond = addMesh(
      ctx,
      parent,
      new THREE.ConeGeometry(length * 0.2, length, 4),
      frondMaterial,
      [
        center[0] + Math.cos(angle) * length * 0.42,
        center[1] - (droop - 1) * length * 0.2,
        center[2] + Math.sin(angle) * length * 0.42,
      ],
      [0, -angle, droop],
    )
    frond.scale.set(1, 1, 0.34)
  }
}

/**
 * 棕榈躺椅组（1×1）：两张躺椅斜对着海，中间一棵小棕榈。
 *
 * 躺椅的靠背要分成「躺平的坐面 + 抬起的背板」两段，一整块斜板会读成滑梯。
 */
const buildPalmLounger = staticModel(
  'Atoll Palm Lounger',
  (ctx, group) => {
    const deck = solidMaterial(ctx, 0xf1e6cd, { roughness: 0.85 })
    const frame = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.6, metalness: 0.15 })
    const towel = solidMaterial(ctx, CORAL_PINK, { roughness: 0.9 })
    const trunk = solidMaterial(ctx, TEAK, { roughness: 0.9 })
    const frondMat = solidMaterial(ctx, 0x4f9d5c, { roughness: 0.75 })
    const sandBase = solidMaterial(ctx, SAND, { roughness: 0.95 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.86, 0.94, 0.08, 12), sandBase, [0, 0.04, 0])

    const addLounger = (offset: readonly [number, number], yaw: number, cloth: number) => {
      const lounger = new THREE.Group()
      lounger.position.set(offset[0], 0.08, offset[1])
      lounger.rotation.y = yaw
      group.add(lounger)
      // 坐面平躺，背板抬起约 40°。
      addMesh(ctx, lounger, new THREE.BoxGeometry(0.36, 0.06, 0.62), deck, [0, 0.26, 0.08])
      addMesh(
        ctx,
        lounger,
        new THREE.BoxGeometry(0.36, 0.06, 0.42),
        deck,
        [0, 0.38, -0.36],
        [-0.7, 0, 0],
      )
      for (const [lx, lz] of [
        [-0.15, 0.3],
        [0.15, 0.3],
        [-0.15, -0.16],
        [0.15, -0.16],
      ] as const) {
        addMesh(ctx, lounger, new THREE.CylinderGeometry(0.025, 0.025, 0.24, 5), frame, [
          lx,
          0.13,
          lz,
        ])
      }
      // 搭在坐面上的浴巾，是这组装饰唯一的高饱和色块。
      addMesh(
        ctx,
        lounger,
        new THREE.BoxGeometry(0.3, 0.03, 0.34),
        cloth === 0 ? towel : frame,
        [0, 0.3, 0.06],
      )
    }
    addLounger([-0.36, 0.14], 0.18, 0)
    addLounger([0.36, 0.02], -0.22, 1)

    // 小棕榈：树干带一点弯，靠两段圆柱错开角度实现。
    addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.075, 0.11, 0.9, 7),
      trunk,
      [-0.02, 0.53, -0.52],
    )
    addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.055, 0.08, 0.66, 7),
      trunk,
      [0.08, 1.24, -0.56],
      [0, 0, -0.2],
    )
    addPalmCrown(ctx, group, [0.16, 1.56, -0.58], 0.72, frondMat, 0.4)
    // 树下两颗椰子。
    for (const cx of [-0.12, 0.06] as const) {
      addMesh(ctx, group, new THREE.SphereGeometry(0.075, 7, 5), trunk, [cx, 0.12, -0.34])
    }
  },
  1.15,
)

/**
 * 条纹遮阳伞（1×1）：红白 / 蓝白相间的伞面。
 *
 * 条纹不能靠贴图，只能靠几何：把伞面拆成 8 个 `ConeGeometry` 扇形楔块，
 * 相邻楔块换材质。楔块数是偶数，绕一圈才不会出现两块同色相邻。
 */
const buildStripedParasol = staticModel(
  'Atoll Striped Parasol',
  (ctx, group) => {
    const white = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.72 })
    const red = solidMaterial(ctx, CORAL_PINK, { roughness: 0.72 })
    const blue = solidMaterial(ctx, SEA_BLUE, { roughness: 0.72 })
    const pole = solidMaterial(ctx, TEAK, { roughness: 0.85 })
    const sandBase = solidMaterial(ctx, SAND, { roughness: 0.95 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.34, 0.42, 0.14, 10), sandBase, [0, 0.07, 0])
    addMesh(ctx, group, new THREE.CylinderGeometry(0.05, 0.065, 1.72, 8), pole, [0, 0.9, 0])

    const SEGMENTS = 8
    const CANOPY_RADIUS = 0.92
    const wedgeGeometry = trackGeometry(
      ctx,
      new THREE.ConeGeometry(CANOPY_RADIUS, 0.4, 4, 1, true, 0, (Math.PI * 2) / SEGMENTS),
    )
    for (let index = 0; index < SEGMENTS; index += 1) {
      // 红白与蓝白交替出现在同一把伞上，一件装饰同时覆盖 §6.2 的两种配色。
      const material = index % 2 === 0 ? white : index % 4 === 1 ? red : blue
      const wedge = new THREE.Mesh(wedgeGeometry, material)
      wedge.rotation.y = (index / SEGMENTS) * Math.PI * 2
      wedge.position.y = 1.74
      wedge.castShadow = true
      group.add(wedge)
    }
    // 伞骨末端的小垂片，让伞沿有厚度。
    for (let index = 0; index < SEGMENTS; index += 1) {
      const angle = ((index + 0.5) / SEGMENTS) * Math.PI * 2
      addMesh(ctx, group, new THREE.BoxGeometry(0.1, 0.09, 0.06), pole, [
        Math.cos(angle) * CANOPY_RADIUS,
        1.55,
        Math.sin(angle) * CANOPY_RADIUS,
      ])
    }
    addMesh(ctx, group, new THREE.SphereGeometry(0.08, 8, 6), pole, [0, 1.98, 0])
  },
  1.05,
)

/**
 * 沙堡（1×1）：中央塔楼 + 四角小塔 + 一面小旗。
 *
 * 塔身用上小下大的圆柱（`CylinderGeometry` 的两个半径不同）而不是等径柱，
 * 才有手堆沙子那种塌肩的感觉。
 */
const buildSandcastle = staticModel(
  'Atoll Sandcastle',
  (ctx, group) => {
    const sand = solidMaterial(ctx, SAND, { roughness: 0.98 })
    const sandDark = solidMaterial(ctx, 0xd2bb8a, { roughness: 0.98 })
    const flag = solidMaterial(ctx, CORAL_ORANGE, { roughness: 0.8 })
    const pole = solidMaterial(ctx, 0x7c552b, { roughness: 0.85 })
    const shellMat = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.8 })

    // 底盘 + 一圈矮城墙。
    addMesh(ctx, group, new THREE.CylinderGeometry(0.9, 1.0, 0.14, 12), sand, [0, 0.07, 0])
    addMesh(ctx, group, new THREE.BoxGeometry(1.24, 0.3, 1.24), sandDark, [0, 0.29, 0])
    // 城垛：沿方形墙顶均匀排一圈小块。
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2
      addMesh(ctx, group, new THREE.BoxGeometry(0.13, 0.14, 0.13), sandDark, [
        Math.cos(angle) * 0.56,
        0.51,
        Math.sin(angle) * 0.56,
      ])
    }

    const addTower = (x: number, z: number, height: number, radius: number, withFlag: boolean) => {
      addMesh(ctx, group, new THREE.CylinderGeometry(radius * 0.82, radius, height, 9), sand, [
        x,
        0.36 + height / 2,
        z,
      ])
      addMesh(ctx, group, new THREE.ConeGeometry(radius * 1.1, radius * 1.5, 9), sandDark, [
        x,
        0.36 + height + radius * 0.75,
        z,
      ])
      if (!withFlag) return
      const flagTop = 0.36 + height + radius * 1.5
      addMesh(ctx, group, new THREE.CylinderGeometry(0.018, 0.018, 0.42, 4), pole, [
        x,
        flagTop + 0.21,
        z,
      ])
      addMesh(ctx, group, new THREE.BoxGeometry(0.3, 0.17, 0.02), flag, [
        x + 0.15,
        flagTop + 0.3,
        z,
      ])
    }
    addTower(0, 0, 0.86, 0.3, true)
    addTower(-0.46, -0.44, 0.42, 0.19, false)
    addTower(0.46, 0.44, 0.4, 0.18, false)
    addTower(0.46, -0.44, 0.34, 0.17, false)

    // 拱门和两枚装饰贝壳，避免沙堡只有塔。
    addMesh(ctx, group, new THREE.BoxGeometry(0.24, 0.22, 0.08), pole, [0, 0.3, 0.63])
    for (const [sx, sz] of [
      [-0.72, 0.46],
      [0.66, -0.6],
    ] as const) {
      const shell = addMesh(ctx, group, new THREE.SphereGeometry(0.12, 7, 5), shellMat, [
        sx,
        0.16,
        sz,
      ])
      shell.scale.set(1, 0.55, 1)
    }
  },
  1.1,
)

/**
 * 冲浪板架（1×1）：三块彩色冲浪板斜靠在木架上。
 *
 * 板身用压扁的 `CapsuleGeometry` —— 两头收圆正好是冲浪板的轮廓，用 Box 会
 * 读成货架上的木板。
 */
const buildSurfboardRack = staticModel(
  'Atoll Surfboard Rack',
  (ctx, group) => {
    const timber = solidMaterial(ctx, TEAK, { roughness: 0.9 })
    const boardColors = [CORAL_PINK, SEA_BLUE, CORAL_PURPLE] as const
    const boardMaterials = boardColors.map((color) =>
      solidMaterial(ctx, color, { roughness: 0.45 }),
    )
    const stripeMat = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.45 })
    const sandBase = solidMaterial(ctx, SAND, { roughness: 0.95 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.82, 0.9, 0.08, 12), sandBase, [0, 0.04, 0])
    // A 字木架：两根立柱 + 一根横梁。
    for (const x of [-0.62, 0.62] as const) {
      addMesh(
        ctx,
        group,
        new THREE.CylinderGeometry(0.06, 0.075, 1.14, 6),
        timber,
        [x, 0.62, -0.1],
        [0.22, 0, 0],
      )
    }
    addMesh(ctx, group, new THREE.BoxGeometry(1.4, 0.08, 0.09), timber, [0, 1.02, -0.22])
    addMesh(ctx, group, new THREE.BoxGeometry(1.32, 0.07, 0.08), timber, [0, 0.42, -0.16])

    const boardGeometry = trackGeometry(ctx, new THREE.CapsuleGeometry(0.2, 0.9, 3, 8))
    const stripeGeometry = trackGeometry(ctx, new THREE.BoxGeometry(0.045, 1.1, 0.05))
    boardMaterials.forEach((material, index) => {
      const board = new THREE.Group()
      board.position.set(-0.5 + index * 0.5, 0.72, 0.06 + (index % 2) * 0.05)
      // 每块板换一点倾角和朝向，看着像随手靠上去的。
      board.rotation.set(-0.34 - index * 0.04, (index - 1) * 0.26, (index - 1) * 0.1)
      const body = new THREE.Mesh(boardGeometry, material)
      body.scale.set(1, 1, 0.2)
      body.castShadow = true
      board.add(body)
      const stripe = new THREE.Mesh(stripeGeometry, stripeMat)
      stripe.position.z = 0.05
      board.add(stripe)
      // 尾鳍。
      const fin = new THREE.Mesh(
        trackGeometry(ctx, new THREE.ConeGeometry(0.08, 0.18, 4)),
        stripeMat,
      )
      fin.position.set(0, -0.5, 0.12)
      fin.rotation.x = Math.PI / 2
      board.add(fin)
      group.add(board)
    })
  },
  1.25,
)

/**
 * 热带花门（2×1 格）：步道入口的拱门，横跨的一面挂满花簇。
 *
 * 拱顶用 `TorusGeometry` 的上半圈（`arc = Math.PI`）而不是拼两根斜柱——半圆
 * 拱在俯视镜头下才有「门」的读法。整体沿 X 方向铺开，短边留给通行。
 */
const buildFlowerArch = staticModel(
  'Atoll Flower Arch',
  (ctx, group) => {
    const timber = solidMaterial(ctx, TEAK, { roughness: 0.88 })
    const leaf = solidMaterial(ctx, 0x4f9d5c, { roughness: 0.8 })
    const blossomPink = solidMaterial(ctx, CORAL_PINK, { roughness: 0.7 })
    const blossomOrange = solidMaterial(ctx, CORAL_ORANGE, { roughness: 0.7 })
    const blossomPurple = solidMaterial(ctx, CORAL_PURPLE, { roughness: 0.7 })
    const blossomWhite = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.7 })
    const sandBase = solidMaterial(ctx, SAND, { roughness: 0.95 })

    const HALF_SPAN = 0.86
    const LEG_HEIGHT = 1.15

    for (const side of [-1, 1] as const) {
      addMesh(ctx, group, new THREE.BoxGeometry(0.42, 0.1, 0.4), sandBase, [
        side * HALF_SPAN,
        0.05,
        0,
      ])
      addMesh(ctx, group, new THREE.CylinderGeometry(0.085, 0.1, LEG_HEIGHT, 8), timber, [
        side * HALF_SPAN,
        0.1 + LEG_HEIGHT / 2,
        0,
      ])
    }
    // 半圆拱顶，直径正好接上两根立柱。
    addMesh(ctx, group, new THREE.TorusGeometry(HALF_SPAN, 0.085, 6, 18, Math.PI), timber, [
      0,
      0.1 + LEG_HEIGHT,
      0,
    ])

    // 花簇沿拱线分布，两侧密、顶部稀，像是从柱脚往上爬的藤。
    const blossoms = [blossomPink, blossomOrange, blossomPurple, blossomWhite] as const
    const clusterGeometry = trackGeometry(ctx, new THREE.IcosahedronGeometry(0.13, 0))
    const leafGeometry = trackGeometry(ctx, new THREE.ConeGeometry(0.08, 0.22, 4))
    const CLUSTERS = 13
    for (let index = 0; index < CLUSTERS; index += 1) {
      const t = index / (CLUSTERS - 1)
      const angle = Math.PI * t
      const x = Math.cos(angle) * HALF_SPAN
      const y = 0.1 + LEG_HEIGHT + Math.sin(angle) * HALF_SPAN
      const z = ((index % 3) - 1) * 0.12
      const cluster = new THREE.Mesh(clusterGeometry, blossoms[index % blossoms.length]!)
      cluster.position.set(x, y, z)
      cluster.scale.setScalar(0.8 + (index % 3) * 0.28)
      cluster.rotation.set(index, index * 0.7, 0)
      cluster.castShadow = true
      group.add(cluster)
      const foliage = new THREE.Mesh(leafGeometry, leaf)
      foliage.position.set(x * 0.95, y - 0.14, z - 0.1)
      foliage.rotation.set(1.2, index * 0.9, 0.4)
      group.add(foliage)
    }
    // 柱脚各再堆一簇花，把藤的起点交代清楚。
    for (const side of [-1, 1] as const) {
      for (let index = 0; index < 3; index += 1) {
        const cluster = new THREE.Mesh(clusterGeometry, blossoms[(index + 1) % blossoms.length]!)
        cluster.position.set(
          side * (HALF_SPAN + (index - 1) * 0.1),
          0.24 + index * 0.26,
          0.12 - index * 0.1,
        )
        cluster.scale.setScalar(0.9 + (index % 2) * 0.3)
        group.add(cluster)
      }
    }
  },
  1.35,
)

/**
 * 鸡尾酒小车（1×1）：小推车 + 条纹遮阳顶 + 台面上的杯子。
 *
 * 遮阳顶做成四坡的扁锥并压低，从俯视角能看见车身；做成平顶会把整辆车盖住，
 * 只剩一块方形色板。
 */
const buildCocktailCart = staticModel(
  'Atoll Cocktail Cart',
  (ctx, group) => {
    const timber = solidMaterial(ctx, TEAK, { roughness: 0.88 })
    const counter = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.7 })
    const canopyA = solidMaterial(ctx, CORAL_PINK, { roughness: 0.75 })
    const canopyB = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.75 })
    const wheelMat = solidMaterial(ctx, 0x5c4530, { roughness: 0.8 })
    const juice = solidMaterial(ctx, CORAL_ORANGE, { roughness: 0.35 })
    const glass = solidMaterial(ctx, 0xdff0f2, { roughness: 0.25, metalness: 0.2 })
    const garnish = solidMaterial(ctx, 0x4f9d5c, { roughness: 0.7 })

    // 车身：柜体 + 台面 + 两只木轮 + 一根推把。
    addMesh(ctx, group, new THREE.BoxGeometry(1.06, 0.5, 0.56), timber, [0, 0.52, 0])
    addMesh(ctx, group, new THREE.BoxGeometry(1.18, 0.08, 0.66), counter, [0, 0.81, 0])
    addMesh(ctx, group, new THREE.BoxGeometry(1.0, 0.06, 0.5), timber, [0, 0.33, 0])
    for (const side of [-1, 1] as const) {
      const wheel = addMesh(
        ctx,
        group,
        new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12),
        wheelMat,
        [side * 0.44, 0.24, 0.2],
        [0, 0, Math.PI / 2],
      )
      wheel.rotation.set(0, 0, Math.PI / 2)
    }
    addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6),
      timber,
      [-0.62, 0.86, -0.2],
      [0, 0, 0.5],
    )

    // 遮阳顶：四根细柱撑起一个压扁的四坡锥，粉白两片错开叠出条纹感。
    for (const [px, pz] of [
      [-0.5, -0.26],
      [0.5, -0.26],
      [-0.5, 0.26],
      [0.5, 0.26],
    ] as const) {
      addMesh(ctx, group, new THREE.CylinderGeometry(0.03, 0.038, 0.66, 5), timber, [px, 1.18, pz])
    }
    const canopyGeometry = trackGeometry(
      ctx,
      new THREE.ConeGeometry(0.86, 0.3, 4, 1, true, 0, Math.PI),
    )
    for (const [index, material] of [canopyA, canopyB].entries()) {
      const half = new THREE.Mesh(canopyGeometry, material)
      half.position.set(0, 1.6, 0)
      half.rotation.y = Math.PI / 4 + index * Math.PI
      half.scale.set(1, 1, 0.82)
      half.castShadow = true
      group.add(half)
    }
    addMesh(ctx, group, new THREE.SphereGeometry(0.075, 8, 6), timber, [0, 1.76, 0])

    // 台面上的三杯饮料：杯身 + 一层果汁 + 一片装饰叶。
    const cupGeometry = trackGeometry(ctx, new THREE.CylinderGeometry(0.085, 0.05, 0.22, 8))
    const juiceGeometry = trackGeometry(ctx, new THREE.CylinderGeometry(0.075, 0.05, 0.13, 8))
    for (const [index, cx] of [-0.3, 0.02, 0.34].entries()) {
      const cup = new THREE.Mesh(cupGeometry, glass)
      cup.position.set(cx, 0.96, index === 1 ? 0.12 : -0.06)
      cup.castShadow = true
      group.add(cup)
      const fill = new THREE.Mesh(juiceGeometry, juice)
      fill.position.copy(cup.position).setY(0.93)
      group.add(fill)
      const leaf = new THREE.Mesh(
        trackGeometry(ctx, new THREE.ConeGeometry(0.045, 0.16, 4)),
        garnish,
      )
      leaf.position.copy(cup.position).setY(1.12)
      leaf.rotation.z = 0.5 - index * 0.4
      group.add(leaf)
    }
  },
  1.05,
)

export const ATOLL_BAY_RESORT_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'atoll-palm-lounger': buildPalmLounger,
  'atoll-striped-parasol': buildStripedParasol,
  'atoll-sandcastle': buildSandcastle,
  'atoll-surfboard-rack': buildSurfboardRack,
  'atoll-flower-arch': buildFlowerArch,
  'atoll-cocktail-cart': buildCocktailCart,
}
