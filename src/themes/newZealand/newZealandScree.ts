import * as THREE from 'three'

import { RANGE_PROTECTED_HEIGHT, RANGE_RIDGE, rangeHeightAt } from './newZealandRange'
import { seedUnit as hash } from '../shared/proceduralMath'

/**
 * Talus at the foot of the Southern Alps: boulders that have shed off the ledges
 * above and piled where the slope flattens out.
 *
 * Without them the mountain meets the plain along a clean line; with them the
 * foot is a broken apron, denser right under the steep face and thinning toward
 * the pasture. Placement reads `rangeHeightAt`, so a boulder is only ever set
 * on ground the range mesh actually covers — never on a building cell.
 */

export interface Boulder {
  x: number
  z: number
  /** Height of the range surface above `groundSurfaceY` at this point. */
  surface: number
  scale: number
  spin: number
  /** 0 = pale scree, 1 = dark schist. */
  tone: number
}

const TARGET = 320
const FOOT_LOW = RANGE_PROTECTED_HEIGHT + 0.5
const FOOT_HIGH = 13

export function collectBoulders(): Boulder[] {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const node of RANGE_RIDGE) {
    minX = Math.min(minX, node.x - node.width)
    maxX = Math.max(maxX, node.x + node.width)
    minZ = Math.min(minZ, node.z)
    maxZ = Math.max(maxZ, node.z)
  }
  const boulders: Boulder[] = []
  for (let attempt = 0; attempt < TARGET * 60 && boulders.length < TARGET; attempt += 1) {
    const seed = attempt * 3.91 + 7
    const x = minX + hash(seed) * (maxX - minX)
    const z = minZ + hash(seed + 1.3) * (maxZ - minZ)
    const surface = rangeHeightAt(x, z)
    if (surface < FOOT_LOW || surface > FOOT_HIGH) continue
    // Steepness: boulders collect where the ground is rising, not on the shelves.
    const slope = Math.hypot(
      rangeHeightAt(x + 1.2, z) - rangeHeightAt(x - 1.2, z),
      rangeHeightAt(x, z + 1.2) - rangeHeightAt(x, z - 1.2),
    )
    if (slope < 0.5) continue
    // Thin out toward the top of the apron so it fades rather than stops.
    if (hash(seed + 2.9) > 1 - ((surface - FOOT_LOW) / (FOOT_HIGH - FOOT_LOW)) * 0.85) continue
    boulders.push({
      x,
      z,
      surface,
      scale: 0.55 + Math.pow(hash(seed + 4.7), 2) * 1.5,
      spin: hash(seed + 5.3) * Math.PI * 2,
      tone: hash(seed + 6.1),
    })
  }
  return boulders
}

/** A rock has to look like broken stone, not a ball: jitter an icosahedron's corners. */
function boulderGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 0)
  const position = geometry.getAttribute('position')
  const seen = new Map<string, THREE.Vector3>()
  for (let index = 0; index < position.count; index += 1) {
    const key = `${position.getX(index).toFixed(3)},${position.getY(index).toFixed(3)},${position.getZ(index).toFixed(3)}`
    let moved = seen.get(key)
    if (!moved) {
      const k = seen.size
      moved = new THREE.Vector3(
        position.getX(index) * (0.8 + hash(k + 1) * 0.4),
        position.getY(index) * (0.7 + hash(k + 2) * 0.35),
        position.getZ(index) * (0.8 + hash(k + 3) * 0.4),
      )
      seen.set(key, moved)
    }
    position.setXYZ(index, moved.x, moved.y, moved.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

export function createScree(groundY: number): THREE.InstancedMesh {
  const boulders = collectBoulders()
  const mesh = new THREE.InstancedMesh(
    boulderGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.96, flatShading: true }),
    Math.max(1, boulders.length),
  )
  mesh.count = boulders.length
  mesh.name = '坡脚碎石堆'
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const pale = new THREE.Color(0xb3a993)
  const dark = new THREE.Color(0x6a635a)
  const tint = new THREE.Color()
  boulders.forEach((boulder, index) => {
    rotation.setFromEuler(euler.set(boulder.spin * 0.15, boulder.spin, boulder.spin * 0.1))
    // Sunk a third into the slope so it sits in the scree rather than on top of it.
    position.set(boulder.x, groundY + boulder.surface + boulder.scale * 0.22, boulder.z)
    scale.set(boulder.scale, boulder.scale * 0.7, boulder.scale * 0.9)
    mesh.setMatrixAt(index, matrix.compose(position, rotation, scale))
    tint.copy(pale).lerp(dark, boulder.tone * 0.85)
    mesh.setColorAt(index, tint)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}
