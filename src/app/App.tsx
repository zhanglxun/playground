import { watchWebGLContext } from '../rendering/webglLifecycle'
import { SHINY_COLLECTION, discoveryCollection } from '../themes/shared/boatFishing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Game } from '../game/Game'
import type { GameSpeed } from '../game/GameClock'
import {
  CloudPlayerProfileGateway,
  createDefaultPlayerProfile,
  getScopedPlayerProfileKey,
  LocalStoragePlayerProfileRepository,
  mergePlayerProfiles,
  migrateLegacyPlayerProfile,
  recordThemeVisit,
  unlockThemes,
  type PlayerProfile,
  PlayerProfileSyncService,
} from '../profile'
import { useSupabaseAuth } from '../auth/useSupabaseAuth'
import {
  createSaveSlot,
  createCopiedSaveSlotName,
  createDefaultSaveSlotName,
  createParkWriteLockCoordinator,
  CloudCollectionGateway,
  CloudFishingCastGateway,
  FishingCastLog,
  CloudGameSaveGateway,
  CollectionService,
  getGuestOwnerScope,
  getSaveSlotStorageKey,
  IndexedDbCollectionEntryRepository,
  IndexedDbGameSaveRepository,
  IndexedDbLocalSavePersistence,
  IndexedDbRecoveryCandidateRepository,
  IndexedDbSaveSlotRepository,
  migrateLegacySaveSlots,
  renameSaveSlot,
  SaveSyncService,
  type GameSaveRepository,
  type ParkWriteLockPort,
  type SaveSlot,
  type SaveSlotSummary,
} from '../save'
import { getSupabaseClient } from '../supabase/client'
import { themeRegistry } from '../themes'
import { THEME_CATALOG } from '../themes/themeCatalog'
import { PlacementPanel } from '../ui/PlacementPanel'
import { BuildMenu } from '../ui/BuildMenu'
import { GamepadNotice } from '../ui/GamepadNotice'
import { ControlsHelp } from '../ui/ControlsHelp'
import { AccountMenu } from '../ui/AccountMenu'
import { AccountSettingsScreen, type AccountSettingsSection } from '../ui/AccountSettingsScreen'
import { AdminOverviewScreen } from '../ui/AdminOverviewScreen'
import { Hud } from '../ui/Hud'
import { ModelGalleryScreen } from '../ui/ModelGalleryScreen'
import { lazy, Suspense } from 'react'

const CliffCombatGallery = lazy(() =>
  import('../ui/CliffCombatGallery').then((m) => ({ default: m.CliffCombatGallery })),
)
import { SceneEditorScreen } from '../ui/SceneEditorScreen'
import { LoginScreen } from '../ui/LoginScreen'
import { DecorationPanel } from '../ui/DecorationPanel'
import { ObjectPanel } from '../ui/ObjectPanel'
import { ThemeSelectionScreen } from '../ui/ThemeSelectionScreen'
import { evaluateThemeUnlock, type ThemeUnlockStats } from '../themes/themeUnlock'
import { VisitorPanel } from '../ui/VisitorPanel'
import { BoatHud } from '../ui/BoatHud'
import { StoryHud } from '../ui/StoryHud'
import {
  copyDefenseCheckpoint,
  deleteDefenseCheckpoint,
} from '../themes/cliffFortress/defense/defenseSave'
import { CloudDefenseCheckpointGateway } from '../themes/cliffFortress/defense/defenseCloud'
import { DefenseBuildMenu, DefenseHud } from '../ui/DefenseHud'
import { DefenseTestEntry } from '../ui/DefenseTestBench'
import { FishBook } from '../ui/FishBook'
import { ThemeBook } from '../ui/ThemeBook'
import { FishingPanel } from '../ui/FishingPanel'
import { BoxCeremony } from '../ui/BoxCeremony'
import { loadBlindBox, saveBlindBox } from '../ui/blindBoxStore'
import { AudioControls } from '../ui/AudioControls'
import { ViewingModeBar } from '../ui/ViewingModeBar'
import { useGameStore } from '../store/gameStore'

interface ActivePark {
  themeId: string
  slotId: string
  saveStorageKey: string
  loadExistingSave: boolean
}

export function App() {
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
  const cloudRefreshesRef = useRef(new Map<string, Promise<void>>())
  const auth = useSupabaseAuth()
  const [saveRepository] = useState<GameSaveRepository>(() => new IndexedDbGameSaveRepository())
  const [slotRepository] = useState(() => new IndexedDbSaveSlotRepository())
  const [localSavePersistence] = useState(() => new IndexedDbLocalSavePersistence())
  const [recoveryCandidateRepository] = useState(() => new IndexedDbRecoveryCandidateRepository())
  const [writeLockCoordinator] = useState<ParkWriteLockPort>(() => createParkWriteLockCoordinator())
  const syncService = useMemo(() => {
    const client = getSupabaseClient()
    return client
      ? new SaveSyncService(
          saveRepository,
          slotRepository,
          new CloudGameSaveGateway(client),
          recoveryCandidateRepository,
          localSavePersistence,
          writeLockCoordinator,
        )
      : null
  }, [
    saveRepository,
    slotRepository,
    recoveryCandidateRepository,
    localSavePersistence,
    writeLockCoordinator,
  ])
  // 图鉴：每个乐园一本，本机先写，登录后按条目和云端合并（`collection_entries`）。
  const [collectionService] = useState(() => {
    const client = getSupabaseClient()
    return new CollectionService(
      new IndexedDbCollectionEntryRepository(),
      client ? new CloudCollectionGateway(client) : null,
    )
  })
  // 挥杆日志（规划 1.13.0 T0）：本机先记，登录账号的批量传到 `fishing_casts`；游客只记本机。
  const [fishingCastLog] = useState(() => {
    const client = getSupabaseClient()
    return new FishingCastLog(
      typeof localStorage === 'undefined' ? null : localStorage,
      client ? new CloudFishingCastGateway(client) : null,
    )
  })
  // 海防云存档（`defense_checkpoints`）：只在登录后启用。
  const [defenseCloudGateway] = useState(() => {
    const client = getSupabaseClient()
    return client ? new CloudDefenseCheckpointGateway(client) : null
  })
  const defenseCloudPort = auth.session ? defenseCloudGateway : null
  const [guestOwnerScope] = useState(() => {
    const scope = getGuestOwnerScope()
    migrateLegacyPlayerProfile(localStorage, scope)
    return scope
  })
  const ownerScope = auth.session ? `user:${auth.session.user.id}` : guestOwnerScope
  const profileRepository = useMemo(
    () =>
      new LocalStoragePlayerProfileRepository(localStorage, getScopedPlayerProfileKey(ownerScope)),
    [ownerScope],
  )
  const profileSyncService = useMemo(() => {
    const client = getSupabaseClient()
    return client
      ? new PlayerProfileSyncService(profileRepository, new CloudPlayerProfileGateway(client))
      : null
  }, [profileRepository])
  const [profile, setProfile] = useState<PlayerProfile>(createDefaultPlayerProfile)
  const [saveSlots, setSaveSlots] = useState<Record<string, SaveSlotSummary[] | undefined>>({})
  const [selectionLoading, setSelectionLoading] = useState(true)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [activePark, setActivePark] = useState<ActivePark | null>(null)
  // 图鉴读当前乐园那一本；进乐园前没有可读的。
  const activeSlotId = activePark?.slotId
  const loadFishBook = useCallback(
    async () => (activeSlotId ? collectionService.list(ownerScope, activeSlotId) : []),
    [activeSlotId, collectionService, ownerScope],
  )
  const [startupError, setStartupError] = useState<string | null>(null)
  const [buildDrawerOpen, setBuildDrawerOpen] = useState(false)
  // 观赏模式记的是「哪一局游戏」在观赏：换乐园后旧实例不再等于 activeGame，自然退出，
  // 不需要额外的 effect 去复位。
  const [viewingGame, setViewingGame] = useState<Game | null>(null)
  const [gameReady, setGameReady] = useState(false)
  const [webglLost, setWebglLost] = useState(false)
  const [exitingPark, setExitingPark] = useState(false)
  const [guestImportAvailable, setGuestImportAvailable] = useState(false)
  const [manualSyncing, setManualSyncing] = useState(false)
  const [guestMode, setGuestMode] = useState(false)
  // 登录页：成功后先播「俯冲入岛」再进选场景页。只在确实看过登录页时才播——
  // 刷新后直接恢复会话的老用户不该再等一遍转场。
  const [loginShown, setLoginShown] = useState(false)
  const handleLoginFinished = useCallback(() => setLoginShown(false), [])
  const [showAdminOverview, setShowAdminOverview] = useState(false)
  const [showModelGallery, setShowModelGallery] = useState(false)
  const [showCombatGallery, setShowCombatGallery] = useState(false)
  const [showSceneEditor, setShowSceneEditor] = useState(false)
  const [accountSettingsSection, setAccountSettingsSection] =
    useState<AccountSettingsSection | null>(null)
  /** 未解锁卡片的进度数据。和 `saveSlots` 一起在 `refreshSelection` 里算出来。 */
  const [unlockStats, setUnlockStats] = useState<ThemeUnlockStats>({
    bestParkCoins: 0,
    themesVisited: 0,
  })

  const refreshSelection = useCallback(async () => {
    setSelectionLoading(true)
    setSelectionError(null)
    try {
      const storedProfile = await profileRepository.load()
      await migrateLegacySaveSlots({
        ownerScope,
        themes: themeRegistry.list(),
        saveRepository,
        slotRepository,
      })
      const slotsByTheme: Record<string, SaveSlotSummary[]> = {}
      await Promise.all(
        themeRegistry.list().map(async (theme) => {
          const slots = (await slotRepository.list(ownerScope, theme.id)).filter(
            (slot) => !slot.deletedAt,
          )
          slotsByTheme[theme.id] = await Promise.all(
            slots.map(async (slot) => {
              if (slot.hasPayload && slot.summary) return { ...slot, save: null }
              try {
                const save = await saveRepository.load(
                  getSaveSlotStorageKey(slot.ownerScope, slot.id),
                )
                const updatedSlot = save
                  ? {
                      ...slot,
                      updatedAt: save.savedAt,
                      hasPayload: true,
                      summary: { coins: save.resources.coins, savedAt: save.savedAt },
                    }
                  : slot
                if (save) {
                  await slotRepository.update(slot.ownerScope, slot.id, (current) => ({
                    ...current,
                    updatedAt:
                      current.localRevision === slot.localRevision
                        ? save.savedAt
                        : current.updatedAt,
                    hasPayload: true,
                    summary: { coins: save.resources.coins, savedAt: save.savedAt },
                  }))
                }
                return { ...updatedSlot, save }
              } catch (error) {
                return {
                  ...slot,
                  save: null,
                  error: error instanceof Error ? error.message : '无法读取乐园存档',
                }
              }
            }),
          )
        }),
      )
      // —— 解锁判定。**必须放在这里**，不能放在读档之前：判据要用刚算出来的
      // `slotsByTheme`。只读摘要里的金币，不碰存档正文（选择页的快路径，见 D5）。
      const stats: ThemeUnlockStats = {
        bestParkCoins: Object.values(slotsByTheme)
          .flat()
          .reduce((best, slot) => Math.max(best, slot.summary?.coins ?? 0), 0),
        themesVisited: storedProfile.passportStamps.length,
      }
      const loadedProfile = unlockThemes(
        storedProfile,
        THEME_CATALOG.filter(
          (entry) =>
            entry.availability === 'playable' && evaluateThemeUnlock(entry.unlock, stats).unlocked,
        ).map(({ id }) => id),
      )
      await profileRepository.save(loadedProfile)
      setUnlockStats(stats)
      setProfile(loadedProfile)
      setSaveSlots(slotsByTheme)
      if (auth.session) {
        const importKey = `theme-park:guest-imported:${auth.session.user.id}:${guestOwnerScope}`
        const guestSlotCounts = await Promise.all(
          themeRegistry
            .list()
            .map((theme) =>
              slotRepository.list(guestOwnerScope, theme.id).then((slots) => slots.length),
            ),
        )
        setGuestImportAvailable(!localStorage.getItem(importKey) && guestSlotCounts.some(Boolean))
      } else {
        setGuestImportAvailable(false)
      }
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法读取玩家档案')
    } finally {
      setSelectionLoading(false)
    }
  }, [auth.session, guestOwnerScope, ownerScope, profileRepository, saveRepository, slotRepository])

  useEffect(() => {
    if (!activePark) queueMicrotask(() => void refreshSelection())
  }, [activePark, refreshSelection])

  useEffect(() => {
    const userId = auth.session?.user.id
    if (activePark || !userId || !syncService) return
    let cancelled = false
    const refreshes = themeRegistry.list().map((theme) => {
      const refresh = syncService.refreshThemeMetadata(ownerScope, userId, theme.id)
      cloudRefreshesRef.current.set(theme.id, refresh)
      const clear = () => {
        if (cloudRefreshesRef.current.get(theme.id) === refresh)
          cloudRefreshesRef.current.delete(theme.id)
      }
      void refresh.then(clear, clear)
      return refresh
    })
    void Promise.all(refreshes)
      .then(() => {
        if (!cancelled) return refreshSelection()
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setSelectionError(error instanceof Error ? error.message : '读取云端乐园失败')
      })
    return () => {
      cancelled = true
    }
  }, [activePark, auth.session?.user.id, ownerScope, refreshSelection, syncService])

  useEffect(() => {
    if (!activePark) return
    const canvas = canvasRef.current
    if (!canvas) return
    const theme = themeRegistry.get(activePark.themeId)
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

  const runManualSync = async (): Promise<void> => {
    const userId = auth.session?.user.id
    if (!userId || !syncService || manualSyncing) return
    setManualSyncing(true)
    setSelectionError(null)
    try {
      const [syncResults] = await Promise.all([
        syncService.syncAll(
          ownerScope,
          userId,
          themeRegistry.list().map(({ id }) => id),
        ),
        profileSyncService?.sync(userId),
      ])
      await refreshSelection()
      const failed = syncResults.find((result) => result.status === 'error')
      if (failed?.status === 'error') setSelectionError(failed.error.message)
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '云同步失败')
    } finally {
      setManualSyncing(false)
    }
  }

  const enterPark = async (slot: SaveSlot, loadExistingSave: boolean): Promise<void> => {
    setSelectionError(null)
    try {
      if (slot.syncState === 'conflict') {
        throw new Error('请先处理这个乐园的存档冲突，再继续进入。')
      }
      const theme = themeRegistry.get(slot.themeId)
      // If the lightweight selection refresh already knows this theme may
      // have changed, wait only for that theme before locking it for Game.
      // Offline/list failures still permit the validated local copy below.
      await cloudRefreshesRef.current.get(theme.id)?.catch(() => undefined)
      const preparedSlot = (await slotRepository.get(ownerScope, slot.id)) ?? slot
      if (preparedSlot.syncState === 'conflict') {
        throw new Error('云端和本机都有更新，请先处理存档冲突。')
      }
      const nextProfile = recordThemeVisit(profile, theme.id)
      await profileRepository.save(nextProfile)
      await syncService?.activateSlot(ownerScope, preparedSlot.id)
      setProfile(nextProfile)
      setStartupError(null)
      setGameReady(false)
      setBuildDrawerOpen(false)
      setActivePark({
        themeId: theme.id,
        slotId: preparedSlot.id,
        saveStorageKey: getSaveSlotStorageKey(preparedSlot.ownerScope, preparedSlot.id),
        loadExistingSave,
      })
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法进入主题乐园')
    }
  }

  const createPark = async (themeId: string): Promise<void> => {
    try {
      const slot = createSaveSlot({
        ownerScope,
        themeId,
        name: createDefaultSaveSlotName(themeId),
      })
      await slotRepository.save(slot)
      await enterPark(slot, false)
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法新建乐园')
    }
  }

  const getSlot = async (themeId: string, slotId: string): Promise<SaveSlot> => {
    const slot = await slotRepository.get(ownerScope, slotId)
    if (!slot || slot.themeId !== themeId) throw new Error('找不到指定的乐园')
    return slot
  }

  const continuePark = async (themeId: string, slotId: string): Promise<void> => {
    try {
      let slot = await getSlot(themeId, slotId)
      const snapshot = await localSavePersistence.loadSnapshot(
        ownerScope,
        slotId,
        getSaveSlotStorageKey(ownerScope, slotId),
      )
      if (!snapshot?.save && auth.session?.user.id && syncService) {
        const userId = auth.session.user.id
        const result = await syncService.syncSlot(ownerScope, userId, slotId)
        if (result.status === 'conflict') {
          await refreshSelection()
          throw new Error('检测到云端和本机都有更新，请先选择要保留的版本。')
        }
        if (result.status === 'error') throw result.error
        slot = (await slotRepository.get(ownerScope, slotId)) ?? slot
      }
      await enterPark(slot, true)
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法进入乐园')
    }
  }

  const copyPark = async (themeId: string, slotId: string): Promise<void> => {
    try {
      const slot = await getSlot(themeId, slotId)
      const sourceSave = await saveRepository.load(getSaveSlotStorageKey(slot.ownerScope, slot.id))
      if (!sourceSave) throw new Error('找不到可复制的乐园进度')

      // 图鉴独立于存档同步；复制前先拉齐云端，避免只复制了本机的空缓存。
      if (auth.session) {
        const result = await collectionService.sync(slot.ownerScope, slot.id)
        if (result.status === 'error')
          throw new Error(`无法同步源乐园的图鉴，请稍后重试：${result.error.message}`)
        if (result.status === 'unavailable')
          throw new Error('图鉴云同步暂不可用，请稍后重试复制乐园')
      }

      const siblingSlots = await slotRepository.list(ownerScope, themeId)
      const copy = createSaveSlot({
        ownerScope,
        themeId,
        name: createCopiedSaveSlotName(
          slot.name,
          siblingSlots
            .filter((candidate) => !candidate.deletedAt)
            .map((candidate) => candidate.name),
        ),
      })
      const copiedSave = structuredClone(sourceSave)
      copiedSave.savedAt = copy.updatedAt

      await slotRepository.save(copy)
      await saveRepository.save(getSaveSlotStorageKey(copy.ownerScope, copy.id), copiedSave)
      copyDefenseCheckpoint(
        localStorage,
        getSaveSlotStorageKey(slot.ownerScope, slot.id),
        getSaveSlotStorageKey(copy.ownerScope, copy.id),
      )
      await collectionService.copy(slot.ownerScope, slot.id, copy.ownerScope, copy.id)
      if (auth.session && syncService) {
        const result = await syncService.syncSlot(ownerScope, auth.session.user.id, copy.id)
        if (result.status === 'error')
          setSelectionError(`副本已保存在本机：${result.error.message}`)
      }
      await enterPark(copy, true)
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法复制乐园')
    }
  }

  const renamePark = async (themeId: string, slotId: string, name: string): Promise<void> => {
    try {
      const slot = await getSlot(themeId, slotId)
      if (name.trim() === slot.name) return
      const renamed = await slotRepository.update(ownerScope, slotId, (current) =>
        renameSaveSlot(current, name),
      )
      if (!renamed) throw new Error('找不到需要重命名的乐园')
      // A rename is visible immediately after this targeted sync settles. It
      // uses the metadata-only cloud write, so gameplay data is never resent.
      if (auth.session && syncService) {
        const result = await syncService.syncSlot(ownerScope, auth.session.user.id, slotId)
        if (result.status === 'error') setSelectionError(result.error.message)
        if (result.status === 'conflict') {
          setSelectionError('名称已保存到本机，但云端有更新，请处理存档冲突。')
        }
      }
      await refreshSelection()
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法重命名乐园')
    }
  }

  const deletePark = async (themeId: string, slotId: string): Promise<void> => {
    try {
      const slot = await getSlot(themeId, slotId)
      if (!window.confirm(`确定删除“${slot.name}”吗？本机进度将被删除。`)) return
      await saveRepository.delete(getSaveSlotStorageKey(slot.ownerScope, slot.id))
      deleteDefenseCheckpoint(localStorage, getSaveSlotStorageKey(slot.ownerScope, slot.id))
      // 图鉴跟着乐园走：本机这一本清掉；云端那本由 deleted_at 触发器删。
      await collectionService.clear(slot.ownerScope, slot.id)
      if (auth.session && slot.ownerScope === ownerScope) {
        await slotRepository.update(ownerScope, slot.id, (current) => ({
          ...current,
          deletedAt: new Date().toISOString(),
          dirty: true,
          localRevision: current.localRevision + 1,
          syncState: 'pending-delete',
        }))
        void syncService?.syncSlot(ownerScope, auth.session.user.id, slot.id).then((result) => {
          if (result.status === 'error') setSelectionError(result.error.message)
        })
      } else {
        await slotRepository.delete(ownerScope, slot.id)
      }
      await refreshSelection()
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法删除乐园')
    }
  }

  const importGuestParks = useCallback(
    async (automatic = false): Promise<void> => {
      if (!auth.session || !guestImportAvailable) return
      if (
        !automatic &&
        !window.confirm('把本机游客乐园复制到当前云同步账号吗？游客原件会继续保留。')
      ) {
        return
      }
      setSelectionLoading(true)
      try {
        for (const theme of themeRegistry.list()) {
          const guestSlots = await slotRepository.list(guestOwnerScope, theme.id)
          for (const guestSlot of guestSlots) {
            const accountSlot = createSaveSlot({
              ownerScope,
              themeId: guestSlot.themeId,
              name: guestSlot.name,
            })
            const guestSave = await saveRepository.load(
              getSaveSlotStorageKey(guestSlot.ownerScope, guestSlot.id),
            )
            await slotRepository.save(accountSlot)
            await collectionService.copy(
              guestSlot.ownerScope,
              guestSlot.id,
              accountSlot.ownerScope,
              accountSlot.id,
            )
            if (guestSave) {
              await saveRepository.save(
                getSaveSlotStorageKey(accountSlot.ownerScope, accountSlot.id),
                guestSave,
              )
            }
          }
        }
        const guestProfileRepository = new LocalStoragePlayerProfileRepository(
          localStorage,
          getScopedPlayerProfileKey(guestOwnerScope),
        )
        const mergedProfile = mergePlayerProfiles(
          await profileRepository.load(),
          await guestProfileRepository.load(),
        )
        await profileRepository.save(mergedProfile)
        localStorage.setItem(
          `theme-park:guest-imported:${auth.session.user.id}:${guestOwnerScope}`,
          new Date().toISOString(),
        )
        await refreshSelection()
      } catch (error) {
        setSelectionError(error instanceof Error ? error.message : '无法导入游客乐园')
      } finally {
        setSelectionLoading(false)
      }
    },
    [
      auth.session,
      collectionService,
      guestImportAvailable,
      guestOwnerScope,
      ownerScope,
      profileRepository,
      refreshSelection,
      saveRepository,
      slotRepository,
    ],
  )

  const resolveConflict = async (
    themeId: string,
    slotId: string,
    choice: 'local' | 'cloud' | 'both',
  ): Promise<void> => {
    const userId = auth.session?.user.id
    if (!userId || !syncService) return
    setSelectionLoading(true)
    setSelectionError(null)
    try {
      await getSlot(themeId, slotId)
      if (choice === 'local') {
        await syncService.resolveConflictWithLocal(ownerScope, userId, slotId)
      } else if (choice === 'cloud') {
        await syncService.resolveConflictWithCloud(ownerScope, userId, slotId)
      } else {
        await syncService.resolveConflictKeepingBoth(ownerScope, userId, slotId)
      }
      await refreshSelection()
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '无法处理存档冲突')
    } finally {
      setSelectionLoading(false)
    }
  }

  const exitPark = async (): Promise<void> => {
    if (exitingPark || !gameReady) return
    setExitingPark(true)
    const game = gameRef.current
    game?.setPaused(true)
    game?.setAutosaveSuspended(true)
    try {
      await game?.requestSaveGame()
      const syncTarget = activePark
      setActivePark(null)
      if (auth.session && activePark && syncService) {
        const userId = auth.session.user.id
        // Navigation waits only for the final local IDB commit. Persistent
        // dirty state lets this upload survive the game component's teardown.
        void syncService
          .syncSlot(ownerScope, userId, syncTarget!.slotId)
          .then((result) => {
            if (result.status === 'error') setSelectionError(result.error.message)
          })
          .catch((error: unknown) => {
            setSelectionError(error instanceof Error ? error.message : '云同步失败')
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

  useEffect(() => {
    const userId = auth.session?.user.id
    if (!userId || !syncService) return
    let running = false
    const failures = new Map<string, number>()
    const retryAfter = new Map<string, number>()
    const terminalCodes = new Set(['cloud-payload-too-large', '42501', '401', '403'])
    const drainDirty = async () => {
      if (running || !navigator.onLine) return
      running = true
      try {
        for (const theme of themeRegistry.list()) {
          const slots = await slotRepository.list(ownerScope, theme.id)
          for (const slot of slots) {
            if (
              !slot.dirty ||
              slot.syncState === 'conflict' ||
              (slot.lastSyncErrorCode && terminalCodes.has(slot.lastSyncErrorCode))
            )
              continue
            if ((retryAfter.get(slot.id) ?? 0) > Date.now()) continue
            const result = await syncService.syncSlot(ownerScope, userId, slot.id)
            if (result.status === 'error') {
              const count = (failures.get(slot.id) ?? 0) + 1
              failures.set(slot.id, count)
              retryAfter.set(slot.id, Date.now() + Math.min(30_000 * 2 ** (count - 1), 15 * 60_000))
            } else {
              failures.delete(slot.id)
              retryAfter.delete(slot.id)
            }
          }
        }
      } finally {
        running = false
      }
    }
    const timer = window.setInterval(() => void drainDirty(), 60_000)
    window.addEventListener('online', drainDirty)
    void drainDirty()
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', drainDirty)
    }
  }, [auth.session?.user.id, ownerScope, slotRepository, syncService])

  useEffect(() => {
    if (!auth.session || activePark || !guestImportAvailable) return
    const importTimer = window.setTimeout(() => void importGuestParks(true), 0)
    return () => window.clearTimeout(importTimer)
  }, [activePark, auth.session, guestImportAvailable, importGuestParks])

  if (auth.loading) {
    return <main className="theme-selection-loading">正在读取账号…</main>
  }

  const loginVisible = auth.passwordRecovery || (!auth.session && !guestMode)
  // 「由渲染推导的状态」：看到过登录页就记下，转场播完再清掉（React 允许在渲染里更新自己的状态）。
  if (loginVisible && !loginShown) setLoginShown(true)
  if (loginVisible || loginShown) {
    return (
      <LoginScreen
        auth={auth}
        onTryGuest={() => setGuestMode(true)}
        signedIn={!loginVisible}
        onFinished={handleLoginFinished}
      />
    )
  }

  if (!activePark && accountSettingsSection && auth.session) {
    const metadataName = auth.session.user.user_metadata?.display_name
    const displayName =
      typeof metadataName === 'string' && metadataName.trim()
        ? metadataName.trim()
        : getDefaultDisplayName(auth.session.user.email)
    return (
      <AccountSettingsScreen
        displayName={displayName}
        email={auth.session.user.email}
        initialSection={accountSettingsSection}
        onBack={() => setAccountSettingsSection(null)}
        onUpdatePassword={auth.updatePassword}
        onUpdateProfile={auth.updateProfile}
      />
    )
  }

  if (!activePark && showAdminOverview && auth.session && auth.isAdmin) {
    return <AdminOverviewScreen onBack={() => setShowAdminOverview(false)} />
  }

  if (!activePark && showModelGallery && auth.session && auth.isAdmin) {
    return <ModelGalleryScreen onBack={() => setShowModelGallery(false)} />
  }

  if (!activePark && showCombatGallery && auth.session && auth.isAdmin) {
    return (
      <div className="model-gallery-screen">
        <button
          type="button"
          className="model-gallery-back"
          onClick={() => setShowCombatGallery(false)}
        >
          ← 返回
        </button>
        <Suspense fallback={<p>正在加载崖岛战斗模型画廊…</p>}>
          <CliffCombatGallery />
        </Suspense>
      </div>
    )
  }

  if (!activePark && showSceneEditor && auth.session && auth.isAdmin) {
    return <SceneEditorScreen onBack={() => setShowSceneEditor(false)} />
  }

  if (!activePark) {
    if (selectionLoading) {
      return <main className="theme-selection-loading">正在翻开你的世界……</main>
    }
    return (
      <>
        <ThemeSelectionScreen
          entries={THEME_CATALOG}
          profile={profile}
          unlockStats={unlockStats}
          accountMenu={
            auth.session ? (
              <AccountMenu
                email={auth.session.user.email}
                displayName={getSessionDisplayName(
                  auth.session.user.email,
                  auth.session.user.user_metadata,
                )}
                isAdmin={auth.isAdmin}
                onOpenAccountSettings={() => setAccountSettingsSection('account')}
                onOpenSystemSettings={() => setAccountSettingsSection('system')}
                onOpenAdmin={() => {
                  setAccountSettingsSection(null)
                  setShowAdminOverview(true)
                }}
                onOpenModelGallery={() => {
                  setAccountSettingsSection(null)
                  setShowModelGallery(true)
                }}
                onOpenCombatGallery={() => {
                  setAccountSettingsSection(null)
                  setShowCombatGallery(true)
                }}
                onOpenSceneEditor={() => {
                  setAccountSettingsSection(null)
                  setShowSceneEditor(true)
                }}
                onSignOut={() => {
                  setGuestMode(false)
                  setShowAdminOverview(false)
                  setShowModelGallery(false)
                  setShowCombatGallery(false)
                  setShowSceneEditor(false)
                  setAccountSettingsSection(null)
                  void auth.signOut()
                }}
              />
            ) : undefined
          }
          saveSlots={saveSlots}
          onContinue={(themeId, slotId) => void continuePark(themeId, slotId)}
          onNew={(themeId) => void createPark(themeId)}
          onRename={(themeId, slotId, name) => renamePark(themeId, slotId, name)}
          onDelete={(themeId, slotId) => void deletePark(themeId, slotId)}
          onResolveConflict={(themeId, slotId, choice) =>
            void resolveConflict(themeId, slotId, choice)
          }
          onCopy={(themeId, slotId) => void copyPark(themeId, slotId)}
          onManualSync={auth.session ? () => void runManualSync() : undefined}
          manualSyncing={manualSyncing}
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
  const saveAndSyncCurrentPark = async (): Promise<void> => {
    const game = gameRef.current
    game?.setAutosaveSuspended(true)
    try {
      await game?.requestSaveGame()
      if (auth.session && syncService) {
        const userId = auth.session.user.id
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
          aria-label={activeTheme.branding.sceneAriaLabel}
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
          branding={activeTheme.branding}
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
        <AudioControls themeId={activeTheme.id} cityName={activeTheme.branding.cityName} />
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
          skins={activeTheme.content?.facilitySkins}
          onSkinChange={(facilityId, skinId) =>
            gameRef.current?.setFacilitySkin(facilityId, skinId)
          }
          catalog={activeTheme.facilities}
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
            definitions={activeTheme.facilities.definitions}
            onClose={() => gameRef.current?.selectVisitor(null)}
            onFollow={(visitorId) => gameRef.current?.startFollowingVisitor(visitorId)}
            onStopFollow={() => gameRef.current?.stopFollowing()}
          />
        )}
        <DecorationPanel
          definitions={activeTheme.content?.decorations}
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
            <button type="button" onClick={() => setActivePark(null)}>
              不保存并返回档案列表
            </button>
          </section>
        )}
        {viewing ? (
          <ViewingModeBar
            cityName={activeTheme.branding.cityName}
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
        definitions={activeTheme.facilities.definitions}
        decorations={activeTheme.content?.decorations}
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
          catalog={activeTheme.facilities}
          content={activeTheme.content}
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

function getSessionDisplayName(email: string | undefined, userMetadata: unknown): string {
  const displayName =
    userMetadata &&
    typeof userMetadata === 'object' &&
    'display_name' in userMetadata &&
    typeof userMetadata.display_name === 'string'
      ? userMetadata.display_name.trim()
      : ''
  return displayName || getDefaultDisplayName(email)
}

function getDefaultDisplayName(email: string | undefined): string {
  return email?.split('@')[0] || '乐园玩家'
}
