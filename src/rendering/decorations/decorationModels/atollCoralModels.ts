import * as THREE from 'three'

import {
  createDecorationModelCtx,
  disposeDecorationModelCtx,
  trackGeometry,
  trackMaterial,
  type DecorationModelCtx,
} from './DecorationModelCtx'
import type { DecorationModelBuilder, DecorationModelInstance } from './decorationModelRegistry'

/**
 * 热带环礁乐园 · 珊瑚探秘区（M12 批次 D，§6.1）的六件装饰。
 *
 * ## 为什么这里的装饰要比别的主题大一圈
 *
 * 环礁主题的相机 `viewHeight: 200`（`atollLagoonTheme.ts`），是其余主题
 * （悉尼/广州/埃及/新西兰的 76–100）的两倍多——因为这张图要同时装下主岛、
 * 礁湖和三座外岛。镜头拉远一倍，按新西兰的尺寸（1×1 装饰主体 0.8–1.2 世界
 * 单位）建出来的东西在屏幕上只剩几个像素，成区效果完全读不出来。
 *
 * 所以本文件的取值统一放大：**1×1 格装饰主体 1.6–2.4 世界单位，2×2 格
 * （珊瑚花园）3–4 世界单位**。建模时仍按顺手的比例写坐标，最后用
 * `group.scale` 把整体推到目标区间——这样调尺寸只改一个数，不用重排所有点。
 *
 * ## 配色
 *
 * 珊瑚粉红 / 橙 / 紫是本区的主色，沙、柚木、海蓝、白做配角；夜间只有浮标串
 * 发光，且亮度压得很低（§6.1：「亮度必须低于酒店/道路照明」）。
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

/**
 * 成区核心（2×2 格）：红/橙/紫三色珊瑚长在一座沙丘礁盘上。
 *
 * 三种形态各司其职，缺一种就不像珊瑚礁：**鹿角珊瑚**（分叉柱体）给高度和
 * 剪影，**脑珊瑚**（压扁的球）给厚重的底盘，**扇珊瑚**（竖起来的圆环片段）
 * 给宽度。只堆柱体会读成一丛枯枝，只堆球会读成一堆石头。
 */
const buildCoralGarden = staticModel(
  'Atoll Coral Garden',
  (ctx, group) => {
    const sand = solidMaterial(ctx, SAND, { roughness: 0.95 })
    const reefRock = solidMaterial(ctx, 0xc9b48c, { roughness: 0.95 })
    const pink = solidMaterial(ctx, CORAL_PINK, { roughness: 0.6 })
    const orange = solidMaterial(ctx, CORAL_ORANGE, { roughness: 0.6 })
    const purple = solidMaterial(ctx, CORAL_PURPLE, { roughness: 0.6 })
    const tipMat = solidMaterial(ctx, 0xfbd7cf, { roughness: 0.55 })

    // 礁盘：两层浅沙台，边缘散几块礁石，免得珊瑚看着像插在平地上。
    addMesh(ctx, group, new THREE.CylinderGeometry(1.5, 1.68, 0.16, 14), sand, [0, 0.08, 0])
    addMesh(ctx, group, new THREE.CylinderGeometry(1.08, 1.26, 0.14, 12), sand, [0.06, 0.22, -0.04])
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2 + 0.4
      const rock = addMesh(
        ctx,
        group,
        new THREE.DodecahedronGeometry(0.16 + (index % 3) * 0.05, 0),
        reefRock,
        [Math.cos(angle) * 1.34, 0.14, Math.sin(angle) * 1.34],
      )
      rock.rotation.set(index * 0.7, angle, 0.35)
    }

    // 鹿角珊瑚：一根主干分出三根斜枝，枝端点一颗浅色球当生长尖。
    const addStaghorn = (
      material: THREE.MeshStandardMaterial,
      base: readonly [number, number, number],
      height: number,
      yaw: number,
    ) => {
      const trunk = addMesh(
        ctx,
        group,
        new THREE.CylinderGeometry(height * 0.09, height * 0.16, height, 7),
        material,
        [base[0], base[1] + height / 2, base[2]],
      )
      trunk.rotation.z = Math.sin(yaw) * 0.08
      for (let index = 0; index < 3; index += 1) {
        const angle = yaw + (index / 3) * Math.PI * 2
        const branchLength = height * (0.5 + (index % 2) * 0.16)
        const tilt = 0.55 + (index % 2) * 0.18
        const branchY = base[1] + height * (0.5 + index * 0.14)
        const dx = Math.cos(angle) * Math.sin(tilt) * branchLength * 0.5
        const dz = Math.sin(angle) * Math.sin(tilt) * branchLength * 0.5
        const branch = addMesh(
          ctx,
          group,
          new THREE.CylinderGeometry(height * 0.055, height * 0.09, branchLength, 6),
          material,
          [base[0] + dx, branchY + Math.cos(tilt) * branchLength * 0.5, base[2] + dz],
        )
        branch.rotation.set(0, -angle, tilt)
        addMesh(ctx, group, new THREE.SphereGeometry(height * 0.075, 7, 5), tipMat, [
          base[0] + dx * 2,
          branchY + Math.cos(tilt) * branchLength,
          base[2] + dz * 2,
        ])
      }
    }
    addStaghorn(pink, [-0.36, 0.28, 0.18], 1.5, 0.3)
    addStaghorn(orange, [0.44, 0.28, 0.4], 1.14, 2.1)
    addStaghorn(purple, [0.2, 0.28, -0.5], 0.94, 4.0)

    // 脑珊瑚：压扁的球加几道横向沟纹（细圆环），一眼能和石头区分开。
    const addBrainCoral = (
      material: THREE.MeshStandardMaterial,
      center: readonly [number, number, number],
      radius: number,
    ) => {
      const dome = addMesh(ctx, group, new THREE.SphereGeometry(radius, 12, 8), material, center)
      dome.scale.set(1.15, 0.68, 1)
      for (const [index, ring] of [0.34, 0.66].entries()) {
        const groove = addMesh(
          ctx,
          group,
          new THREE.TorusGeometry(radius * (1 - ring * 0.4), radius * 0.06, 4, 12),
          tipMat,
          [center[0], center[1] + radius * (0.1 + index * 0.24), center[2]],
          [Math.PI / 2, 0, index * 0.6],
        )
        groove.scale.set(1.15, 1, 1)
      }
    }
    addBrainCoral(purple, [-0.86, 0.32, -0.5], 0.34)
    addBrainCoral(pink, [0.86, 0.24, -0.16], 0.26)

    // 扇珊瑚：竖起来的半圆环 + 两根扇骨，给礁盘补上横向体量。
    const addSeaFan = (
      material: THREE.MeshStandardMaterial,
      center: readonly [number, number, number],
      radius: number,
      yaw: number,
    ) => {
      addMesh(
        ctx,
        group,
        new THREE.TorusGeometry(radius, radius * 0.11, 5, 12, Math.PI),
        material,
        center,
        [0, yaw, 0],
      )
      for (const lean of [-0.42, 0.42] as const) {
        const rib = addMesh(
          ctx,
          group,
          new THREE.CylinderGeometry(radius * 0.06, radius * 0.08, radius * 1.05, 5),
          material,
          [center[0], center[1] + radius * 0.45, center[2]],
        )
        rib.rotation.set(0, yaw, lean)
      }
    }
    addSeaFan(orange, [-0.72, 0.3, 0.66], 0.58, 0.5)
    addSeaFan(pink, [0.92, 0.28, 0.72], 0.44, -0.8)
  },
  1.12,
)

/**
 * 潜水望远镜（1×1）：立柱 + 明确朝向 +Z（海面）的望远镜筒。
 *
 * 镜筒故意做成前粗后细的两段，并把目镜、遮光罩和握把都留出来——只放一根光
 * 秃秃的圆柱在俯视镜头下会读成路灯。
 */
const buildDivingTelescope = staticModel(
  'Atoll Diving Telescope',
  (ctx, group) => {
    const stone = solidMaterial(ctx, 0xd6c9ae, { roughness: 0.92 })
    const post = solidMaterial(ctx, 0x4f5a60, { metalness: 0.4, roughness: 0.45 })
    const body = solidMaterial(ctx, CORAL_ORANGE, { metalness: 0.25, roughness: 0.42 })
    const lens = solidMaterial(ctx, SEA_BLUE, { metalness: 0.5, roughness: 0.2 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.4, 0.48, 0.16, 12), stone, [0, 0.08, 0])
    addMesh(ctx, group, new THREE.CylinderGeometry(0.11, 0.15, 1.3, 10), post, [0, 0.81, 0])
    // 云台：一个球头，镜筒挂在它上面，看着可以转。
    addMesh(ctx, group, new THREE.SphereGeometry(0.17, 10, 8), post, [0, 1.5, 0])

    // 镜筒整体挂在一个下俯的子组里——朝海面看，不是望天。
    const barrel = new THREE.Group()
    barrel.position.set(0, 1.5, 0)
    barrel.rotation.x = -0.42
    group.add(barrel)
    addMesh(
      ctx,
      barrel,
      new THREE.CylinderGeometry(0.16, 0.16, 0.62, 10),
      body,
      [0, 0, 0.2],
      [Math.PI / 2, 0, 0],
    )
    addMesh(
      ctx,
      barrel,
      new THREE.CylinderGeometry(0.2, 0.17, 0.24, 10),
      body,
      [0, 0, 0.62],
      [Math.PI / 2, 0, 0],
    )
    addMesh(
      ctx,
      barrel,
      new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10),
      lens,
      [0, 0, 0.75],
      [Math.PI / 2, 0, 0],
    )
    // 目镜一侧：细一截，末端一小片深色镜片。
    addMesh(
      ctx,
      barrel,
      new THREE.CylinderGeometry(0.1, 0.13, 0.28, 8),
      body,
      [0, 0, -0.22],
      [Math.PI / 2, 0, 0],
    )
    addMesh(
      ctx,
      barrel,
      new THREE.CylinderGeometry(0.1, 0.1, 0.04, 8),
      lens,
      [0, 0, -0.37],
      [Math.PI / 2, 0, 0],
    )
    for (const side of [-1, 1] as const) {
      addMesh(
        ctx,
        barrel,
        new THREE.CylinderGeometry(0.035, 0.035, 0.26, 6),
        post,
        [side * 0.2, -0.06, -0.02],
        [0, 0, side * 0.5],
      )
    }
  },
  1.15,
)

/**
 * 海龟观景牌（1×1）：柚木牌 + 正面的海龟浮雕。
 *
 * 浮雕不是贴图，是几块薄板叠在牌面上——龟壳一块压扁的球、四片鳍状肢、一个
 * 头。低多边形下这样比刻线更容易读出「海龟」。
 */
const buildTurtleSign = staticModel(
  'Atoll Turtle Sign',
  (ctx, group) => {
    const teak = solidMaterial(ctx, TEAK, { roughness: 0.88 })
    const teakDark = solidMaterial(ctx, 0x7c552b, { roughness: 0.9 })
    const board = solidMaterial(ctx, 0xd9c49a, { roughness: 0.85 })
    const shell = solidMaterial(ctx, 0x3f7a63, { roughness: 0.7 })
    const shellPlate = solidMaterial(ctx, 0x5fa07f, { roughness: 0.7 })

    for (const x of [-0.42, 0.42] as const) {
      addMesh(ctx, group, new THREE.CylinderGeometry(0.075, 0.09, 1.5, 7), teakDark, [x, 0.75, 0])
    }
    // 牌面 + 一圈稍大的底板，做出「木框」的边。
    addMesh(ctx, group, new THREE.BoxGeometry(1.14, 0.78, 0.07), teak, [0, 1.16, 0])
    addMesh(ctx, group, new THREE.BoxGeometry(0.98, 0.62, 0.04), board, [0, 1.16, 0.05])
    // 顶部小披檐，挡雨也是让牌子不至于是个纯矩形。
    addMesh(
      ctx,
      group,
      new THREE.BoxGeometry(1.26, 0.06, 0.26),
      teakDark,
      [0, 1.58, 0.06],
      [0.28, 0, 0],
    )

    const turtle = new THREE.Group()
    turtle.position.set(0, 1.16, 0.09)
    group.add(turtle)
    const carapace = addMesh(ctx, turtle, new THREE.SphereGeometry(0.2, 10, 7), shell, [0, 0.02, 0])
    carapace.scale.set(1.15, 0.9, 0.28)
    // 背甲上的三块盾片，给剪影加一点纹理。
    for (const [px, py] of [
      [0, 0.08],
      [-0.09, -0.04],
      [0.09, -0.04],
    ] as const) {
      const plate = addMesh(ctx, turtle, new THREE.SphereGeometry(0.06, 6, 5), shellPlate, [
        px,
        py + 0.02,
        0.05,
      ])
      plate.scale.set(1, 1, 0.35)
    }
    const head = addMesh(ctx, turtle, new THREE.SphereGeometry(0.08, 8, 6), shell, [0, 0.24, 0.01])
    head.scale.set(0.9, 1, 0.3)
    for (const [fx, fy, rot] of [
      [-0.24, 0.1, 0.7],
      [0.24, 0.1, -0.7],
      [-0.2, -0.14, -0.5],
      [0.2, -0.14, 0.5],
    ] as const) {
      const flipper = addMesh(
        ctx,
        turtle,
        new THREE.BoxGeometry(0.2, 0.08, 0.035),
        shell,
        [fx, fy, 0],
        [0, 0, rot],
      )
      flipper.scale.set(1, 1, 1)
    }
  },
  1.3,
)

/**
 * 礁石潮池（1×1）：环形礁石围出一汪水，水面浮一只海星。
 *
 * 关键是水面要**低于**礁石顶，从俯视角才有「一汪」的凹陷感；水面和石顶齐平
 * 时看起来只是一块蓝色圆饼。
 */
const buildTidePool = staticModel(
  'Atoll Tide Pool',
  (ctx, group) => {
    const rock = solidMaterial(ctx, 0xb9a582, { roughness: 0.96 })
    const rockDark = solidMaterial(ctx, 0x8f7d5f, { roughness: 0.96 })
    const water = solidMaterial(ctx, SEA_BLUE, { roughness: 0.25, metalness: 0.2 })
    const starfish = solidMaterial(ctx, CORAL_ORANGE, { roughness: 0.7 })
    const anemone = solidMaterial(ctx, CORAL_PURPLE, { roughness: 0.65 })
    const sandBed = solidMaterial(ctx, SAND, { roughness: 0.95 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.94, 1.02, 0.18, 14), sandBed, [0, 0.09, 0])
    // 一圈大小不一的礁石，半径和高度都错开，避免读成一个规整的花坛。
    const rockCount = 9
    for (let index = 0; index < rockCount; index += 1) {
      const angle = (index / rockCount) * Math.PI * 2
      const radius = 0.78 + (index % 3) * 0.06
      const size = 0.2 + (index % 4) * 0.055
      const boulder = addMesh(
        ctx,
        group,
        new THREE.DodecahedronGeometry(size, 0),
        index % 2 === 0 ? rock : rockDark,
        [Math.cos(angle) * radius, 0.16 + size * 0.5, Math.sin(angle) * radius],
      )
      boulder.rotation.set(index * 0.6, angle, 0.28)
    }
    // 水面压在石圈内侧、石顶之下。
    addMesh(ctx, group, new THREE.CylinderGeometry(0.66, 0.6, 0.06, 14), water, [0, 0.21, 0])

    // 海星：五条锥形腕 + 中心一颗扁球，贴在水面上。
    const star = new THREE.Group()
    star.position.set(0.12, 0.25, -0.08)
    group.add(star)
    const core = addMesh(ctx, star, new THREE.SphereGeometry(0.1, 8, 6), starfish, [0, 0, 0])
    core.scale.set(1, 0.4, 1)
    for (let index = 0; index < 5; index += 1) {
      const angle = (index / 5) * Math.PI * 2
      const arm = addMesh(ctx, star, new THREE.ConeGeometry(0.075, 0.26, 5), starfish, [
        Math.cos(angle) * 0.14,
        0,
        Math.sin(angle) * 0.14,
      ])
      arm.rotation.set(Math.PI / 2, 0, -angle)
      arm.scale.set(1, 1, 0.42)
    }
    // 两丛海葵，把水里塞满一点。
    for (const [ax, az] of [
      [-0.3, 0.22],
      [-0.1, -0.34],
    ] as const) {
      const bulb = addMesh(ctx, group, new THREE.SphereGeometry(0.11, 8, 6), anemone, [
        ax,
        0.25,
        az,
      ])
      bulb.scale.set(1, 0.72, 1)
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2 + ax
        addMesh(
          ctx,
          group,
          new THREE.CylinderGeometry(0.014, 0.022, 0.16, 4),
          anemone,
          [ax + Math.cos(angle) * 0.07, 0.32, az + Math.sin(angle) * 0.07],
          [Math.cos(angle) * 0.4, 0, -Math.sin(angle) * 0.4],
        )
      }
    }
  },
  0.95,
)

/**
 * 彩色浮标串（1×1，唯一有 `update` 的一件）：两根系缆桩之间挂一串小浮标。
 *
 * 夜间发光的强度刻意压到 0.3 上限——§6.1 明确要求浮标微光「亮度必须低于
 * 酒店/道路照明」，浮标是水面边界提示，不是照明设施。白天 `emissiveIntensity`
 * 为 0，完全靠本色。
 */
function buildBuoyString(): DecorationModelInstance {
  const ctx = createDecorationModelCtx()
  const group = new THREE.Group()
  group.name = 'Atoll Buoy String'

  const timber = solidMaterial(ctx, TEAK, { roughness: 0.9 })
  const rope = solidMaterial(ctx, 0xd8c9a4, { roughness: 0.95 })
  // 三种浮标色各自带 emissive，夜里一起亮但都很弱。
  const buoyMaterials = [
    solidMaterial(ctx, CORAL_PINK, {
      roughness: 0.55,
      emissive: CORAL_PINK,
      emissiveIntensity: 0,
    }),
    solidMaterial(ctx, SHELL_WHITE, {
      roughness: 0.55,
      emissive: 0xffe6c2,
      emissiveIntensity: 0,
    }),
    solidMaterial(ctx, SEA_BLUE, {
      roughness: 0.55,
      emissive: SEA_BLUE,
      emissiveIntensity: 0,
    }),
  ] as const

  // 两根倾斜的系缆桩，绳子从桩顶垂过去。
  for (const side of [-1, 1] as const) {
    const pile = addMesh(
      ctx,
      group,
      new THREE.CylinderGeometry(0.075, 0.1, 1.2, 8),
      timber,
      [side * 0.86, 0.6, 0],
      [0, 0, side * -0.09],
    )
    pile.castShadow = true
    addMesh(ctx, group, new THREE.SphereGeometry(0.09, 8, 6), timber, [side * 0.81, 1.2, 0])
  }
  addMesh(
    ctx,
    group,
    new THREE.CylinderGeometry(0.022, 0.022, 1.76, 5),
    rope,
    [0, 1.06, 0],
    [0, 0, Math.PI / 2],
  )

  // 五只浮标挂在绳上，各自是一个子组，方便整只上下浮动。
  const buoyGeometry = trackGeometry(ctx, new THREE.SphereGeometry(0.15, 10, 8))
  const collarGeometry = trackGeometry(ctx, new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8))
  const cordGeometry = trackGeometry(ctx, new THREE.CylinderGeometry(0.014, 0.014, 0.3, 4))
  const buoys: THREE.Group[] = []
  const BUOY_COUNT = 5
  for (let index = 0; index < BUOY_COUNT; index += 1) {
    const buoy = new THREE.Group()
    buoy.position.set(-0.68 + (index / (BUOY_COUNT - 1)) * 1.36, 1.02, 0)
    const cord = new THREE.Mesh(cordGeometry, rope)
    cord.position.y = -0.15
    buoy.add(cord)
    const body = new THREE.Mesh(buoyGeometry, buoyMaterials[index % buoyMaterials.length]!)
    body.position.y = -0.4
    body.scale.set(1, 1.25, 1)
    body.castShadow = true
    buoy.add(body)
    const collar = new THREE.Mesh(collarGeometry, timber)
    collar.position.y = -0.24
    buoy.add(collar)
    group.add(buoy)
    buoys.push(buoy)
  }
  group.scale.setScalar(1.15)

  const disposed = { value: false }
  return {
    group,
    dispose() {
      if (disposed.value) return
      disposed.value = true
      disposeDecorationModelCtx(ctx)
    },
    update(elapsedGameSeconds, daylight) {
      // 相邻浮标之间留相位差，整串像被同一道浪推过去，而不是齐步上下。
      buoys.forEach((buoy, index) => {
        const phase = elapsedGameSeconds * 1.1 + index * 0.7
        buoy.position.y = 1.02 + Math.sin(phase) * 0.05
        buoy.rotation.z = Math.sin(phase * 0.8) * 0.16
      })
      const night = 1 - daylight
      const shimmer = 0.78 + Math.sin(elapsedGameSeconds * 0.9) * 0.22
      for (const material of buoyMaterials) {
        material.emissiveIntensity = night * 0.3 * shimmer
      }
    },
  }
}

/**
 * 贝壳座椅（1×1）：一枚立起来的扇贝当靠背，贝壳的辐射肋是识别关键。
 *
 * 靠背用压扁的半球 + 一排放射状薄板做肋；只有半球会读成一口锅。
 */
const buildShellBench = staticModel(
  'Atoll Shell Bench',
  (ctx, group) => {
    const shell = solidMaterial(ctx, 0xf3ddc8, { roughness: 0.7 })
    const shellRib = solidMaterial(ctx, 0xe4bfa2, { roughness: 0.7 })
    const seat = solidMaterial(ctx, SHELL_WHITE, { roughness: 0.75 })
    const sandBase = solidMaterial(ctx, SAND, { roughness: 0.95 })

    addMesh(ctx, group, new THREE.CylinderGeometry(0.72, 0.8, 0.1, 12), sandBase, [0, 0.05, 0])

    // 靠背：半球压扁后立起来，开口朝前。
    const back = addMesh(
      ctx,
      group,
      new THREE.SphereGeometry(0.66, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      shell,
      [0, 0.32, -0.28],
      [Math.PI / 2 - 0.22, 0, 0],
    )
    back.scale.set(1.12, 0.34, 1)
    // 七道辐射肋从贝壳底部的铰合处散开。
    for (let index = 0; index < 7; index += 1) {
      const spread = (index / 6 - 0.5) * 2.1
      const rib = addMesh(
        ctx,
        group,
        new THREE.BoxGeometry(0.055, 0.6, 0.05),
        shellRib,
        [Math.sin(spread) * 0.34, 0.52 + Math.cos(spread) * 0.14, -0.34],
        [0.2, 0, spread * 0.55],
      )
      rib.castShadow = true
    }
    // 铰合处的小耳朵，扇贝的标志形状。
    addMesh(ctx, group, new THREE.BoxGeometry(0.44, 0.1, 0.14), shellRib, [0, 0.2, -0.3])

    // 坐面 + 两只小贝壳当脚。
    addMesh(ctx, group, new THREE.BoxGeometry(0.94, 0.09, 0.5), seat, [0, 0.42, 0.06])
    for (const x of [-0.34, 0.34] as const) {
      const foot = addMesh(ctx, group, new THREE.SphereGeometry(0.17, 8, 6), shell, [x, 0.2, 0.1])
      foot.scale.set(1, 1.1, 0.9)
    }
  },
  1.4,
)

export const ATOLL_CORAL_DECORATION_MODELS: Record<string, DecorationModelBuilder> = {
  'atoll-coral-garden': buildCoralGarden,
  'atoll-diving-telescope': buildDivingTelescope,
  'atoll-turtle-sign': buildTurtleSign,
  'atoll-tide-pool': buildTidePool,
  'atoll-buoy-string': buildBuoyString,
  'atoll-shell-bench': buildShellBench,
}
