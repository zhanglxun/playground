import * as THREE from 'three'

/** Open cockpit, tapered bow, gunwale and benches in a single vertex-coloured mesh. */
export function createAtollBoatHull(): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const tint = new THREE.Color()
  type Point = [number, number, number]
  const triangle = (a: Point, b: Point, c: Point, color: number) => {
    positions.push(...a, ...b, ...c)
    tint.setHex(color)
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b)
  }
  // Clockwise seen from above; +Z is the pointed bow.
  const outline = [
    [-0.62, -1.85],
    [-0.82, 0.5],
    [-0.52, 1.65],
    [0, 2.5],
    [0.52, 1.65],
    [0.82, 0.5],
    [0.62, -1.85],
  ]
  const ring = (scale: number, y: number): Point[] =>
    outline.map(([x, z]) => [x! * scale, y, z! * scale])
  const upper = ring(1, 0.53),
    lower = ring(0.64, -0.13),
    inner = ring(0.8, 0.49),
    floor = ring(0.64, 0.09)
  const join = (a: Point[], b: Point[], color: number, reverse = false) => {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      if (reverse) {
        triangle(a[i]!, a[j]!, b[i]!, color)
        triangle(a[j]!, b[j]!, b[i]!, color)
      } else {
        triangle(a[i]!, b[i]!, a[j]!, color)
        triangle(a[j]!, b[i]!, b[j]!, color)
      }
    }
  }
  join(upper, lower, 0xe9e3d0)
  join(upper, inner, 0x276a7c, true)
  join(inner, floor, 0xb68a50, true)
  for (let i = 1; i < floor.length - 1; i++) {
    triangle(floor[0]!, floor[i]!, floor[i + 1]!, 0xc49b63)
    triangle(lower[0]!, lower[i + 1]!, lower[i]!, 0x276a7c)
  }
  for (const z of [-0.9, 0.85]) {
    const box = new THREE.BoxGeometry(1.05, 0.13, 0.36).toNonIndexed()
    box.translate(0, 0.43, z)
    const p = box.getAttribute('position')
    for (let i = 0; i < p.count; i += 3)
      triangle(
        [p.getX(i), p.getY(i), p.getZ(i)],
        [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)],
        [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)],
        0xd6b480,
      )
    box.dispose()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  return geometry
}

/** A compact barrel buoy with colour bands, no extra draw per band. */
export function createAtollBuoyBody(): THREE.BufferGeometry {
  const points = [
    new THREE.Vector2(0, -0.42),
    new THREE.Vector2(0.44, -0.34),
    new THREE.Vector2(0.63, -0.08),
    new THREE.Vector2(0.56, 0.27),
    new THREE.Vector2(0.35, 0.4),
    new THREE.Vector2(0, 0.4),
  ]
  const source = new THREE.LatheGeometry(points, 8).toNonIndexed()
  const p = source.getAttribute('position'),
    c = new THREE.Color()
  const colors: number[] = []
  const positions: number[] = []
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    d = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    d.fromBufferAttribute(p, i + 2)
    if (b.sub(a).cross(d.sub(a)).lengthSq() < 1e-12) continue
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3
    c.setHex(y > -0.08 && y < 0.27 ? 0xf3e8c7 : 0xe8562f)
    for (let j = 0; j < 3; j++) {
      colors.push(c.r, c.g, c.b)
      positions.push(p.getX(i + j), p.getY(i + j), p.getZ(i + j))
    }
  }
  source.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
