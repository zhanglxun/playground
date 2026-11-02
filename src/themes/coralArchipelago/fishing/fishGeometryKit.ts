import * as THREE from 'three'

/** 鱼模型的共用建模工具：顶点缓冲、椭球、管、鳍片。 */
export const PART_BODY = 0,
  PART_TAIL = 1,
  PART_DORSAL = 2,
  PART_PECTORAL = 3

export interface Builder {
  positions: number[]
  along: number[]
  part: number[]
  anchor: number[]
  span: number[]
}

export function builder(): Builder {
  return { positions: [], along: [], part: [], anchor: [], span: [] }
}

export function vertex(
  b: Builder,
  p: readonly number[],
  part: number,
  anchor: readonly number[] = p,
) {
  b.positions.push(p[0]!, p[1]!, p[2]!)
  b.along.push(THREE.MathUtils.clamp(0.5 - p[2]!, 0, 1.2))
  b.part.push(part)
  b.anchor.push(anchor[0]!, anchor[1]!, anchor[2]!)
  b.span.push(Math.abs(p[0]!))
}

export function triangle(
  b: Builder,
  a: readonly number[],
  c: readonly number[],
  d: readonly number[],
  part = PART_BODY,
  anchor?: readonly number[],
) {
  vertex(b, a, part, anchor ?? a)
  vertex(b, c, part, anchor ?? c)
  vertex(b, d, part, anchor ?? d)
}

export function finish(b: Builder, smoothBody = false): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3))
  geometry.setAttribute(
    'aShape',
    new THREE.Float32BufferAttribute(
      b.along.flatMap((along, i) => [along, b.part[i]!, b.span[i]!]),
      3,
    ),
  )
  geometry.setAttribute('aAnchor', new THREE.Float32BufferAttribute(b.anchor, 3))
  geometry.computeVertexNormals()
  if (smoothBody) {
    // Body triangles share positions but not indices; average their normals at matching
    // positions so the close-up has a rounded highlight while fins keep their edges.
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
    const sums = new Map<string, THREE.Vector3>()
    for (let i = 0; i < b.part.length; i++) {
      if (b.part[i] !== PART_BODY) continue
      const key = b.positions
        .slice(i * 3, i * 3 + 3)
        .map((n) => n.toFixed(5))
        .join(',')
      const sum = sums.get(key) ?? new THREE.Vector3()
      sum.add(new THREE.Vector3(normal.getX(i), normal.getY(i), normal.getZ(i)))
      sums.set(key, sum)
    }
    for (let i = 0; i < b.part.length; i++) {
      if (b.part[i] !== PART_BODY) continue
      const key = b.positions
        .slice(i * 3, i * 3 + 3)
        .map((n) => n.toFixed(5))
        .join(',')
      const sum = sums.get(key)!.clone().normalize()
      normal.setXYZ(i, sum.x, sum.y, sum.z)
    }
  }
  return geometry
}

/** Compact solid geometry with per-part shader colouring. */
export function ellipsoid(b: Builder, center: number[], scale: number[], part: number) {
  const rows = part === PART_BODY ? 5 : part === 4 ? 2 : 3,
    sides = part === PART_BODY ? 8 : 4
  const ring = (y: number, a: number) => [
    center[0]! + Math.sin(y) * Math.cos(a) * scale[0]!,
    center[1]! + Math.cos(y) * scale[1]!,
    center[2]! + Math.sin(y) * Math.sin(a) * scale[2]!,
  ]
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < sides; i++) {
      const y = (j * Math.PI) / rows,
        next = ((j + 1) * Math.PI) / rows,
        a = (i * Math.PI * 2) / sides,
        end = ((i + 1) * Math.PI * 2) / sides
      if (j < rows - 1) triangle(b, ring(y, a), ring(next, end), ring(next, a), part, center)
      if (j > 0) triangle(b, ring(y, a), ring(y, end), ring(next, end), part, center)
    }
}
export function tube(b: Builder, from: number[], to: number[], radius: number, part: number) {
  taperedTube(b, from, to, radius, radius, part)
}

/** A joined tentacle/feelers segment that narrows towards its free end. */
export function taperedTube(
  b: Builder,
  from: number[],
  to: number[],
  fromRadius: number,
  toRadius: number,
  part: number,
) {
  const direction = new THREE.Vector3(...(to as [number, number, number]))
    .sub(new THREE.Vector3(...(from as [number, number, number])))
    .normalize()
  const u = new THREE.Vector3(1, 0, 0)
  if (Math.abs(direction.x) > 0.9) u.set(0, 1, 0)
  u.cross(direction).normalize()
  const v = direction.clone().cross(u).normalize()
  const point = (p: number[], i: number, radius: number) =>
    new THREE.Vector3(...(p as [number, number, number]))
      .addScaledVector(u, Math.cos((i * Math.PI) / 3) * radius)
      .addScaledVector(v, Math.sin((i * Math.PI) / 3) * radius)
      .toArray()
  for (let i = 0; i < 6; i++) {
    triangle(
      b,
      point(from, i, fromRadius),
      point(to, i + 1, toRadius),
      point(to, i, toRadius),
      part,
      from,
    )
    triangle(
      b,
      point(from, i, fromRadius),
      point(from, i + 1, fromRadius),
      point(to, i + 1, toRadius),
      part,
      from,
    )
  }
}
/** A tapered solid spine: four sides converge on a point, rather than a flat triangle. */
export function spine(b: Builder, base: number[], tip: number[], radius: number, part = PART_BODY) {
  const axis = new THREE.Vector3(...(tip as [number, number, number]))
    .sub(new THREE.Vector3(...(base as [number, number, number])))
    .normalize()
  const u = new THREE.Vector3(1, 0, 0)
  if (Math.abs(axis.x) > 0.9) u.set(0, 1, 0)
  u.cross(axis).normalize().multiplyScalar(radius)
  const v = axis.clone().cross(u).normalize().multiplyScalar(radius)
  const ring = (i: number) =>
    new THREE.Vector3(...(base as [number, number, number]))
      .addScaledVector(u, Math.cos((i * Math.PI) / 2))
      .addScaledVector(v, Math.sin((i * Math.PI) / 2))
      .toArray()
  for (let i = 0; i < 4; i++) triangle(b, ring(i), ring(i + 1), tip, part, base)
}

/** Slightly curved, closed fin surface with a thicker central ridge. */
export function solidFin(
  b: Builder,
  a: number[],
  tip: number[],
  end: number[],
  part: number,
  root: number[],
) {
  const middle = a.map((value, i) => (value + tip[i]! + end[i]!) / 3)
  const normal = new THREE.Vector3(...(tip as [number, number, number]))
    .sub(new THREE.Vector3(...(a as [number, number, number])))
    .cross(
      new THREE.Vector3(...(end as [number, number, number])).sub(
        new THREE.Vector3(...(a as [number, number, number])),
      ),
    )
    .normalize()
    .multiplyScalar(0.012)
  const front = new THREE.Vector3(...(middle as [number, number, number])).add(normal).toArray()
  const back = new THREE.Vector3(...(middle as [number, number, number])).sub(normal).toArray()
  for (const [x, y] of [
    [a, tip],
    [tip, end],
    [end, a],
  ] as const) {
    triangle(b, x, y, front, part, root)
    triangle(b, y, x, back, part, root)
  }
}
