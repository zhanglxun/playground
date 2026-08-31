import { afterEach, describe, expect, it, vi } from 'vitest'

import { canonicalJson, hashGameSave, hashGameSaveContent } from './GameSaveHash'
import { makeSaveForSyncTest } from './SaveSyncTestFixture'

describe('GameSaveHash', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('canonicalizes object keys deterministically', () => {
    expect(canonicalJson({ b: 2, a: { d: 4, c: 3 } })).toBe(
      canonicalJson({ a: { c: 3, d: 4 }, b: 2 }),
    )
  })

  it('creates a stable SHA-256 payload hash', async () => {
    const save = makeSaveForSyncTest()
    expect(await hashGameSave(save)).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashGameSave(structuredClone(save))).toBe(await hashGameSave(save))
  })

  it('ignores savedAt for semantic conflict checks but keeps gameplay changes', async () => {
    const first = makeSaveForSyncTest(500, '2026-07-22T00:00:00.000Z')
    const resaved = makeSaveForSyncTest(500, '2026-07-22T00:00:01.000Z')
    const changed = makeSaveForSyncTest(501, '2026-07-22T00:00:01.000Z')

    expect(await hashGameSave(first)).not.toBe(await hashGameSave(resaved))
    expect(await hashGameSaveContent(first)).toBe(await hashGameSaveContent(resaved))
    expect(await hashGameSaveContent(first)).not.toBe(await hashGameSaveContent(changed))
  })

  it('matches crypto.subtle bit-for-bit when falling back on insecure contexts (plain-HTTP deploys)', async () => {
    const save = makeSaveForSyncTest()
    const nativeHash = await hashGameSave(save)

    const { subtle, ...cryptoWithoutSubtle } = globalThis.crypto
    void subtle
    vi.stubGlobal('crypto', cryptoWithoutSubtle)

    expect(await hashGameSave(save)).toBe(nativeHash)
  })
})
