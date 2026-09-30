import * as THREE from 'three'

import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { MILFORD_FIORD, isSouthIslandLand } from './newZealandTerrain'
import { smoothstep } from '../shared/proceduralMath'

/**
 * Milford's walls, derived from the water cells instead of hand-stood cones.
 *
 * The slot's west side opens to the sea; every other water edge that meets land
 * gets a sheer wall. A wall is one strip per two-unit edge segment, and a strip is
 * a cross-section swept along it: a near-vertical face broken by two ledges, a
 * lip, a flat mossy crown, then a long shoulder falling back to the plain. Heights
 * come from `fiordWallHeight(x, z)`, a function of position only, so neighbouring
 * strips agree at their shared end and the skyline is continuous.
 *
 * The walls rise inland — the valley deepens into the range — and the highest
 * stretch, the head, carries a cap of snow.
 */

export interface WallSegment {
  /** Midpoint of the water edge in world space. */
  x: number
  z: number
  /** Unit vector pointing away from the water, into the land. */
  outX: number
  outZ: number
}

const SEGMENT = CELL_SIZE

function cellWaterAt(x: number, y: number): boolean {
  return (
    x >= MILFORD_FIORD.minX &&
    x <= MILFORD_FIORD.maxX &&
    y >= MILFORD_FIORD.minY &&
    y <= MILFORD_FIORD.maxY &&
    isSouthIslandLand(x, y)
  )
}

export function fiordWallSegments(): WallSegment[] {
  const segments: WallSegment[] = []
  for (let y = MILFORD_FIORD.minY - 1; y <= MILFORD_FIORD.maxY + 1; y += 1) {
    for (let x = MILFORD_FIORD.minX - 1; x <= MILFORD_FIORD.maxX + 1; x += 1) {
      if (!cellWaterAt(x, y)) continue
      const worldX = ORIGIN_WORLD_X + (x + 0.5) * CELL_SIZE
      const worldZ = ORIGIN_WORLD_Z + (y + 0.5) * CELL_SIZE
      for (const [dx, dy] of [
        [1, 0],
        [0, -1],
        [0, 1],
      ] as const) {
        const nx = x + dx
        const ny = y + dy
        // Sea beyond the edge is the fiord's mouth; only land makes a wall.
        if (cellWaterAt(nx, ny) || !isSouthIslandLand(nx, ny)) continue
        segments.push({
          x: worldX + (dx * CELL_SIZE) / 2,
          z: worldZ + (dy * CELL_SIZE) / 2,
          outX: dx,
          outZ: dy,
        })
      }
    }
  }
  return segments
}

/** Crown height of the wall above `groundSurfaceY` at a world point. */
export function fiordWallHeight(x: number, z: number): number {
  const west = ORIGIN_WORLD_X + MILFORD_FIORD.minX * CELL_SIZE
  const east = ORIGIN_WORLD_X + (MILFORD_FIORD.maxX + 1) * CELL_SIZE
  const inland = smoothstep(x, west, east + 4)
  return (
    6.5 + 9 * inland + 2.4 * Math.abs(Math.sin(0.42 * (x + z))) + 1.6 * Math.sin(z * 0.83 + 1.1)
  )
}

const PALETTE = {
  wetRock: new THREE.Color(0x3f4a4f),
  rock: new THREE.Color(0x7b756b),
  paleRock: new THREE.Color(0x9a9384),
  moss: new THREE.Color(0x4d7a49),
  bush: new THREE.Color(0x3a6a44),
  snow: new THREE.Color(0xf3f8fb),
}

/** Cross-section: `[distance out from the water, height as a fraction of the crown]`. */
const PROFILE: ReadonlyArray<
  readonly [number, number, 'wet' | 'face' | 'ledge' | 'crown' | 'shoulder']
> = [
  [-0.4, -0.06, 'wet'],
  [0.15, 0.34, 'face'],
  [0.85, 0.37, 'ledge'],
  [1.1, 0.7, 'face'],
  [1.9, 0.73, 'ledge'],
  [2.2, 1, 'face'],
  [4.4, 0.97, 'crown'],
  [8.5, 0.42, 'shoulder'],
  [13, 0, 'shoulder'],
]

export function createFiordWalls(groundY: number): THREE.Mesh {
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  const pointAt = (segment: WallSegment, along: number, out: number, fraction: number) => {
    const alongX = -segment.outZ
    const alongZ = segment.outX
    const x = segment.x + alongX * along + segment.outX * out
    const z = segment.z + alongZ * along + segment.outZ * out
    return new THREE.Vector3(x, groundY + fiordWallHeight(x, z) * fraction, z)
  }

  for (const segment of fiordWallSegments()) {
    // The along-axis ends: heights sampled at the crown line so neighbours match.
    for (const [a, b] of [
      [-SEGMENT / 2, 0],
      [0, SEGMENT / 2],
    ] as const) {
      for (let row = 0; row < PROFILE.length - 1; row += 1) {
        const [outA, fracA] = PROFILE[row]!
        const [outB, fracB, kind] = PROFILE[row + 1]!
        const p00 = pointAt(segment, a, outA, fracA)
        const p10 = pointAt(segment, b, outA, fracA)
        const p01 = pointAt(segment, a, outB, fracB)
        const p11 = pointAt(segment, b, outB, fracB)
        const crown = fiordWallHeight(segment.x, segment.z)
        const tone = 0.5 + 0.5 * Math.sin(segment.x * 0.7 + segment.z * 0.5 + row)
        if (kind === 'wet') tint.copy(PALETTE.wetRock)
        else if (kind === 'face') tint.copy(PALETTE.rock).lerp(PALETTE.paleRock, tone * 0.5)
        else if (kind === 'ledge') tint.copy(PALETTE.bush).lerp(PALETTE.moss, tone)
        else if (kind === 'crown') {
          tint.copy(PALETTE.moss).lerp(PALETTE.bush, tone * 0.6)
          // Snow settles on the crown of the highest, inland stretch.
          tint.lerp(PALETTE.snow, smoothstep(crown, 13.5, 17))
        } else tint.copy(PALETTE.moss).lerp(PALETTE.rock, smoothstep(outB, 8.5, 13) * 0.5)
        for (const [p, q, r] of [
          [p00, p01, p11],
          [p00, p11, p10],
        ]) {
          for (const v of [p, q, r]) {
            positions.push(v!.x, v!.y, v!.z)
            colors.push(tint.r, tint.g, tint.b)
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
  )
  mesh.name = '米尔福德峡壁'
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}
