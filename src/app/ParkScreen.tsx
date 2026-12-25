import { watchWebGLContext } from '../rendering/webglLifecycle'
import { SHINY_COLLECTION, discoveryCollection } from '../themes/shared/boatFishing'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Game } from '../game/Game'
import type { GameSpeed } from '../game/GameClock'
import type { PlayerProfileRepository } from '../profile'
import type {
  CollectionService,
  FishingCastLog,
  GameSaveRepository,
  LocalSavePersistencePort,
  ParkWriteLockPort,
  SaveSyncService,
} from '../save'
import type { DefenseCloudPort } from '../themes/cliffFortress/defense/defenseCloud'
import { THEME_CATALOG } from '../themes/themeCatalog'
import type { ThemePack } from '../themes/types'
import { AudioControls } from '../ui/AudioControls'
import { loadBlindBox, saveBlindBox } from '../ui/blindBoxStore'
import { BoatHud } from '../ui/BoatHud'
import { BoxCeremony } from '../ui/BoxCeremony'
import { BuildMenu } from '../ui/BuildMenu'
import { ControlsHelp } from '../ui/ControlsHelp'
import { DecorationPanel } from '../ui/DecorationPanel'
import { DefenseBuildMenu, DefenseHud } from '../ui/DefenseHud'
import { DefenseTestEntry } from '../ui/DefenseTestBench'
import { FishBook } from '../ui/FishBook'
import { FishingPanel } from '../ui/FishingPanel'
import { GamepadNotice } from '../ui/GamepadNotice'
import { Hud } from '../ui/Hud'
import { ObjectPanel } from '../ui/ObjectPanel'
import { PlacementPanel } from '../ui/PlacementPanel'
import { StoryHud } from '../ui/StoryHud'
import { ThemeBook } from '../ui/ThemeBook'
import { ViewingModeBar } from '../ui/ViewingModeBar'
import { VisitorPanel } from '../ui/VisitorPanel'
import { useGameStore } from '../store/gameStore'

export interface ActivePark {
  themeId: string
  slotId: string
  saveStorageKey: string
  loadExistingSave: boolean
}

export interface ParkScreenProps {
  activePark: ActivePark
  theme: ThemePack
  ownerScope: string
  /** 登录账号的 id；游客为空。 */
  userId: string | undefined
  saveRepository: GameSaveRepository
  localSavePersistence: LocalSavePersistencePort
  profileRepository: PlayerProfileRepository
  collectionService: CollectionService
  fishingCastLog: FishingCastLog
  defenseCloudPort: DefenseCloudPort | null
  syncService: SaveSyncService | null
  writeLockCoordinator: ParkWriteLockPort
  onExit: () => void
  /** 退出后还在后台上传的那次同步失败了：提示显示在书架上。 */
  onExitSyncError: (message: string) => void
}

/**
 * 乐园里的一切：`Game`、三维画布和全部游戏界面。
 *
 * 这个文件只能经 `parkBundle.ts` 动态加载。登录页和书架不许静态引用它——否则
 * 整个游戏引擎又会回到首屏主包里（`firstScreenImports.test.ts` 守着这一条）。
 */
export function ParkScreen({
  activePark,
  theme,
  ownerScope,
  userId,
  saveRepository,
  localSavePersistence,
  profileRepository,
  collectionService,
  fishingCastLog,
  defenseCloudPort,
  syncService,
  writeLockCoordinator,
  onExit,
  onExitSyncError,
}: ParkScreenProps) {
  const placingObject = useGameStore((state) =>
    Boolean(state.activeDefinitionId || state.activeDecorationDefinitionId),
  )
  const inStoryScene = useGameStore((state) => Boolean(state.story?.scene))
  const defenseMode = useGameStore((state) => state.defense !== null)
  const decorations = useGameStore((state) => state.decorations)
  const formedZonePackIds = useGameStore((state) => state.formedZonePackIds)
  const activeFacilitySkinIds = useGameStore((state) => state.activeFacilitySkinIds)
  const animalPopulations = useGameStore((state) => state.animalPopulations)
  const paddockReady = useGameStore((state) => state.paddockReady)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [activeGame, setActiveGame] = useState<Game | null>(null)
  const loadFishBook = useCallback(
    async () => collectionService.list(ownerScope, activePark.slotId),
    [activePark.slotId, collectionService, ownerScope],
  )
  const [startupError, setStartupError] = useState<string | null>(null)
  const [buildDrawerOpen, setBuildDrawerOpen] = useState(false)
  // 观赏模式记的是「哪一局游戏」在观赏：换乐园后旧实例不再等于 activeGame，自然退出，
  // 不需要额外的 effect 去复位。
  const [viewingGame, setViewingGame] = useState<Game | null>(null)
  const [gameReady, setGameReady] = useState(false)
  const [webglLost, setWebglLost] = useState(false)
  const [exitingPark, setExitingPark] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const stopWatchingContext = watchWebGLContext(
      canvas,
      () => {
        console.warn('游戏画布的 WebGL 上下文已丢失，等待浏览器恢复')
        setWebglLost(true)
      },
      () => {
        console.info('游戏画布的 WebGL 上下文已恢复')
        setWebglLost(false)
      },
    )

    let cancelled = false
    let writeLock: { release: () => void } | null = null
    let game: Game | null = null
    let blindBoxTimer = 0
    // 只有登录账号的乐园上云；乐园还没上云时推送会被拒，条目留着下次再推。
    const syncCollection = async () => {
      if (!ownerScope.startsWith('user:')) return
      const result = await collectionService.sync(ownerScope, activePark.slotId)
      if (result.status === 'error') console.warn('图鉴同步失败，下次再试', result.error)
    }

    const flushCastLog = () => void fishingCastLog.flush(ownerScope)
    const flushWhenHidden = () => {
      if (!document.hidden) return
      flushCastLog()
      game?.flushDefenseSave()
      if (game) saveBlindBox(ownerScope, activePark.slotId, game.saveBlindBox())
    }
    document.addEventListener('visibilitychange', flushWhenHidden)

    void (async () => {
      writeLock = await writeLockCoordinator.acquire(`${ownerScope}:${activePark.slotId}`)
      // 场景只在启动时读取收集进度；先拉齐云端，海图解锁才不会晚一轮生效。
      await syncCollection()
      flushCastLog()
      if (cancelled) {
        writeLock?.release()
        return
      }
      if (!writeLock) {
        setStartupError('这个乐园正在另一个浏览器标签页中打开，请先关闭那边的标签页再回到这里。')
        return
      }
      try {
        // 鲸屿航行时会路过玩家经营过的乐园：护照上盖过章的都算。
        // 只是锦上添花，读不到护照不该拦着玩家进乐园。
        const stamps = await profileRepository.load().then(
          (profile) => profile.passportStamps,
          () => [] as string[],
        )
        if (cancelled) {
          writeLock.release()
          return
        }
        game = new Game(canvas, theme, {
          saveRepository,
          saveSlotId: activePark.saveStorageKey,
          // 海防云存档：只有登录账号才有；游客只存本机。
          defenseCloud: defenseCloudPort
            ? { port: defenseCloudPort, saveId: activePark.slotId }
            : null,
          loadExistingSave: activePark.loadExistingSave,
          persistSave: async (save) => {
            await localSavePersistence.commitGameSave({
              ownerScope,
              slotId: activePark.slotId,
              storageKey: activePark.saveStorageKey,
              save,
            })
          },
          onEntitySelected: () => setBuildDrawerOpen(false),
          onSavePersisted: () => undefined,
          onFishCaught: (fish) => {
            const at = new Date().toISOString()
            const record = (collectionId: string) =>
              collectionService.record({
                ownerScope,
                slotId: activePark.slotId,
                collectionId,
                entryId: fish.speciesId,
                sizeCm: fish.sizeCm,
                at,
              })
            void (async () => {
              // 漂流瓶、旧靴子这些怪东西记进「怪东西」那一页，贝壳这些进「小收藏」，不算鱼。
              const result = await record(fish.collection ?? 'fish')
              // 异色版：鱼照常记一条，再在 `shiny` 这本里记一条，点亮图鉴的「异色」小格。
              const shiny = fish.shiny ? await record(SHINY_COLLECTION) : null
              const keepsakeTotal = useGameStore.getState().fishCatalog?.keepsakes?.entries.length
              const keepsakes =
                fish.collection === 'keepsakes' && keepsakeTotal
                  ? ([
                      (await collectionService.list(ownerScope, activePark.slotId)).filter(
                        (entry) => entry.collectionId === 'keepsakes',
                      ).length,
                      keepsakeTotal,
                    ] as const)
                  : undefined
              if (cancelled) return
              useGameStore.getState().setCatchNote({
                isNew: result.isNew,
                isRecord: result.isRecord,
                catchCount: result.entry.catchCount,
                ...(result.isRecord && result.previousBestCm !== undefined
                  ? { previousBestCm: result.previousBestCm }
                  : {}),
                ...(shiny?.isNew ? { shinyNew: true } : {}),
                ...(keepsakes ? { keepsakes } : {}),
              })
              syncCollection()
            })().catch((error: unknown) => console.warn('图鉴记录失败', error))
          },
          visitedThemes: THEME_CATALOG.filter(({ id }) => stamps.includes(id)).map(
            ({ id, cityName }) => ({ id, name: cityName }),
          ),
          onFishingCast: (record) =>
            fishingCastLog.record(record, { ownerScope, slotId: activePark.slotId }),
          // 主题里的可拾取物（潮汐滩涂赶海）：和宝物一样记一条收集（`sizeCm` 1，次数即个数）。
          onThemeFind: (collectionId, entryId) => {
            void collectionService
              .record({
                ownerScope,
                slotId: activePark.slotId,
                collectionId,
                entryId,
                sizeCm: 1,
                at: new Date().toISOString(),
              })
              .then(() => {
                if (!cancelled) syncCollection()
              })
              .catch((error: unknown) => console.warn('赶海记录失败', error))
          },
          onTreasureFound: (treasureId) => {
            void collectionService
              .record({
                ownerScope,
                slotId: activePark.slotId,
                collectionId: discoveryCollection(treasureId),
                entryId: treasureId,
                sizeCm: 1,
                at: new Date().toISOString(),
              })
              .then(() => {
                if (!cancelled) syncCollection()
              })
              .catch((error: unknown) => console.warn('宝物记录失败', error))
          },
          // 开了一只盲盒（规划 1.15.0）：玩具记进 `toys`、彩蛋记进 `boxeggs`；`catch_count` 就是
          // 卡片上的 ×N（不改表结构）。
          onBoxOpened: (reveal) => {
            void (async () => {
              const result = await collectionService.record({
                ownerScope,
                slotId: activePark.slotId,
                collectionId: reveal.collection,
                entryId: reveal.id,
                sizeCm: 1,
                at: new Date().toISOString(),
              })
              const total = useGameStore.getState().fishCatalog?.toys?.total ?? 0
              const got = (await collectionService.list(ownerScope, activePark.slotId)).filter(
                (entry) => entry.collectionId === 'toys',
              ).length
              if (cancelled) return
              useGameStore.getState().setBoxNote({
                id: reveal.id,
                isNew: result.isNew,
                count: result.entry.catchCount,
                toys: [got, total],
              })
              syncCollection()
            })().catch((error: unknown) => console.warn('盲盒记录失败', error))
          },
        })
        gameRef.current = game
        setActiveGame(game)
        void collectionService
          .list(ownerScope, activePark.slotId)
          .then((entries) => {
            // 货轮的状态先读回来（刷新接着走），再告诉会话图鉴里有几种鱼（够了才第一次出现）。
            game?.restoreBlindBox(loadBlindBox(ownerScope, activePark.slotId))
            game?.setCollectedFish(
              entries
                .filter((entry) => entry.collectionId === 'fish')
                .map((entry) => entry.entryId),
            )
            // 已有的玩具和彩蛋：没拿过的更容易开到（规划 1.15.0）。
            game?.setCollectedToys(
              entries
                .filter(
                  (entry) => entry.collectionId === 'toys' || entry.collectionId === 'boxeggs',
                )
                .map((entry) => entry.entryId),
            )
            game?.setTreasureProgress(
              entries.find(
                (entry) => entry.collectionId === 'oddities' && entry.entryId === 'drift-bottle',
              )?.catchCount ?? 0,
              // 宝物、海图碎片、到过的钓场都算「找到过」，一起交给钓鱼会话推算还剩什么。
              entries
                .filter(
                  (entry) => entry.collectionId === 'treasures' || entry.collectionId === 'charts',
                )
                .map((entry) => entry.entryId),
            )
          })
          .catch((error: unknown) => console.warn('读取图鉴失败，钓鱼不做新鱼加成', error))
        await game.start()
        if (!cancelled) {
          setWebglLost(canvas.getContext('webgl2')?.isContextLost() ?? false)
          setGameReady(true)
        }
        blindBoxTimer = window.setInterval(
          () => saveBlindBox(ownerScope, activePark.slotId, game?.saveBlindBox()),
          5000,
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Web3D 场景启动失败'
        setStartupError(message)
      }
    })()

    return () => {
      cancelled = true
      stopWatchingContext()
      setGameReady(false)
      window.clearInterval(blindBoxTimer)
      if (game) saveBlindBox(ownerScope, activePark.slotId, game.saveBlindBox())
      game?.dispose()
      document.removeEventListener('visibilitychange', flushWhenHidden)
      flushCastLog()
      useGameStore.getState().setCatchNote(null)
      syncService?.deactivateSlot(ownerScope, activePark.slotId)
      if (gameRef.current === game) {
        gameRef.current = null
        setActiveGame(null)
      }
      writeLock?.release()
    }
  }, [
    activePark,
    theme,
    ownerScope,
    collectionService,
    fishingCastLog,
    defenseCloudPort,
    saveRepository,
    profileRepository,
    localSavePersistence,
    syncService,
    writeLockCoordinator,
  ])

  const exitPark = async (): Promise<void> => {
    if (exitingPark || !gameReady) return
    setExitingPark(true)
    const game = gameRef.current
    game?.setPaused(true)
    game?.setAutosaveSuspended(true)
    try {
      await game?.requestSaveGame()
      onExit()
      if (userId && syncService) {
        // Navigation waits only for the final local IDB commit. Persistent
        // dirty state lets this upload survive the game component's teardown.
        void syncService
          .syncSlot(ownerScope, userId, activePark.slotId)
          .then((result) => {
            if (result.status === 'error') onExitSyncError(result.error.message)
          })
          .catch((error: unknown) => {
            onExitSyncError(error instanceof Error ? error.message : '云同步失败')
          })
      }
    } catch (error) {
      game?.setAutosaveSuspended(false)
      game?.setPaused(false)
      setStartupError(error instanceof Error ? error.message : '退出前保存失败')
    } finally {
      setExitingPark(false)
    }
  }

  const handleSpeedChange = (speed: GameSpeed): void => {
    gameRef.current?.setSpeed(speed)
  }
  const saveAndSyncCurrentPark = async (): Promise<void> => {
    const game = gameRef.current
    game?.setAutosaveSuspended(true)
    try {
      await game?.requestSaveGame()
      if (userId && syncService) {
        void syncService
          .syncSlot(ownerScope, userId, activePark.slotId)
          .then((result) => {
            if (result.status === 'error') throw result.error
            if (result.status === 'conflict') {
              useGameStore
                .getState()
                .setActionMessage('已保存到本机；检测到云端冲突，请返回档案列表处理。')
            } else if (result.status === 'synced') {
              useGameStore.getState().setActionMessage('游戏已保存并同步到云端。')
            }
          })
          .catch((error: unknown) => {
            useGameStore
              .getState()
              .setActionMessage(
                `已保存到本机；${error instanceof Error ? error.message : '云同步失败'}`,
              )
          })
      }
    } catch (error) {
      useGameStore
        .getState()
        .setActionMessage(error instanceof Error ? error.message : '保存或云同步失败')
    } finally {
      game?.setAutosaveSuspended(false)
    }
  }
  const handleDecorationDemolish = (decorationId: string): void => {
    gameRef.current?.demolishDecoration(decorationId)
  }
  const handleDecorationInteract = (decorationId: string): void => {
    gameRef.current?.interactWithDecoration(decorationId)
  }
  const openBuildDrawer = (): void => {
    gameRef.current?.selectFacility(null)
    gameRef.current?.selectVisitor(null)
    useGameStore.getState().setSelectedDecoration(null)
    setBuildDrawerOpen(true)
  }

  const viewing = viewingGame !== null && viewingGame === activeGame
  const enterViewing = (): void => {
    const game = gameRef.current
    if (!game) return
    setBuildDrawerOpen(false)
    game.enterViewingMode()
    setViewingGame(game)
  }
  const exitViewing = (): void => {
    viewingGame?.exitViewingMode()
    setViewingGame(null)
  }

  return (
    <main
      className={
        viewing ? 'game-shell is-viewing' : inStoryScene ? 'game-shell is-story' : 'game-shell'
      }
    >
      <div className="viewport-area">
        <canvas
          ref={canvasRef}
          className="game-canvas"
          aria-label={theme.branding.sceneAriaLabel}
          data-decoration-count={decorations.length}
          data-formed-zones={formedZonePackIds.join(' ')}
          data-facility-skins={activeFacilitySkinIds.join(' ')}
          data-paddock-ready={paddockReady ? 'true' : 'false'}
          data-animal-populations={Object.entries(animalPopulations)
            .map(([species, count]) => `${species}:${count}`)
            .join(' ')}
        />
        {webglLost && (
          <div className="webgl-context-notice" role="alert">
            3D 画面暂时中断，正在等待浏览器恢复。若长时间未恢复，可返回主题选择后重新进入。
          </div>
        )}
        <Hud
          branding={theme.branding}
          onGridVisibilityChange={(visible) => gameRef.current?.setGridVisible(visible)}
          onPauseChange={(paused) => gameRef.current?.setPaused(paused)}
          onResetCamera={() => gameRef.current?.resetCamera()}
          onSkipTutorial={() => gameRef.current?.skipTutorial()}
          onDefenseCommand={(command) => gameRef.current?.defenseCommand(command)}
          onSave={() => {
            void saveAndSyncCurrentPark()
          }}
          onSpeedChange={handleSpeedChange}
          onPinTimeOfDay={(label) =>
            // 取消固定不收费：为撤销收费是惩罚玩家。
            gameRef.current?.castWeatherMagic(
              { pinnedTimeOfDay: label },
              { chargeStars: label !== null && !import.meta.env.DEV },
            )
          }
          onCastWeatherMagic={(overrides) =>
            gameRef.current?.castWeatherMagic(overrides, { chargeStars: !import.meta.env.DEV })
          }
          weatherMagicUnlimited={import.meta.env.DEV}
        />
        <AudioControls themeId={theme.id} cityName={theme.branding.cityName} />
        <StoryHud onCommand={(id) => gameRef.current?.storyCommand(id)} />
        <BoatHud onRecall={() => gameRef.current?.recallBoat()} />
        <DefenseHud onCommand={(command) => gameRef.current?.defenseCommand(command)} />
        <DefenseTestEntry onCommand={(command) => gameRef.current?.defenseCommand(command)} />
        <FishBook loadEntries={loadFishBook} />
        <ThemeBook loadEntries={loadFishBook} />
        <GamepadNotice />
        <ControlsHelp />
        <FishingPanel
          onPress={() => gameRef.current?.pressFishingAction()}
          onRelease={() => gameRef.current?.releaseFishingAction()}
          onCancel={() => gameRef.current?.cancelFishing()}
          onSteer={(direction, active) => gameRef.current?.steerFishing(direction, active)}
          onOpenBox={() => gameRef.current?.openBoxAction()}
        />
        <BoxCeremony onPress={() => gameRef.current?.openBoxAction()} />
        <button
          className="theme-exit-button"
          type="button"
          disabled={exitingPark || !gameReady}
          onClick={() => void exitPark()}
        >
          {exitingPark ? '正在保存…' : '← 主题选择'}
        </button>
        <ObjectPanel
          onStartParade={(id, reverse) => gameRef.current?.startParade(id, reverse)}
          onStopParade={() => gameRef.current?.stopParade()}
          skins={theme.content?.facilitySkins}
          onSkinChange={(facilityId, skinId) =>
            gameRef.current?.setFacilitySkin(facilityId, skinId)
          }
          catalog={theme.facilities}
          onClose={() => gameRef.current?.selectFacility(null)}
          onDemolish={(facilityId) => gameRef.current?.demolishFacility(facilityId)}
          onRotate={(id, direction) => gameRef.current?.rotateFacility(id, direction)}
          onMove={(facilityId) => gameRef.current?.startMovingFacility(facilityId)}
          onRepair={(facilityId) => gameRef.current?.repairFacility(facilityId)}
          onFollow={(facilityId) => gameRef.current?.startFollowingFacility(facilityId)}
          onStopFollow={() => gameRef.current?.stopFollowing()}
        />
        {!placingObject && (
          <VisitorPanel
            definitions={theme.facilities.definitions}
            onClose={() => gameRef.current?.selectVisitor(null)}
            onFollow={(visitorId) => gameRef.current?.startFollowingVisitor(visitorId)}
            onStopFollow={() => gameRef.current?.stopFollowing()}
          />
        )}
        <DecorationPanel
          definitions={theme.content?.decorations}
          onClose={() => useGameStore.getState().setSelectedDecoration(null)}
          onMove={(id) => activeGame?.startMovingDecoration(id)}
          onRotate={(id, direction) => activeGame?.rotateDecoration(id, direction)}
          onInteract={handleDecorationInteract}
          onDemolish={handleDecorationDemolish}
        />
        {startupError && (
          <section className="error-card" role="alert">
            <strong>场景暂时无法启动</strong>
            <span>{startupError}</span>
            <button type="button" onClick={() => onExit()}>
              不保存并返回档案列表
            </button>
          </section>
        )}
        {viewing ? (
          <ViewingModeBar
            cityName={theme.branding.cityName}
            onHourChange={(hour) => viewingGame?.setViewingHour(hour)}
            onCapture={() => viewingGame?.capturePhoto() ?? Promise.resolve(null)}
            onExit={exitViewing}
          />
        ) : (
          <button
            className="viewing-mode-toggle"
            type="button"
            disabled={!gameReady}
            onClick={enterViewing}
          >
            📷 观赏
          </button>
        )}
        {/* 抽屉打开时按钮也常驻：它是抽屉的开关，再点一次收起。海防主题的抽屉里是塔防工事。 */}
        <button
          className={buildDrawerOpen ? 'build-drawer-toggle is-open' : 'build-drawer-toggle'}
          type="button"
          aria-expanded={buildDrawerOpen}
          data-tutorial-target="build-drawer-toggle"
          onClick={() => (buildDrawerOpen ? setBuildDrawerOpen(false) : openBuildDrawer())}
        >
          🔨 建造
        </button>
      </div>
      <PlacementPanel
        definitions={theme.facilities.definitions}
        decorations={theme.content?.decorations}
        onRotate={(direction) => gameRef.current?.rotateBuildPreview(direction)}
        onCancel={() => gameRef.current?.cancelBuilding()}
        onContinuous={(enabled) => gameRef.current?.setContinuousBuilding(enabled)}
      />
      {defenseMode && (
        <DefenseBuildMenu
          open={buildDrawerOpen}
          onClose={() => setBuildDrawerOpen(false)}
          onCommand={(command) => gameRef.current?.defenseCommand(command)}
        />
      )}
      {!defenseMode && (
        <BuildMenu
          catalog={theme.facilities}
          content={theme.content}
          open={buildDrawerOpen}
          onClose={() => setBuildDrawerOpen(false)}
          onCancel={() => gameRef.current?.cancelBuilding()}
          onRotate={() => gameRef.current?.rotateBuildPreview()}
          onSelectFacility={(definitionId) => {
            gameRef.current?.startBuilding(definitionId)
            setBuildDrawerOpen(false)
          }}
          onSelectDecoration={(definitionId) => {
            gameRef.current?.startBuildingDecoration(definitionId)
            setBuildDrawerOpen(false)
          }}
          onSelectRoad={(styleId) => gameRef.current?.startBuildingRoad(styleId)}
          onRemoveRoad={() => gameRef.current?.startRemovingRoad()}
          onUndo={() => gameRef.current?.undoLastBuild()}
        />
      )}
    </main>
  )
}
