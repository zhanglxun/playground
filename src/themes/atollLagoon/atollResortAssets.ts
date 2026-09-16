import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

type V3 = readonly [number, number, number]
type Part = { position: V3; scale: V3; color: number; rotation: V3 }
const WOOD = 0xb98348,
  LIGHT = 0xe0bb77,
  DARK = 0x765239,
  TEAL = 0x397e73

/** A batch belongs to one editable landmark, never to the whole map. */
class Details {
  readonly root = new THREE.Group()
  private boxes: Part[] = []
  private lamps: Part[] = []
  box(position: V3, scale: V3, color = WOOD, rotation: V3 = [0, 0, 0]) {
    this.boxes.push({ position, scale, color, rotation })
  }
  lantern(x: number, y: number, z: number) {
    this.box([x, y + 0.8, z], [0.14, 1.6, 0.14], DARK)
    for (const h of [1.6, 2.15]) this.box([x, y + h, z], [0.52, 0.1, 0.52], DARK)
    for (const dx of [-0.22, 0.22])
      for (const dz of [-0.22, 0.22])
        this.box([x + dx, y + 1.87, z + dz], [0.045, 0.55, 0.045], DARK)
    this.lamps.push({
      position: [x, y + 1.87, z],
      scale: [0.32, 0.43, 0.32],
      color: 0xffda93,
      rotation: [0, 0, 0],
    })
  }
  finish() {
    if (this.boxes.length) this.root.add(batch(new THREE.BoxGeometry(), this.boxes))
    if (this.lamps.length) this.root.add(batch(new THREE.BoxGeometry(), this.lamps, true))
    return this.root
  }
}

function batch(
  geometry: THREE.BufferGeometry,
  parts: readonly Part[],
  glow = false,
  shared?: THREE.Material,
) {
  const material =
    shared ??
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      flatShading: true,
      side: THREE.DoubleSide,
      ...(glow ? { emissive: 0xffbc58, emissiveIntensity: 0.8 } : {}),
    })
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  parts.forEach((part, i) => {
    dummy.position.set(...part.position)
    dummy.scale.set(...part.scale)
    dummy.rotation.set(...part.rotation)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setHex(part.color))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = !glow
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  return mesh
}

/** Additional joinery only: existing hotel masses, entrances and footprints stay intact. */
export function createAtollResortDetails(
  kind: 'hotel' | 'jetty' | 'boardwalk' | 'lighthouse',
): THREE.Group {
  const d = new Details()
  d.root.name = `Resort ${kind} joinery`
  if (kind === 'hotel') {
    for (let i = 0; i < 54; i++)
      d.box([-13.25 + i * 0.5, 0.46, 0], [0.46, 0.07, 17], i % 4 ? WOOD : LIGHT)
    for (const [cx, cz, width, depth, floors] of [
      [-7.5, -2, 13, 7, 3],
      [3.5, -1, 7.5, 7.5, 4],
      [11, 3.2, 7.5, 6, 1],
    ]) {
      const columns = Math.max(2, Math.round(width! / 2.6))
      for (let f = 1; f <= floors!; f++)
        for (let i = 0; i < columns; i++) {
          const x = cx! - width! / 2 + (width! / columns) * (i + 0.5)
          const y = 0.45 + f * 2.4 - 1.15
          for (const sign of [-1, 1]) {
            const z = cz! + sign * (depth! / 2 + 0.15)
            // Complete upper-storey windows too (old mass builder omitted them).
            if (f === floors) d.box([x, y, z], [1.1, 1.25, 0.1], 0x345960)
            for (const dx of [-0.73, 0.73]) {
              d.box([x + dx, y, z], [0.26, 1.43, 0.18], TEAL)
              for (let slat = 0; slat < 4; slat++)
                d.box(
                  [x + dx, y - 0.43 + slat * 0.29, z + sign * 0.105],
                  [0.28, 0.07, 0.06],
                  0x71a08b,
                )
            }
            d.box([x, y, z + sign * 0.08], [0.06, 1.27, 0.08], LIGHT)
            d.box([x, y - 0.72, z], [1.86, 0.13, 0.36], LIGHT)
          }
        }
      for (let f = 1; f < floors!; f++) {
        const y = 0.45 + f * 2.4 + 0.72,
          z = cz! + depth! / 2 + 0.48
        d.box([cx!, y, z], [width! + 0.3, 0.12, 0.12], DARK)
        for (let i = 0; i <= columns * 3; i++)
          d.box(
            [cx! - width! / 2 + (width! * i) / (columns * 3), y - 0.3, z],
            [0.075, 0.6, 0.075],
            LIGHT,
          )
      }
    }
    for (let i = 0; i < 13; i++) d.box([0.4 + i * 0.52, 3.39, 4.2], [0.14, 0.14, 3.65], LIGHT)
    for (const x of [1.1, 5.9]) d.box([x, 2.65, 5.16], [0.13, 1.1, 0.13], LIGHT, [0.65, 0, 0])
    for (const x of [-12.3, 12.3]) d.lantern(x, 0.52, 7.5)
    for (const x of [-9.6, -7.6, -2.6]) {
      d.box([x, 0.81, 7.32], [1.5, 0.14, 0.42], 0x68a99b)
      d.box([x, 0.74, 7.7], [0.36, 0.08, 0.65], 0xeaa37d)
    }
  } else if (kind === 'jetty') {
    for (let i = 0; i < 35; i++)
      d.box([-6.8 + i * 0.4, 0.64, 0], [0.36, 0.08, 4.95], i % 4 ? WOOD : LIGHT)
    for (const x of [-6.5, 6.5]) for (const z of [-2.25, 2.25]) d.lantern(x, 0.7, z)
    // Roof slats keep the existing entrance arch recognisable.
    for (let i = 0; i < 23; i++) d.box([-6 + i * 0.55, 6.52, 0], [0.42, 0.1, 1.3], LIGHT)
  } else if (kind === 'boardwalk') {
    for (let segment = 0; segment < 5; segment++) {
      const x = -segment * 4,
        z = segment * 0.7
      for (let i = 0; i < 10; i++)
        d.box([x - 1.85 + i * 0.41, 0.85, z], [0.37, 0.07, 2.96], i % 3 ? WOOD : LIGHT)
      for (const side of [-1, 1]) {
        d.box([x, 1.32, z + side * 1.35], [0.13, 1, 0.13], DARK)
        if (segment < 4)
          d.box([x - 2, 1.65, z + side * 1.35 + 0.35], [4.06, 0.1, 0.1], LIGHT, [0, 0.173, 0])
      }
    }
    for (let i = 0; i < 12; i++)
      d.box([-22.28 + i * 0.415, 0.9, 4.5], [0.38, 0.07, 4.95], i % 3 ? WOOD : LIGHT)
    for (const x of [-22, -18]) d.lantern(x, 0.95, 6.4)
  } else {
    d.box([0, 2.35, 2.03], [1.12, 2.1, 0.2], TEAL)
    for (const x of [-0.65, 0.65]) d.box([x, 2.35, 2.12], [0.13, 2.3, 0.15], LIGHT)
    for (let i = 0; i < 3; i++)
      d.box([0, 0.27 + i * 0.24, 3.1 - i * 0.4], [2, 0.25, 0.65], 0xc6b79c)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      d.box([Math.cos(a) * 1.62, 18.6, Math.sin(a) * 1.62], [0.09, 2.35, 0.09], DARK)
    }
    d.lantern(-2.8, 1.65, 2.8)
  }
  return d.finish()
}

export interface AtollGardenPlacement {
  x: number
  y: number
  z: number
  scale?: number
  flowers?: boolean
  rocks?: boolean
}

/** Coordinates and ground height supplied by owner: never assumes island centres. */
export function createAtollGarden(
  placements: readonly AtollGardenPlacement[],
  material?: THREE.Material,
): THREE.Group {
  const root = new THREE.Group()
  root.name = 'Layered resort garden'
  const leaves: Part[] = [],
    petals: Part[] = [],
    rocks: Part[] = []
  const greens = [0x538948, 0x7ea747, 0xa6be58, 0x397c51]
  placements.forEach((p, index) => {
    const s = p.scale ?? 1
    for (let tier = 0; tier < 3; tier++)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + tier * 0.57 + index
        const length = s * (1.2 - tier * 0.2)
        leaves.push({
          position: [p.x, p.y + 0.12 + tier * s * 0.4, p.z],
          scale: [length, length * 1.8, length * 1.45],
          rotation: [0, a, 0.1 + tier * 0.25],
          color: greens[(i + tier + index) % greens.length]!,
        })
      }
    if (p.flowers !== false)
      for (let f = 0; f < 2; f++) {
        const a = index * 2.3 + f * 2,
          x = p.x + Math.cos(a) * s * 0.4,
          z = p.z + Math.sin(a) * s * 0.4,
          y = p.y + s * (1.15 + f * 0.32)
        for (let k = 0; k < 5; k++) {
          const angle = (k / 5) * Math.PI * 2
          petals.push({
            position: [x, y, z],
            scale: [s * 0.36, s * 0.24, s * 0.55],
            rotation: [0, angle, 0.16],
            color: f ? 0xd85a83 : 0xed8b9d,
          })
        }
        petals.push({
          position: [x, y + 0.05, z],
          scale: [s * 0.13, s * 0.18, s * 0.18],
          rotation: [0, 0, 0],
          color: 0xf5c563,
        })
      }
    if (p.rocks)
      rocks.push({
        position: [p.x + 0.85 * s, p.y + 0.25 * s, p.z - 0.4 * s],
        scale: [s * 0.75, s * 0.55, s * 0.6],
        rotation: [0.1, index * 1.7, 0.1],
        color: 0xa4a28a,
      })
  })
  if (leaves.length) root.add(batch(createGardenLeaf(false), leaves, false, material))
  if (petals.length) root.add(batch(createGardenLeaf(true), petals, false, material))
  if (rocks.length) root.add(batch(createAtollRockGeometry(), rocks, false, material))
  return root
}

/** Short garden leaves need fewer sections than long palms, retaining their folded volume. */
function createGardenLeaf(petal: boolean) {
  const sections = petal
    ? [
        [0, 0, 0.04],
        [0.5, 0.22, 0.36],
        [1, 0.16, 0],
      ]
    : [
        [0, 0, 0.025],
        [0.32, 0.19, 0.27],
        [0.7, 0.21, 0.19],
        [1, -0.1, 0],
      ]
  const positions: number[] = [],
    indices: number[] = []
  sections.forEach(([x, y, width]) =>
    positions.push(x!, y!, 0, x!, y! - 0.045, -width!, x!, y! - 0.045, width!),
  )
  for (let i = 0; i < sections.length - 2; i++) {
    const a = i * 3,
      b = a + 3
    indices.push(a, b + 1, a + 1, a, b, b + 1, a, a + 2, b + 2, a, b + 2, b)
  }
  const a = (sections.length - 2) * 3,
    tip = a + 3
  indices.push(a, tip, a + 1, a, a + 2, tip)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createAtollRockGeometry(): THREE.BufferGeometry {
  return new ConvexGeometry(
    [
      [-0.8, -0.5, -0.6],
      [0.6, -0.5, -0.8],
      [0.9, -0.4, 0.3],
      [0.4, -0.5, 0.8],
      [-0.7, -0.5, 0.7],
      [-1, -0.1, 0],
      [-0.6, 0.5, -0.5],
      [0.3, 0.85, -0.5],
      [0.7, 0.5, 0.2],
      [0.2, 0.6, 0.6],
      [-0.6, 0.3, 0.5],
    ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
  )
}
