import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'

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
import {
  copyDefenseCheckpoint,
  deleteDefenseCheckpoint,
} from '../themes/cliffFortress/defense/defenseSave'
import { CloudDefenseCheckpointGateway } from '../themes/cliffFortress/defense/defenseCloud'
import { THEME_CATALOG } from '../themes/themeCatalog'
import { loadThemePack, PLAYABLE_THEME_IDS } from '../themes/themeLoader'
import { groupThemeEntries } from '../themes/themeGroups'
import { evaluateThemeUnlock, type ThemeUnlockStats } from '../themes/themeUnlock'
import { AccountMenu } from '../ui/AccountMenu'
import { AccountSettingsScreen, type AccountSettingsSection } from '../ui/AccountSettingsScreen'
import { AdminOverviewScreen } from '../ui/AdminOverviewScreen'
import { LoginScreen } from '../ui/LoginScreen'
import { ModelGalleryScreen } from '../ui/ModelGalleryScreen'
import { ParkTravelOverlay } from '../ui/ParkTravelOverlay'
import { SceneEditorScreen } from '../ui/SceneEditorScreen'
import { ThemeSelectionScreen } from '../ui/ThemeSelectionScreen'
import { warmThemeCovers } from '../ui/themeCovers'
import { whenIdle } from '../ui/whenIdle'
import {
  describeParkLoadFailure,
  loadParkBundle,
  prefetchParkCode,
  type ParkBundle,
} from './parkBundle'
import type { ActivePark } from './ParkScreen'
import { clearParkResume, readParkResume, saveParkResume } from './parkResume'

const CliffCombatGallery = lazy(() =>
  import('../ui/CliffCombatGallery').then((m) => ({ default: m.CliffCombatGallery })),
)

/** 书架首屏大约露出这么多张卡片（四列两行）。 */
const SHELF_FIRST_VIEW_COVERS = 8

/** 正在去某个乐园的路上。`failure` 有值表示代码没取到，等玩家决定重试还是返回。 */
interface Travel {
  themeId: string
  failure: string | null
}

export function App() {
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
  const userId = auth.session?.user.id
  const ownerScope = userId ? `user:${userId}` : guestOwnerScope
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
  /**
   * 书架数据属于哪位玩家。只有还没有这位玩家的数据时才整页显示「正在翻开」；
   * 之后的刷新（云端列表回来、改名、令牌续期……）都在后台换数据，书架不闪、弹层不关。
   */
  const [loadedOwnerScope, setLoadedOwnerScope] = useState<string | null>(null)
  const loadedOwnerRef = useRef<string | null>(null)
  const markLoaded = useCallback((scope: string | null) => {
    loadedOwnerRef.current = scope
    setLoadedOwnerScope(scope)
  }, [])
  const refreshSeq = useRef(0)
  /** 导入、处理冲突这类必须挡住操作的过程。 */
  const [selectionBusy, setSelectionBusy] = useState(false)
  const [cloudChecking, setCloudChecking] = useState(false)
  const importingGuestRef = useRef(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [activePark, setActivePark] = useState<(ActivePark & { bundle: ParkBundle }) | null>(null)
  const [travel, setTravel] = useState<Travel | null>(null)
  /** 每次出发、取消、换账号都加一：晚到的异步结果据此知道自己已经作废。 */
  const travelSeq = useRef(0)
  const [guestImportAvailable, setGuestImportAvailable] = useState(false)
  const [manualSyncing, setManualSyncing] = useState(false)
  // 上一页因为代码没取到而刷新过来的：直接回到那座岛，不重走登录页。
  const [resume] = useState(() => readParkResume(window.sessionStorage))
  const [resumeThemeId, setResumeThemeId] = useState(resume?.themeId)
  useEffect(() => clearParkResume(window.sessionStorage), [])
  const [guestMode, setGuestMode] = useState(resume?.guest ?? false)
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
    // 几次刷新可能交错（本机一次、云端回来又一次）：只有最新的那次可以落到界面上。
    const seq = ++refreshSeq.current
    const isLatest = () => refreshSeq.current === seq
    setSelectionError(null)
    try {
      // 旧档迁移失败只提示，不连累其他乐园的列表；旧档原样留着，下次再迁。
      let migrationError: string | null = null
      await migrateLegacySaveSlots({
        ownerScope,
        themeIds: PLAYABLE_THEME_IDS,
        loadTheme: loadThemePack,
        saveRepository,
        slotRepository,
      }).catch((error: unknown) => {
        console.warn('旧存档迁移失败，保留原档', error)
        migrationError = `有一份旧存档暂时没能整理好（原档还在），请稍后刷新页面重试：${
          error instanceof Error ? error.message : '未知原因'
        }`
      })
      const ownedSlots = await slotRepository.listByOwner(ownerScope)
      const slotsByTheme: Record<string, SaveSlotSummary[]> = {}
      await Promise.all(
        PLAYABLE_THEME_IDS.map(async (themeId) => {
          const slots = ownedSlots.filter((slot) => slot.themeId === themeId && !slot.deletedAt)
          slotsByTheme[themeId] = await Promise.all(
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
      if (!isLatest()) return
      const storedProfile = await profileRepository.load()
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
      let guestImportable = false
      if (userId) {
        const importKey = `theme-park:guest-imported:${userId}:${guestOwnerScope}`
        if (!localStorage.getItem(importKey)) {
          guestImportable = (await slotRepository.listByOwner(guestOwnerScope)).some((slot) =>
            PLAYABLE_THEME_IDS.includes(slot.themeId),
          )
        }
      }
      if (!isLatest()) return
      setUnlockStats(stats)
      setProfile(loadedProfile)
      setSaveSlots(slotsByTheme)
      setGuestImportAvailable(guestImportable)
      if (migrationError) setSelectionError(migrationError)
      markLoaded(ownerScope)
    } catch (error) {
      if (!isLatest()) return
      // 换了玩家却没读出来：不能把上一位的档案留在书架上。
      if (loadedOwnerRef.current !== ownerScope) {
        setSaveSlots({})
        setProfile(createDefaultPlayerProfile())
      }
      setSelectionError(error instanceof Error ? error.message : '无法读取玩家档案')
      markLoaded(ownerScope)
    }
  }, [
    guestOwnerScope,
    markLoaded,
    ownerScope,
    profileRepository,
    saveRepository,
    slotRepository,
    userId,
  ])

  useEffect(() => {
    if (!activePark) queueMicrotask(() => void refreshSelection())
  }, [activePark, refreshSelection])

  useEffect(() => {
    if (activePark || !userId || !syncService) return
    let cancelled = false
    const refreshes = syncService.refreshThemesMetadata(ownerScope, userId, PLAYABLE_THEME_IDS)
    for (const [themeId, refresh] of refreshes) {
      cloudRefreshesRef.current.set(themeId, refresh)
      const clear = () => {
        if (cloudRefreshesRef.current.get(themeId) === refresh)
          cloudRefreshesRef.current.delete(themeId)
      }
      void refresh.then(clear, clear)
    }
    queueMicrotask(() => {
      if (!cancelled) setCloudChecking(true)
    })
    void Promise.all(refreshes.values())
      .then(() => {
        if (!cancelled) return refreshSelection()
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setSelectionError(error instanceof Error ? error.message : '读取云端乐园失败')
      })
      .finally(() => {
        if (!cancelled) setCloudChecking(false)
      })
    return () => {
      cancelled = true
      setCloudChecking(false)
    }
    // `auth.session` 换新（令牌续期、切回标签页）时有意再查一次：别的设备可能刚存过档。
  }, [activePark, auth.session, ownerScope, refreshSelection, syncService, userId])

  // 换账号：路上的行程作废。
  useEffect(
    () => () => {
      travelSeq.current += 1
    },
    [ownerScope],
  )

  const shelfReady = !activePark && loadedOwnerScope === ownerScope
  // 趁玩家还在登录页或书架上，把游戏本体取回来，点进乐园就不用等。
  useEffect(() => {
    if (activePark || auth.loading) return
    return whenIdle(() => prefetchParkCode(), shelfReady ? 300 : 2500)
  }, [activePark, auth.loading, shelfReady])

  const runManualSync = async (): Promise<void> => {
    if (!userId || !syncService || manualSyncing) return
    setManualSyncing(true)
    setSelectionError(null)
    try {
      const [syncResults] = await Promise.all([
        syncService.syncAll(ownerScope, userId, PLAYABLE_THEME_IDS),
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

  const leavePark = (): void => {
    // 刚玩过的进度要先从本机读出来，书架再出现，免得先闪一下旧数字。
    markLoaded(null)
    setActivePark(null)
  }

  const cancelTravel = (): void => {
    travelSeq.current += 1
    setTravel(null)
  }

  /**
   * 出发去一个乐园：先盖上「正在前往」，取齐代码，再执行 `arrive`（建档、读档、上锁）。
   * 代码没取到就停在失败页，不会留下空档案；取消或换账号后，晚到的结果一律丢弃。
   */
  const travelTo = async (
    themeId: string,
    arrive: (bundle: ParkBundle, isCurrent: () => boolean) => Promise<void>,
  ): Promise<void> => {
    const seq = ++travelSeq.current
    const isCurrent = () => travelSeq.current === seq
    setSelectionError(null)
    // 只在刷新回来那一次自动打开，之后从乐园回来不再弹。
    setResumeThemeId(undefined)
    setTravel({ themeId, failure: null })
    let bundle: ParkBundle
    try {
      bundle = await loadParkBundle(themeId)
    } catch (error) {
      console.warn('乐园代码载入失败', error)
      if (isCurrent()) setTravel({ themeId, failure: describeParkLoadFailure(navigator.onLine) })
      return
    }
    // If the lightweight selection refresh already knows this theme may
    // have changed, wait only for that theme before locking it for Game.
    // Offline/list failures still permit the validated local copy below.
    await cloudRefreshesRef.current.get(themeId)?.catch(() => undefined)
    if (!isCurrent()) return
    try {
      await arrive(bundle, isCurrent)
    } catch (error) {
      if (isCurrent()) setSelectionError(error instanceof Error ? error.message : '无法进入乐园')
    } finally {
      if (isCurrent()) setTravel(null)
    }
  }

  /** 先确认服务器够得着再刷新，免得把玩家丢到浏览器的断网页上。原因见 `parkResume.ts`。 */
  const retryTravel = async (themeId: string): Promise<void> => {
    const seq = ++travelSeq.current
    setTravel({ themeId, failure: null })
    const reachable = await fetch(window.location.pathname, { cache: 'no-store' }).then(
      (response) => response.ok,
      () => false,
    )
    if (travelSeq.current !== seq) return
    if (!reachable) {
      setTravel({ themeId, failure: describeParkLoadFailure(false) })
      return
    }
    saveParkResume(window.sessionStorage, { themeId, guest: guestMode && !auth.session })
    window.location.reload()
  }

  const enterPark = async (
    slot: SaveSlot,
    loadExistingSave: boolean,
    bundle: ParkBundle,
    isCurrent: () => boolean,
  ): Promise<boolean> => {
    if (slot.syncState === 'conflict') {
      throw new Error('请先处理这个乐园的存档冲突，再继续进入。')
    }
    const preparedSlot = (await slotRepository.get(ownerScope, slot.id)) ?? slot
    if (preparedSlot.syncState === 'conflict') {
      throw new Error('云端和本机都有更新，请先处理存档冲突。')
    }
    await syncService?.activateSlot(ownerScope, preparedSlot.id)
    if (!isCurrent()) {
      syncService?.deactivateSlot(ownerScope, preparedSlot.id)
      return false
    }
    try {
      const nextProfile = recordThemeVisit(await profileRepository.load(), slot.themeId)
      await profileRepository.save(nextProfile)
      setProfile(nextProfile)
    } catch (error) {
      syncService?.deactivateSlot(ownerScope, preparedSlot.id)
      throw error
    }
    setActivePark({
      themeId: slot.themeId,
      slotId: preparedSlot.id,
      saveStorageKey: getSaveSlotStorageKey(preparedSlot.ownerScope, preparedSlot.id),
      loadExistingSave,
      bundle,
    })
    return true
  }

  const createPark = (themeId: string): Promise<void> =>
    travelTo(themeId, async (bundle, isCurrent) => {
      const slot = createSaveSlot({
        ownerScope,
        themeId,
        name: createDefaultSaveSlotName(themeId),
      })
      await slotRepository.save(slot)
      const entered = await enterPark(slot, false, bundle, isCurrent)
      // 刚建好就取消了：这份空档案里什么都没有，不留在书架上。
      if (!entered) await slotRepository.delete(ownerScope, slot.id)
    })

  const getSlot = async (themeId: string, slotId: string): Promise<SaveSlot> => {
    const slot = await slotRepository.get(ownerScope, slotId)
    if (!slot || slot.themeId !== themeId) throw new Error('找不到指定的乐园')
    return slot
  }

  const continuePark = (themeId: string, slotId: string): Promise<void> =>
    travelTo(themeId, async (bundle, isCurrent) => {
      let slot = await getSlot(themeId, slotId)
      const snapshot = await localSavePersistence.loadSnapshot(
        ownerScope,
        slotId,
        getSaveSlotStorageKey(ownerScope, slotId),
      )
      if (!snapshot?.save && userId && syncService) {
        const result = await syncService.syncSlot(ownerScope, userId, slotId)
        if (result.status === 'conflict') {
          await refreshSelection()
          throw new Error('检测到云端和本机都有更新，请先选择要保留的版本。')
        }
        if (result.status === 'error') throw result.error
        slot = (await slotRepository.get(ownerScope, slotId)) ?? slot
      }
      await enterPark(slot, true, bundle, isCurrent)
    })

  const copyPark = (themeId: string, slotId: string): Promise<void> =>
    travelTo(themeId, async (bundle, isCurrent) => {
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
      const entered = await enterPark(copy, true, bundle, isCurrent)
      // 取消了进入，但副本已经建好：留在书架上。
      if (!entered) await refreshSelection()
    })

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
      const importKey = `theme-park:guest-imported:${auth.session.user.id}:${guestOwnerScope}`
      if (importingGuestRef.current || (automatic && localStorage.getItem(importKey))) return
      importingGuestRef.current = true
      setSelectionBusy(true)
      try {
        const guestSlots = await slotRepository.listByOwner(guestOwnerScope)
        for (const themeId of PLAYABLE_THEME_IDS) {
          for (const guestSlot of guestSlots.filter((slot) => slot.themeId === themeId)) {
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
        localStorage.setItem(importKey, new Date().toISOString())
        await refreshSelection()
      } catch (error) {
        setSelectionError(error instanceof Error ? error.message : '无法导入游客乐园')
      } finally {
        importingGuestRef.current = false
        setSelectionBusy(false)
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
    setSelectionBusy(true)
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
      setSelectionBusy(false)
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
        for (const themeId of PLAYABLE_THEME_IDS) {
          const slots = await slotRepository.list(ownerScope, themeId)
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

  const divingIn = loginShown && !auth.loading && (Boolean(userId) || guestMode)
  useEffect(() => {
    if (!divingIn) return
    warmThemeCovers(
      groupThemeEntries(THEME_CATALOG)
        .flatMap((group) => group.entries.map((entry) => entry.id))
        .slice(0, SHELF_FIRST_VIEW_COVERS),
    )
  }, [divingIn])

  if (auth.loading) {
    return <main className="theme-selection-loading">正在读取账号…</main>
  }

  const loginVisible = auth.passwordRecovery || (!auth.session && !guestMode)
  // 「由渲染推导的状态」：看到过登录页就记下，转场播完再清掉（React 允许在渲染里更新自己的状态）。
  if (loginVisible && !loginShown) setLoginShown(true)
  // 掉线登出时人还在乐园里：离开乐园（卸载时会释放写锁），重新登录后从书架再进。
  if (loginVisible && activePark) setActivePark(null)
  if (loginVisible && travel) setTravel(null)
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
    if (selectionBusy || loadedOwnerScope !== ownerScope) {
      return <main className="theme-selection-loading">正在翻开你的世界……</main>
    }
    return (
      <>
        <div className="home-stage" inert={travel !== null}>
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
            manualSyncing={manualSyncing || cloudChecking}
            cloudChecking={cloudChecking}
            onThemeLikely={prefetchParkCode}
            initialOpenThemeId={resumeThemeId}
          />
        </div>
        {travel && (
          <ParkTravelOverlay
            themeId={travel.themeId}
            title={THEME_CATALOG.find(({ id }) => id === travel.themeId)?.title ?? '乐园'}
            failure={travel.failure}
            onRetry={() => void retryTravel(travel.themeId)}
            onCancel={cancelTravel}
          />
        )}
        {selectionError && (
          <div className="theme-selection-error" role="alert">
            {selectionError}
          </div>
        )}
      </>
    )
  }

  const { bundle, ...park } = activePark
  return (
    <bundle.ParkScreen
      activePark={park}
      theme={bundle.theme}
      ownerScope={ownerScope}
      userId={userId}
      saveRepository={saveRepository}
      localSavePersistence={localSavePersistence}
      profileRepository={profileRepository}
      collectionService={collectionService}
      fishingCastLog={fishingCastLog}
      defenseCloudPort={defenseCloudPort}
      syncService={syncService}
      writeLockCoordinator={writeLockCoordinator}
      onExit={leavePark}
      onExitSyncError={setSelectionError}
    />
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
