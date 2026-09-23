import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from './lowPolyModelContext'

const WOOD = 0xab743c,
  LIGHT_WOOD = 0xd4a866,
  DARK_WOOD = 0x785039
const GREENS = [0x72a63b, 0x4d963e, 0x97bb42, 0x387b4e, 0xb4c958]

/** Shared low-poly cottage; built in local space so a landmark can move or rotate it. */
export function buildCottage(ctx: LowPolyModelContext, root: THREE.Group): void {
  const b = (c: number, p: Vec3, s: Vec3, r: Vec3 = [0, 0, 0]) => ctx.add(root, ctx.box, c, p, s, r)
  // Raised porch, individual floorboards and simple plaster masses.
  b(DARK_WOOD, [0, 0.14, 0.8], [5.6, 0.3, 5.6])
  for (let i = 0; i < 25; i++)
    b(i % 3 ? WOOD : LIGHT_WOOD, [-2.65 + i * 0.22, 0.33, 0.8], [0.2, 0.12, 5.55])
  b(0xf1e8cf, [0, 1.8, -0.4], [4.7, 2.9, 3.45])
  const gable = new THREE.Shape().moveTo(-2.35, 0).lineTo(2.35, 0).lineTo(0, 1.8).closePath()
  const g = ctx.geometry(new THREE.ExtrudeGeometry(gable, { depth: 3.45, bevelEnabled: false }))
  ctx.add(root, g, 0xf1e8cf, [0, 3.25, -2.125])
  const pitch = Math.atan2(1.8, 2.35)
  for (const side of [-1, 1]) {
    b(DARK_WOOD, [side * 1.3, 4.02, -0.4], [3.3, 0.14, 4.25], [0, 0, -side * pitch])
    for (let row = 0; row < 9; row++)
      for (let tile = 0; tile < 13; tile++) {
        const x = (row + 0.45) * 0.3
        b(
          [0xc17b36, 0xd7974b, 0xb86c33, 0xd18b3e][(row * 7 + tile * 3) % 4]!,
          [side * x, 5.13 - x * Math.tan(pitch), -2.45 + tile * 0.33 + (row % 2) * 0.06],
          [0.38, 0.095, 0.315],
          [0, 0, -side * pitch],
        )
      }
    b(LIGHT_WOOD, [side * 1.34, 4.13, 1.76], [3.36, 0.19, 0.15], [0, 0, -side * pitch])
  }
  b(0xc6b8a0, [-1.35, 5, -1.15], [0.63, 1.7, 0.65])
  b(0x645647, [-1.35, 5.88, -1.15], [0.48, 0.03, 0.48])
  b(0xe0d5bf, [-1.35, 5.86, -1.15], [0.79, 0.12, 0.78])
  b(0x625549, [0.3, 1.5, 1.34], [0.95, 2.25, 0.04])
  b(0x34877b, [0.3, 1.42, 1.4], [0.75, 2.05, 0.09])
  for (let i = 0; i < 4; i++) b(0x5ba597, [0.06 + i * 0.16, 1.4, 1.46], [0.03, 1.94, 0.04])
  ctx.add(root, ctx.round, 0xf4c563, [0.55, 1.4, 1.54], [0.065, 0.065, 0.065])
  for (const x of [-1.4, 1.65]) {
    b(0x315d64, [x, 2.03, 1.36], [0.72, 1, 0.07])
    for (const offset of [-0.43, 0.43]) b(0x78a381, [x + offset, 2, 1.43], [0.18, 1.14, 0.13])
    b(LIGHT_WOOD, [x, 1.46, 1.45], [1.08, 0.12, 0.2])
    b(0xd0caae, [x, 2, 1.43], [0.06, 0.97, 0.08])
  }
  // Round attic window, open pergola and striped cast shadows.
  for (const z of [-1.15, 0.35]) {
    b(0x47757b, [2.38, 2.03, z], [0.06, 1.02, 0.7])
    for (const edge of [-0.42, 0.42]) b(0x80a283, [2.43, 2.03, z + edge], [0.14, 1.14, 0.15])
    b(LIGHT_WOOD, [2.44, 1.46, z], [0.22, 0.11, 1.04])
  }
  ctx.add(root, ctx.ring, 0xc2b3c0, [0, 3.78, 1.66], [0.34, 0.34, 0.34])
  ctx.add(root, ctx.round, 0x53768a, [0, 3.78, 1.64], [0.28, 0.28, 0.035])
  for (const x of [-2.55, 2.55]) {
    b(DARK_WOOD, [x, 1.65, 3.25], [0.19, 2.8, 0.19])
    b(LIGHT_WOOD, [x, 3.1, 2.25], [0.22, 0.2, 2.9])
    ctx.beam(root, [x, 2.3, 3.25], [x, 3.08, 2.65], 0.065, LIGHT_WOOD)
  }
  b(LIGHT_WOOD, [0, 3.04, 3.28], [5.5, 0.21, 0.2])
  for (let i = 0; i < 17; i++) b(LIGHT_WOOD, [-2.65 + i * 0.33, 3.23, 2.4], [0.12, 0.13, 2.8])
  for (let i = 0; i < 3; i++) b(WOOD, [0.2, 0.26 - i * 0.17, 3.65 + i * 0.32], [2, 0.17, 0.45])
  for (let i = 0; i < 45; i++) {
    const t = i / 44
    const x = -2.55 + t * 5.1
    const y = 3.32 + Math.sin(t * 12) * 0.12
    ctx.add(root, ctx.round, GREENS[i % 5]!, [x, y, 3.3 + Math.sin(i) * 0.16], [0.19, 0.08, 0.14])
    if (i % 5 === 0) ctx.add(root, ctx.round, 0xdd84ae, [x, y + 0.1, 3.42], [0.1, 0.13, 0.1])
  }
  // Leaning surfboard, bench, striped textile, cushions and table.
  ctx.add(root, ctx.round, 0x59b9ad, [-2, 1.23, 2.1], [0.32, 1.04, 0.09], [0.1, 0, -0.17])
  b(0xf5e6ba, [-2, 1.25, 2.2], [0.07, 1.7, 0.025], [0.1, 0, -0.17])
  b(DARK_WOOD, [1.65, 0.63, 2.5], [1.3, 0.13, 0.55])
  for (const x of [1.2, 2.1]) b(DARK_WOOD, [x, 0.42, 2.5], [0.13, 0.4, 0.4])
  b(0xd17d74, [1.65, 0.73, 2.5], [1.15, 0.09, 0.57])
  for (let i = 0; i < 5; i++) b(0xeee1b8, [1.2 + i * 0.22, 0.783, 2.5], [0.045, 0.015, 0.56])
  ctx.add(root, ctx.round, 0xddd9bc, [1.3, 0.9, 2.4], [0.24, 0.11, 0.2])
  b(WOOD, [-0.9, 0.85, 2.75], [0.75, 0.09, 0.6])
  b(DARK_WOOD, [-0.9, 0.56, 2.75], [0.09, 0.55, 0.09])
  ctx.add(root, ctx.cylinder, 0xeddfbb, [-0.8, 0.98, 2.7], [0.085, 0.18, 0.085])
}

export function flowerGeometry(ctx: LowPolyModelContext): THREE.BufferGeometry {
  // Five cupped petals, not spherical berries. One shared geometry for all blooms.
  const petals: number[] = []
  for (let petal = 0; petal < 5; petal++) {
    const a = (petal * Math.PI * 2) / 5
    const point = (theta: number): number[] => {
      const radial = 0.16 + 0.15 * Math.cos(theta),
        lateral = 0.115 * Math.sin(theta)
      return [
        Math.cos(a) * radial - Math.sin(a) * lateral,
        0.025 + 0.05 * Math.cos(theta),
        Math.sin(a) * radial + Math.cos(a) * lateral,
      ]
    }
    for (let j = 0; j < 8; j++)
      petals.push(
        Math.cos(a) * 0.16,
        0.015,
        Math.sin(a) * 0.16,
        ...point((j * Math.PI) / 4),
        ...point(((j + 1) * Math.PI) / 4),
      )
  }
  const bloom = ctx.geometry(new THREE.BufferGeometry())
  bloom.setAttribute('position', new THREE.Float32BufferAttribute(petals, 3))
  bloom.computeVertexNormals()
  bloom.name = 'Five-petal tropical flower'
  return bloom
}

/** Reusable wooden nameplate; the theme supplies its own wording. */
export function buildIslandSign(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  position: Vec3,
  title: string,
  subtitle: string,
  rotationY = 0,
): void {
  const [x, y, z] = position
  ctx.add(root, ctx.box, DARK_WOOD, [x, y + 1.65, z], [0.12, 1.55, 0.12])
  ctx.add(root, ctx.box, WOOD, [x, y + 2.35, z], [1.5, 0.58, 0.14], [0, rotationY, 0])
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const g = canvas.getContext('2d')!
  g.fillStyle = '#ae804b'
  g.fillRect(0, 0, 512, 192)
  g.fillStyle = '#fff1cc'
  g.textAlign = 'center'
  g.font = 'bold 46px Georgia, serif'
  g.fillText(title, 256, 85)
  g.font = '23px Georgia, serif'
  g.fillText(subtitle, 256, 135)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  ctx.textures.add(tex)
  const mat = ctx.material(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
  const sign = new THREE.Mesh(ctx.geometry(new THREE.PlaneGeometry(1.42, 0.53)), mat)
  sign.position.set(x + Math.sin(rotationY) * 0.08, y + 2.35, z + Math.cos(rotationY) * 0.08)
  sign.rotation.y = rotationY
  root.add(sign)
}
