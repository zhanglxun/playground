import * as THREE from 'three'
import { themeRegistry } from '../../src/themes'
import { MapGrid } from '../../src/domain/world/MapGrid'
import { createFacilityInstance } from '../../src/domain/facilities/Facility'
import { PlacedFacilityRenderer } from '../../src/rendering/facilities/PlacedFacilityRenderer'
import { PlacedDecorationRenderer } from '../../src/rendering/decorations/PlacedDecorationRenderer'
import { RoadRenderer } from '../../src/rendering/roads/RoadRenderer'

export function mountCarnivalStreetscapeScene(themeId: string) {
  const theme = themeRegistry.get(themeId),
    grid = new MapGrid(theme.world.mapGrid)
  let site: { x: number; y: number } | undefined,
    distance = Infinity
  for (let y = 1; y < grid.height - 10; y++)
    for (let x = 1; x < grid.width - 17; x++) {
      const world = grid.gridToWorld({ x: x + 8, y: y + 5 }),
        dist = world.x ** 2 + world.z ** 2
      if (dist >= distance) continue
      let valid = true
      for (let dy = 0; dy < 10 && valid; dy++)
        for (let dx = 0; dx < 17; dx++)
          if (!grid.isBuildable({ x: x + dx, y: y + dy })) {
            valid = false
            break
          }
      if (valid) {
        site = { x, y }
        distance = dist
      }
    }
  if (!site) throw new Error('找不到审核建设区')
  const at = (x: number, y: number) => ({ x: site!.x + x, y: site!.y + y })
  document.body.innerHTML = ''
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(1440, 900)
  document.body.append(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(theme.world.environment.backgroundColor)
  const world = theme.createWorld(theme.world)
  scene.add(world.root)
  const ground = theme.world.environment.groundSurfaceY
  const facilities = new PlacedFacilityRenderer(
    scene,
    grid,
    theme.facilities.definitions,
    ground,
    theme.content!.facilitySkins,
  )
  const instances = [
    ['carnival-popcorn-cart', 0, 1],
    ['carnival-balloon-cart', 3, 1],
    ['carnival-circus-tent', 6, 0],
    ['ferris-wheel', 10, 4],
  ].map(([id, x, y]) => {
    const definition = theme.facilities.definitions[id as string]!
    const instance = createFacilityInstance(id as string, definition, at(x as number, y as number))
    instance.status = 'running'
    instance.entranceNodeId = 'review-road'
    return instance
  })
  facilities.sync(instances, { 'ferris-wheel': 'carnival-rainbow-wheel' })
  const decorations = new PlacedDecorationRenderer(scene, grid, theme.content!.decorations, ground)
  decorations.sync(
    ['string-lights', 'queue-rail', 'low-fence'].map((key, i) => ({
      id: key,
      definitionId: `carnival-${key}`,
      gridPosition: at(i * 3, 4),
      rotation: 0,
    })),
  )
  const roads = new RoadRenderer(grid, scene, ground)
  roads.sync(
    [
      ...Array.from({ length: 10 }, (_, i) => at(i, 3)),
      ...Array.from({ length: 4 }, (_, i) => at(9, 4 + i)),
      ...Array.from({ length: 7 }, (_, i) => at(10 + i, 7)),
    ].map((coordinate) => ({ coordinate, style: 'parade-lane', visitorCount: 0 })),
  )
  const target = grid.gridToWorld(at(8, 4))
  const camera = new THREE.OrthographicCamera(-30, 30, 18.75, -18.75, 0.1, 1000)
  camera.position.set(target.x + 30, ground + 35, target.z + 45)
  camera.lookAt(target.x, ground + 3, target.z)
  const ambient = new THREE.HemisphereLight(0xffffff, 0x243d54, 1.7),
    sun = new THREE.DirectionalLight(0xfff3d9, 2.4)
  sun.position.set(30, 55, 20)
  scene.add(ambient, sun)
  let raf = 0,
    night = false,
    disposed = false
  function render(time: number) {
    if (disposed) return
    world.update(time / 1000)
    facilities.update(0.016, night ? 0 : 1)
    decorations.update(time / 1000, night ? 0 : 1)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(render)
  }
  raf = requestAnimationFrame(render)
  return {
    setNight(value: boolean) {
      night = value
      ambient.intensity = value ? 0.28 : 1.7
      sun.intensity = value ? 0.15 : 2.4
      scene.background = new THREE.Color(value ? 0x13233f : theme.world.environment.backgroundColor)
    },
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(raf)
      facilities.dispose()
      decorations.dispose()
      roads.dispose()
      world.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
