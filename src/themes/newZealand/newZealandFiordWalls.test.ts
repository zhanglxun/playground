import { describe, expect, it } from 'vitest'

import { createFiordWalls, fiordWallHeight, fiordWallSegments } from './newZealandFiordWalls'
import {
  CELL_SIZE,
  MILFORD_FIORD,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  isSouthIslandLand,
} from './newZealandTerrain'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

describe('米尔福德峡壁（0.7.0 R2）', () => {
  const segments = fiordWallSegments()

  it('墙只沿水格与陆地相接的边生成，西侧向海开口不设墙', () => {
    expect(segments.length).toBeGreaterThan(15)
    for (const segment of segments) {
      // 墙的朝向只会是东、北、南——绝不朝西。
      expect(segment.outX === 1 || segment.outX === 0).toBe(true)
      expect(Math.abs(segment.outX) + Math.abs(segment.outZ)).toBe(1)
      // 边外侧一格必须是陆地。
      const cellX = Math.floor(
        (segment.x + segment.outX * CELL_SIZE * 0.75 - ORIGIN_WORLD_X) / CELL_SIZE,
      )
      const cellY = Math.floor(
        (segment.z + segment.outZ * CELL_SIZE * 0.75 - ORIGIN_WORLD_Z) / CELL_SIZE,
      )
      expect(isSouthIslandLand(cellX, cellY)).toBe(true)
    }
    expect(segments.some((s) => s.outX === 1)).toBe(true)
    expect(segments.some((s) => s.outZ === -1)).toBe(true)
    expect(segments.some((s) => s.outZ === 1)).toBe(true)
  })

  it('墙顶向内陆升高，峡湾越往里越深', () => {
    const west = ORIGIN_WORLD_X + MILFORD_FIORD.minX * CELL_SIZE
    const east = ORIGIN_WORLD_X + (MILFORD_FIORD.maxX + 1) * CELL_SIZE
    const z = ORIGIN_WORLD_Z + 250 * CELL_SIZE
    expect(fiordWallHeight(east, z)).toBeGreaterThan(fiordWallHeight(west, z) + 5)
    expect(fiordWallHeight(east, z)).toBeGreaterThan(12)
  })

  it('网格有体量、有顶点色，并且不再是几根锥', () => {
    const mesh = createFiordWalls(NEW_ZEALAND_THEME.world.environment.groundSurfaceY)
    const triangles = mesh.geometry.getAttribute('position').count / 3
    expect(triangles).toBeGreaterThan(400)
    expect(triangles).toBeLessThan(6_000)
    expect(mesh.geometry.getAttribute('color')).toBeDefined()
    mesh.geometry.computeBoundingBox()
    expect(mesh.geometry.boundingBox!.max.y).toBeGreaterThan(12)
    mesh.geometry.dispose()
  })
})
