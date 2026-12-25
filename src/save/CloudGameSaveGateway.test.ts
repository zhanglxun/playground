import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

import { CURRENT_GAME_SAVE_VERSION } from './GameSave'
import { CloudGameSaveGateway, CloudSaveError } from './CloudGameSaveGateway'

/** Minimal chainable fake matching only the query-builder methods the gateway
 * actually calls (`.from().select().eq().maybeSingle()` etc). */
function fakeClient(row: Record<string, unknown> | null): SupabaseClient {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => Promise.resolve({ data: row ? [row] : [], error: null }),
    maybeSingle: () => Promise.resolve({ data: row, error: null }),
  }
  return { from: () => builder } as unknown as SupabaseClient
}

function v4PayloadFixture(): Record<string, unknown> {
  return {
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt: '2026-07-22T00:00:00.000Z',
    resources: { coins: 100, happyStars: 0 },
    facilities: [],
    roads: [],
    missions: {},
    visitors: [],
    statistics: { elapsedGameSeconds: 0, totalVisitors: 0, completedRides: 0, totalRevenue: 0 },
    progression: {
      happyStars: 0,
      experience: 0,
      parkLevel: 1,
      unlockedFacilityIds: [],
      freeBuildUnlocked: false,
      claimedRewardIds: [],
    },
    events: {
      elapsedSeconds: 0,
      nextEventInSeconds: 120,
      nextEventSequence: 1,
      activeEvents: [],
      history: [],
      cooldowns: {},
    },
    maintenance: { elapsedSeconds: 0, faults: [] },
    decorations: [],
    facilitySkinSelections: {},
    completedZonePackIds: [],
    weather: {
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
    },
  }
}

/** A row as it would sit in `game_saves` if it was last written by a client
 * running an older `CURRENT_GAME_SAVE_VERSION` (here, pre-M9's V5) and has not
 * been synced again since — `save_version` and the payload's own `version`
 * field agree with each other, just not with what this client currently
 * produces. */
function staleVersionRow(): Record<string, unknown> {
  return {
    id: 'slot-1',
    user_id: 'user-1',
    theme_id: 'sydney',
    slot_name: '我的乐园',
    payload_hash: 'irrelevant-for-this-test',
    save_version: 5,
    summary: { coins: 100 },
    revision: 3,
    saved_at: '2026-07-22T00:00:00.000Z',
    deleted_at: null,
    created_at: '2026-07-20T00:00:00.000Z',
    updated_at: '2026-07-22T00:00:00.000Z',
    payload: { ...v4PayloadFixture(), version: 5 },
  }
}

describe('CloudGameSaveGateway', () => {
  it('renames by submitting only slot_name', async () => {
    const row = staleVersionRow()
    const updates: Record<string, unknown>[] = []
    const builder = {
      update: (values: Record<string, unknown>) => {
        updates.push(values)
        return builder
      },
      select: () => builder,
      eq: () => builder,
      maybeSingle: () => Promise.resolve({ data: row, error: null }),
    }
    const client = { from: () => builder } as unknown as SupabaseClient

    const renamed = await new CloudGameSaveGateway(client).conditionalRename(
      'slot-1',
      '改名后的乐园',
      3,
    )

    expect(updates).toEqual([{ slot_name: '改名后的乐园' }])
    expect(renamed).toMatchObject({ id: 'slot-1', slotName: '我的乐园', revision: 3 })
    expect(renamed).not.toHaveProperty('payload')
  })

  it('loads and migrates a save last written by an older client version, instead of treating the version bump as corruption', async () => {
    const gateway = new CloudGameSaveGateway(fakeClient(staleVersionRow()))
    const record = await gateway.load('slot-1')
    expect(record?.payload?.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(record?.payload?.extensions).toEqual({ animalPopulations: [], explorationSites: [] })
    expect(record?.payloadWasMigrated).toBe(true)
    // The park must come back synced, not stuck reporting an error every time
    // this client tries to load it again.
    expect(record?.saveVersion).toBe(5)
  })

  it('still rejects a row whose metadata genuinely disagrees with its stored payload', async () => {
    const row = staleVersionRow()
    row.save_version = 4 // does not match payload.version (5) — real corruption
    const gateway = new CloudGameSaveGateway(fakeClient(row))
    await expect(gateway.load('slot-1')).rejects.toThrow(CloudSaveError)
    await expect(gateway.load('slot-1')).rejects.toMatchObject({ code: 'cloud-version-mismatch' })
  })

  it('loads a save already at the current version unchanged', async () => {
    const row = staleVersionRow()
    row.save_version = CURRENT_GAME_SAVE_VERSION
    row.payload = {
      ...v4PayloadFixture(),
      version: CURRENT_GAME_SAVE_VERSION,
      extensions: { animalPopulations: [], explorationSites: [] },
    }
    const gateway = new CloudGameSaveGateway(fakeClient(row))
    const record = await gateway.load('slot-1')
    expect(record?.payload?.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(record?.payloadWasMigrated).toBe(false)
  })
})

describe('CloudGameSaveGateway.listThemes', () => {
  const makeClient = (total: number) => {
    const queries: string[] = []
    const row = (themeId: string, index: number) => ({
      id: `${themeId}-${index}`,
      theme_id: themeId,
    })
    const client = {
      from: () => {
        let result: unknown[] = []
        const builder = {
          select: () => builder,
          in: (_: string, ids: string[]) => {
            queries.push(`in:${ids.join(',')}`)
            result = Array.from({ length: total }, (_unused, i) => row(ids[0]!, i))
            return builder
          },
          eq: (_: string, id: string) => {
            queries.push(`eq:${id}`)
            result = [row(id, 0)]
            return builder
          },
          order: async () => ({ data: result, error: null }),
        }
        return builder
      },
    } as unknown as SupabaseClient
    return { client, queries }
  }

  it('多个主题合成一次查询', async () => {
    const { client, queries } = makeClient(3)
    const rows = await new CloudGameSaveGateway(client).listThemes(['sydney', 'paris'])
    expect(rows).toHaveLength(3)
    expect(queries).toEqual(['in:sydney,paris'])
  })

  it('撞到服务端单次行数上限时逐个主题重取，不漏乐园', async () => {
    const { client, queries } = makeClient(1000)
    const rows = await new CloudGameSaveGateway(client).listThemes(['sydney', 'paris'])
    expect(queries).toEqual(['in:sydney,paris', 'eq:sydney', 'eq:paris'])
    expect(rows.map((row) => row.themeId)).toEqual(['sydney', 'paris'])
  })
})
