import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { CELL_SIZE, MAP_HEIGHT, MAP_WIDTH, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import {
  AUCKLAND_HARBOUR,
  ROTORUA_POOLS,
  cellCenter,
  classifyCell,
  hillHeightAt,
  isCoastalFringe,
  isHillCountry,
  isNorthIslandLand,
} from './newZealandTerrain'
import { rangeHeightAt } from './newZealandRange'

/**
 * Plants for both islands: five silhouettes with volume, laid out in clusters.
 *
 * The first version was five single-colour primitives scattered by a per-cell
 * hash — a cone, an icosahedron on a stick, a cone of fronds — 1,182 of them at
 * about thirty triangles each, evenly spaced, with the pasture interior bare. That
 * reads as confetti. Here:
 *
 * - **Each species is one merged geometry with vertex colours** (dark underside,
 *   light crown, brown trunk), so it is still one draw call per species and still
 *   swayable, but a tree now has a trunk, layered foliage and a lit top.
 * - **Every instance carries a colour tint**, so no two neighbours are the same
 *   green.
 * - **Placement follows the land**, not a hash: dense native bush on the North
 *   Island's hill country, copses and hedgerow poplars along the edge of the South
 *   Island's pasture, windbreaks and tussock on the shore, scrub at the foot of the
 *   Alps. Cluster noise makes the groves, and gaps between them are on purpose.
 *
 * Plants only ever stand on scenery ground (shore ring, hill country, mountain
 * foot); none on buildable cells, where a tree is an obstacle the player cannot
 * remove.
 */

export type FloraKind = 'poplar' | 'ash' | 'cabbage' | 'fern' | 'flax' | 'tussock' | 'bush'

export interface FloraPlacement {
  kind: FloraKind
  x: number
  z: number
  scale: number
  rotation: number
  /** 0..1 variation, drives the per-instance tint. */
  tint: number
}

function hashUnit(x: number, y: number, salt: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453
  return value - Math.floor(value)
}

/** Smooth value noise, 0..1, used to make groves rather than an even scatter. */
function valueNoise(x: number, y: number, salt: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = hashUnit(ix, iy, salt)
  const b = hashUnit(ix + 1, iy, salt)
  const c = hashUnit(ix, iy + 1, salt)
  const d = hashUnit(ix + 1, iy + 1, salt)
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v
}

function isBuildable(x: number, y: number): boolean {
  return classifyCell(x, y) === 'buildable'
}

interface Options {
  /** True where a plant must not stand (streams, lake shores). */
  exclude: (worldX: number, worldZ: number) => boolean
  /** True where the world point is over land. */
  onLand: (worldX: number, worldZ: number) => boolean
}

export function collectFlora({ exclude, onLand }: Options): FloraPlacement[] {
  const plants: FloraPlacement[] = []
  const push = (
    kind: FloraKind,
    x: number,
    z: number,
    scale: number,
    salt: number,
    cellX: number,
    cellY: number,
  ) => {
    plants.push({
      kind,
      x,
      z,
      scale,
      rotation: hashUnit(cellX, cellY, salt + 1) * Math.PI * 2,
      tint: hashUnit(cellX, cellY, salt + 2),
    })
  }

  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      if (terrain === 'buildable' || terrain === 'water') continue
      const fringe = isCoastalFringe(x, y)
      const hill = isHillCountry(x, y)
      const range = terrain === 'protected'
      if (!fringe && !hill && !range) continue
      // The pools and the harbour quarter are protected cells that are not
      // somewhere a tree can stand.
      if (
        range &&
        x >= ROTORUA_POOLS.minX &&
        x <= ROTORUA_POOLS.maxX &&
        y >= ROTORUA_POOLS.minY &&
        y <= ROTORUA_POOLS.maxY
      ) {
        continue
      }
      if (
        range &&
        x >= AUCKLAND_HARBOUR.minX &&
        x <= AUCKLAND_HARBOUR.maxX &&
        y >= AUCKLAND_HARBOUR.minY &&
        y <= AUCKLAND_HARBOUR.maxY
      ) {
        continue
      }
      const centre = cellCenter(x, y)
      const px = centre.x + (hashUnit(x, y, 11) - 0.5) * 1.6
      const pz = centre.z + (hashUnit(x, y, 13) - 0.5) * 1.6
      if (!onLand(px, pz) || exclude(px, pz)) continue
      // Trees stand on the ground the mountain leaves them: none on bare rock.
      if (rangeHeightAt(px, pz) > 16) continue

      const north = isNorthIslandLand(x, y)
      // Two noise scales: broad groves, and smaller clumps inside them.
      const grove = valueNoise(x * 0.11, y * 0.11, 3)
      const clump = valueNoise(x * 0.37, y * 0.37, 5)
      const roll = hashUnit(x, y, 7)
      const pick = hashUnit(x, y, 19)
      const size = 0.9 + hashUnit(x, y, 17) * 0.7

      if (north && hill) {
        // Native bush: closed canopy over most of the hill country, with a
        // fern understorey, and clearings where the grove noise runs low.
        const density = 0.14 + 0.5 * THREE.MathUtils.smoothstep(grove, 0.25, 0.6)
        if (roll > density) continue
        const kind: FloraKind = pick < 0.66 ? 'bush' : pick < 0.86 ? 'fern' : 'cabbage'
        push(kind, px, pz, kind === 'bush' ? size * (1.1 + clump * 0.5) : size, 30, x, y)
        continue
      }

      if (hill) {
        // South Island downs: grass with hedgerow poplars along the pasture edge
        // (the hill cells that touch buildable ground), copses in the groves, and
        // a lone specimen tree here and there.
        const touchesPasture =
          isBuildable(x + 1, y) ||
          isBuildable(x - 1, y) ||
          isBuildable(x, y + 1) ||
          isBuildable(x, y - 1)
        if (touchesPasture) {
          if (roll < 0.55) push('poplar', px, pz, 0.95 + hashUnit(x, y, 23) * 0.5, 40, x, y)
          continue
        }
        const copse = THREE.MathUtils.smoothstep(grove * 0.6 + clump * 0.4, 0.55, 0.72)
        const density = 0.03 + 0.5 * copse
        if (roll > density) continue
        const kind: FloraKind =
          pick < 0.5 ? 'ash' : pick < 0.68 ? 'poplar' : pick < 0.84 ? 'cabbage' : 'flax'
        push(kind, px, pz, size * (copse > 0.4 ? 1 : 1.15), 50, x, y)
        continue
      }

      if (range) {
        // The mountain's foot: tussock and scrub, thinning upward.
        if (roll > 0.32) continue
        const kind: FloraKind = pick < 0.5 ? 'tussock' : pick < 0.75 ? 'flax' : 'bush'
        push(kind, px, pz, kind === 'bush' ? size * 0.7 : size, 60, x, y)
        continue
      }

      // The shore ring, thinned into stretches: windbreaks and bush in patches,
      // bare shingle between, never a hedge round the whole island.
      const shore = 0.12 + 0.6 * THREE.MathUtils.smoothstep(grove, 0.3, 0.65)
      if (roll > shore) continue
      let kind: FloraKind
      if (north) kind = pick < 0.3 ? 'fern' : pick < 0.5 ? 'flax' : pick < 0.68 ? 'cabbage' : 'bush'
      else
        kind =
          pick < 0.3
            ? 'tussock'
            : pick < 0.52
              ? 'flax'
              : pick < 0.7
                ? 'cabbage'
                : pick < 0.86
                  ? 'poplar'
                  : 'ash'
      push(kind, px, pz, size, 70, x, y)
    }
  }
  return plants
}

// --- geometry -------------------------------------------------------------

const scratchQuaternion = new THREE.Quaternion()
const scratchEuler = new THREE.Euler()
const scratchMatrix = new THREE.Matrix4()

interface Part {
  geometry: THREE.BufferGeometry
  colour: number
  position: [number, number, number]
  scale?: [number, number, number]
  rotation?: [number, number, number]
}

/** One coloured piece: darkest at its base, lit at its top, like foliage under a sky. */
function paint(part: Part): THREE.BufferGeometry {
  const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
  geometry.deleteAttribute('uv')
  scratchQuaternion.setFromEuler(scratchEuler.set(...(part.rotation ?? [0, 0, 0])))
  scratchMatrix.compose(
    new THREE.Vector3(...part.position),
    scratchQuaternion,
    new THREE.Vector3(...(part.scale ?? [1, 1, 1])),
  )
  geometry.applyMatrix4(scratchMatrix)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const positions = geometry.getAttribute('position')
  const colours = new Float32Array(positions.count * 3)
  const base = new THREE.Color(part.colour)
  const shaded = new THREE.Color()
  for (let index = 0; index < positions.count; index += 1) {
    const t = max.y > min.y ? (positions.getY(index) - min.y) / (max.y - min.y) : 1
    shaded.copy(base).multiplyScalar(0.72 + 0.4 * t)
    colours[index * 3] = shaded.r
    colours[index * 3 + 1] = shaded.g
    colours[index * 3 + 2] = shaded.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

function merge(parts: Part[]): THREE.BufferGeometry {
  const painted = parts.map(paint)
  const merged = mergeGeometries(painted, false)!
  for (const geometry of painted) geometry.dispose()
  merged.computeVertexNormals()
  return merged
}

const cone = (radius: number, height: number, sides: number) =>
  new THREE.ConeGeometry(radius, height, sides)
const cylinder = (top: number, bottom: number, height: number, sides: number) =>
  new THREE.CylinderGeometry(top, bottom, height, sides)
const blob = (radius: number) => new THREE.IcosahedronGeometry(radius, 0)

const TRUNK = 0x6b4f3a

/** A ring of blades or fronds tilted outward, the shape flax, tussock and ferns share. */
function fan(
  count: number,
  make: () => THREE.BufferGeometry,
  colours: readonly number[],
  reach: number,
  lift: number,
  tilt: number,
  scale: [number, number, number] = [1, 1, 1],
): Part[] {
  const parts: Part[] = []
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + index * 0.35
    parts.push({
      geometry: make(),
      colour: colours[index % colours.length]!,
      position: [Math.cos(angle) * reach, lift, Math.sin(angle) * reach],
      scale,
      // Lean the blade away from the centre: tilt about the axis perpendicular to its bearing.
      rotation: [Math.sin(angle) * tilt, 0, -Math.cos(angle) * tilt],
    })
  }
  return parts
}

export function buildFloraGeometries(): Record<FloraKind, THREE.BufferGeometry> {
  return {
    // Lombardy poplar: trunk and three stacked crowns, narrow and tall — the
    // silhouette of every New Zealand windbreak.
    poplar: merge([
      { geometry: cylinder(0.13, 0.2, 1.4, 5), colour: TRUNK, position: [0, 0.7, 0] },
      { geometry: cone(1.05, 3.4, 6), colour: 0x4d8a3b, position: [0, 3.0, 0] },
      {
        geometry: cone(0.85, 3.0, 6),
        colour: 0x5b9a45,
        position: [0, 4.6, 0],
        rotation: [0, 0.5, 0],
      },
      { geometry: cone(0.55, 2.2, 6), colour: 0x6aa851, position: [0, 6.1, 0] },
    ]),
    // Ash / oak specimen: a short trunk carrying a broad crown of overlapping lobes.
    ash: merge([
      { geometry: cylinder(0.2, 0.34, 2.5, 5), colour: TRUNK, position: [0, 1.25, 0] },
      { geometry: blob(1.9), colour: 0x4d8d44, position: [0, 3.7, 0], scale: [1, 0.85, 1] },
      { geometry: blob(1.5), colour: 0x5c9c4c, position: [1.1, 3.1, 0.6], scale: [1, 0.85, 1] },
      { geometry: blob(1.4), colour: 0x43813e, position: [-1, 3.4, -0.7], scale: [1, 0.85, 1] },
      { geometry: blob(1.2), colour: 0x69a857, position: [0.2, 4.8, 0.2], scale: [1, 0.85, 1] },
    ]),
    // Cabbage tree: bare forked trunk, a spiky head at the top of each fork.
    cabbage: merge([
      { geometry: cylinder(0.16, 0.3, 3.6, 5), colour: TRUNK, position: [0, 1.8, 0] },
      {
        geometry: cylinder(0.1, 0.16, 1.6, 4),
        colour: TRUNK,
        position: [0.55, 4.0, 0],
        rotation: [0, 0, -0.5],
      },
      ...fan(4, () => cone(0.42, 2.1, 4), [0x5f8f4a, 0x74a458], 0.15, 4.0, 0.55),
      ...fan(4, () => cone(0.36, 1.8, 4), [0x5f8f4a, 0x74a458], 0.15, 4.5, 0.6).map((part) => ({
        ...part,
        position: [part.position[0] + 1, part.position[1] + 0.3, part.position[2]] as [
          number,
          number,
          number,
        ],
      })),
    ]),
    // Tree fern: fibrous trunk under a skirt of pale-backed fronds.
    fern: merge([
      { geometry: cylinder(0.22, 0.32, 3, 6), colour: 0x5a4632, position: [0, 1.5, 0] },
      ...fan(7, () => cone(0.5, 3.0, 4), [0x3f8a4e, 0x6fae7e], 0.6, 3.2, 1.05, [1, 1, 0.5]),
    ]),
    // Flax: a fan of tall blades springing from the ground.
    flax: merge(fan(6, () => cone(0.36, 2.8, 4), [0x56864f, 0x6a9a5c, 0x4a7a48], 0.25, 1.35, 0.42)),
    // Tussock: a shaggy mop of pale, fine leaves.
    tussock: merge(
      fan(6, () => cone(0.22, 1.6, 3), [0xc8b070, 0xb59a5c, 0xd6c284], 0.15, 0.75, 0.5),
    ),
    // Native bush: three lobes of dense canopy; the building block of the forest.
    bush: merge([
      { geometry: blob(2.5), colour: 0x2f6b46, position: [0, 1.9, 0], scale: [1, 0.9, 1] },
      { geometry: blob(2), colour: 0x3b7a4f, position: [1.4, 2.6, 0.9], scale: [1, 0.9, 1] },
      { geometry: blob(1.7), colour: 0x2a5f40, position: [-1.3, 3.2, -1], scale: [1, 0.9, 1] },
    ]),
  }
}

export interface FloraBuild {
  root: THREE.Group
  /** Vertex-coloured, shared by every species; the season controller tints it. */
  material: THREE.MeshStandardMaterial
  counts: Record<FloraKind, number>
}

/** Canopy bush stays still; everything else leans in the wind. */
const STATIC_KINDS: readonly FloraKind[] = ['bush']

export function createFlora(groundY: number, options: Options): FloraBuild {
  const placements = collectFlora(options)
  const geometries = buildFloraGeometries()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
  })
  const root = new THREE.Group()
  root.name = '植被'
  const swaying = new THREE.Group()
  swaying.userData.isSwayGroup = true
  const canopy = new THREE.Group()
  root.add(swaying, canopy)

  const counts = { poplar: 0, ash: 0, cabbage: 0, fern: 0, flax: 0, tussock: 0, bush: 0 } as Record<
    FloraKind,
    number
  >
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const colour = new THREE.Color()
  for (const kind of Object.keys(geometries) as FloraKind[]) {
    const of = placements.filter((placement) => placement.kind === kind)
    counts[kind] = of.length
    if (of.length === 0) continue
    const mesh = new THREE.InstancedMesh(geometries[kind], material, of.length)
    mesh.name = kind
    of.forEach((plant, index) => {
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), plant.rotation)
      const y = groundY + hillHeightAt(plant.x, plant.z) + rangeHeightAt(plant.x, plant.z)
      matrix.compose(
        new THREE.Vector3(plant.x, y, plant.z),
        quaternion,
        new THREE.Vector3(plant.scale, plant.scale * (0.9 + plant.tint * 0.25), plant.scale),
      )
      mesh.setMatrixAt(index, matrix)
      // Near-white tint: enough to make neighbours differ, never enough to change species.
      colour.setRGB(0.86 + plant.tint * 0.26, 0.9 + plant.tint * 0.18, 0.84 + plant.tint * 0.24)
      mesh.setColorAt(index, colour)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    ;(STATIC_KINDS.includes(kind) ? canopy : swaying).add(mesh)
  }
  return { root, material, counts }
}

/** World point to grid cell, for tests and callers that hold world coordinates. */
export function worldToCell(worldX: number, worldZ: number): { x: number; y: number } {
  return {
    x: Math.floor((worldX - ORIGIN_WORLD_X) / CELL_SIZE),
    y: Math.floor((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE),
  }
}
