import * as THREE from 'three'
import { themeRegistry } from '../../src/themes'
import { MapGrid } from '../../src/domain/world/MapGrid'
import { createFacilityInstance } from '../../src/domain/facilities/Facility'
import { ParkCameraController } from '../../src/camera/ParkCameraController'
import type { GameSave } from '../../src/save'

/** Fixture data only; the browser test drives the real Game UI and rendering loop. */
export async function prepareParadePark() {
  const theme = themeRegistry.get('sydney'),
    grid = new MapGrid(theme.world.mapGrid)
  const ring = [
    ...Array.from({ length: 11 }, (_, i) => ({ x: 19 + i, y: 19 })),
    ...Array.from({ length: 8 }, (_, i) => ({ x: 29, y: 20 + i })),
    ...Array.from({ length: 10 }, (_, i) => ({ x: 28 - i, y: 27 })),
    ...Array.from({ length: 7 }, (_, i) => ({ x: 19, y: 26 - i })),
  ]
  const instances = [
    ['parade-base', 23, 17],
    ['popcorn-cart', 21, 22],
    ['balloon-cart', 25, 22],
    ['celebration-plaza', 24, 24],
  ].map(([key, x, y]) =>
    createFacilityInstance(`review-${key}`, theme.facilities.definitions[`carnival-${key}`]!, {
      x: x as number,
      y: y as number,
    }),
  )
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('sydney-junior-park-manager')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('game-saves', 'readwrite'),
      store = tx.objectStore('game-saves'),
      request = store.getAll()
    request.onsuccess = () => {
      const record = request.result.find((r: { save: GameSave }) => r.save?.themeId === 'sydney')
      if (!record) {
        reject(new Error('missing review park'))
        return
      }
      record.save.facilities = instances
      record.save.roads = [
        { coordinate: theme.world.entrance, visitorCount: 0 },
        ...ring.map((coordinate) => ({ coordinate, visitorCount: 0, style: 'parade-lane' })),
      ]
      record.save.visitors = []
      record.save.resources.coins = 2000
      store.put(record)
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
  const controller = new ParkCameraController(document.createElement('canvas'), theme.world.camera)
  controller.resize(1440, 900)
  controller.update(0)
  const point = grid.gridToWorld({ x: 24, y: 18 })
  const p = new THREE.Vector3(
    point.x,
    theme.world.environment.groundSurfaceY + 1.2,
    point.z,
  ).project(controller.camera)
  controller.dispose()
  return { x: (p.x + 1) * 720, y: (1 - p.y) * 450 }
}
