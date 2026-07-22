import type { GameSaveRepository } from './GameSaveRepository'
import { hashGameSave } from './GameSaveHash'
import {
  CloudSaveError,
  type CloudSaveRecord,
  type CloudSaveSummary,
  type CloudSaveWrite,
} from './CloudGameSaveGateway'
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
  constructor(
    private readonly localSaves: GameSaveRepository,
    private readonly localSlots: SaveSlotRepository,
    private readonly cloud: CloudGameSavePort,
  ) {}

  async syncAll(ownerScope: string, userId: string, themeIds: readonly string[]): Promise<void> {
    this.assertOwner(ownerScope, userId)
    for (const themeId of themeIds) {
      const remoteSlots = await this.cloud.list(themeId)
      await this.downloadRemoteOnly(ownerScope, remoteSlots)
      const localSlots = await this.localSlots.list(ownerScope, themeId)
      for (const slot of localSlots) await this.syncSlot(ownerScope, userId, slot.id)
    }
  }

  async syncSlot(ownerScope: string, userId: string, slotId: string): Promise<SaveSyncResult> {
    this.assertOwner(ownerScope, userId)
    const slot = await this.localSlots.get(ownerScope, slotId)
    if (!slot) throw new Error('找不到需要同步的乐园')
    const syncing = { ...slot, syncState: 'syncing' as const, lastSyncErrorCode: undefined }
    await this.localSlots.save(syncing)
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
        return { status: 'synced', slot: await this.acceptRemoteMetadata(slot, inserted) }
      }

      if (remote.payloadHash === localHash && remote.deletedAt === (slot.deletedAt ?? null)) {
        return { status: 'synced', slot: await this.acceptRemoteMetadata(slot, remote) }
      }

      const dirty = slot.dirty !== false
      if (!dirty) {
        const downloaded = await this.acceptRemoteContent(slot, remote)
        return { status: 'synced', slot: downloaded }
      }

      if (slot.cloudRevision === remote.revision) {
        const updated = await this.cloud.conditionalUpdate(
          { slot, userId, payload: localSave, payloadHash: localHash },
          remote.revision,
        )
        if (updated) {
          return { status: 'synced', slot: await this.acceptRemoteMetadata(slot, updated) }
        }
      }

      const latest = await this.cloud.load(slot.id)
      if (latest?.payloadHash === localHash && latest.deletedAt === (slot.deletedAt ?? null)) {
        return { status: 'synced', slot: await this.acceptRemoteMetadata(slot, latest) }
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
    this.assertOwner(ownerScope, userId)
    const slot = await this.requireSlot(ownerScope, slotId)
    const remote = await this.cloud.load(slotId)
    if (!remote) throw new Error('云端冲突版本不存在')
    return this.acceptRemoteContent(slot, remote)
  }

  async resolveConflictWithLocal(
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
    return this.acceptRemoteMetadata(slot, updated)
  }

  async resolveConflictKeepingBoth(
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
    const cloudSlot = await this.resolveConflictWithCloud(ownerScope, userId, slotId)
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
}
