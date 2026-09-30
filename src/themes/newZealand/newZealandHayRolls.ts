import * as THREE from 'three'

import { hashUnit } from '../shared/proceduralMath'
import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { classifyCell, isHillCountry, isSouthIslandLand } from './newZealandTerrain'

/**
 * Round bales: the wrapped hay and silage rolls that stand in New Zealand paddocks.
 *
 * A few, scattered, each on its own or in a pair or trio. An earlier pass laid the
 * whole eastern plain out as coloured field patches; from the game camera they
 * shimmered against the plate and made the picture noisy. A bale is a small solid
 * object that sits *on* the ground, so it has nothing to flicker against and reads
 * as farmland without painting the ground.
 *
 * Bales are scenery on open pasture: only on buildable, non-hill land, and clear of
 * the river corridor. Placement is derived from the grid, so a reload keeps them.
 */

export interface HayRoll {
  x: number
  z: number
  /** Rotation about the vertical axis. */
  turn: number
  /** 0 = golden hay, 1 = white silage wrap, 2 = green silage wrap. */
  wrap: number
  scale: number
}

const WRAPS: readonly THREE.Color[] = [
  new THREE.Color(0xd9c06c),
  new THREE.Color(0xe8eee4),
  new THREE.Color(0x4f8048),
]

/** One site per this many cells each way, then thinned; keeps the bales scattered. */
const SITE_STRIDE = 9
const MIN_X = 36
const MIN_Y = 146
const MAX_Y = 292

function cellOf(worldX: number, worldZ: number): { x: number; y: number } {
  return {
    x: Math.floor((worldX - ORIGIN_WORLD_X) / CELL_SIZE),
    y: Math.floor((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE),
  }
}

function openGround(worldX: number, worldZ: number): boolean {
  const { x, y } = cellOf(worldX, worldZ)
  return isSouthIslandLand(x, y) && !isHillCountry(x, y) && classifyCell(x, y) === 'buildable'
}

export function collectHayRolls(exclude: (x: number, z: number) => boolean): HayRoll[] {
  const rolls: HayRoll[] = []
  for (let cellY = MIN_Y; cellY < MAX_Y; cellY += SITE_STRIDE) {
    for (let cellX = MIN_X; cellX < 104; cellX += SITE_STRIDE) {
      // Roughly one site in three keeps a bale; the rest of the plain stays empty.
      if (hashUnit(cellX, cellY, 11) > 0.34) continue
      const siteX = ORIGIN_WORLD_X + (cellX + hashUnit(cellX, cellY, 12) * SITE_STRIDE) * CELL_SIZE
      const siteZ = ORIGIN_WORLD_Z + (cellY + hashUnit(cellX, cellY, 13) * SITE_STRIDE) * CELL_SIZE
      const count = 1 + Math.floor(hashUnit(cellX, cellY, 14) * 3)
      const wrap = Math.floor(hashUnit(cellX, cellY, 15) * WRAPS.length)
      const heading = hashUnit(cellX, cellY, 16) * Math.PI
      for (let index = 0; index < count; index += 1) {
        // A short row along the site's heading, the way bales are dropped by the baler.
        const along = index * 2.7
        const x = siteX + Math.sin(heading) * along
        const z = siteZ + Math.cos(heading) * along
        if (!openGround(x, z) || exclude(x, z)) continue
        rolls.push({
          x,
          z,
          turn: heading + (hashUnit(cellX, cellY, 20 + index) - 0.5) * 0.5,
          wrap,
          scale: 0.92 + hashUnit(cellX, cellY, 30 + index) * 0.2,
        })
      }
    }
  }
  return rolls
}

/** Bale radius and length in world units (a real one is ~1.2 m across; this is a toy scale). */
const RADIUS = 0.95
const LENGTH = 1.35

export function createHayRolls(
  groundY: number,
  exclude: (x: number, z: number) => boolean,
): THREE.InstancedMesh {
  const rolls = collectHayRolls(exclude)
  // Axis along X so `turn` about Y aims the round face.
  const geometry = new THREE.CylinderGeometry(RADIUS, RADIUS, LENGTH, 12)
  geometry.rotateZ(Math.PI / 2)
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }),
    Math.max(1, rolls.length),
  )
  mesh.count = rolls.length
  mesh.name = '牧场草卷'
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  rolls.forEach((roll, index) => {
    rotation.setFromAxisAngle(up, roll.turn)
    position.set(roll.x, groundY + RADIUS * roll.scale, roll.z)
    scale.setScalar(roll.scale)
    mesh.setMatrixAt(index, matrix.compose(position, rotation, scale))
    mesh.setColorAt(index, WRAPS[roll.wrap]!)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}
