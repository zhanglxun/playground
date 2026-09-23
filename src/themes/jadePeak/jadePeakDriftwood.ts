import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { placeLandmark } from '../shared/landmarkPlacement'
import type { WorldDefinition } from '../types'

type Timber = { from: Vec3; to: Vec3; radius: number }

// A substantial trunk lying across the wrack line. The three silhouettes share
// the same low-poly wood parts; their forks and snapped ends differ deliberately.
const SHAPES: readonly (readonly Timber[])[] = [
  [
    { from: [-4.5, 0.56, -0.3], to: [-1.8, 0.46, 0.1], radius: 0.82 },
    { from: [-1.9, 0.46, 0.1], to: [1.5, 0.34, 0.35], radius: 0.61 },
    { from: [1.4, 0.34, 0.35], to: [4.4, 0.19, 0.5], radius: 0.4 },
    { from: [-1.1, 0.56, 0.1], to: [0.7, 1.22, -2.2], radius: 0.32 },
    { from: [0.55, 1.22, -2.18], to: [1.65, 1.32, -3.0], radius: 0.18 },
    { from: [1.35, 0.34, 0.3], to: [2.8, 0.9, 1.75], radius: 0.24 },
  ],
  [
    { from: [-3.5, 0.72, -0.8], to: [-1.0, 0.48, -0.18], radius: 0.94 },
    { from: [-1.15, 0.48, -0.2], to: [1.65, 0.29, 0.6], radius: 0.68 },
    { from: [1.5, 0.29, 0.55], to: [3.9, 0.2, 1.05], radius: 0.38 },
    { from: [-1.6, 0.57, -0.3], to: [-0.1, 1.15, -2.5], radius: 0.35 },
    { from: [-1.1, 0.48, -0.2], to: [0.3, 0.9, 1.85], radius: 0.31 },
    { from: [0.25, 0.9, 1.8], to: [0.8, 1.13, 2.45], radius: 0.16 },
  ],
  [
    { from: [-4.0, 0.42, 0.5], to: [-1.1, 0.38, -0.15], radius: 0.71 },
    { from: [-1.25, 0.38, -0.12], to: [1.55, 0.27, -0.5], radius: 0.56 },
    { from: [1.4, 0.27, -0.48], to: [3.5, 0.17, -0.2], radius: 0.33 },
    { from: [-2.1, 0.44, 0.08], to: [-2.5, 1.43, 2.15], radius: 0.31 },
    { from: [0.4, 0.36, -0.4], to: [1.7, 1.0, -2.0], radius: 0.28 },
    { from: [1.55, 1.0, -1.85], to: [2.0, 1.22, -2.65], radius: 0.14 },
  ],
]

function driftwoodGeometry(shape: readonly Timber[], variant: number): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const pale = new THREE.Color([0xd1c5ac, 0xbdb7a9, 0xd8cbb2][variant]!)
  const shade = new THREE.Color(0x8d877b)
  const salt = new THREE.Color(0xe9dec7)

  const addTube = (points: Vec3[], radii: number[], seed: number) => {
    const sides = 9
    const first = positions.length / 3
    points.forEach((point, ring) => {
      const before = new THREE.Vector3(...points[Math.max(0, ring - 1)]!)
      const after = new THREE.Vector3(...points[Math.min(points.length - 1, ring + 1)]!)
      const tangent = after.sub(before).normalize()
      const side = new THREE.Vector3(0, 1, 0).cross(tangent).normalize()
      const up = tangent.clone().cross(side).normalize()
      for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2
        const irregularity = 1 + 0.11 * Math.sin(i * 4.7 + ring * 3.2 + seed)
        const radial = side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(up, Math.sin(angle))
        const vertex = new THREE.Vector3(...point).addScaledVector(
          radial,
          radii[ring]! * irregularity,
        )
        positions.push(vertex.x, vertex.y, vertex.z)
        const streak = Math.max(0.04, 0.28 + 0.2 * Math.sin(i * 2.1 + ring * 0.62 + seed))
        const color = pale.clone().lerp(shade, streak)
        if (i % 3 === 0) color.lerp(salt, 0.17)
        colors.push(color.r, color.g, color.b)
      }
      if (ring)
        for (let i = 0; i < sides; i++) {
          const a = first + (ring - 1) * sides + i
          const b = first + (ring - 1) * sides + ((i + 1) % sides)
          const c = first + ring * sides + i
          const d = first + ring * sides + ((i + 1) % sides)
          indices.push(a, b, c, b, d, c)
        }
    })
    for (const ring of [0, points.length - 1]) {
      const center = new THREE.Vector3(...points[ring]!)
      const centerIndex = positions.length / 3
      positions.push(center.x, center.y, center.z)
      colors.push(salt.r, salt.g, salt.b)
      for (let i = 0; i < sides; i++) {
        const a = first + ring * sides + i
        const b = first + ring * sides + ((i + 1) % sides)
        if (ring === 0) indices.push(centerIndex, b, a)
        else indices.push(centerIndex, a, b)
      }
    }
  }

  addTube(
    [shape[0]!.from, ...shape.slice(0, 3).map((part) => part.to)],
    [shape[0]!.radius, shape[1]!.radius, shape[2]!.radius, 0.11],
    variant,
  )
  shape.slice(3).forEach((branch, index) => {
    const from = new THREE.Vector3(...branch.from)
    const to = new THREE.Vector3(...branch.to)
    const bend = from.clone().lerp(to, 0.52)
    bend.y += 0.12
    addTube(
      [branch.from, bend.toArray() as [number, number, number], branch.to],
      [branch.radius, branch.radius * 0.66, 0.055],
      variant * 4 + index + 2,
    )
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function buildJadeDriftwood(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
): void {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1,
      flatShading: true,
    }),
  )

  SHAPES.forEach((shape, index) => {
    const asset = new THREE.Group()
    asset.name = `沙滩漂流木 ${index + 1}`
    placeLandmark(asset, definition, `jade-driftwood-${index + 1}`)
    root.add(asset)

    const geometry = ctx.geometry(driftwoodGeometry(shape, index))
    ctx.onGround(0, 0, () => {
      ctx.add(asset, geometry, 0xffffff, [0, 0, 0], [1, 1, 1], [0, 0, 0], material)
    })
  })
}
