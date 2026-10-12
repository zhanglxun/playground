import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/** 去掉车床几何两极的零面积三角形（看不见，却照样提交）。 */
function dropDegenerate(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position')
  const indices: number[] = []
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3()
  const source = g.getIndex()!
  for (let i = 0; i < source.count; i += 3) {
    const ia = source.getX(i),
      ib = source.getX(i + 1),
      ic = source.getX(i + 2)
    a.fromBufferAttribute(p, ia)
    b.fromBufferAttribute(p, ib)
    c.fromBufferAttribute(p, ic)
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-10) indices.push(ia, ib, ic)
  }
  g.setIndex(indices)
}

/**
 * 云杉：两层圆鼓鼓的裙摆叠起来，顶梢很短——胖、软，不是一根尖锥。
 * 高 1、最宽半径 1（实例缩放成真实尺寸）；低处暗、高处亮的顶点色给一点体积。
 * 底面朝下、镜头永远看不到，不封口（四千多棵树，一棵省一圈三角形）。
 */
export function alpineCrownGeometry() {
  const g = new THREE.LatheGeometry(
    [
      [1, 0.1],
      [0.64, 0.4],
      [0.82, 0.5],
      [0.42, 0.8],
      [0.2, 0.96],
      [0, 1],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    7,
  )
  const p = g.getAttribute('position'),
    colors: number[] = []
  const tint = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const a = Math.atan2(z, x),
      lobe = 1 + 0.08 * Math.sin(a * 3 + y * 9)
    p.setXYZ(i, x * lobe, y, z * lobe)
    tint.setRGB(0.66 + y * 0.36, 0.7 + y * 0.32, 0.64 + y * 0.3)
    colors.push(tint.r, tint.g, tint.b)
  }
  dropDegenerate(g)
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/**
 * 阔叶树：一截短干 + 三团挤在一起的圆冠（一株树不是一个球）。高 1、冠宽约 1。
 * 顶点色：树干深褐，冠下暗上亮；实例色再把整株染成各自的绿。
 */
export function broadleafGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const trunk = new THREE.CylinderGeometry(0.07, 0.11, 0.4, 5, 1, true)
  trunk.translate(0, 0.2, 0)
  parts.push(trunk)
  for (const [x, y, z, r] of [
    [0, 0.62, 0, 0.42],
    [0.3, 0.5, 0.12, 0.3],
    [-0.24, 0.48, -0.18, 0.32],
  ] as const) {
    const lump = new THREE.IcosahedronGeometry(1, 0)
    lump.scale(r, r * 0.88, r)
    lump.translate(x, y, z)
    parts.push(lump)
  }
  const merged = mergeVertices(
    mergeGeometries(
      parts.map((g) => {
        g.deleteAttribute('normal')
        g.deleteAttribute('uv')
        return g.index ? g.toNonIndexed() : g
      }),
    )!,
  )
  parts.forEach((g) => g.dispose())
  const p = merged.getAttribute('position'),
    colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      r = Math.hypot(p.getX(i), p.getZ(i))
    if (y < 0.36 && r < 0.13) colors.push(0.42, 0.32, 0.24)
    else colors.push(0.7 + y * 0.32, 0.74 + y * 0.28, 0.66 + y * 0.26)
  }
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  merged.computeVertexNormals()
  return merged
}

/** Rounded weathering, with asymmetric lobes retained in the silhouette. */
export function alpineBoulderGeometry() {
  const source = new THREE.SphereGeometry(1, 6, 4)
  source.deleteAttribute('normal')
  source.deleteAttribute('uv')
  const g = mergeVertices(source)
  source.dispose()
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const swell = 1 + 0.1 * Math.sin(x * 3 + z * 2) + 0.07 * Math.sin(y * 4 - z * 3)
    p.setXYZ(i, x * swell, y * (0.91 + 0.09 * Math.cos(x * 4)), z * swell)
  }
  g.computeVertexNormals()
  return g
}
