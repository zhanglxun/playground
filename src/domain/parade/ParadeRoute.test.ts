import { expect, it } from 'vitest'
import { extractParadeRoute } from './ParadeRoute'
import type { GridCoordinate } from '../world/MapGrid'
const ring: GridCoordinate[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 0, y: 2 },
  { x: 0, y: 1 },
]
const roads = (cells: GridCoordinate[]) =>
  cells.map((coordinate) => ({ coordinate, visitorCount: 0, style: 'parade-lane' as const }))
it('rejects empty, single, open, branches and solid blocks with problem cells', () => {
  for (const cells of [
    [],
    ring.slice(0, 1),
    ring.slice(0, -1),
    [...ring, { x: 3, y: 1 }],
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ],
  ]) {
    const result = extractParadeRoute(roads(cells), { x: 0, y: 0 })
    expect(result.valid).toBe(false)
    expect(result.cells.length).toBeGreaterThan(0)
  }
})
it('binds only the entrance component, ignores ordinary road connections and preserves reverse order after reload', () => {
  const cells = [
    ...roads(ring),
    ...roads(ring.map((c) => ({ x: c.x + 8, y: c.y }))),
    { coordinate: { x: -1, y: 0 }, visitorCount: 0, style: 'walkway' as const },
  ]
  const forward = extractParadeRoute(cells, { x: 0, y: 0 }),
    reverse = extractParadeRoute(JSON.parse(JSON.stringify(cells)).reverse(), { x: 0, y: 0 }, true)
  expect(forward.valid).toBe(true)
  expect(forward.cells).toHaveLength(8)
  expect(reverse.cells).toEqual([forward.cells[0], ...forward.cells.slice(1).reverse()])
  expect(extractParadeRoute(cells, { x: 4, y: 4 }).valid).toBe(false)
})
