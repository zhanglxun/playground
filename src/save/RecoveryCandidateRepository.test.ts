import { describe, expect, it } from 'vitest'

import { createRecoveryCandidate } from './RecoveryCandidate'
import { MemoryRecoveryCandidateRepository } from './RecoveryCandidateRepository'

describe('MemoryRecoveryCandidateRepository', () => {
  it('按 ownerScope + slotId 列出候选，按创建时间倒序', async () => {
    const repository = new MemoryRecoveryCandidateRepository()
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-a',
        source: 'local',
        payload: null,
        now: '2026-07-30T00:00:00.000Z',
      }),
    )
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-a',
        source: 'cloud',
        payload: null,
        now: '2026-07-31T00:00:00.000Z',
      }),
    )
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-b',
        source: 'local',
        payload: null,
      }),
    )

    const candidates = await repository.list('user:1', 'slot-a')
    expect(candidates).toHaveLength(2)
    expect(candidates.map((c) => c.source)).toEqual(['cloud', 'local'])
  })

  it('不同 ownerScope 的同名 slotId 互不影响', async () => {
    const repository = new MemoryRecoveryCandidateRepository()
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-a',
        source: 'local',
        payload: null,
      }),
    )
    expect(await repository.list('user:2', 'slot-a')).toHaveLength(0)
  })

  it('clear 只删除指定乐园的候选', async () => {
    const repository = new MemoryRecoveryCandidateRepository()
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-a',
        source: 'local',
        payload: null,
      }),
    )
    await repository.save(
      createRecoveryCandidate({
        ownerScope: 'user:1',
        slotId: 'slot-b',
        source: 'local',
        payload: null,
      }),
    )

    await repository.clear('user:1', 'slot-a')

    expect(await repository.list('user:1', 'slot-a')).toHaveLength(0)
    expect(await repository.list('user:1', 'slot-b')).toHaveLength(1)
  })
})
