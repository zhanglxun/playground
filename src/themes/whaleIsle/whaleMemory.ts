import * as THREE from 'three'

/**
 * 玩家经营过的旧乐园，缩成一座漂在远处的小岛：一眼认得出是哪儿就够了。
 *
 * 全是几何体拼的小标志，不搬原主题的模型——那些模型带着自己的材质和加载流程，
 * 为了远处几十个像素把整座城市读进来不值得。
 */
const GROUND = 1.7

type Vec = readonly [number, number, number]
interface Piece {
  shape: THREE.BufferGeometry
  colour: number
  at?: Vec
  turn?: Vec
  size?: Vec
  lamp?: boolean
}

const box = (w: number, h: number, d: number) =>
  new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)
const cone = (r: number, h: number, sides = 20, top = 0) =>
  new THREE.CylinderGeometry(top, r, h, sides).translate(0, h / 2, 0)
const dome = (r: number) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)

/** 圆润的山：旋转出来的剖面，带一点起伏。 */
function peak(r: number, h: number, power: number, crater = 0): THREE.BufferGeometry {
  const profile = Array.from({ length: 13 }, (_, i) => {
    const t = 1 - i / 12
    const y = h * Math.pow(1 - t, power)
    return new THREE.Vector2(Math.max(0.01, r * t + crater * (1 - t)), y)
  })
  const g = new THREE.LatheGeometry(profile, 26)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i))
    const k = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7)
    p.setX(i, p.getX(i) * k)
    p.setZ(i, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}

/** 帆船壳片 / 歌剧院的贝壳：四分之一个球，立起来。 */
const shell = (r: number) => new THREE.SphereGeometry(r, 16, 12, 0, Math.PI, 0, Math.PI / 2)

const lighthouse = (stripe: number): Piece[] => [
  { shape: cone(1.7, 9, 20, 1.1), colour: 0xf6f1e6 },
  { shape: cone(1.52, 2, 20, 1.36), colour: stripe, at: [0, 3.4, 0] },
  {
    shape: new THREE.CylinderGeometry(1, 1, 1.6, 14),
    colour: 0xffe3a0,
    at: [0, 9.8, 0],
    lamp: true,
  },
  { shape: cone(1.5, 1.5), colour: stripe, at: [0, 10.6, 0] },
]
const palm = (x: number, z: number, h: number): Piece[] => [
  { shape: cone(0.34, h, 8, 0.22), colour: 0xa9815a, at: [x, 0, z] },
  ...[0, 1, 2, 3, 4, 5].map((i): Piece => ({
    shape: new THREE.SphereGeometry(1, 10, 6).translate(1, 0, 0),
    colour: 0x4f9f55,
    at: [x, h, z],
    size: [1.35, 0.16, 0.42],
    turn: [0, (i / 6) * Math.PI * 2, -0.3],
  })),
]
const sails = (scale: number): Piece[] => [
  { shape: new THREE.SphereGeometry(1, 16, 8), colour: 0x9a6a45, size: [4.4 * scale, 1.1, 1.5] },
  { shape: cone(0.16, 8.4, 6, 0.1), colour: 0x7a5638 },
  { shape: cone(2.9, 6.6, 3), colour: 0xfff6e2, at: [0.9, 1.4, 0], size: [0.9, 1, 0.12] },
]

/** 每个主题一枚标志。没有列出来的（以后新增的主题）给一座灯塔。 */
const EMBLEMS: Readonly<Record<string, () => Piece[]>> = {
  sydney: () => [
    { shape: box(15, 1.2, 6), colour: 0xd8c3a2 },
    ...(
      [
        [-4.4, 3.4],
        [-1.2, 4.6],
        [2.4, 3.8],
        [5, 2.6],
      ] as const
    ).map(([x, r]): Piece => ({
      shape: shell(r),
      colour: 0xfbf7ec,
      at: [x, 1.1, 0],
      turn: [0, Math.PI / 2, 0.34],
      size: [0.8, 1.45, 1.1],
    })),
  ],
  guangzhou: () => [
    ...Array.from({ length: 11 }, (_, i): Piece => {
      const v = i / 10
      const r = 2.6 - 3.4 * v * (1 - v) * 1.5
      return {
        shape: new THREE.TorusGeometry(r, 0.24, 6, 22).rotateX(Math.PI / 2),
        colour: new THREE.Color().setHSL(0.92 - v * 0.42, 0.62, 0.62).getHex(),
        at: [0, 0.6 + v * 15, 0],
        lamp: i % 2 === 0,
      }
    }),
    { shape: cone(0.95, 15.6, 12, 0.7), colour: 0xd9dfe8 },
    { shape: cone(0.3, 6, 8), colour: 0xe8edf2, at: [0, 15.4, 0] },
  ],
  paris: () => [
    ...[
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ].map(([x, z]): Piece => ({
      shape: cone(0.95, 6.4, 6, 0.55),
      colour: 0xa07c58,
      at: [x! * 2.6, 0, z! * 2.6],
      turn: [-z! * 0.3, 0, x! * 0.3],
    })),
    { shape: box(4, 0.7, 4), colour: 0xb08a63, at: [0, 5.4, 0] },
    { shape: cone(1.9, 11, 4, 0.18), colour: 0xa8835e, at: [0, 6, 0] },
    { shape: new THREE.SphereGeometry(0.5, 10, 8), colour: 0xffe0a0, at: [0, 17.2, 0], lamp: true },
  ],
  egypt: () => [
    { shape: cone(6.6, 8.6, 4), colour: 0xe3bf7c, at: [-1.6, 0, 0], turn: [0, 0.6, 0] },
    { shape: cone(4, 5.2, 4), colour: 0xd9b06c, at: [6, 0, 2.6], turn: [0, 0.5, 0] },
    ...palm(-8, 5, 4),
  ],
  'new-zealand': () => [
    { shape: peak(7.6, 11, 1.5), colour: 0x7d94a0, at: [-1, -0.4, -1] },
    { shape: peak(3.2, 4.7, 1.5), colour: 0xf7fafc, at: [-1, 6.1, -1] },
    ...[
      [6, 4],
      [8, 1],
      [4.6, 6],
    ].map(([x, z]): Piece => ({
      shape: new THREE.SphereGeometry(0.85, 10, 8),
      colour: 0xfdfaf2,
      at: [x!, 0.6, z!],
    })),
  ],
  'atoll-lagoon': () => [
    {
      shape: new THREE.TorusGeometry(8, 1, 8, 36).rotateX(Math.PI / 2),
      colour: 0xf5e6bd,
      size: [1, 0.6, 1],
    },
    {
      shape: new THREE.CircleGeometry(7.6, 32).rotateX(-Math.PI / 2),
      colour: 0x6fd9cf,
      at: [0, 0.3, 0],
    },
    ...palm(6, 5, 5),
    ...palm(-7, 3, 4.4),
  ],
  'coral-cove': () => [
    ...palm(-3, 0, 6.4),
    ...palm(2.4, 2, 5),
    { shape: new THREE.TorusGeometry(3.4, 0.9, 10, 20, Math.PI), colour: 0xf29a84, at: [6, 0, -2] },
  ],
  'jade-peak': () => [
    { shape: peak(6.8, 15, 1.9), colour: 0x4f9a6a, at: [0, -0.4, 0] },
    {
      shape: new THREE.SphereGeometry(1, 14, 8),
      colour: 0xf4fbfa,
      at: [2.4, 8.6, 3],
      size: [4.6, 0.8, 1.6],
    },
  ],
  'black-sand-coast': () => [
    { shape: peak(8.4, 8.4, 1.25, 1.7), colour: 0x35383f, at: [0, -0.3, 0] },
    {
      shape: new THREE.CircleGeometry(1.75, 18).rotateX(-Math.PI / 2),
      colour: 0xff7a33,
      at: [0, 8, 0],
      lamp: true,
    },
    {
      shape: new THREE.SphereGeometry(1, 14, 10),
      colour: 0xc9ccd2,
      at: [1.2, 11.4, 0],
      size: [2.6, 1.7, 2.2],
    },
  ],
  'golden-peak-lake': () => [
    { shape: peak(7.4, 13.4, 1.6), colour: 0x8b93a5, at: [0, -0.4, 0] },
    { shape: peak(3.7, 6.7, 1.6), colour: 0xffc65c, at: [0, 6.35, 0], lamp: false },
  ],
  'coral-archipelago': () => sails(1.2),
  'cliff-fortress': () => [
    { shape: cone(6.6, 4.4, 6, 5.8), colour: 0x9aa0a8 },
    { shape: cone(3.4, 8, 6, 3), colour: 0xb4bac0, at: [0, 0, 0] },
    { shape: cone(4, 2.6, 6), colour: 0xc7564c, at: [0, 8, 0] },
    { shape: box(0.14, 3.6, 0.14), colour: 0x6b5a48, at: [0, 10, 0] },
    { shape: box(2.2, 1.2, 0.12), colour: 0x3f8fd0, at: [1.1, 12.2, 0] },
  ],
  'tidal-flats': () => [
    ...lighthouse(0xb23c44),
    ...Array.from({ length: 9 }, (_, i): Piece => ({
      shape: new THREE.SphereGeometry(1, 10, 6),
      colour: i % 2 ? 0xa3303a : 0xc6a76a,
      at: [Math.cos(i * 2.4) * (4 + (i % 4)), 0, Math.sin(i * 2.4) * (4 + (i % 4))],
      size: [1.5, 0.5, 1.2],
    })),
  ],
  'glacier-aurora': () => [
    { shape: peak(6.4, 9.6, 1.1), colour: 0xa9dcf0, at: [-1, -0.3, 0] },
    { shape: peak(3.6, 6, 1.1), colour: 0xe9f8ff, at: [4.4, -0.3, 2.4] },
    { shape: dome(1.8), colour: 0xffffff, at: [-6.4, 0, 4.4] },
  ],
  'red-rock-canyon': () => [
    { shape: cone(5.2, 7.4, 18, 4.2), colour: 0xc7683f, at: [-2.4, 0, 0] },
    { shape: cone(4.3, 1.2, 18, 4.1), colour: 0xe09a63, at: [-2.4, 7.2, 0] },
    { shape: cone(2.6, 9.4, 14, 1.8), colour: 0xb7583a, at: [5, 0, 1.6] },
  ],
}

export const MEMORY_THEME_IDS = Object.keys(EMBLEMS)

/** 拼好、可以直接并进小岛网格的零件（位置、法线、颜色、灯）。 */
export function memoryEmblem(themeId: string): THREE.BufferGeometry[] {
  const pieces = EMBLEMS[themeId]?.() ?? lighthouse(0x3f7fb0)
  const matrix = new THREE.Matrix4(),
    quaternion = new THREE.Quaternion(),
    colour = new THREE.Color()
  return pieces.map(
    ({ shape, colour: hex, at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1], lamp }) => {
      const g = shape.index ? shape.toNonIndexed() : shape.clone()
      shape.dispose()
      g.deleteAttribute('uv')
      matrix.compose(
        new THREE.Vector3(at[0], at[1] + GROUND, at[2]),
        quaternion.setFromEuler(new THREE.Euler(...turn)),
        new THREE.Vector3(...size),
      )
      g.applyMatrix4(matrix)
      const count = g.getAttribute('position').count
      const colours = new Float32Array(count * 3)
      colour.setHex(hex)
      for (let i = 0; i < count; i++) colour.toArray(colours, i * 3)
      g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
      g.setAttribute(
        'lamp',
        new THREE.BufferAttribute(new Float32Array(count).fill(lamp ? 1 : 0), 1),
      )
      return g
    },
  )
}
