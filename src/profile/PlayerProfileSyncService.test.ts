import { describe, expect, it } from 'vitest'

import type { CloudPlayerProfilePort, CloudPlayerProfileRecord } from './CloudPlayerProfileGateway'
import { createDefaultPlayerProfile, recordThemeVisit } from './PlayerProfile'
import { MemoryPlayerProfileRepository } from './PlayerProfileRepository'
import { PlayerProfileSyncService } from './PlayerProfileSyncService'

const USER_ID = 'd6429bb1-d0ca-4d75-b0af-f1a6c3b2163d'

describe('PlayerProfileSyncService', () => {
  it('merges monotonic profile fields from local and cloud', async () => {
    const local = new MemoryPlayerProfileRepository(
      recordThemeVisit(createDefaultPlayerProfile(), 'sydney'),
    )
    const cloud = new FakeProfileGateway()
    cloud.row = makeRecord(recordThemeVisit(createDefaultPlayerProfile(), 'guangzhou'))

    const result = await new PlayerProfileSyncService(local, cloud).sync(USER_ID)

    expect(result.passportStamps).toEqual(['sydney', 'guangzhou'])
    expect(result.unlockedThemeIds).toEqual(['sydney', 'guangzhou'])
    expect(cloud.row?.revision).toBe(2)
  })
})

class FakeProfileGateway implements CloudPlayerProfilePort {
  row: CloudPlayerProfileRecord | null = null

  async load(): Promise<CloudPlayerProfileRecord | null> {
    return structuredClone(this.row)
  }

  async insert(userId: string, profile: CloudPlayerProfileRecord['payload']) {
    this.row = makeRecord(profile, userId)
    return structuredClone(this.row)
  }

  async conditionalUpdate(
    userId: string,
    profile: CloudPlayerProfileRecord['payload'],
    baseRevision: number,
  ) {
    if (!this.row || this.row.revision !== baseRevision) return null
    this.row = { ...makeRecord(profile, userId), revision: baseRevision + 1 }
    return structuredClone(this.row)
  }
}

function makeRecord(
  payload: CloudPlayerProfileRecord['payload'],
  userId = USER_ID,
): CloudPlayerProfileRecord {
  return {
    userId,
    payload,
    revision: 1,
    clientSavedAt: '2026-07-22T00:00:00.000Z',
    updatedAt: '2026-07-22T00:00:00.000Z',
  }
}
