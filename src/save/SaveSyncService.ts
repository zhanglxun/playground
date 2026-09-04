import type { GameSaveRepository } from './GameSaveRepository'
import type { GameSave } from './GameSave'
import { hashGameSave, hashGameSaveContent } from './GameSaveHash'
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
  conditionalRename(
    slotId: string,
    name: string,
    baseRevision: number,
  ): Promise<CloudSaveSummary | null>
}

class LocalSaveChangedDuringSyncError extends Error {}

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

  async syncAll(
    ownerScope: string,
    userId: string,
    themeIds: readonly string[],
  ): Promise<SaveSyncResult[]> {
    this.assertOwner(ownerScope, userId)
    const results: SaveSyncResult[] = []
    for (const themeId of themeIds) {
      await this.downloadNewRemoteSlots(ownerScope, themeId)
      const localSlots = await this.localSlots.list(ownerScope, themeId)
      for (const slot of localSlots) {
        results.push(await this.syncSlot(ownerScope, userId, slot.id))
      }
    }
    return results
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
    const slot = await this.localSlots.update(ownerScope, slotId, (current) => ({
      ...current,
      syncState: 'syncing',
      lastSyncErrorCode: undefined,
    }))
    if (!slot) throw new Error('找不到需要同步的乐园')
    const expectedLocalRevision = slot.localRevision
    // 只有这个乐园干净地同步完成（没有待处理冲突），才清掉上一次冲突解决时
    // 留下的短期恢复候选——正好对应 design §8.6"至少保留到下一次成功同步"。
    const synced = async (settledSlot: SaveSlot): Promise<SaveSyncResult> => {
      if (settledSlot.dirty) return { status: 'skipped', slot: settledSlot }
      await this.recoveryCandidates.clear(ownerScope, settledSlot.id)
      return { status: 'synced', slot: settledSlot }
    }
    try {
      const storageKey = getSaveSlotStorageKey(ownerScope, slot.id)
      const localSave = slot.deletedAt ? null : await this.localSaves.load(storageKey)
      if (!slot.deletedAt && !localSave) return { status: 'skipped', slot }
      const localHash = localSave ? await hashGameSave(localSave) : null
      const localContentHash = localSave ? await hashGameSaveContent(localSave) : null
      const remote = await this.cloud.load(slot.id)

      if (!remote) {
        const inserted = await this.cloud.insert({
          slot,
          userId,
          payload: localSave,
          payloadHash: localHash,
        })
        return synced(
          await this.acceptRemoteMetadata(slot, inserted, expectedLocalRevision, localContentHash),
        )
      }

      const remoteContentHash = await this.validateAndHashRemoteContent(remote)
      const sameDeletion = remote.deletedAt === (slot.deletedAt ?? null)
      const sameName = remote.slotName === slot.name
      const samePayload = remote.payloadHash === localHash
      const sameContent = remoteContentHash === localContentHash

      if (remote.payloadWasMigrated && sameContent && sameDeletion && sameName && remote.payload) {
        const migratedPayloadHash = await hashGameSave(remote.payload)
        const upgraded = await this.cloud.conditionalUpdate(
          { slot, userId, payload: remote.payload, payloadHash: migratedPayloadHash },
          remote.revision,
        )
        if (upgraded) {
          return synced(
            await this.acceptRemoteContent(
              slot,
              upgraded,
              expectedLocalRevision,
              remoteContentHash,
            ),
          )
        }
      }

      if (sameContent && sameDeletion && sameName) {
        const settled = samePayload
          ? await this.acceptRemoteMetadata(slot, remote, expectedLocalRevision, remoteContentHash)
          : await this.acceptRemoteContent(slot, remote, expectedLocalRevision, remoteContentHash)
        return synced(settled)
      }

      // A rename must never write the game payload back to the cloud. It is
      // still revision-guarded, so a concurrent gameplay save is not lost.
      if (sameContent && sameDeletion && slot.cloudRevision === remote.revision) {
        const renamed = await this.cloud.conditionalRename(slot.id, slot.name, remote.revision)
        if (renamed) {
          return synced(
            await this.acceptRemoteMetadata(
              slot,
              renamed,
              expectedLocalRevision,
              remoteContentHash,
            ),
          )
        }
      }

      // A matching revision normally means this device may upload its latest
      // gameplay state. However, a local persistence failure can leave this
      // device with fewer built assets while retaining the old cloud revision.
      // Do not silently turn that loss into the new cloud truth: make the
      // player choose between the two versions instead.
      if (
        slot.cloudRevision === remote.revision &&
        this.wouldDiscardBuiltAssets(localSave, remote)
      ) {
        return this.markConflict(ownerScope, slot, remote)
      }

      if (slot.cloudRevision === remote.revision) {
        const updated = await this.cloud.conditionalUpdate(
          { slot, userId, payload: localSave, payloadHash: localHash },
          remote.revision,
        )
        if (updated) {
          return synced(
            await this.acceptRemoteMetadata(slot, updated, expectedLocalRevision, localContentHash),
          )
        }
      }

      const latest = await this.cloud.load(slot.id)
      if (!latest) throw new Error('云端乐园在同步过程中消失')
      const latestContentHash = await this.validateAndHashRemoteContent(latest)
      const latestSameDeletion = latest.deletedAt === (slot.deletedAt ?? null)
      const latestSameName = latest.slotName === slot.name
      if (latestContentHash === localContentHash && latestSameDeletion && latestSameName) {
        const settled =
          latest.payloadHash === localHash
            ? await this.acceptRemoteMetadata(
                slot,
                latest,
                expectedLocalRevision,
                latestContentHash,
              )
            : await this.acceptRemoteContent(slot, latest, expectedLocalRevision, latestContentHash)
        return synced(settled)
      }

      const localChanged = this.hasLocalChanges(slot, localContentHash, latest)
      const remoteChanged = this.hasRemoteChanges(slot, latest, latestContentHash)
      if (!localChanged) {
        return synced(
          await this.acceptRemoteContent(slot, latest, expectedLocalRevision, latestContentHash),
        )
      }
      if (!remoteChanged) {
        const updated = await this.cloud.conditionalUpdate(
          { slot, userId, payload: localSave, payloadHash: localHash },
          latest.revision,
        )
        if (updated) {
          return synced(
            await this.acceptRemoteMetadata(slot, updated, expectedLocalRevision, localContentHash),
          )
        }
      }

      return this.markConflict(ownerScope, slot, latest)
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error('云同步失败')
      if (normalized instanceof LocalSaveChangedDuringSyncError) {
        return { status: 'skipped', slot: await this.requireSlot(ownerScope, slot.id) }
      }
      const failed =
        (await this.localSlots.update(ownerScope, slot.id, (current) => ({
          ...current,
          syncState: 'error',
          lastSyncErrorCode:
            normalized instanceof CloudSaveError ? normalized.code : 'cloud-sync-failed',
        }))) ?? slot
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
    return this.acceptRemoteContent(
      slot,
      remote,
      slot.localRevision,
      await this.validateAndHashRemoteContent(remote),
    )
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
      await this.localSlots.update(ownerScope, slotId, (current) => ({
        ...current,
        syncState: 'conflict',
      }))
      throw new Error('云端版本再次变化，请重新选择冲突版本')
    }
    // 刚刚被本机版本覆盖掉的云端内容，玩家确认前必须仍可恢复（design §8.6）。
    if (remote.payload) {
      await this.recoveryCandidates.save(
        createRecoveryCandidate({ ownerScope, slotId, source: 'cloud', payload: remote.payload }),
      )
    }
    return this.acceptRemoteMetadata(
      slot,
      updated,
      slot.localRevision,
      localSave ? await hashGameSaveContent(localSave) : null,
    )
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
        cloudContentHash: await hashGameSaveContent(record.payload),
        cloudSlotName: remote.slotName,
        cloudDeletedAt: remote.deletedAt,
        lastSyncedAt: new Date().toISOString(),
        syncState: 'synced',
      })
    }
  }

  private async acceptRemoteContent(
    slot: SaveSlot,
    remote: CloudSaveRecord,
    expectedLocalRevision: number,
    remoteContentHash: string | null,
  ): Promise<SaveSlot> {
    const storageKey = getSaveSlotStorageKey(slot.ownerScope, slot.id)
    const current = await this.requireSlot(slot.ownerScope, slot.id)
    if (current.localRevision !== expectedLocalRevision) {
      throw new LocalSaveChangedDuringSyncError('同步期间出现了更新的本机存档')
    }
    if (remote.deletedAt) {
      await this.localSaves.delete(storageKey)
    } else if (remote.payload) {
      const hash = await hashGameSave(remote.payload)
      if (!remote.payloadWasMigrated && hash !== remote.payloadHash) {
        throw new Error('云端存档内容校验失败')
      }
      await this.localSaves.save(storageKey, remote.payload)
    }
    return this.acceptRemoteMetadata(
      { ...slot, name: remote.slotName, deletedAt: remote.deletedAt ?? undefined },
      remote,
      expectedLocalRevision,
      remoteContentHash,
    )
  }

  private async acceptRemoteMetadata(
    slot: SaveSlot,
    remote: CloudSaveSummary,
    expectedLocalRevision: number,
    remoteContentHash: string | null,
  ): Promise<SaveSlot> {
    const synced = await this.localSlots.update(slot.ownerScope, slot.id, (current) => {
      const hasNewerLocalWrite = current.localRevision !== expectedLocalRevision
      return {
        ...current,
        name: hasNewerLocalWrite ? current.name : remote.slotName,
        updatedAt: hasNewerLocalWrite ? current.updatedAt : remote.updatedAt,
        dirty: hasNewerLocalWrite,
        cloudRevision: remote.revision,
        cloudPayloadHash: remote.payloadHash ?? undefined,
        cloudContentHash: remoteContentHash ?? undefined,
        cloudSlotName: remote.slotName,
        cloudDeletedAt: remote.deletedAt,
        lastSyncedAt: new Date().toISOString(),
        lastSyncErrorCode: undefined,
        deletedAt: hasNewerLocalWrite ? current.deletedAt : (remote.deletedAt ?? undefined),
        syncState: hasNewerLocalWrite
          ? current.cloudRevision === undefined
            ? 'local-only'
            : 'syncing'
          : 'synced',
      }
    })
    if (!synced) throw new Error('本机乐园在同步过程中消失')
    return synced
  }

  private async validateAndHashRemoteContent(remote: CloudSaveRecord): Promise<string | null> {
    if (remote.deletedAt || !remote.payload) return null
    if (!remote.payloadWasMigrated && (await hashGameSave(remote.payload)) !== remote.payloadHash) {
      throw new Error('云端存档内容校验失败')
    }
    return hashGameSaveContent(remote.payload)
  }

  private hasLocalChanges(
    slot: SaveSlot,
    localContentHash: string | null,
    remote: CloudSaveRecord,
  ): boolean {
    const contentBaselineKnown =
      slot.cloudContentHash !== undefined || slot.cloudDeletedAt !== undefined
    const contentChanged = contentBaselineKnown
      ? localContentHash !== (slot.cloudContentHash ?? null)
      : slot.dirty
    const nameChanged =
      slot.cloudSlotName !== undefined
        ? slot.name !== slot.cloudSlotName
        : slot.cloudRevision === remote.revision
          ? slot.name !== remote.slotName
          : slot.dirty && slot.name !== remote.slotName
    const deletionChanged =
      slot.cloudDeletedAt !== undefined
        ? (slot.deletedAt ?? null) !== slot.cloudDeletedAt
        : Boolean(slot.deletedAt)
    return contentChanged || nameChanged || deletionChanged
  }

  private hasRemoteChanges(
    slot: SaveSlot,
    remote: CloudSaveRecord,
    remoteContentHash: string | null,
  ): boolean {
    const contentBaselineKnown =
      slot.cloudContentHash !== undefined || slot.cloudDeletedAt !== undefined
    const contentChanged = contentBaselineKnown
      ? remoteContentHash !== (slot.cloudContentHash ?? null)
      : remote.revision !== slot.cloudRevision
    const nameChanged =
      slot.cloudSlotName !== undefined
        ? remote.slotName !== slot.cloudSlotName
        : remote.revision !== slot.cloudRevision && remote.slotName !== slot.name
    const deletionChanged =
      slot.cloudDeletedAt !== undefined
        ? remote.deletedAt !== slot.cloudDeletedAt
        : remote.revision !== slot.cloudRevision && Boolean(remote.deletedAt)
    return contentChanged || nameChanged || deletionChanged
  }

  private wouldDiscardBuiltAssets(local: GameSave | null, remote: CloudSaveRecord): boolean {
    if (!local || !remote.payload || remote.deletedAt) return false
    const localBuiltAssets = local.facilities.length + local.decorations.length
    const remoteBuiltAssets = remote.payload.facilities.length + remote.payload.decorations.length
    return localBuiltAssets < remoteBuiltAssets
  }

  private async markConflict(
    ownerScope: string,
    slot: SaveSlot,
    remote: CloudSaveRecord,
  ): Promise<SaveSyncResult> {
    const conflict =
      (await this.localSlots.update(ownerScope, slot.id, (current) => ({
        ...current,
        syncState: 'conflict',
      }))) ?? slot
    return { status: 'conflict', slot: conflict, remote }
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
