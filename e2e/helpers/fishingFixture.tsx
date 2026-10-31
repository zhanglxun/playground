import { createRoot } from 'react-dom/client'
import type * as THREE from 'three'
import { Game } from '../../src/game/Game'
import { CORAL_ARCHIPELAGO_THEME } from '../../src/themes/coralArchipelago/coralArchipelagoTheme'
import { FISH_SPECIES } from '../../src/themes/coralArchipelago/fishing/fishingRules'
import { getBoatFishing } from '../../src/themes/shared/boatFishing'
import { getBoatNavigation } from '../../src/themes/shared/boatNavigation'
import type { FishingSession } from '../../src/themes/coralArchipelago/fishing/fishingSession'
import type { ParkCameraController } from '../../src/camera/ParkCameraController'
import { useGameStore } from '../../src/store/gameStore'
import { FishBook } from '../../src/ui/FishBook'
import { FishingPanel } from '../../src/ui/FishingPanel'
import type { CollectionEntry } from '../../src/save'
import '../../src/styles/global.css'

export async function mountFishingFixture() {
  document.body.innerHTML =
    '<div style="position:relative;width:100vw;height:100vh"><canvas class="game-canvas" style="width:100%;height:100%;display:block"></canvas><div id="fishing-tools"></div></div>'
  const canvas = document.querySelector('canvas')!
  let catches = 0
  const game = new Game(canvas, CORAL_ARCHIPELAGO_THEME, {
    loadExistingSave: false,
    persistSave: async () => {},
    onFishCaught: () => {
      catches++
    },
  })
  const internals = game as unknown as {
    sceneManager: { scene: THREE.Scene }
    cameraController: ParkCameraController
  }
  const world = internals.sceneManager.scene.children.find((node) => getBoatFishing(node))!
  const fishing = getBoatFishing(world) as FishingSession
  const navigation = getBoatNavigation(world)!
  const spot = fishing.spots.active[0]!
  Object.assign(navigation.pose, { x: spot.x + 3, z: spot.z, speed: 0, heading: 0 })
  navigation.setInput({ stop: true })
  navigation.update(0.01)
  const records: CollectionEntry[] = FISH_SPECIES.map((fish, index) => ({
    ownerScope: 'guest:fixture',
    slotId: 'visual-fixture',
    collectionId: 'fish',
    entryId: fish.id,
    catchCount: index + 1,
    bestSizeCm: Math.round((fish.sizeCm[0] + fish.sizeCm[1]) / 2),
    firstCaughtAt: '2026-10-28T01:00:00Z',
    lastCaughtAt: '2026-10-30T03:00:00Z',
    schemaVersion: 1,
    dirty: false,
    localRevision: 1,
  }))
  let failLoad = false
  const root = createRoot(document.getElementById('fishing-tools')!)
  root.render(
    <>
      <button
        style={{ position: 'absolute', top: 16, left: 16 }}
        onClick={() => useGameStore.getState().setFishBookOpen(true)}
      >
        打开钓鱼图鉴
      </button>
      <FishBook
        loadEntries={async () => {
          if (failLoad) throw new Error('fixture network unavailable')
          return records
        }}
      />
      <FishingPanel
        onPress={() => game.pressFishingAction()}
        onRelease={() => game.releaseFishingAction()}
        onCancel={() => game.cancelFishing()}
        onSteer={(direction, active) => game.steerFishing(direction, active)}
      />
    </>,
  )
  await game.start()
  game.recallBoat()
  let auto = false
  const tick = () => {
    if (!auto) return
    const snap = fishing.snapshot()
    if (snap?.phase === 'ready') game.pressFishingAction()
    else if (
      snap?.phase === 'casting' &&
      Math.abs(snap.power - (snap.idealMin + snap.idealMax) / 2) < 0.04
    )
      game.pressFishingAction()
    else if (snap?.phase === 'waiting' && snap.biting) game.pressFishingAction()
    else if (snap?.phase === 'reeling') {
      if (snap.tension < 0.65) game.pressFishingAction()
      else game.releaseFishingAction()
      game.steerFishing(-1, snap.run === 1)
      game.steerFishing(1, snap.run === -1)
    } else if (snap?.phase === 'result') {
      auto = false
      game.releaseFishingAction()
    }
    requestAnimationFrame(tick)
  }
  const fixture = {
    game,
    fishing,
    navigation,
    state: () => useGameStore.getState(),
    catches: () => catches,
    startCatch: () => {
      auto = true
      canvas.focus()
      requestAnimationFrame(tick)
    },
    setLoadFailure: (value: boolean) => {
      failLoad = value
    },
    removeRecord: (id: string) => {
      const index = records.findIndex((entry) => entry.entryId === id)
      if (index >= 0) records.splice(index, 1)
    },
    present: (id: string) => {
      const home =
        id === 'whale-shark' ? fishing.spots.active.find((item) => item.zone === 'open')! : spot
      Object.assign(navigation.pose, { x: home.x + 3, z: home.z, speed: 0, heading: 0 })
      navigation.setInput({ stop: true })
      navigation.update(0.01)
      const species = FISH_SPECIES.find((fish) => fish.id === id)!
      // Controlled animation fixture; the separate startCatch path exercises real fishing.
      ;(fishing as unknown as { phase: unknown }).phase = {
        kind: 'result',
        spot: home,
        landing: { x: home.x, z: home.z },
        outcome: 'caught',
        elapsed: 0,
        fish: {
          speciesId: id,
          name: species.name,
          rarity: species.rarity,
          sizeCm: species.sizeCm[0],
          color: species.look.color,
          look: species.look,
        },
      }
      internals.cameraController.camera.zoom = id === 'whale-shark' ? 3 : 8
      internals.cameraController.camera.updateProjectionMatrix()
    },
    open: (id?: string) => useGameStore.getState().setFishBookOpen(true, id),
    visual: () => {
      const held = world.getObjectByName('Held catch')!
      const giant = world.getObjectByName('Whale shark encounter')!
      return {
        held: held.visible,
        giant: giant.visible,
        heading: world.getObjectByName('Boat angler')!.rotation.y,
        fishTime: fishing.elapsedSeconds,
        result: fishing.snapshot(),
        zoom: internals.cameraController.camera.zoom,
      }
    },
    dispose: () => {
      auto = false
      root.unmount()
      game.dispose()
    },
  }
  ;(window as unknown as { fishingFixture: typeof fixture }).fishingFixture = fixture
  return fixture
}

export type FishingFixture = Awaited<ReturnType<typeof mountFishingFixture>>

declare global {
  interface Window {
    fishingFixture: FishingFixture
  }
}
