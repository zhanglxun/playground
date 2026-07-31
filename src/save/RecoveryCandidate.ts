import type { GameSave } from './GameSave'
import { createUuid } from './SaveSlot'

/**
 * 冲突解决时被替换掉的那一侧存档的短期备份（design §8.6）：玩家确认前两份候选都
 * 必须可恢复，即使产品不提供长期历史版本，也要留一份到"下一次成功同步"为止。
 * 清理策略：不用 TTL 定时清理，而是在该乐园下一次确认干净同步时一次性清空
 * （见 SaveSyncService.performSyncSlot）——早于那个时间点做任何删除都可能删掉
 * 玩家还没来得及查看的候选。
 */
export interface RecoveryCandidate {
  id: string
  ownerScope: string
  slotId: string
  /** 这份存档在冲突里代表哪一侧，仅用于展示，不参与恢复逻辑。 */
  source: 'local' | 'cloud'
  /** null 表示当时那一侧其实是墓碑（已删除），没有可恢复的游戏内容。 */
  payload: GameSave | null
  createdAt: string
}

export function createRecoveryCandidate(input: {
  ownerScope: string
  slotId: string
  source: 'local' | 'cloud'
  payload: GameSave | null
  now?: string
}): RecoveryCandidate {
  return {
    id: createUuid(),
    ownerScope: input.ownerScope,
    slotId: input.slotId,
    source: input.source,
    payload: input.payload ? structuredClone(input.payload) : null,
    createdAt: input.now ?? new Date().toISOString(),
  }
}
