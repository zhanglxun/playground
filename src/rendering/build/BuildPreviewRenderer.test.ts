import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { themeRegistry } from '../../themes'
import { MapGrid } from '../../domain/world/MapGrid'
import {
  createFacilityInstance,
  getFacilityEntranceCoordinate,
  getRotatedFootprint,
} from '../../domain/facilities/Facility'
import { PlacedFacilityRenderer } from '../facilities/PlacedFacilityRenderer'
import { BuildPreviewRenderer } from './BuildPreviewRenderer'

const grid = new MapGrid({
  width: 120,
  height: 120,
  buildableRadius: 118,
  cellSize: 2,
  originWorldX: -120,
  originWorldZ: -120,
})
function geometrySignature(root: THREE.Object3D) {
  const values: unknown[] = []
  root.traverse((object) => {
    if (object instanceof THREE.Mesh)
      values.push([
        object.geometry.type,
        object.geometry.getAttribute('position')?.count,
        object.position.toArray(),
        object.scale.toArray(),
        object.rotation.toArray(),
      ])
  })
  return values
}
describe('effective playable facility preview catalog', () => {
  const seen = new Set<string>()
  for (const theme of themeRegistry.list())
    for (const definition of Object.values(theme.facilities.definitions)) {
      if (seen.has(definition.id)) continue
      seen.add(definition.id)
      it(`${definition.id}: real structure, four anchors, pad validity, disposal`, () => {
        const scene = new THREE.Scene()
        const actualScene = new THREE.Scene()
        const preview = new BuildPreviewRenderer(scene, grid, 0)
        const actual = new PlacedFacilityRenderer(
          actualScene,
          grid,
          { [definition.id]: definition },
          0,
        )
        preview.setDefinition(definition)
        for (const rotation of [0, 90, 180, 270] as const) {
          preview.showPlacement({ x: 40, y: 40 }, rotation, true)
          actual.sync([createFacilityInstance('actual', definition, { x: 40, y: 40 }, rotation)])
          const root = scene.getObjectByName('Facility build-preview')!
          expect(root).toBeTruthy()
          expect(geometrySignature(root)).toEqual(
            geometrySignature(actualScene.getObjectByName('Facility actual')!),
          )
          const footprint = getRotatedFootprint(definition.footprint, rotation)
          expect(root.position.x).toBe(grid.originWorldX + (40 + footprint.width / 2) * 2)
          expect(root.position.z).toBe(grid.originWorldZ + (40 + footprint.height / 2) * 2)
          scene.updateMatrixWorld(true)
          const entrance = getFacilityEntranceCoordinate(
            { gridPosition: { x: 40, y: 40 }, rotation },
            definition,
          )
          const entranceWorld = grid.gridToWorld(entrance)
          const marker = root
            .getObjectByName('Facility Entrance')!
            .getWorldPosition(new THREE.Vector3())
          expect(marker.x).toBeCloseTo(entranceWorld.x)
          expect(marker.z).toBeCloseTo(entranceWorld.z)

          root.traverse((object) => {
            if (object instanceof THREE.Mesh)
              for (const material of Array.isArray(object.material)
                ? object.material
                : [object.material])
                expect(material.opacity).toBeLessThanOrEqual(0.78)
          })
          const pad = scene.children[0]!.children.find(
            (object) => object instanceof THREE.Mesh,
          ) as THREE.Mesh
          expect((pad.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x32d47b)
          preview.showPlacement({ x: 40, y: 40 }, rotation, false)
          expect((pad.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xff5b62)
        }
        preview.clear()
        expect(scene.getObjectByName('Facility build-preview')).toBeUndefined()
        preview.dispose()
        actual.dispose()
        expect(scene.children).toHaveLength(0)
        expect(actualScene.children).toHaveLength(0)
      })
    }
  const skins = new Set<string>()
  for (const theme of themeRegistry.list())
    for (const skin of Object.values(theme.content?.facilitySkins ?? {})) {
      if (skins.has(skin.id)) continue
      skins.add(skin.id)
      it(`${skin.id}: moving preview retains the actual skin structure`, () => {
        const definition = theme.facilities.definitions[skin.baseFacilityType]!
        const scene = new THREE.Scene(),
          actualScene = new THREE.Scene()
        const preview = new BuildPreviewRenderer(scene, grid, 0, theme.content?.facilitySkins)
        const actual = new PlacedFacilityRenderer(
          actualScene,
          grid,
          theme.facilities.definitions,
          0,
          theme.content?.facilitySkins,
        )
        preview.setDefinition(definition, skin.id)
        preview.showPlacement({ x: 40, y: 40 }, 90, true)
        actual.sync([createFacilityInstance('actual', definition, { x: 40, y: 40 }, 90)], {
          actual: skin.id,
        })
        const root = scene.getObjectByName('Facility build-preview')!
        expect(root.userData.facilitySkinId).toBe(skin.id)
        expect(geometrySignature(root)).toEqual(
          geometrySignature(actualScene.getObjectByName('Facility actual')!),
        )
        preview.dispose()
        actual.dispose()
      })
    }
})

// Every waterfront type must use the actual coast, not the gallery's sample dock.
describe('waterfront build previews on Jade Peak terrain', () => {
  const theme = themeRegistry.get('jade-peak')
  for (const id of ['jet-ski', 'parasail-tow', 'seaplane'])
    it(`${id}: actual dock and shore entrance in all directions`, async () => {
      const { MapOccupancy } = await import('../../domain/world/MapOccupancy')
      const { getFacilityEntranceCoordinate } = await import('../../domain/facilities/Facility')
      const { jadePeakHeight } = await import('../../themes/jadePeak/jadePeakTerrain')
      const actualGrid = new MapGrid(theme.world.mapGrid)
      const occupancy = new MapOccupancy(actualGrid)
      const definition = theme.facilities.definitions[id]!
      const env = theme.world.environment
      const scene = new THREE.Scene()
      const actualScene = new THREE.Scene()
      const preview = new BuildPreviewRenderer(
        scene,
        actualGrid,
        env.groundSurfaceY,
        {},
        env.waterLevel,
      )
      const actual = new PlacedFacilityRenderer(
        actualScene,
        actualGrid,
        { [id]: definition },
        env.groundSurfaceY,
        {},
        env.waterLevel,
      )
      preview.setDefinition(definition)
      for (const rotation of [0, 90, 180, 270] as const) {
        let instance = null
        for (let y = 0; y < actualGrid.height && !instance; y++)
          for (let x = 0; x < actualGrid.width && !instance; x++) {
            const candidate = createFacilityInstance('actual', definition, { x, y }, rotation)
            if (occupancy.checkFacilityPlacement(candidate, definition).valid) instance = candidate
          }
        expect(instance).toBeTruthy()
        preview.showPlacement(instance!.gridPosition, rotation, true)
        actual.sync([instance!])
        const root = scene.getObjectByName('Facility build-preview')!
        expect(geometrySignature(root)).toEqual(
          geometrySignature(actualScene.getObjectByName('Facility actual')!),
        )
        scene.updateMatrixWorld(true)
        const lane = root.getObjectByName('Waterfront Lane')!.getWorldPosition(new THREE.Vector3())
        expect(jadePeakHeight(lane.x, lane.z)).toBeLessThan(env.waterLevel - 0.3)
        const entrance = getFacilityEntranceCoordinate(instance!, definition)
        const roadCell = actualGrid.gridToWorld(entrance)
        const marker = root
          .getObjectByName('Facility Entrance')!
          .getWorldPosition(new THREE.Vector3())
        expect(marker.x).toBeCloseTo(roadCell.x)
        expect(marker.z).toBeCloseTo(roadCell.z)
        expect(scene.getObjectByName('Facility wakes')).toBeUndefined()
      }
      preview.dispose()
      actual.dispose()
    })
})
