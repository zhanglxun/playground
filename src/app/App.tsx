import { useCallback, useEffect, useRef, useState } from 'react'

import { Game } from '../game/Game'
import type { GameSpeed } from '../game/GameClock'
import {
  createDefaultPlayerProfile,
  LocalStoragePlayerProfileRepository,
  recordThemeVisit,
  unlockThemes,
  type PlayerProfile,
} from '../profile'
import {
  deleteThemeSave,
  IndexedDbGameSaveRepository,
  loadThemeSave,
  type GameSaveRepository,
} from '../save'
import { themeRegistry } from '../themes'
import { THEME_CATALOG } from '../themes/themeCatalog'
import { BuildMenu } from '../ui/BuildMenu'
import { Hud } from '../ui/Hud'
import { ObjectPanel } from '../ui/ObjectPanel'
import { ThemeSelectionScreen, type ThemeSaveStatus } from '../ui/ThemeSelectionScreen'
import { VisitorPanel } from '../ui/VisitorPanel'
import { useGameStore } from '../store/gameStore'

interface ActivePark {
  themeId: string
  loadExistingSave: boolean
}

export function App() {
  const selectedDecorationId = useGameStore((state) => state.selectedDecorationId)
  const decorations = useGameStore((state) => state.decorations)
  const formedZonePackIds = useGameStore((state) => state.formedZonePackIds)
  const activeFacilitySkinIds = useGameStore((state) => state.activeFacilitySkinIds)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [saveRepository] = useState<GameSaveRepository>(() => new IndexedDbGameSaveRepository())
  const [profileRepository] = useState(() => new LocalStoragePlayerProfileRepository())
  const [profile, setProfile] = useState<PlayerProfile>(createDefaultPlayerProfile)
  const [saveStatuses, setSaveStatuses] = useState<Record<string, ThemeSaveStatus | undefined>>({})
  const [selectionLoading, setSelectionLoading] = useState(true)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [confirmingRebuildThemeId, setConfirmingRebuildThemeId] = useState<string | null>(null)
  const [activePark, setActivePark] = useState<ActivePark | null>(null)
  const [startupError, setStartupError] = useState<string | null>(null)
  const [buildDrawerOpen, setBuildDrawerOpen] = useState(false)

  const refreshSelection = useCallback(async () => {
    setSelectionLoading(true)
    setSelectionError(null)
    try {
      const loadedProfile = unlockThemes(
        await profileRepository.load(),
        THEME_CATALOG.filter(({ availability }) => availability === 'playable').map(({ id }) => id),
      )
      await profileRepository.save(loadedProfile)
      const statuses: Record<string, ThemeSaveStatus> = {}
      await Promise.all(
        themeRegistry.list().map(async (theme) => {
          try {
            statuses[theme.id] = { save: await loadThemeSave(saveRepository, theme) }
          } catch (error) {
            statuses[theme.id] = {
              save: null,
              error: error instanceof Error ? error.message : '无法读取主题存档',
            }
          }
        }),
      )
      setProfile(loadedProfile)
      setSaveStatuses(statuses)
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法读取玩家档案')
    } finally {
      setSelectionLoading(false)
    }
  }, [profileRepository, saveRepository])

  useEffect(() => {
    if (!activePark) queueMicrotask(() => void refreshSelection())
  }, [activePark, refreshSelection])

  useEffect(() => {
    if (!activePark) return
    const canvas = canvasRef.current
    if (!canvas) return
    const theme = themeRegistry.get(activePark.themeId)

    try {
      const game = new Game(canvas, theme, {
        saveRepository,
        loadExistingSave: activePark.loadExistingSave,
        onEntitySelected: () => setBuildDrawerOpen(false),
      })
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
  }, [activePark, saveRepository])

  const enterTheme = async (themeId: string, loadExistingSave: boolean): Promise<void> => {
    setSelectionError(null)
    try {
      const theme = themeRegistry.get(themeId)
      if (!loadExistingSave) await deleteThemeSave(saveRepository, theme.id)
      const nextProfile = recordThemeVisit(profile, theme.id)
      await profileRepository.save(nextProfile)
      setProfile(nextProfile)
      setStartupError(null)
      setBuildDrawerOpen(false)
      setConfirmingRebuildThemeId(null)
      setActivePark({ themeId, loadExistingSave })
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法进入主题乐园')
    }
  }

  if (!activePark) {
    if (selectionLoading) {
      return <main className="theme-selection-loading">正在读取主题护照……</main>
    }
    return (
      <>
        <ThemeSelectionScreen
          entries={THEME_CATALOG}
          profile={profile}
          saveStatuses={saveStatuses}
          confirmingRebuildThemeId={confirmingRebuildThemeId}
          onContinue={(themeId) => void enterTheme(themeId, true)}
          onNew={(themeId) => void enterTheme(themeId, false)}
          onRequestRebuild={setConfirmingRebuildThemeId}
          onCancelRebuild={() => setConfirmingRebuildThemeId(null)}
        />
        {selectionError && (
          <div className="theme-selection-error" role="alert">
            {selectionError}
          </div>
        )}
      </>
    )
  }

  const activeTheme = themeRegistry.get(activePark.themeId)
  const handleSpeedChange = (speed: GameSpeed): void => {
    gameRef.current?.setSpeed(speed)
  }
  const handleDecorationDemolish = (decorationId: string): void => {
    gameRef.current?.demolishDecoration(decorationId)
  }
  const openBuildDrawer = (): void => {
    gameRef.current?.selectFacility(null)
    gameRef.current?.selectVisitor(null)
    useGameStore.getState().setSelectedDecoration(null)
    setBuildDrawerOpen(true)
  }

  return (
    <main className="game-shell">
      <div className="viewport-area">
        <canvas
          ref={canvasRef}
          className="game-canvas"
          aria-label={activeTheme.branding.sceneAriaLabel}
          data-decoration-count={decorations.length}
          data-formed-zones={formedZonePackIds.join(' ')}
          data-facility-skins={activeFacilitySkinIds.join(' ')}
        />
        <Hud
          branding={activeTheme.branding}
          onGridVisibilityChange={(visible) => gameRef.current?.setGridVisible(visible)}
          onPauseChange={(paused) => gameRef.current?.setPaused(paused)}
          onResetCamera={() => gameRef.current?.resetCamera()}
          onSave={() => {
            void gameRef.current?.requestSaveGame()
          }}
          onSpeedChange={handleSpeedChange}
          onDebugForceWeather={
            import.meta.env.DEV
              ? (overrides) => gameRef.current?.debugForceWeather(overrides)
              : undefined
          }
          onDebugSetHourOfDay={
            import.meta.env.DEV ? (hour) => gameRef.current?.debugSetHourOfDay(hour) : undefined
          }
        />
        <button className="theme-exit-button" type="button" onClick={() => setActivePark(null)}>
          ← 主题选择
        </button>
        <ObjectPanel
          catalog={activeTheme.facilities}
          onClose={() => gameRef.current?.selectFacility(null)}
          onDemolish={(facilityId) => gameRef.current?.demolishFacility(facilityId)}
          onMove={(facilityId) => gameRef.current?.startMovingFacility(facilityId)}
          onRepair={(facilityId) => gameRef.current?.repairFacility(facilityId)}
          onFollow={(facilityId) => gameRef.current?.startFollowingFacility(facilityId)}
          onStopFollow={() => gameRef.current?.stopFollowing()}
        />
        <VisitorPanel
          definitions={activeTheme.facilities.definitions}
          onClose={() => gameRef.current?.selectVisitor(null)}
          onFollow={(visitorId) => gameRef.current?.startFollowingVisitor(visitorId)}
          onStopFollow={() => gameRef.current?.stopFollowing()}
        />
        {selectedDecorationId &&
          (() => {
            const instance = decorations.find(({ id }) => id === selectedDecorationId)
            const definition = instance
              ? activeTheme.content?.decorations[instance.definitionId]
              : undefined
            return definition ? (
              <section className="object-panel decoration-panel" aria-label="装饰详情">
                <button
                  className="icon-button"
                  type="button"
                  aria-label="关闭装饰详情"
                  onClick={() => useGameStore.getState().setSelectedDecoration(null)}
                >
                  ×
                </button>
                <span className="panel-label">主题装饰</span>
                <strong>{definition.name}</strong>
                <p>{definition.description}</p>
                <small>
                  魅力 +{definition.charm ?? 0} · 半径 {definition.charmRadius ?? 0} 格
                </small>
                <button
                  className="danger-button"
                  type="button"
                  onClick={() => handleDecorationDemolish(selectedDecorationId)}
                >
                  拆除装饰
                </button>
              </section>
            ) : null
          })()}
        {startupError && (
          <section className="error-card" role="alert">
            <strong>场景暂时无法启动</strong>
            <span>{startupError}</span>
          </section>
        )}
        {!buildDrawerOpen && (
          <button className="build-drawer-toggle" type="button" onClick={openBuildDrawer}>
            🔨 建造
          </button>
        )}
      </div>
      <BuildMenu
        catalog={activeTheme.facilities}
        content={activeTheme.content}
        open={buildDrawerOpen}
        onClose={() => setBuildDrawerOpen(false)}
        onCancel={() => gameRef.current?.cancelBuilding()}
        onRotate={() => gameRef.current?.rotateBuildPreview()}
        onSelectFacility={(definitionId) => gameRef.current?.startBuilding(definitionId)}
        onSelectDecoration={(definitionId) =>
          gameRef.current?.startBuildingDecoration(definitionId)
        }
        onSelectRoad={() => gameRef.current?.startBuildingRoad()}
        onRemoveRoad={() => gameRef.current?.startRemovingRoad()}
        onUndo={() => gameRef.current?.undoLastBuild()}
      />
    </main>
  )
}
