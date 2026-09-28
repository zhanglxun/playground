import * as THREE from 'three'
import { expect, it } from 'vitest'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { RoadPathfinder } from '../../systems/pathfinding/RoadPathfinder'
import { ParkEntranceRenderer } from '../../rendering/visitors/ParkEntranceRenderer'
import { jadeLandingPoint } from './jadePeakFootprints'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import { cellCentre, jadeNaturalHeight, jadePeakHeight, jadeTerrainAt } from './jadePeakTerrain'

const grid = new MapGrid(JADE_PEAK_THEME.world.mapGrid)
const entrance = JADE_PEAK_THEME.world.entrance

function localPath(goal: GridCoordinate): GridCoordinate[] {
  const queue = [[entrance]]
  const seen = new Set<string>()
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i]!
    const cell = path.at(-1)!
    if (cell.x === goal.x && cell.y === goal.y) return path
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = { x: cell.x + dx!, y: cell.y + dy! }
      const key = `${next.x}:${next.y}`
      // 只检查小舍周边；不允许用绕整座岛一圈来冒充门口连通。
      if (next.x < 104 || next.x > 132 || next.y < 60 || next.y > 86) continue
      if (seen.has(key) || !grid.isBuildable(next)) continue
      seen.add(key)
      queue.push([...path, next])
    }
  }
  throw new Error('小舍周边没有连续的可铺路通道')
}

it('preserves the saved entrance and permits two branches with visitor routes to both coastal sides', () => {
  expect(entrance).toEqual({ x: 122, y: 75 })
  const roads = new RoadNetwork(grid, new MapOccupancy(grid))
  const branches = [
    { x: 121, y: 75 },
    { x: 122, y: 76 },
  ]
  expect(roads.addPath([entrance, ...branches]).success).toBe(true)
  const finder = new RoadPathfinder(roads)
  for (const goal of [
    { x: 110, y: 65 },
    { x: 124, y: 84 },
  ]) {
    const path = localPath(goal)
    expect(path.length).toBeLessThan(40)
    expect(roads.addPath(path).success).toBe(true)
    expect(finder.findPath(entrance, goal).success).toBe(true)
    expect(finder.findPath(goal, entrance).success).toBe(true)
    for (const cell of path) {
      const [x, z] = cellCentre(cell.x, cell.y)
      for (const dx of [-1, 1])
        for (const dz of [-1, 1])
          expect(Math.abs(jadePeakHeight(x + dx, z + dz) - 3)).toBeLessThanOrEqual(0.01)
    }
  }
})

it('retains previously flat building land when opening the local passage', () => {
  for (let y = 60; y <= 86; y++)
    for (let x = 104; x <= 132; x++) {
      const [wx, wz] = cellCentre(x, y)
      if (jadeTerrainAt(wx, wz, jadeNaturalHeight) === 'buildable')
        expect(jadeTerrainAt(wx, wz)).toBe('buildable')
    }
})

it('faces the gate toward the waterhouse boardwalk', () => {
  const renderer = new ParkEntranceRenderer(new THREE.Scene(), grid, entrance, 3, 'jade-peak')
  try {
    const landing = jadeLandingPoint()
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(renderer.root.quaternion)
    const direction = new THREE.Vector3(
      landing.x - renderer.root.position.x,
      0,
      landing.y - renderer.root.position.z,
    ).normalize()
    expect(facing.dot(direction)).toBeCloseTo(1, 8)
  } finally {
    renderer.dispose()
  }
})
