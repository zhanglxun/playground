import { resolveCarnivalModelLayout, type CarnivalModelLayoutInput } from './carnivalModelLayout'
import * as THREE from 'three'
import {
  compileCarnivalGeometry,
  createPopcornKernel,
  createCarnivalDetailSphere,
} from './carnivalGeometry'
import { applyCarnivalPreviewMotion, type CarnivalPreviewMotion } from './carnivalPreviewAnimation'
export interface CarnivalModelInstance {
  readonly group: THREE.Group
  /** Semantic anchor for entrance-side checks, transformed with the whole facility. */
  readonly frontAnchor: THREE.Object3D
  dispose(): void
  update?(elapsedGameSeconds: number, daylight: number, running?: boolean): void
}

/** Shared asset metadata; static facility rules live in data/carnivalFacilities.
 * Road and parade assets remain gallery previews until their runtime batch. */
export const CARNIVAL_MODELS = [
  {
    key: 'popcorn-cart',
    name: '爆米花车',
    category: '商店',
    footprint: [2, 2],
    purpose: '接待游客与商店经营；巨型满溢爆米花顶招、前沿双桶与散落颗粒、玻璃展示柜。',
  },
  {
    key: 'balloon-cart',
    name: '气球售卖车',
    category: '商店',
    footprint: [2, 2],
    purpose: '接待游客与商店经营；无篷薄荷色金轮车、30 枚高耸气球、星形顶标。',
  },
  {
    key: 'candy-kiosk',
    name: '糖果亭',
    category: '商店',
    footprint: [2, 2],
    purpose: '接待游客与商店经营；圆形粉色糖果亭、曲面尖顶、旋纹棒棒糖与包裹糖果顶饰。',
  },
  {
    key: 'ticket-kiosk',
    name: '售票亭',
    category: '商店',
    footprint: [2, 2],
    purpose: '接待游客与商店经营；剧院式红金票房、灯泡拱形门楣、售票窗和绒绳排队栏。',
  },
  {
    key: 'circus-tent',
    name: '无动物马戏帐篷',
    category: '游乐设施',
    footprint: [3, 3],
    purpose: '定时人类杂技、乐队或魔术演出；高耸曲面尖顶、飘动彩旗、开放门帘、吊杆与丝带。',
  },
  {
    key: 'game-street',
    name: '游戏街',
    category: '游乐设施',
    footprint: [3, 2],
    purpose:
      '投球挑战、幸运套圈、奖品兑换三窗口；靶盘、瓶阵、奖品架与投掷示意动画。动画仅用于审模，经营后续接入。',
  },
  {
    key: 'entrance-gate',
    name: '嘉年华入口门',
    category: '公共设施',
    footprint: [3, 1],
    purpose: '区域锚点；双塔尖顶、皇冠拱门、金色卷草和彩旗灯带，保留通行净空。',
  },
  {
    key: 'celebration-plaza',
    name: '庆典广场',
    category: '公共设施',
    footprint: [3, 3],
    purpose: '花车停留与演出触发点；金边星形铺装、扇形舞台背幕、鼓组、三叉宫灯和座椅。',
  },
  {
    key: 'parade-lane',
    name: '巡游车道',
    category: '道路',
    footprint: [3, 3],
    purpose: '共享车道外观样件：直线与转角；单格宽 2，路面 0.10、标线 0.115。',
  },
  {
    key: 'parade-base',
    name: '星月庆典花车 · 起点门基座',
    category: '游行花车',
    footprint: [3, 2],
    purpose: '玩家实际建造对象；湖蓝金色双塔皇冠门、出发红毯与启动台；后续负责路线绑定和巡游启动。',
  },
  {
    key: 'star-moon-float',
    name: '星月庆典花车 · 运行车体',
    category: '游行花车',
    footprint: null,
    purpose:
      '皇家庆典马车式独立运行实体；金色辐条大轮、圆鼓车厢、草莓粉冠顶、卷草纹、宫灯和月牙；无建设占格；短轴距轮组约 1.8 宽，华盖车厢约 2.9 宽，允许上层悬出路沿。',
  },
] as const
export type CarnivalModel = (typeof CARNIVAL_MODELS)[number]
export const carnivalKey = (model: CarnivalModel) => `carnival-${model.key}`

/** Gallery defaults are candidates, not formal economy/save definitions. */
export function carnivalDefaultLayout(key: CarnivalModel['key']): CarnivalModelLayoutInput {
  const model = CARNIVAL_MODELS.find((model) => model.key === key)!
  const worldWidth = model.footprint ? model.footprint[0] * 2 : 1.5
  const worldDepth = model.footprint ? model.footprint[1] * 2 : 3
  return {
    worldWidth,
    worldDepth,
    ...(model.category !== '道路' && model.footprint
      ? { entranceLocal: { x: model.footprint[0] % 2 === 0 ? 1 : 0, z: worldDepth / 2 + 1 } }
      : {}),
  }
}

/** All ornament is original geometry. Gold trim is separate from emissive bulbs. */
export function buildCarnivalAsset(
  key: CarnivalModel['key'],
  input: CarnivalModelLayoutInput = carnivalDefaultLayout(key),
) {
  const nominal = carnivalDefaultLayout(key)
  const layout = resolveCarnivalModelLayout(nominal.worldWidth, nominal.worldDepth, input)
  const root = new THREE.Group()
  const group = new THREE.Group()
  group.name = 'carnival-authoring-frame'
  // Transform the authoring coordinate system once. Placement rotation and the
  // entrance marker remain on the outer root; height does not scale with footprint.
  const footprintFrame = new THREE.Group()
  footprintFrame.scale.copy(layout.scale)
  group.rotation.y = layout.angle
  footprintFrame.add(group)
  root.add(footprintFrame)
  const frontAnchor = new THREE.Object3D()
  frontAnchor.name = 'carnival-front-anchor'
  frontAnchor.position.set(0, 0, nominal.worldDepth / 2)
  group.add(frontAnchor)
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Map<number, THREE.MeshStandardMaterial>()
  const textures: THREE.Texture[] = []
  const extraMaterials: THREE.Material[] = []
  const motions: CarnivalPreviewMotion[] = []
  const flagMaterials = new Map<number, THREE.MeshStandardMaterial>()
  // Match the existing carousel / ice-cream palette; ornament carries the grandeur.
  const cream = 0xfff0cf,
    blue = 0x52b9cf,
    red = 0xef7c78,
    gold = 0xffcc5c
  const pink = 0xf47f9b,
    mint = 0x65c7a1,
    purple = 0xbda3df,
    dark = 0x182135,
    bulbColor = 0xffdf8c
  const mat = (color: number) => {
    if (!materials.has(color))
      materials.set(
        color,
        new THREE.MeshStandardMaterial({
          color,
          roughness: color === gold ? 0.38 : 0.58,
          metalness: color === gold ? 0.28 : 0.04,
        }),
      )
    return materials.get(color)!
  }
  const mesh = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    geometries.add(geometry)
    const object = new THREE.Mesh(geometry, mat(color))
    object.position.set(x, y, z)
    object.castShadow = key !== 'star-moon-float'
    object.receiveShadow = true
    group.add(object)
    return object
  }
  // Reuse primitive geometry within each model, including all lights and popcorn kernels.
  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const unitBall = new THREE.SphereGeometry(1, 10, 6)
  const smallBall = createCarnivalDetailSphere()
  const kernel = createPopcornKernel()
  geometries.add(smallBall)
  geometries.add(kernel)
  geometries.add(unitBox)
  geometries.add(unitBall)
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c = cream) => {
    const m = mesh(unitBox, c, x, y, z)
    m.scale.set(w, h, d)
    return m
  }
  const ball = (r: number, x: number, y: number, z: number, c = gold) => {
    const m = mesh(r < 0.2 ? smallBall : unitBall, c, x, y, z)
    m.scale.setScalar(r)
    return m
  }
  const cylinder = (r: number, h: number, x: number, y: number, z: number, c = blue, top = r) =>
    mesh(new THREE.CylinderGeometry(top, r, h, r < 0.3 ? 8 : 16), c, x, y, z)
  const tube = (points: number[][], radius = 0.035, color = gold) => {
    const object = mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0]!, p[1]!, p[2]!))),
        points.length === 2 ? 1 : Math.min(48, Math.max(8, points.length)),
        radius,
        radius < 0.08 ? 4 : 6,
        false,
      ),
      color,
      0,
      0,
      0,
    )
    if (radius < 0.08) object.castShadow = false
    return object
  }
  const ring = (r: number, x: number, y: number, z: number, color = gold, thickness = 0.035) => {
    const object = mesh(new THREE.TorusGeometry(r, thickness, 4, r > 1 ? 48 : 20), color, x, y, z)
    if (r < 0.3) object.castShadow = false
    return object
  }
  const star = (r: number, x: number, y: number, z: number) => {
    const shape = new THREE.Shape()
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5,
        d = i % 2 ? r * 0.45 : r
      if (i === 0) shape.moveTo(Math.cos(a) * d, Math.sin(a) * d)
      else shape.lineTo(Math.cos(a) * d, Math.sin(a) * d)
    }
    shape.closePath()
    return mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.055, steps: 1, bevelEnabled: false }),
      gold,
      x,
      y,
      z,
    )
  }
  const sign = (
    text: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color = blue,
  ) => {
    box(w + 0.1, h + 0.1, 0.12, x, y, z - 0.03, gold)
    const board = box(w, h, 0.13, x, y, z, color)
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = 192
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`
        ctx.fillRect(0, 0, 768, 192)
        ctx.fillStyle = '#243e52'
        ctx.font = 'bold 102px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, 384, 101, 720)
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        textures.push(texture)
        const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65 })
        extraMaterials.push(material)
        const face = mesh(new THREE.PlaneGeometry(w, h), color, x, y, z + 0.071)
        face.material = material
        // The solid signboard casts the silhouette; its overlaid text never needs a shadow pass.
        face.castShadow = false
      }
    }
    return board
  }
  const bulbs = (points: number[][]) => {
    tube(points, 0.018, gold)
    for (const p of points) ball(0.065, p[0]!, p[1]!, p[2]!, bulbColor)
  }
  const scallops = (width: number, y: number, z: number, color = red) => {
    for (let x = -width / 2 + 0.15; x < width / 2; x += 0.3)
      ball(0.16, x, y, z, color).scale.z = 0.055
  }
  const pennant = (x: number, y: number, z: number, w: number, h: number, color: number) => {
    const geometry = new THREE.PlaneGeometry(w, h, 8, 1)
    const position = geometry.attributes.position!
    for (let i = 0; i < position.count; i++) {
      const u = (position.getX(i) + w / 2) / w
      position.setXYZ(i, u * w, position.getY(i) * (1 - u * 0.65), Math.sin(u * 7) * 0.1)
    }
    geometry.computeVertexNormals()
    const flag = mesh(geometry, color, x, y, z)
    if (!flagMaterials.has(color)) {
      const material = mat(color).clone()
      material.side = THREE.DoubleSide
      extraMaterials.push(material)
      flagMaterials.set(color, material)
    }
    flag.material = flagMaterials.get(color)!
    flag.castShadow = false
    flag.name = 'carnival-flag'
    motions.push({ kind: 'flag', object: flag, phase: x })
  }
  const scroll = (x: number, y: number, z: number, scale = 1, side = 1) => {
    tube(
      Array.from({ length: 25 }, (_, i) => {
        const t = i / 24,
          a = t * Math.PI * 2.3,
          r = (0.35 - t * 0.29) * scale
        return [x + side * (Math.cos(a) * r - 0.35 * scale), y + Math.sin(a) * r, z]
      }),
      0.03 * scale,
    )
  }
  const crown = (x: number, y: number, z: number, r: number) => {
    cylinder(r, 0.12, x, y, z, gold)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2,
        xx = x + Math.cos(a) * r,
        zz = z + Math.sin(a) * r
      const h = i % 2 ? 0.23 : 0.36
      mesh(new THREE.ConeGeometry(0.07, h, 5), gold, xx, y + h / 2, zz)
      ball(0.06, xx, y + h, zz, red)
    }
  }
  const wheel = (x: number, y: number, z: number, r: number) => {
    const hoop = ring(r, x, y, z, gold, 0.065)
    ball(0.1, x, y, z)
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      tube(
        [
          [x, y, z],
          [x + Math.cos(a) * r, y + Math.sin(a) * r, z],
        ],
        0.024,
      )
    }
    return hoop
  }
  const cart = (color: number) => {
    box(2.15, 0.83, 1.25, 0, 0.85, 0, color)
    box(2.4, 0.12, 1.45, 0, 1.32, 0, gold)
    for (const z of [-0.71, 0.71]) for (const x of [-0.8, 0.8]) wheel(x, 0.415, z, 0.35)
    for (const x of [-0.75, 0.75]) scroll(x, 0.88, 0.64, 0.5, x < 0 ? -1 : 1)
  }
  const popcorn = (x: number, y: number, z: number, radius: number) => {
    const object = mesh(kernel, cream, x, y, z)
    object.scale.setScalar(radius)
    object.castShadow = false
  }
  const popcornBucket = (x: number, y: number, z: number, r: number, h: number) => {
    cylinder(r * 0.8, h, x, y + h / 2, z, cream, r)
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      const stripe = box(
        r * 0.18,
        h * 0.92,
        0.04,
        x + Math.sin(a) * r * 0.91,
        y + h / 2,
        z + Math.cos(a) * r * 0.91,
        red,
      )
      stripe.rotation.y = a
    }
    ring(r, x, y + h, z, gold, 0.035).rotation.x = Math.PI / 2
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4,
        d = Math.sqrt(i / 30) * r * 0.86
      popcorn(
        x + Math.cos(a) * d,
        y + h + 0.12 + (1 - d / r) * r * 0.6,
        z + Math.sin(a) * d,
        r * 0.2,
      )
    }
  }
  const motionBatches: THREE.InstancedMesh[] = []
  // Compile each moving assembly internally; its static surroundings still batch separately.
  const assembly = (name: string, pivot: THREE.Vector3, build: () => void) => {
    const before = new Set(group.children)
    build()
    const moving = new THREE.Group()
    moving.name = name
    moving.position.copy(pivot)
    for (const child of [...group.children])
      if (!before.has(child)) {
        child.position.sub(pivot)
        moving.add(child)
      }
    motionBatches.push(...compileCarnivalGeometry(moving, geometries, new Set(), kernel, false))
    group.add(moving)
    return moving
  }
  const stripedRoof = (
    radius: number,
    baseY: number,
    height: number,
    x = 0,
    z = 0,
    color = red,
  ) => {
    // Curved profile creates a raised spire instead of a flat cone.
    const profile = [
      new THREE.Vector2(radius, baseY),
      new THREE.Vector2(radius * 0.74, baseY + height * 0.16),
      new THREE.Vector2(radius * 0.34, baseY + height * 0.53),
      new THREE.Vector2(radius * 0.12, baseY + height * 0.83),
      new THREE.Vector2(0.015, baseY + height),
    ]
    for (let i = 0; i < 16; i++)
      mesh(
        new THREE.LatheGeometry(profile, 3, (i * Math.PI) / 8, Math.PI / 8),
        i % 2 ? cream : color,
        x,
        0,
        z,
      )
  }
  if (key === 'popcorn-cart') {
    cart(red)
    for (const x of [-0.97, 0.97]) cylinder(0.055, 1.25, x, 1.96, -0.53, gold)
    box(2.6, 0.18, 1.55, 0, 2.5, 0, red)
    scallops(2.5, 2.36, 0.78)
    sign('爆米花', 1.7, 0.36, 0, 2.52, 0.83, red)
    bulbs(Array.from({ length: 10 }, (_, i) => [-1.22 + i * 0.27, 2.78, 0.78]))
    popcornBucket(0, 2.63, -0.12, 0.78, 0.94)
    // Transparent cabinet is secondary to the unmistakable overflowing front display.
    const glass = box(1.7, 0.82, 0.8, 0, 1.79, -0.14)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xb5eaff,
      transparent: true,
      opacity: 0.17,
      roughness: 0.2,
      depthWrite: false,
    })
    extraMaterials.push(glassMat)
    glass.material = glassMat
    glass.castShadow = false
    for (let i = 0; i < 12; i++)
      popcorn(
        (i % 4) * 0.32 - 0.5,
        1.48 + Math.floor(i / 8) * 0.15,
        (Math.floor(i / 4) % 2) * 0.32 - 0.3,
        0.13,
      )
    popcornBucket(-1.15, 0.03, 1.12, 0.48, 0.72)
    popcornBucket(0.75, 0.03, 1.22, 0.57, 0.85)
    for (let i = 0; i < 12; i++)
      popcorn(-0.5 + i * 0.16, 0.13 + Math.sin(i) * 0.025, 1.53 + Math.sin(i * 2) * 0.18, 0.11)
    const burst = assembly('popcorn-burst', new THREE.Vector3(), () => {
      for (let i = 0; i < 5; i++)
        popcorn((i - 2) * 0.34, 4.12 + Math.sin(i * 0.85) * 0.35, -0.12 + Math.cos(i) * 0.15, 0.13)
    })
    motions.push({ kind: 'popcorn-burst', object: burst })
  } else if (key === 'balloon-cart') {
    cart(mint)
    sign('气球派对', 1.7, 0.38, 0, 0.9, 0.71, blue)
    for (const x of [-0.83, 0.83]) cylinder(0.045, 1.3, x, 1.85, -0.3, gold)
    tube(
      [
        [-1.15, 2.15, 0],
        [0, 2.65, 0],
        [1.15, 2.15, 0],
      ],
      0.065,
    )
    const palette = [red, pink, mint, gold, blue, purple]
    const bouquet = assembly('balloon-bouquet', new THREE.Vector3(0, 1.4, -0.25), () => {
      for (let i = 0; i < 30; i++) {
        const a = i * 2.4,
          level = Math.floor(i / 6),
          radius = level === 4 ? 0.52 : 0.95 + (i % 3) * 0.1
        const x = Math.cos(a) * radius,
          z = Math.sin(a) * radius * 0.67 - 0.2,
          y =
            3.05 +
            level * 0.6 +
            Math.sin(i * 1.7) * 0.12 +
            (i % 3 === 0 ? 0.42 : i % 3 === 1 ? 0.15 : -0.1)
        tube(
          [
            [0, 1.4, -0.25],
            [x * 0.65, y - 0.8, z],
            [x, y - 0.34, z],
          ],
          0.009,
          cream,
        )
        const balloon = ball(0.34 + (i % 3) * 0.025, x, y, z, palette[i % palette.length]!)
        balloon.scale.y *= 1.28
        mesh(new THREE.ConeGeometry(0.06, 0.1, 6), palette[i % palette.length]!, x, y - 0.4, z)
      }
    })
    motions.push({ kind: 'balloon-sway', object: bouquet })
    star(0.32, 0, 6.03, -0.1)
    for (let i = 0; i < 5; i++) pennant(-1.1 + i * 0.44, 1.39, 0.8, 0.3, 0.28, palette[i]!)
  } else if (key === 'candy-kiosk') {
    cylinder(1.28, 1.3, 0, 0.65, 0, pink)
    cylinder(1.4, 0.16, 0, 1.28, 0, cream)
    cylinder(1.36, 0.15, 0, 0.1, 0, gold)
    for (const x of [-1.03, 1.03]) {
      cylinder(0.085, 1.45, x, 1.95, -0.4, cream)
      tube(
        Array.from({ length: 32 }, (_, i) => [
          x + Math.sin(i * 0.65) * 0.09,
          1.25 + i * 0.043,
          -0.4 + Math.cos(i * 0.65) * 0.09,
        ]),
        0.028,
        red,
      )
    }
    stripedRoof(1.6, 2.62, 1.28, 0, -0.12, pink)
    scallops(2.8, 2.59, 0.73, pink)
    sign('糖果梦工坊', 2.05, 0.4, 0, 2.49, 0.94, purple)
    for (const x of [-1.36, 1.36]) {
      cylinder(0.055, 2.15, x, 1.08, 0.78, cream)
      const sweet = assembly('candy-pinwheel', new THREE.Vector3(x, 2.24, 0.78), () => {
        cylinder(0.38, 0.12, x, 2.24, 0.78, pink).rotation.x = Math.PI / 2
        tube(
          Array.from({ length: 42 }, (_, i) => {
            const a = i * 0.42,
              r = (i / 42) * 0.34
            return [x + Math.cos(a) * r, 2.24 + Math.sin(a) * r, 0.86]
          }),
          0.036,
          cream,
        )
      })
      motions.push({ kind: 'candy-turn', object: sweet, direction: x < 0 ? 1 : -1 })
    }
    // Wrapped candy finial and visible jars along the customer-facing counter.
    ball(0.32, 0, 4.08, -0.12, mint)
    for (const side of [-1, 1]) {
      const wrap = mesh(new THREE.ConeGeometry(0.22, 0.32, 5), pink, side * 0.42, 4.08, -0.12)
      wrap.rotation.z = (side * Math.PI) / 2
    }
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.43
      cylinder(0.17, 0.36, x, 1.54, 0.63, [mint, red, purple, gold, pink][i]!)
      cylinder(0.2, 0.06, x, 1.75, 0.63, gold)
      ball(0.055, x, 1.82, 0.63)
    }
    bulbs(Array.from({ length: 11 }, (_, i) => [-1.3 + i * 0.26, 2.76, 0.9]))
  } else if (key === 'ticket-kiosk') {
    box(2.4, 0.16, 2.2, 0, 0.08, 0, gold)
    box(2.18, 2.3, 1.55, 0, 1.28, -0.22, red)
    box(1.35, 1.15, 0.04, 0, 1.49, 0.58, dark)
    for (const x of [-0.75, 0.75]) {
      box(0.11, 1.65, 0.18, x, 1.46, 0.65, gold)
      scroll(x, 0.59, 0.68, 0.48, x < 0 ? -1 : 1)
    }
    box(1.75, 0.14, 0.62, 0, 0.98, 0.7, cream)
    for (const x of [-0.32, 0, 0.32]) box(0.035, 0.8, 0.035, x, 1.67, 0.64, gold)
    box(1.35, 0.035, 0.04, 0, 1.64, 0.65, gold)
    box(2.8, 0.3, 2.05, 0, 2.62, -0.1, blue)
    sign('嘉年华 · 售票', 2.32, 0.47, 0, 2.68, 0.99, red)
    bulbs(Array.from({ length: 12 }, (_, i) => [-1.32 + i * 0.24, 3.02, 0.98]))
    tube(
      [
        [-1.35, 2.95, 0.97],
        [-0.75, 3.38, 0.97],
        [0, 3.6, 0.97],
        [0.75, 3.38, 0.97],
        [1.35, 2.95, 0.97],
      ],
      0.095,
    )
    crown(0, 3.53, 0.65, 0.28)
    sign('入场券', 0.65, 0.29, 0, 2.08, 0.67)
    box(0.48, 0.08, 0.12, 0.45, 1.11, 0.68, dark)
    const ticket = box(0.35, 0.025, 0.42, 0.45, 1.1, 0.72, cream)
    ticket.name = 'ticket-feed'
    ticket.castShadow = false
    motions.push({ kind: 'ticket-feed', object: ticket })
    for (const x of [-1.25, 1.25]) {
      cylinder(0.055, 0.88, x, 0.44, 1.4, gold)
      ball(0.11, x, 0.94, 1.4)
      cylinder(0.18, 0.07, x, 0.04, 1.4, gold)
    }
    tube(
      [
        [-1.25, 0.83, 1.4],
        [-0.85, 0.62, 1.4],
        [-0.5, 0.83, 1.4],
      ],
      0.045,
      red,
    )
    tube(
      [
        [0.5, 0.83, 1.4],
        [0.85, 0.62, 1.4],
        [1.25, 0.83, 1.4],
      ],
      0.045,
      red,
    )
  } else if (key === 'circus-tent') {
    // Open front sector: entrance is an actual opening rather than a painted box.
    for (let i = 1; i < 15; i++)
      mesh(
        new THREE.CylinderGeometry(2.45, 2.5, 1.85, 3, 1, true, (i * Math.PI) / 8, Math.PI / 8),
        i % 2 ? cream : red,
        0,
        0.925,
        0,
      )
    stripedRoof(2.78, 1.85, 3.1)
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      ball(0.16, Math.sin(a) * 2.6, 1.9, Math.cos(a) * 2.6, i % 2 ? red : gold).scale.y = 0.25
    }
    cylinder(0.045, 1, 0, 5.32, 0, gold)
    pennant(0, 5.65, 0, 1.05, 0.46, red)
    for (const x of [-2.25, 2.25]) {
      cylinder(0.04, 3.15, x, 1.6, 0.6, gold)
      pennant(x - 0.1, 3.12, 0.6, 0.65, 0.36, blue)
    }
    box(1.5, 1.8, 0.08, 0, 0.9, 1.02, dark)
    box(1.6, 0.12, 1.2, 0, 0.06, 2.18, red)
    for (const side of [-1, 1]) {
      sign(side < 0 ? '空中杂技' : '奇幻魔术', 0.7, 0.24, side * 1.52, 1.35, 2.12, blue)
      if (side < 0) ring(0.2, side * 1.52, 0.88, 2.15, gold)
      else {
        cylinder(0.2, 0.25, side * 1.52, 0.88, 2.15, dark)
        cylinder(0.27, 0.035, side * 1.52, 0.76, 2.15, gold)
        star(0.12, side * 1.52, 1.08, 2.2)
      }
    }
    for (const x of [-0.85, 0.85]) {
      const curtain = box(0.34, 1.78, 0.14, x, 0.97, 2.34, red)
      curtain.rotation.z = x < 0 ? -0.12 : 0.12
      ball(0.13, x, 0.78, 2.43, gold)
    }
    sign('星光大马戏', 1.85, 0.38, 0, 2.15, 2.51, red)
    bulbs(
      Array.from({ length: 11 }, (_, i) => [
        -0.98 + i * 0.196,
        2.43 + Math.sin((i * Math.PI) / 10) * 0.35,
        2.55,
      ]),
    )
    // Trapeze and silk ribbons visible through the portal; no animal motifs.
    const trapeze = assembly('circus-trapeze', new THREE.Vector3(0, 2.25, 1.7), () => {
      for (const x of [-0.38, 0.38])
        tube(
          [
            [x, 2.25, 1.7],
            [x, 1.3, 1.7],
          ],
          0.018,
          gold,
        )
      box(0.8, 0.055, 0.07, 0, 1.3, 1.7, gold)
    })
    motions.push({ kind: 'trapeze-swing', object: trapeze })
    for (const x of [-0.58, 0.58])
      tube(
        [
          [x, 2.5, 1.2],
          [x * 0.8, 1.8, 1.2],
          [x * 1.1, 0.45, 1.2],
        ],
        0.065,
        purple,
      )
    for (let i = 0; i < 7; i++)
      pennant(
        -1.75 + i * 0.5,
        3.12 - Math.sin((i / 6) * Math.PI) * 0.25,
        1.3,
        0.32,
        0.32,
        i % 2 ? gold : blue,
      )
  } else if (key === 'game-street') {
    box(5.5, 0.1, 3.4, 0, 0.05, 0, blue)
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.8,
        c = i === -1 ? red : i === 0 ? mint : purple
      box(1.72, 1.95, 0.15, x, 1.08, -1.12, c)
      box(1.65, 0.68, 0.7, x, 0.43, 0.37, c)
      box(1.72, 0.12, 0.84, x, 0.84, 0.37, gold)
      for (const side of [-1, 1]) cylinder(0.055, 2.25, x + side * 0.78, 1.2, -0.75, gold)
      const roof = box(1.78, 0.12, 1.85, x, 2.35, -0.25, c)
      roof.rotation.x = 0.1
      sign(i === -1 ? '投球挑战' : i === 0 ? '幸运套圈' : '奖品兑换', 1.53, 0.3, x, 2.3, 0.78, c)
      box(1.2, 0.01, 0.045, x, 0.11, 1.25, gold)
      if (i === -1) {
        for (let j = 0; j < 3; j++) {
          const r = 0.48 - j * 0.14
          cylinder(r, 0.018, x, 1.51, -0.68 + j * 0.02, j % 2 ? cream : red).rotation.x =
            Math.PI / 2
        }
        for (let j = 0; j < 3; j++) ball(0.12, x + (j - 1) * 0.32, 1.02, 0.35, cream)
        const thrown = ball(0.11, x, 1.05, 0.4, gold)
        thrown.name = 'carnival-thrown-ball'
        motions.push({ kind: 'ball-toss', object: thrown, x })
      } else if (i === 0) {
        box(1.3, 0.1, 0.85, x, 1.02, -0.6, cream)
        for (let j = 0; j < 6; j++) {
          const xx = ((j % 3) - 1) * 0.35,
            zz = -0.82 + Math.floor(j / 3) * 0.38
          cylinder(0.08, 0.26, xx, 1.2, zz, blue)
          cylinder(0.04, 0.1, xx, 1.38, zz, blue)
        }
        for (let j = 0; j < 3; j++)
          ring(0.17, (j - 1) * 0.37, 0.94, 0.42, red).rotation.x = Math.PI / 2
        const tossed = ring(0.19, 0, 1.7, -0.5, gold)
        tossed.name = 'carnival-tossed-ring'
        motions.push({ kind: 'ring-toss', object: tossed })
      } else {
        for (const y of [1.13, 1.69]) {
          box(1.4, 0.065, 0.42, x, y - 0.2, -0.81, gold)
          for (let j = 0; j < 3; j++) {
            const xx = x + (j - 1) * 0.42,
              cc = [pink, cream, mint][j]!
            ball(0.14, xx, y, -0.7, cc)
            ball(0.11, xx, y + 0.17, -0.7, cc)
            for (const side of [-1, 1]) ball(0.055, xx + side * 0.09, y + 0.25, -0.7, cc)
          }
        }
      }
    }
    bulbs(Array.from({ length: 19 }, (_, i) => [-2.7 + i * 0.3, 2.56, 0.75]))
  }
  const grandGate = (z: number, departure: boolean) => {
    for (const x of [-2.25, 2.25]) {
      box(0.68, 0.22, 0.8, x, 0.11, z, blue)
      box(0.5, 2.7, 0.56, x, 1.56, z, departure ? blue : red)
      for (const side of [-1, 1]) cylinder(0.055, 2.65, x + side * 0.22, 1.56, z + 0.29, gold)
      for (const y of [0.45, 2.65, 2.97]) box(0.65, 0.15, 0.72, x, y, z, gold)
      stripedRoof(0.43, 3.05, 0.92, x, z, departure ? blue : red)
      cylinder(0.035, 0.65, x, 4.17, z, gold)
      pennant(x - 0.25, 4.35, z, 0.64, 0.35, departure ? red : blue)
      sign('★', 0.3, 0.36, x, 1.73, z + 0.34, blue)
    }
    const archPoints = Array.from({ length: 25 }, (_, i) => {
      const x = -2.25 + (i * 4.5) / 24
      return [x, 2.7 + Math.sin((i / 24) * Math.PI) * 1.08, z]
    })
    tube(archPoints, 0.24, departure ? blue : red)
    tube(
      archPoints.map((p) => [p[0]!, p[1]! + 0.25, z + 0.21]),
      0.055,
    )
    bulbs(archPoints.map((p) => [p[0]!, p[1]! - 0.08, z + 0.25]))
    sign(
      departure ? '星月庆典 · 出发' : '嘉年华',
      2.25,
      0.47,
      0,
      3.54,
      z + 0.31,
      departure ? blue : red,
    )
    for (const side of [-1, 1]) {
      scroll(side * 1.85, 3.27, z + 0.27, 1.3, side)
      star(0.22, side * 1.47, 3.95, z)
    }
    crown(0, 4.01, z, 0.37)
    for (let i = 0; i < 9; i++)
      pennant(
        -1.85 + i * 0.42,
        2.7 - Math.sin((i / 8) * Math.PI) * 0.22,
        z,
        0.27,
        0.35,
        i % 2 ? gold : red,
      )
  }
  if (key === 'entrance-gate' || key === 'parade-base') {
    grandGate(key === 'parade-base' ? -0.8 : 0, key === 'parade-base')
    if (key === 'parade-base') {
      box(5.3, 0.14, 3.6, 0, 0.07, 0, blue)
      box(2.35, 0.015, 3.4, 0, 0.148, 0, red)
      for (const x of [-1.22, 1.22]) box(0.07, 0.016, 3.4, x, 0.15, 0, gold)
      star(0.65, 0, 0.17, 0.6).rotation.x = -Math.PI / 2
      for (const x of [-2.24, 2.24]) {
        cylinder(0.2, 0.7, x, 0.5, 1.15, blue)
        crown(x, 0.9, 1.15, 0.19)
        tube(
          [
            [x, 1.1, 0.6],
            [x, 0.85, 0.2],
            [x, 1.1, -0.1],
          ],
          0.055,
          red,
        )
      }
      sign('启动巡游', 0.7, 0.24, -2.1, 1.37, 1.22, purple)
    }
  } else if (key === 'celebration-plaza') {
    cylinder(2.84, 0.13, 0, 0.065, 0, blue)
    for (const r of [2.7, 2.3, 1.85]) ring(r, 0, 0.15, 0, gold, 0.028).rotation.x = -Math.PI / 2
    cylinder(1.74, 0.03, 0, 0.145, 0, cream)
    star(1.48, 0, 0.17, 0).rotation.x = -Math.PI / 2
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      star(0.13, Math.cos(a) * 2.08, 0.16, Math.sin(a) * 2.08).rotation.x = -Math.PI / 2
    }
    // Raised rear bandstand and sculpted shell backdrop; front stays open for arrivals.
    box(3.35, 0.22, 0.88, 0, 0.24, -1.85, red)
    for (const x of [-1.6, 1.6]) {
      cylinder(0.075, 2.65, x, 1.62, -1.85, gold)
      crown(x, 3.02, -1.85, 0.2)
    }
    for (let i = 0; i < 11; i++) {
      const a = (i / 10) * Math.PI,
        x = Math.cos(a) * 1.52,
        y = 1.36 + Math.sin(a) * 1.66
      tube(
        [
          [0, 0.6, -2.05],
          [x * 0.72, y * 0.8, -2.1],
          [x, y, -1.95],
        ],
        0.1,
        i % 2 ? gold : purple,
      )
    }
    sign('星光庆典', 1.7, 0.35, 0, 2.71, -1.75, purple)
    bulbs(
      Array.from({ length: 15 }, (_, i) => [
        -1.65 + (i * 3.3) / 14,
        2.65 + Math.sin((i / 14) * Math.PI) * 0.65,
        -1.77,
      ]),
    )
    for (const x of [-2.3, 2.3]) {
      box(0.43, 0.32, 1.25, x, 0.36, 0, red)
      box(0.12, 0.65, 1.25, x + Math.sign(x) * 0.2, 0.6, 0, gold)
      cylinder(0.06, 2.5, x, 1.38, -0.78, gold)
      for (const side of [-1, 0, 1]) {
        tube(
          [
            [x, 2.45, -0.78],
            [x + side * 0.2, 2.7, -0.78],
            [x + side * 0.3, 2.72, -0.78],
          ],
          0.03,
        )
        ball(0.11, x + side * 0.3, 2.76, -0.78, bulbColor)
      }
    }
    // Drum kit and music stands make the performance purpose legible.
    cylinder(0.29, 0.3, 0, 0.77, -1.68, red).rotation.x = Math.PI / 2
    for (const x of [-0.48, 0.48]) {
      cylinder(0.022, 0.75, x, 0.73, -1.65, gold)
      cylinder(0.2, 0.025, x, 1.1, -1.65, gold)
    }
  } else if (key === 'parade-lane') {
    for (const [x, z] of [
      [-2, -2],
      [0, -2],
      [2, -2],
      [2, 0],
      [2, 2],
    ] as const) {
      box(2, 0.09, 2, x, 0.055, z, blue)
      if (x < 2) {
        for (const side of [-1, 1]) box(1.9, 0.005, 0.12, x, 0.1025, z + side * 0.88, red)
        box(0.55, 0.01, 0.13, x, 0.11, z, gold)
      } else if (z > -2) {
        for (const side of [-1, 1]) box(0.12, 0.005, 1.9, x + side * 0.88, 0.1025, z, red)
        box(0.13, 0.01, 0.55, x, 0.11, z, gold)
      } else {
        box(1.9, 0.005, 0.12, x, 0.1025, z - 0.88, red)
        box(0.12, 0.005, 1.9, x + 0.88, 0.1025, z, red)
      }
    }
  } else if (key === 'star-moon-float') {
    // Short, wide wheelbase supports an overhanging ceremonial coach.
    const beforeFloat = new Set(group.children)
    const chassis: THREE.Object3D[] = []
    const coachParts: THREE.Object3D[] = []
    box(1.17, 0.48, 2.72, 0, 0.65, 0, gold)
    chassis.push(group.children[group.children.length - 1]!)
    const coach = ball(1, 0, 0.91, -0.1, blue)
    coach.scale.set(0.57, 0.51, 1.1)
    box(1.14, 0.14, 2.3, 0, 1.05, -0.12, gold)
    for (const x of [-0.64, 0.64])
      for (const z of [-0.91, 0.86]) {
        // Build a wheel in XY then rotate its complete assembly into the YZ side plane.
        const before = group.children.length
        wheel(0, 0, 0, 0.39)
        const assembly = new THREE.Group()
        assembly.name = 'carriage-wheel'
        chassis.push(assembly)
        for (const child of group.children.slice(before)) assembly.add(child)
        assembly.rotation.y = Math.PI / 2
        assembly.position.set(x, 0.455, z)
        group.add(assembly)
      }
    // Open passenger compartment, velvet bench and raised footboard.
    box(0.95, 0.11, 1.7, 0, 1.16, -0.22, red)
    box(0.88, 0.32, 0.23, 0, 1.37, -0.85, red)
    box(0.82, 0.09, 0.4, 0, 0.71, 1.27, blue)
    for (const x of [-0.5, 0.5]) {
      for (const z of [-0.85, 0.65])
        tube(
          [
            [x, 1.1, z],
            [x * 1.06, 1.73, z],
            [x * 0.77, 2.25, z * 0.7],
          ],
          0.035,
        )
      tube(
        [
          [x, 1.4, -0.8],
          [x, 1.26, 0],
          [x, 1.4, 0.75],
        ],
        0.045,
      )
      for (let i = 0; i < 7; i++) {
        const z = -0.76 + i * 0.24
        tube(
          [
            [x, 1.09, z],
            [x, 1.32, z],
          ],
          0.02,
        )
      }
      // Side filigree lives in YZ, using a separately rotated scroll assembly.
      for (const z of [-0.42, 0.45]) {
        const before = group.children.length
        scroll(0, 0, 0, 0.62, z < 0 ? -1 : 1)
        const ornament = new THREE.Group()
        for (const child of group.children.slice(before)) ornament.add(child)
        ornament.rotation.y = Math.PI / 2
        ornament.position.set(x * 1.13, 0.88, z)
        group.add(ornament)
      }
      for (const z of [-0.86, 0.86]) {
        cylinder(0.055, 0.27, x, 1.57, z, gold)
        ball(0.085, x, 1.77, z, bulbColor)
      }
    }
    const canopy = ball(1, 0, 2.08, -0.12, pink)
    canopy.scale.set(0.58, 0.27, 0.91)
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      tube(
        Array.from({ length: 10 }, (_, j) => {
          const t = ((j / 9) * Math.PI) / 2
          return [
            Math.cos(a) * Math.sin(t) * 0.59,
            2.08 + Math.cos(t) * 0.28,
            -0.12 + Math.sin(a) * Math.sin(t) * 0.92,
          ]
        }),
        0.026,
      )
    }
    crown(0, 2.4, -0.12, 0.23)
    // Crescent mounted longitudinally, so ornament does not widen the carriage.
    const moon = mesh(
      new THREE.TorusGeometry(0.27, 0.055, 8, 24, Math.PI * 1.5),
      gold,
      0,
      2.96,
      -0.13,
    )
    moon.rotation.y = Math.PI / 2
    const topper = star(0.17, 0, 3.27, -0.13)
    topper.rotation.y = Math.PI / 2
    for (const z of [-0.7, 0.5]) {
      const s = star(0.15, 0.585, 0.93, z)
      s.rotation.y = Math.PI / 2
    }
    for (const x of [-0.5, 0.5]) {
      tube(
        [
          [x, 1.1, -1.1],
          [x * 0.8, 0.83, -1.28],
          [x * 0.5, 0.9, -1.42],
        ],
        0.07,
        red,
      )
      for (let i = 0; i < 7; i++) ball(0.038, x, 1.1, -0.75 + i * 0.25, bulbColor)
    }
    for (const object of [...group.children]) {
      if (beforeFloat.has(object)) continue
      if (chassis.includes(object)) {
        const frame = new THREE.Group()
        if (object.name === 'carriage-wheel') {
          // Keep the wheels round; shorten axle spacing independently of tire radius.
          frame.scale.set(1.22, 0.6, 0.6)
          object.position.z *= 0.32 / 0.6
        } else frame.scale.set(1.22, 1, 0.42)
        group.add(frame)
        frame.add(object)
      } else {
        const frame = new THREE.Group()
        coachParts.push(object)
        frame.scale.set(2.4, 1.1, 1.05)
        frame.position.y = 0.45
        group.add(frame)
        frame.add(object)
      }
    }
    root.updateMatrixWorld(true)
    const chassisBounds = new THREE.Box3()
    chassis.forEach((object) => chassisBounds.union(new THREE.Box3().setFromObject(object)))
    const coachBounds = new THREE.Box3()
    coachParts.forEach((object) => coachBounds.union(new THREE.Box3().setFromObject(object)))
    root.userData.paradeCoachBounds = {
      min: coachBounds.min.toArray(),
      max: coachBounds.max.toArray(),
    }
    root.userData.paradeChassisBounds = {
      min: chassisBounds.min.toArray(),
      max: chassisBounds.max.toArray(),
    }
  }
  const batches = compileCarnivalGeometry(
    root,
    geometries,
    new Set(motions.map((m) => m.object)),
    kernel,
  )
  root.name = `carnival-${key}`
  return {
    group: root,
    frontAnchor,
    motions,
    geometries: [...geometries],
    materials: [...materials.values()],
    extraMaterials,
    textures,
    batches: [...batches, ...motionBatches],
    bulbMaterial: materials.get(bulbColor),
    trimMaterial: materials.get(gold),
  }
}

/** Gallery compatibility adapter; game builders consume the plain asset data above. */
export function buildCarnivalModel(
  key: CarnivalModel['key'],
  input = carnivalDefaultLayout(key),
): CarnivalModelInstance {
  const asset = buildCarnivalAsset(key, input)
  let lastElapsed: number | null = null
  let motionTime = 0
  let disposed = false
  return {
    group: asset.group,
    frontAnchor: asset.frontAnchor,
    update(elapsed, daylight, running = true) {
      if (disposed) return
      const delta = lastElapsed === null ? 0 : Math.max(0, elapsed - lastElapsed)
      lastElapsed = elapsed
      if (running) motionTime += delta
      if (asset.bulbMaterial) {
        asset.bulbMaterial.emissive.setHex(0xffdf8c)
        asset.bulbMaterial.emissiveIntensity = 0.25 + (1 - daylight) * 1.8
      }
      if (asset.trimMaterial) {
        asset.trimMaterial.emissive.setHex(0xffcc5c)
        asset.trimMaterial.emissiveIntensity = (1 - daylight) * 0.18
      }
      applyCarnivalPreviewMotion(asset.motions, motionTime)
    },
    dispose() {
      if (disposed) return
      disposed = true
      asset.batches.forEach((item) => item.dispose())
      asset.geometries.forEach((item) => item.dispose())
      asset.materials.forEach((item) => item.dispose())
      asset.extraMaterials.forEach((item) => item.dispose())
      asset.textures.forEach((item) => item.dispose())
    },
  }
}
