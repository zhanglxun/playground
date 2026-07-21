import { useEffect, useRef, useState } from 'react'

import type { AvailableFacilityDefinitionId } from '../data/facilities'
import { Game } from '../game/Game'
import type { GameSpeed } from '../game/GameClock'
import { BuildMenu } from '../ui/BuildMenu'
import { Hud } from '../ui/Hud'
import { ObjectPanel } from '../ui/ObjectPanel'
import { VisitorPanel } from '../ui/VisitorPanel'

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [startupError, setStartupError] = useState<string | null>(null)
  const [buildDrawerOpen, setBuildDrawerOpen] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    try {
      const game = new Game(canvas)
      gameRef.current = game
      game.start()

      return () => {
        game.dispose()
        gameRef.current = null
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Web3D 场景启动失败'
      queueMicrotask(() => setStartupError(message))
    }
  }, [])

  const handleSpeedChange = (speed: GameSpeed): void => {
    gameRef.current?.setSpeed(speed)
  }

  return (
    <main className="game-shell">
      <div className="viewport-area">
        <canvas ref={canvasRef} className="game-canvas" aria-label="悉尼主题公园三维场景" />
        <Hud
          onGridVisibilityChange={(visible) => gameRef.current?.setGridVisible(visible)}
          onPauseChange={(paused) => gameRef.current?.setPaused(paused)}
          onResetCamera={() => gameRef.current?.resetCamera()}
          onSave={() => {
            void gameRef.current?.requestSaveGame()
          }}
          onSpeedChange={handleSpeedChange}
        />
        <ObjectPanel
          onClose={() => gameRef.current?.selectFacility(null)}
          onDemolish={(facilityId) => gameRef.current?.demolishFacility(facilityId)}
          onMove={(facilityId) => gameRef.current?.startMovingFacility(facilityId)}
          onRepair={(facilityId) => gameRef.current?.repairFacility(facilityId)}
          onFollow={(facilityId) => gameRef.current?.startFollowingFacility(facilityId)}
          onStopFollow={() => gameRef.current?.stopFollowing()}
        />
        <VisitorPanel
          onClose={() => gameRef.current?.selectVisitor(null)}
          onFollow={(visitorId) => gameRef.current?.startFollowingVisitor(visitorId)}
          onStopFollow={() => gameRef.current?.stopFollowing()}
        />
        {startupError && (
          <section className="error-card" role="alert">
            <strong>场景暂时无法启动</strong>
            <span>{startupError}</span>
          </section>
        )}
        {!buildDrawerOpen && (
          <button
            className="build-drawer-toggle"
            type="button"
            onClick={() => setBuildDrawerOpen(true)}
          >
            🔨 建造
          </button>
        )}
      </div>
      <BuildMenu
        open={buildDrawerOpen}
        onClose={() => setBuildDrawerOpen(false)}
        onCancel={() => gameRef.current?.cancelBuilding()}
        onRotate={() => gameRef.current?.rotateBuildPreview()}
        onSelectFacility={(definitionId: AvailableFacilityDefinitionId) =>
          gameRef.current?.startBuilding(definitionId)
        }
        onSelectRoad={() => gameRef.current?.startBuildingRoad()}
        onRemoveRoad={() => gameRef.current?.startRemovingRoad()}
        onUndo={() => gameRef.current?.undoLastBuild()}
      />
    </main>
  )
}
