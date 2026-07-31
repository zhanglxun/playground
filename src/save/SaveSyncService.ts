import type { GameSaveRepository } from './GameSaveRepository'
import { hashGameSave } from './GameSaveHash'
import {
  CloudSaveError,
  type CloudSaveRecord,
  type CloudSaveSummary,
  type CloudSaveWrite,
} from './CloudGameSaveGateway'
import { createRecoveryCandidate } from './RecoveryCandidate'
import type { RecoveryCandidateRepository } from './RecoveryCandidateRepository'
import { createSaveSlot, getSaveSlotStorageKey, type SaveSlot } from './SaveSlot'
import type { SaveSlotRepository } from './SaveSlotRepository'

export type SaveSyncResult =
  | { status: 'synced'; slot: SaveSlot }
  | { status: 'skipped'; slot: SaveSlot }
  | { status: 'conflict'; slot: SaveSlot; remote: CloudSaveRecord }
  | { status: 'error'; slot: SaveSlot; error: Error }

export interface CloudGameSavePort {
  list(themeId: string): Promise<CloudSaveSummary[]>
  load(slotId: string): Promise<CloudSaveRecord | null>
  insert(write: CloudSaveWrite): Promise<CloudSaveRecord>
  conditionalUpdate(write: CloudSaveWrite, baseRevision: number): Promise<CloudSaveRecord | null>
}

export class SaveSyncService {
  /**
   * Serializes every slot-mutating operation (sync + all three conflict
   * resolutions) per slotId. Without this, the 3-minute background sync, the
   * 保存游戏 button, exit-park, and delete can all fire syncSlot for the same
   * slot within milliseconds of each other; each reads local/remote state
   * independently, and the interleaving produces spurious "conflict" results
   * even on a single device with nobody else touching the save. Queuing
   * guarantees each operation starts from state the previous one finished
   * writing, so there's no window left to race in.
   */
  private readonly slotLocks = new Map<string, Promise<unknown>>()

  constructor(
    private readonly localSaves: GameSaveRepository,
    private readonly localSlots: SaveSlotRepository,
    private readonly cloud: CloudGameSavePort,
    private readonly recoveryCandidates: RecoveryCandidateRepository,
  ) {}

  async syncAll(ownerScope: string, userId: string, themeIds: readonly string[]): Promise<void> {
    this.assertOwner(ownerScope, userId)
    for (const themeId of themeIds) {
      await this.downloadNewRemoteSlots(ownerScope, themeId)
      const localSlots = await this.localSlots.list(ownerScope, themeId)
      for (const slot of localSlots) await this.syncSlot(ownerScope, userId, slot.id)
    }
  }

  /**
   * Pulls in parks that exist in the cloud for this theme but not locally yet
   * (e.g. created on another device). Deliberately not part of syncSlot —
   * that runs on frequent, chatty paths (3-minute timer, save button) where
   * an extra cloud.list() per call isn't worth it. Callers should invoke
   * this at infrequent, meaningful moments instead (manual sync, exiting a
   * park back to the theme list).
   */
  async downloadNewRemoteSlots(ownerScope: string, themeId: string): Promise<void> {
    const remoteSlots = await this.cloud.list(themeId)
    await this.downloadRemoteOnly(ownerScope, remoteSlots)
  }

  async syncSlot(ownerScope: string, userId: string, slotId: string): Promise<SaveSyncResult> {
    return this.withSlotLock(slotId, () => this.performSyncSlot(ownerScope, userId, slotId))
  }

  private async performSyncSlot(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<SaveSyncResult> {
    this.assertOwner(ownerScope, userId)
    const slot = await this.localSlots.get(ownerScope, slotId)
    if (!slot) throw new Error('找不到需要同步的乐园')
    const syncing = { ...slot, syncState: 'syncing' as const, lastSyncErrorCode: undefined }
    await this.localSlots.save(syncing)
    // 只有这个乐园干净地同步完成（没有待处理冲突），才清掉上一次冲突解决时
    // 留下的短期恢复候选——正好对应 design §8.6"至少保留到下一次成功同步"。
    const synced = async (settledSlot: SaveSlot): Promise<SaveSyncResult> => {
      await this.recoveryCandidates.clear(ownerScope, settledSlot.id)
      return { status: 'synced', slot: settledSlot }
    }
    try {
      const storageKey = getSaveSlotStorageKey(ownerScope, slot.id)
      const localSave = slot.deletedAt ? null : await this.localSaves.load(storageKey)
      if (!slot.deletedAt && !localSave) return { status: 'skipped', slot }
      const localHash = localSave ? await hashGameSave(localSave) : null
      const remote = await this.cloud.load(slot.id)

      if (!remote) {
        const inserted = await this.cloud.insert({
          slot,
          userId,
          payload: localSave,
          payloadHash: localHash,
        })
        return synced(await this.acceptRemoteMetadata(slot, inserted))
      }

      if (remote.payloadHash === localHash && remote.deletedAt === (slot.deletedAt ?? null)) {
        return synced(await this.acceptRemoteMetadata(slot, remote))
      }

      const dirty = slot.dirty !== false
      if (!dirty) {
        const downloaded = await this.acceptRemoteContent(slot, remote)
        return synced(downloaded)
      }

      if (slot.cloudRevision === remote.revision) {
        const updated = await this.cloud.conditionalUpdate(
          { slot, userId, payload: localSave, payloadHash: localHash },
          remote.revision,
        )
        if (updated) {
          return synced(await this.acceptRemoteMetadata(slot, updated))
        }
      }

      const latest = await this.cloud.load(slot.id)
      if (latest?.payloadHash === localHash && latest.deletedAt === (slot.deletedAt ?? null)) {
        return synced(await this.acceptRemoteMetadata(slot, latest))
      }
      if (!latest) throw new Error('云端乐园在同步过程中消失')
      const conflict = { ...slot, syncState: 'conflict' as const }
      await this.localSlots.save(conflict)
      return { status: 'conflict', slot: conflict, remote: latest }
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error('云同步失败')
      const failed = {
        ...slot,
        syncState: 'error' as const,
        lastSyncErrorCode:
          normalized instanceof CloudSaveError ? normalized.code : 'cloud-sync-failed',
      }
      await this.localSlots.save(failed)
      return { status: 'error', slot: failed, error: normalized }
    }
  }

  async resolveConflictWithCloud(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<SaveSlot> {
    return this.withSlotLock(slotId, () =>
      this.performResolveConflictWithCloud(ownerScope, userId, slotId),
    )
  }

  private async performResolveConflictWithCloud(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<SaveSlot> {
    this.assertOwner(ownerScope, userId)
    const slot = await this.requireSlot(ownerScope, slotId)
    const remote = await this.cloud.load(slotId)
    if (!remote) throw new Error('云端冲突版本不存在')
    // 即将被云端版本覆盖的本机内容，玩家确认前必须仍可恢复（design §8.6）。
    const localSave = slot.deletedAt
      ? null
      : await this.localSaves.load(getSaveSlotStorageKey(ownerScope, slotId))
    if (localSave) {
      await this.recoveryCandidates.save(
        createRecoveryCandidate({ ownerScope, slotId, source: 'local', payload: localSave }),
      )
    }
    return this.acceptRemoteContent(slot, remote)
  }

  async resolveConflictWithLocal(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<SaveSlot> {
    return this.withSlotLock(slotId, () =>
      this.performResolveConflictWithLocal(ownerScope, userId, slotId),
    )
  }

  private async performResolveConflictWithLocal(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<SaveSlot> {
    this.assertOwner(ownerScope, userId)
    const slot = await this.requireSlot(ownerScope, slotId)
    const localSave = slot.deletedAt
      ? null
      : await this.localSaves.load(getSaveSlotStorageKey(ownerScope, slotId))
    if (!slot.deletedAt && !localSave) throw new Error('本机冲突版本不存在')
    const remote = await this.cloud.load(slotId)
    if (!remote) throw new Error('云端冲突版本不存在')
    const updated = await this.cloud.conditionalUpdate(
      {
        slot,
        userId,
        payload: localSave,
        payloadHash: localSave ? await hashGameSave(localSave) : null,
      },
      remote.revision,
    )
    if (!updated) {
      const conflict = { ...slot, syncState: 'conflict' as const }
      await this.localSlots.save(conflict)
      throw new Error('云端版本再次变化，请重新选择冲突版本')
    }
    // 刚刚被本机版本覆盖掉的云端内容，玩家确认前必须仍可恢复（design §8.6）。
    if (remote.payload) {
      await this.recoveryCandidates.save(
        createRecoveryCandidate({ ownerScope, slotId, source: 'cloud', payload: remote.payload }),
      )
    }
    return this.acceptRemoteMetadata(slot, updated)
  }

  /** 供冲突恢复 UI 查询某个乐园当前可恢复的候选（按创建时间倒序）。 */
  async listRecoveryCandidates(ownerScope: string, slotId: string) {
    return this.recoveryCandidates.list(ownerScope, slotId)
  }

  async resolveConflictKeepingBoth(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<{ cloudSlot: SaveSlot; localCopy: SaveSlot }> {
    return this.withSlotLock(slotId, () =>
      this.performResolveConflictKeepingBoth(ownerScope, userId, slotId),
    )
  }

  private async performResolveConflictKeepingBoth(
    ownerScope: string,
    userId: string,
    slotId: string,
  ): Promise<{ cloudSlot: SaveSlot; localCopy: SaveSlot }> {
    this.assertOwner(ownerScope, userId)
    const slot = await this.requireSlot(ownerScope, slotId)
    const localSave = await this.localSaves.load(getSaveSlotStorageKey(ownerScope, slotId))
    if (!localSave) throw new Error('本机冲突版本不存在，无法保留两份')
    const localCopy = createSaveSlot({
      ownerScope,
      themeId: slot.themeId,
      name: `${slot.name}（本机副本）`.slice(0, 80),
    })
    await this.localSaves.save(getSaveSlotStorageKey(ownerScope, localCopy.id), localSave)
    await this.localSlots.save(localCopy)
    // Already holding slotId's lock — call the unlocked variant directly to
    // avoid deadlocking against ourselves.
    const cloudSlot = await this.performResolveConflictWithCloud(ownerScope, userId, slotId)
    return { cloudSlot, localCopy }
  }

  private async downloadRemoteOnly(
    ownerScope: string,
    remoteSlots: readonly CloudSaveSummary[],
  ): Promise<void> {
    for (const remote of remoteSlots) {
      if (await this.localSlots.get(ownerScope, remote.id)) continue
      if (remote.deletedAt) continue
      const record = await this.cloud.load(remote.id)
      if (!record?.payload) continue
      const slot = createSaveSlot({
        ownerScope,
        themeId: remote.themeId,
        name: remote.slotName,
        id: remote.id,
        now: remote.createdAt,
      })
      await this.localSaves.save(getSaveSlotStorageKey(ownerScope, slot.id), record.payload)
      await this.localSlots.save({
        ...slot,
        updatedAt: remote.updatedAt,
        dirty: false,
        cloudRevision: remote.revision,
        cloudPayloadHash: remote.payloadHash ?? undefined,
        lastSyncedAt: new Date().toISOString(),
        syncState: 'synced',
      })
    }
  }

  private async acceptRemoteContent(slot: SaveSlot, remote: CloudSaveRecord): Promise<SaveSlot> {
    const storageKey = getSaveSlotStorageKey(slot.ownerScope, slot.id)
    if (remote.deletedAt) {
      await this.localSaves.delete(storageKey)
    } else if (remote.payload) {
      const hash = await hashGameSave(remote.payload)
      if (hash !== remote.payloadHash) throw new Error('云端存档内容校验失败')
      await this.localSaves.save(storageKey, remote.payload)
    }
    return this.acceptRemoteMetadata(
      { ...slot, name: remote.slotName, deletedAt: remote.deletedAt ?? undefined },
      remote,
    )
  }

  private async acceptRemoteMetadata(slot: SaveSlot, remote: CloudSaveSummary): Promise<SaveSlot> {
    const synced: SaveSlot = {
      ...slot,
      name: remote.slotName,
      updatedAt: remote.updatedAt,
      dirty: false,
      cloudRevision: remote.revision,
      cloudPayloadHash: remote.payloadHash ?? undefined,
      lastSyncedAt: new Date().toISOString(),
      lastSyncErrorCode: undefined,
      deletedAt: remote.deletedAt ?? undefined,
      syncState: 'synced',
    }
    await this.localSlots.save(synced)
    return synced
  }

  private assertOwner(ownerScope: string, userId: string): void {
    if (ownerScope !== `user:${userId}`) throw new Error('云同步账号与本地存档范围不一致')
  }

  private async requireSlot(ownerScope: string, slotId: string): Promise<SaveSlot> {
    const slot = await this.localSlots.get(ownerScope, slotId)
    if (!slot) throw new Error('找不到需要处理的乐园')
    return slot
  }

  private withSlotLock<T>(slotId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.slotLocks.get(slotId) ?? Promise.resolve()
    const next = previous.then(task, task)
    this.slotLocks.set(
      slotId,
      next.catch(() => undefined),
    )
    return next
  }
}
