import * as THREE from 'three'
import { createRoot } from 'react-dom/client'
import { Game } from '../../src/game/Game'
import { themeRegistry } from '../../src/themes'
import type { ThemeId } from '../../src/themes/types'
import { useGameStore } from '../../src/store/gameStore'
import { PlacementPanel } from '../../src/ui/PlacementPanel'
import { ObjectPanel } from '../../src/ui/ObjectPanel'
import { DecorationPanel } from '../../src/ui/DecorationPanel'
import type { MapGrid } from '../../src/domain/world/MapGrid'
import type { PlacementFailureReason } from '../../src/domain/world/MapOccupancy'
import type { MapOccupancy } from '../../src/domain/world/MapOccupancy'
import type { ParkCameraController } from '../../src/camera/ParkCameraController'
import type { TutorialMissionSystem } from '../../src/domain/missions/TutorialMissionSystem'
import { getDecorationOccupiedCells } from '../../src/domain/decorations/Decoration'
import { planFacilityPlacement } from '../../src/domain/build/BuildPlacementPlanner'

declare global {
  interface Window {
    buildFixture: {
      game: Game
      state: () => ReturnType<typeof useGameStore.getState>
      pointFor: (id: string) => { x: number; y: number }
      pointForInvalid: (id: string, reason: PlacementFailureReason) => { x: number; y: number }
      pointForDecoration: (id: string) => { x: number; y: number }
      occupancy: MapOccupancy
      cameraEnabled: () => boolean
      setFacilityRuntime: (
        id: string,
        status: 'repairing' | 'running' | 'closed',
        occupied: boolean,
      ) => void
      restoreSkin: (id: string, skin: string) => void
      scene: THREE.Scene
      dispose: () => void
    }
  }
}

export async function mountBuildInteractionFixture(themeId: ThemeId) {
  document.body.innerHTML =
    '<div id="review-park" style="position:relative;width:1280px;height:720px"><canvas style="width:1280px;height:720px;display:block"></canvas><div id="review-tools"></div></div>'
  const canvas = document.querySelector('canvas')!
  const theme = themeRegistry.get(themeId)
  const game = new Game(canvas, theme, { loadExistingSave: false, persistSave: async () => {} })
  const internals = game as unknown as {
    mapGrid: MapGrid
    mapOccupancy: MapOccupancy
    cameraController: ParkCameraController
    tutorialMissions: TutorialMissionSystem
    sceneManager: {
      scene: THREE.Scene
      renderer: THREE.WebGLRenderer
      render(camera: THREE.Camera): void
    }
    loop: { step(seconds: number): void }
    parkBuildSystem: { grantCoins(amount: number): void }
  }
  internals.tutorialMissions.restore({
    ...internals.tutorialMissions.getSnapshot(),
    unlockedFacilityIds: Object.keys(theme.facilities.definitions),
  })
  internals.parkBuildSystem.grantCoins(100000)
  await game.start()
  internals.loop.step(0.1)
  game.setPaused(true)
  const root = createRoot(document.getElementById('review-tools')!)
  root.render(
    <>
      <PlacementPanel
        definitions={theme.facilities.definitions}
        decorations={theme.content?.decorations}
        onRotate={(direction) => game.rotateBuildPreview(direction)}
        onCancel={() => game.cancelBuilding()}
        onContinuous={(enabled) => game.setContinuousBuilding(enabled)}
      />
      <ObjectPanel
        catalog={theme.facilities}
        onClose={() => game.selectFacility(null)}
        onMove={(id) => game.startMovingFacility(id)}
        onRotate={(id, direction) => game.rotateFacility(id, direction)}
        onRepair={(id) => game.repairFacility(id)}
        onFollow={(id) => game.startFollowingFacility(id)}
        onStopFollow={() => game.stopFollowing()}
        onDemolish={(id) => game.demolishFacility(id)}
      />
      <DecorationPanel
        definitions={theme.content?.decorations}
        onClose={() => useGameStore.getState().setSelectedDecoration(null)}
        onMove={(id) => game.startMovingDecoration(id)}
        onRotate={(id, direction) => game.rotateDecoration(id, direction)}
        onInteract={(id) => game.interactWithDecoration(id)}
        onDemolish={(id) => game.demolishDecoration(id)}
      />
    </>,
  )
  internals.cameraController.setInputEnabled(false)
  internals.cameraController.update(1)
  const pointFor = (definitionId: string) => {
    const grid = internals.mapGrid
    const definition = theme.facilities.definitions[definitionId]!
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        const plan = planFacilityPlacement(definition, { x, y }, 0, internals.mapOccupancy)
        if (!plan.result.valid) continue
        if (
          ![0, 90, 180, 270].every(
            (rotation) =>
              internals.mapOccupancy.checkFacilityPlacement(
                { gridPosition: plan.anchor, rotation: rotation as 0 | 90 | 180 | 270 },
                definition,
              ).valid,
          )
        )
          continue
        const world = grid.gridToWorld({ x, y })
        const point = new THREE.Vector3(
          world.x,
          theme.world.environment.groundSurfaceY,
          world.z,
        ).project(internals.cameraController.camera)
        const screenX = (point.x + 1) * 640,
          screenY = (1 - point.y) * 360
        if (screenX > 230 && screenX < 950 && screenY > 180 && screenY < 520)
          return { x: screenX, y: screenY }
      }
    throw new Error(`no visible placement in ${themeId}`)
  }
  const pointForInvalid = (id: string, reason: PlacementFailureReason) => {
    const grid = internals.mapGrid
    const definition = theme.facilities.definitions[id]!
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        const plan = planFacilityPlacement(definition, { x, y }, 0, internals.mapOccupancy)
        if (plan.result.valid || plan.result.reason !== reason) continue
        const world = grid.gridToWorld({ x, y })
        const point = new THREE.Vector3(
          world.x,
          theme.world.environment.groundSurfaceY,
          world.z,
        ).project(internals.cameraController.camera)
        const screenX = (point.x + 1) * 640,
          screenY = (1 - point.y) * 360
        if (screenX > 230 && screenX < 950 && screenY > 180 && screenY < 520)
          return { x: screenX, y: screenY }
      }
    throw new Error(`no visible ${reason} placement for ${id}`)
  }
  const pointForDecoration = (id: string) => {
    const definition = theme.content!.decorations[id]!
    const grid = internals.mapGrid
    for (let y = 0; y < grid.height; y++)
      for (let x = 0; x < grid.width; x++) {
        if (
          ![0, 90, 180, 270].every(
            (rotation) =>
              internals.mapOccupancy.checkPlacement(
                getDecorationOccupiedCells(
                  { gridPosition: { x, y }, rotation: rotation as 0 | 90 | 180 | 270 },
                  definition,
                ),
              ).valid,
          )
        )
          continue
        const world = grid.gridToWorld({ x, y })
        const point = new THREE.Vector3(
          world.x,
          theme.world.environment.groundSurfaceY,
          world.z,
        ).project(internals.cameraController.camera)
        const screenX = (point.x + 1) * 640,
          screenY = (1 - point.y) * 360
        if (screenX > 230 && screenX < 950 && screenY > 180 && screenY < 520)
          return { x: screenX, y: screenY }
      }
    throw new Error('no visible decoration placement')
  }
  const fixture = {
    game,
    state: () => useGameStore.getState(),
    pointFor,
    pointForDecoration,
    pointForInvalid,
    occupancy: internals.mapOccupancy,
    setFacilityRuntime: (
      id: string,
      status: 'repairing' | 'running' | 'closed',
      occupied: boolean,
    ) => {
      const actual = game as unknown as {
        parkBuildSystem: { facilities: Map<string, { status: string; ridingVisitorIds: string[] }> }
      }
      const instance = actual.parkBuildSystem.facilities.get(id)!
      instance.status = status
      instance.ridingVisitorIds = occupied ? ['test-rider'] : []
    },
    restoreSkin: (id: string, skin: string) => {
      const actual = game as unknown as {
        facilitySkinSelections: Map<string, string>
        syncPlacedFacilities(): void
      }
      actual.facilitySkinSelections.set(id, skin)
      actual.syncPlacedFacilities()
    },
    cameraEnabled: () =>
      (internals.cameraController as unknown as { controls: { enabled: boolean } }).controls
        .enabled,
    scene: internals.sceneManager.scene,
    diagnostics: () => ({
      canvasCount: document.querySelectorAll('canvas').length,
      connected: canvas.isConnected,
      rect: canvas.getBoundingClientRect().toJSON(),
      action: useGameStore.getState().actionMessage,
      render: internals.sceneManager.renderer.info.render,
    }),
    dispose: () => {
      root.unmount()
      game.dispose()
    },
  }
  ;(window as unknown as { buildFixture: typeof fixture }).buildFixture = fixture
  return pointFor('bench')
}
