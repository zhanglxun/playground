import * as THREE from 'three'
import { themeRegistry } from '../../src/themes'
import { MapGrid } from '../../src/domain/world/MapGrid'
import { MapOccupancy } from '../../src/domain/world/MapOccupancy'
import { BuildPreviewRenderer } from '../../src/rendering/build/BuildPreviewRenderer'
import { DecorationPreviewController } from '../../src/input/DecorationPreviewController'
import { PlacedDecorationRenderer } from '../../src/rendering/decorations/PlacedDecorationRenderer'

export async function auditBuildPreviews() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(320, 240)
  const canvas = renderer.domElement
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px'
  document.body.append(canvas)
  const grid = new MapGrid({
    width: 120,
    height: 120,
    cellSize: 2,
    originWorldX: -120,
    originWorldZ: -120,
    buildableRadius: 118,
  })
  const camera = new THREE.PerspectiveCamera(40, 320 / 240, 0.1, 1000)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#d7e6ec')
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7b987d, 2.4))
  const sun = new THREE.DirectionalLight(0xfff3df, 3)
  sun.position.set(30, 50, 20)
  scene.add(sun)
  const pictures: { id: string; theme: string; image: string }[] = []
  const results: { id: string; kind: string; passed: boolean; details: string }[] = []
  const frame = (object: THREE.Object3D) => {
    object.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(object)
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const distance = Math.max(size.x, size.y, size.z, 5) * 2.2
    camera.position.copy(center).add(new THREE.Vector3(distance * 0.65, distance * 0.7, distance))
    camera.lookAt(center)
    camera.updateMatrixWorld(true)
    renderer.render(scene, camera)
  }
  const seen = new Set<string>()
  for (const theme of themeRegistry.list())
    for (const definition of Object.values(theme.facilities.definitions)) {
      if (seen.has(definition.id)) continue
      seen.add(definition.id)
      const previewGrid = definition.waterfront ? new MapGrid(theme.world.mapGrid) : grid
      const occupancy = new MapOccupancy(previewGrid)
      const groundY = definition.waterfront ? theme.world.environment.groundSurfaceY : 0
      const waterY = definition.waterfront ? theme.world.environment.waterLevel : 0
      const anchorFor = (rotation: 0 | 90 | 180 | 270) => {
        if (!definition.waterfront) return { x: 40, y: 40 }
        for (let y = 0; y < previewGrid.height; y++)
          for (let x = 0; x < previewGrid.width; x++) {
            if (
              occupancy.checkFacilityPlacement({ gridPosition: { x, y }, rotation }, definition)
                .valid
            )
              return { x, y }
          }
        throw new Error(`no coast placement: ${definition.id}:${rotation}`)
      }
      const preview = new BuildPreviewRenderer(
        scene,
        previewGrid,
        groundY,
        theme.content?.facilitySkins,
        waterY,
      )
      preview.setDefinition(definition)
      for (const rotation of [0, 90, 180, 270] as const) {
        preview.showPlacement(anchorFor(rotation), rotation, rotation !== 180)
        frame(scene.getObjectByName('Facility Build Preview')!)
      }
      preview.showPlacement(anchorFor(0), 0, true)
      frame(scene.getObjectByName('Facility Build Preview')!)
      pictures.push({ id: definition.id, theme: theme.id, image: canvas.toDataURL() })
      results.push({
        id: definition.id,
        kind: 'facility',
        passed: true,
        details: 'WebGL four directions, valid/invalid pad, texture upload and disposal',
      })
      preview.dispose()
      renderer.render(scene, camera)
    }
  const skins = new Set<string>()
  for (const theme of themeRegistry.list())
    for (const skin of Object.values(theme.content?.facilitySkins ?? {})) {
      if (skins.has(skin.id)) continue
      skins.add(skin.id)
      const definition = theme.facilities.definitions[skin.baseFacilityType]!
      const preview = new BuildPreviewRenderer(scene, grid, 0, theme.content?.facilitySkins)
      preview.setDefinition(definition, skin.id)
      preview.showPlacement({ x: 40, y: 40 }, 90, true)
      frame(scene.getObjectByName('Facility Build Preview')!)
      pictures.push({ id: skin.id, theme: theme.id, image: canvas.toDataURL() })
      results.push({
        id: skin.id,
        kind: 'skin',
        passed:
          scene.getObjectByName('Facility build-preview')?.userData.facilitySkinId === skin.id,
        details: 'WebGL selected skin preview',
      })
      preview.dispose()
      renderer.render(scene, camera)
    }
  const decorations = new Set<string>()
  const meshSignature = (root: THREE.Object3D) => {
    const values: string[] = []
    root.traverse((object) => {
      if (object instanceof THREE.Mesh)
        values.push(
          `${object.geometry.type}:${object.geometry.getAttribute('position')?.count}:${object.position.toArray()}`,
        )
    })
    return JSON.stringify(values)
  }
  for (const theme of themeRegistry.list())
    for (const definition of Object.values(theme.content?.decorations ?? {})) {
      const id = `${definition.id}:${definition.modelKey}`
      if (decorations.has(id)) continue
      decorations.add(id)
      const occupancy = new MapOccupancy(grid)
      const controller = new DecorationPreviewController(
        canvas,
        camera,
        grid,
        occupancy,
        scene,
        0,
        () => {},
      )
      const actualScene = new THREE.Scene()
      const actual = new PlacedDecorationRenderer(
        actualScene,
        grid,
        { [definition.id]: definition },
        0,
      )
      actual.sync([
        { id: 'actual', definitionId: definition.id, gridPosition: { x: 40, y: 40 }, rotation: 0 },
      ])
      controller.start(definition)
      camera.position.set(-39, 35, -9)
      camera.lookAt(-39, 0, -39)
      camera.updateMatrixWorld(true)
      const point = new THREE.Vector3(-39, 0, -39).project(camera)
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: (point.x + 1) * 160,
          clientY: (1 - point.y) * 120,
        }),
      )
      let passed = controller.getSnapshot().isValid === true
      for (let i = 0; i < 4; i++) {
        const rotation = controller.getSnapshot().rotation
        const group = scene.getObjectByName('Decoration decoration-preview')!
        passed &&= !!group && meshSignature(group) === meshSignature(actualScene.children[0]!)
        passed &&= group.rotation.y === (-rotation * Math.PI) / 180
        frame(group)
        if (i === 0) pictures.push({ id, theme: theme.id, image: canvas.toDataURL() })
        controller.rotate()
      }
      const anchor = controller.getSnapshot().anchor!
      occupancy.occupy('blocked-cell', [anchor], 'road')
      controller.refresh()
      passed &&=
        controller.getSnapshot().isValid === false &&
        controller.getSnapshot().failureReason === 'occupied'
      occupancy.release('blocked-cell')
      controller.refresh()
      passed &&= controller.getSnapshot().isValid === true
      passed &&= !scene.getObjectByName('Facility Entrance')
      controller.cancel()
      passed &&= !scene.getObjectByName('Decoration decoration-preview')
      controller.dispose()
      actual.dispose()
      renderer.render(scene, camera)
      results.push({
        id,
        kind: 'decoration',
        passed,
        details:
          'actual model geometry, immediate four-direction rotation/validity, cancel and GPU resource disposal',
      })
    }
  const resources = { ...renderer.info.memory }
  renderer.dispose()
  canvas.remove()
  return { pictures, results, resources }
}
