import * as THREE from 'three'
import { box, jollyRoger, paint, pole } from './legacy'
import { merge } from './towers'
import type { Point } from './contract'

/** Closed continuous hull. Constant-height bands form planar quads, so their diagonal is not a visible seam. */
export function cleanHull(
  length: number,
  beam: number,
  kind: 'junk' | 'galleon' | 'freighter',
): THREE.BufferGeometry {
  const half = length / 2,
    w = beam / 2
  const sections = [
    { x: -half, w: w * 0.7, top: 3.25 },
    { x: -half * 0.83, w: w * 0.91, top: 3.05 },
    { x: -half * 0.6, w, top: 3.0 },
    { x: half * 0.6, w, top: 3.0 },
    { x: half * 0.83, w: w * 0.74, top: 3.55 },
    { x: half, w: w * 0.09, top: 4.1 },
  ]
  const scale = length / 36
  const deck = 2.4 * scale,
    bottom = -1.6 * scale
  const ring = (s: (typeof sections)[number]): [number, number, number][] => {
    const a = s.w,
      inner = Math.max(0.01, a - 0.13 * scale),
      top = s.top * scale
    return [
      [s.x, deck, -inner],
      [s.x, top, -inner],
      [s.x, top, -a],
      [s.x, 0.58 * scale, -a],
      [s.x, -0.38 * scale, -a],
      [s.x, bottom, -a * 0.72],
      [s.x, bottom, a * 0.72],
      [s.x, -0.38 * scale, a],
      [s.x, 0.58 * scale, a],
      [s.x, top, a],
      [s.x, top, inner],
      [s.x, deck, inner],
    ]
  }
  const palettes = {
    junk: {
      hull: 0x6e3e2d,
      band: 0x803a30,
      trim: 0xb99458,
      deck: 0x987350,
      inner: 0x5f3a2c,
      bottom: 0x482d27,
    },
    galleon: {
      hull: 0x40302a,
      band: 0x79523b,
      trim: 0xc5a458,
      deck: 0x917251,
      inner: 0x49352b,
      bottom: 0x332524,
    },
    freighter: {
      hull: 0x45535a,
      band: 0x725044,
      trim: 0xc6ae74,
      deck: 0x596e60,
      inner: 0x434b49,
      bottom: 0x542f2b,
    },
  } as const
  const c = palettes[kind]
  const colours = [
    c.inner,
    c.trim,
    c.hull,
    c.band,
    c.bottom,
    c.bottom,
    c.bottom,
    c.band,
    c.hull,
    c.trim,
    c.inner,
    c.deck,
  ]
  const positions: number[] = [],
    colors: number[] = []
  const triangle = (
    a: readonly number[],
    b: readonly number[],
    d: readonly number[],
    hex: number,
  ) => {
    positions.push(...a, ...b, ...d)
    const color = new THREE.Color(hex)
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b)
  }
  const rings = sections.map(ring)
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < 12; j++) {
      const a = rings[i]!,
        b = rings[i + 1]!,
        n = (j + 1) % 12
      triangle(a[j]!, b[n]!, a[n]!, colours[j]!)
      triangle(a[j]!, b[j]!, b[n]!, colours[j]!)
    }
  // Seal each transom; use opposite winding on bow and stern.
  for (const [ringIndex, want] of [
    [0, -1],
    [rings.length - 1, 1],
  ] as const) {
    const points = rings[ringIndex]!
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(
      points.map((p) => new THREE.Vector2(p[2], p[1])),
      [],
    )) {
      const p = points[a!]!,
        q = points[b!]!,
        r = points[d!]!
      const n = new THREE.Vector3()
        .subVectors(new THREE.Vector3(...q), new THREE.Vector3(...p))
        .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...r), new THREE.Vector3(...p)))
      if (Math.sign(n.x) === want) triangle(p, q, r, c.hull)
      else triangle(p, r, q, c.hull)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/** Beam between endpoints, used for spars, rigging and dragon head. */
export function beam(a: Point, b: Point, radius: number, colour: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a),
    to = new THREE.Vector3(...b),
    direction = to.clone().sub(from)
  const geom = new THREE.CylinderGeometry(radius, radius, direction.length(), 5)
  geom.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
  )
  geom.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  return paint(geom, colour)
}

/** Fabric as real double-sided polygons; the pole is intentionally separate. */
export function sail(
  x: number,
  bottom: number,
  top: number,
  halfWidth: number,
  colour: number,
  style: 'junk' | 'square' | 'foreaft',
): THREE.BufferGeometry {
  const vertices: number[] = []
  const rows = 4,
    cols = 4
  const pt = (u: number, v: number): [number, number, number] => {
    const y = bottom + (top - bottom) * v
    if (style === 'junk')
      return [x + 0.15 * Math.sin(Math.PI * u), y, (u * 2 - 0.72) * halfWidth * (0.65 + 0.35 * v)]
    if (style === 'foreaft') return [x + u * (1 - v) * halfWidth, y, 0]
    return [
      x + 0.3 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
      y,
      (u * 2 - 1) * halfWidth * (0.82 + 0.18 * v),
    ]
  }
  const tri = (a: number[], b: number[], c: number[]) =>
    vertices.push(...a, ...b, ...c, ...c, ...b, ...a)
  for (let r = 0; r < rows; r++)
    for (let col = 0; col < cols; col++) {
      const a = pt(col / cols, r / rows),
        b = pt((col + 1) / cols, r / rows),
        c = pt((col + 1) / cols, (r + 1) / rows),
        d = pt(col / cols, (r + 1) / rows)
      tri(a, b, c)
      if (style !== 'foreaft' || r < rows - 1) tri(a, c, d)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return paint(g, colour)
}
export function skullFlag(size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  jollyRoger(0, 0, size, parts)
  return merge(parts)
}
export function mast(x: number, top: number, deck: number): THREE.BufferGeometry {
  return pole(0.13, 0.25, top - deck, x, (top + deck) / 2, 0, 0x54402e)
}
export function cabin(
  x: number,
  y: number,
  length: number,
  width: number,
  height: number,
  color: number,
): THREE.BufferGeometry {
  return box(length, height, width, x, y + height / 2 - 0.08, 0, color)
}
