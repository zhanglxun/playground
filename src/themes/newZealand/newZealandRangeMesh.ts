import * as THREE from 'three'

import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { AORAKI_SUMMIT, RANGE_RIDGE, rangeGullyDepth, rangeHeightAt } from './newZealandRange'
import { isSouthIslandLand } from './newZealandTerrain'

/**
 * The Southern Alps as one displaced, flat-shaded, vertex-coloured surface.
 *
 * Colour does the work a texture cannot at this scale: grass at the foot goes to
 * tussock, then to bare schist where the slope is steep or the ground is high, with
 * scrub filling the gully floors and snow settling above a ragged snow line —
 * thicker in the troughs, shed from the steep ribs. Each triangle takes one tint,
 * so the colour steps facet by facet exactly as the flat shading does, and the
 * mountain has a lit face and a shaded face from directly above.
 *
 * Like the downs, the skirt is pushed below `groundSurfaceY` where the height
 * dies out, so the surface dives under the opaque island plate with nothing to
 * z-fight and no rim to catch a highlight.
 */

/** One vertex per world unit: the gullies' ribs are ~5 units apart. */
const STEP = 1

const FACET_LIGHT = new THREE.Vector3(-0.45, 0.72, 0.53).normalize()

const PALETTE = {
  grass: new THREE.Color(0x86bd6d),
  tussock: new THREE.Color(0xc4ad72),
  scrub: new THREE.Color(0x4f7a4d),
  rock: new THREE.Color(0x8b8276),
  darkRock: new THREE.Color(0x635c53),
  scree: new THREE.Color(0xaaa192),
  snow: new THREE.Color(0xf5f9fc),
  ice: new THREE.Color(0xb9dcec),
}

function smoothstep(value: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Cheap deterministic smooth noise for the snow line and rock banding. */
function wobble(x: number, z: number, frequency: number): number {
  return (
    Math.sin(x * frequency + Math.cos(z * frequency * 0.7)) *
    Math.cos(z * frequency * 1.3 - x * 0.2)
  )
}

export const SNOW_LINE = 31

/** Tint for one triangle of the range. Pure, so it can be tested without a renderer. */
export function rangeFaceColour(
  height: number,
  slope: number,
  gully: number,
  x: number,
  z: number,
  out: THREE.Color = new THREE.Color(),
): THREE.Color {
  out.copy(PALETTE.grass)
  out.lerp(PALETTE.tussock, smoothstep(height, 3, 13))
  // Scrub fills gully floors low down, where the ground holds water.
  const scrub =
    smoothstep(-gully, 0.4, 2.6) * (1 - smoothstep(height, 12, 24)) * smoothstep(height, 1.5, 5)
  out.lerp(PALETTE.scrub, scrub * 0.85)
  // Bare rock: high ground, or slope steep enough to shed soil.
  const rockBand = 0.5 + 0.5 * wobble(x, z, 0.23)
  const rock = Math.max(
    smoothstep(height, 12 + rockBand * 5, 25 + rockBand * 5),
    smoothstep(slope, 0.26, 0.5) * smoothstep(height, 5, 12),
  )
  out.lerp(rock > 0.5 && gully > 0.5 ? PALETTE.darkRock : PALETTE.rock, rock * 0.9)
  // Scree apron where rock meets the foot.
  out.lerp(PALETTE.scree, smoothstep(height, 5, 11) * (1 - smoothstep(height, 11, 18)) * 0.35)
  // Snow: above a ragged line, held by troughs and shed by steep ribs.
  const line = SNOW_LINE + wobble(x, z, 0.31) * 3.2 - Math.max(0, -gully) * 0.9
  const snow = smoothstep(height, line, line + 5) * (1 - 0.72 * smoothstep(slope, 0.44, 0.66))
  const iceTint = smoothstep(-gully, 1.5, 3.4) * smoothstep(height, SNOW_LINE - 2, SNOW_LINE + 4)
  const snowColour = PALETTE.snow.clone().lerp(PALETTE.ice, iceTint * 0.6)
  out.lerp(snowColour, snow)
  return out
}

export interface RangeMesh {
  mesh: THREE.Mesh
  /** Height of the mesh surface above `groundSurfaceY` at a world point. */
  heightAt: (x: number, z: number) => number
}

function onLandNear(x: number, z: number): boolean {
  const cellX = Math.floor((x - ORIGIN_WORLD_X) / CELL_SIZE)
  const cellY = Math.floor((z - ORIGIN_WORLD_Z) / CELL_SIZE)
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (isSouthIslandLand(cellX + dx, cellY + dy)) return true
    }
  }
  return false
}

export function createRangeMesh(groundY: number): RangeMesh {
  const margin = 26
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const node of RANGE_RIDGE) {
    minX = Math.min(minX, node.x - node.width - margin)
    maxX = Math.max(maxX, node.x + node.width + margin)
    minZ = Math.min(minZ, node.z)
    maxZ = Math.max(maxZ, node.z)
  }
  minZ -= margin
  maxZ += margin
  const x0 = Math.floor(minX)
  const z0 = Math.floor(minZ)
  const columns = Math.ceil((maxX - minX) / STEP)
  const rows = Math.ceil((maxZ - minZ) / STEP)

  const surfaceY = (x: number, z: number): number => {
    const height = rangeHeightAt(x, z)
    const skirt = 0.9 * Math.max(0, 1 - height / 0.6)
    return groundY + height - skirt
  }

  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const normal = new THREE.Vector3()

  const pushFace = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
    for (const [x, z] of [
      [ax, az],
      [bx, bz],
      [cx, cz],
    ] as const) {
      positions.push(x, surfaceY(x, z), z)
      uvs.push(x, -z)
    }
    a.set(ax, surfaceY(ax, az), az)
    b.set(bx, surfaceY(bx, bz), bz)
    c.set(cx, surfaceY(cx, cz), cz)
    normal.subVectors(b, a).cross(c.clone().sub(a)).normalize()
    const centreX = (ax + bx + cx) / 3
    const centreZ = (az + bz + cz) / 3
    const height = (rangeHeightAt(ax, az) + rangeHeightAt(bx, bz) + rangeHeightAt(cx, cz)) / 3
    const slope = 1 - Math.abs(normal.y)
    rangeFaceColour(height, slope, rangeGullyDepth(centreX, centreZ), centreX, centreZ, tint)
    const shade = THREE.MathUtils.clamp(1 + (normal.dot(FACET_LIGHT) - 0.72) * 1.5, 0.58, 1.28)
    tint.multiplyScalar(shade)
    for (let corner = 0; corner < 3; corner += 1) colors.push(tint.r, tint.g, tint.b)
  }

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const xa = x0 + column * STEP
      const xb = xa + STEP
      const za = z0 + row * STEP
      const zb = za + STEP
      const heights =
        rangeHeightAt(xa, za) +
        rangeHeightAt(xb, za) +
        rangeHeightAt(xa, zb) +
        rangeHeightAt(xb, zb)
      // Untouched ground: the island plate already covers it.
      if (heights <= 0.02) continue
      if (!onLandNear((xa + xb) / 2, (za + zb) / 2)) continue
      // Alternate the diagonal so the facets do not all lean the same way.
      if ((row + column) % 2 === 0) {
        pushFace(xa, za, xa, zb, xb, zb)
        pushFace(xa, za, xb, zb, xb, za)
      } else {
        pushFace(xa, za, xa, zb, xb, za)
        pushFace(xa, zb, xb, zb, xb, za)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }),
  )
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, heightAt: rangeHeightAt }
}

export { AORAKI_SUMMIT }
