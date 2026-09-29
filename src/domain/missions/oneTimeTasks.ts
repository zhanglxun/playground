import type { ExplorationSiteExtension } from '../extensions/ThemeExtensionTypes'
import { ACHIEVEMENT_DEFINITIONS } from './achievementDefinitions'
import { generateCollectionTasks, generateExplorationCollectionTasks } from './collectionTasks'
import type { MissionDefinition } from './TutorialMissionSystem'

/**
 * 一个主题的全部"一次性任务"：通用成就 + 该主题的主题区收集 + 探索点收集。
 *
 * 单独成函数是为了让 Game 和"所有主题合并后 id 不重复"的闸门测试用同一份拼法，
 * 新增主题、新增主题区或探索点时，重复 id 在单测里就会暴露，而不是到游戏里才炸。
 */
export function buildOneTimeTaskDefinitions(
  zonePacks: readonly { id: string; name: string; icon?: string }[],
  explorationSites: readonly ExplorationSiteExtension[],
): MissionDefinition[] {
  return [
    ...ACHIEVEMENT_DEFINITIONS,
    ...generateCollectionTasks(zonePacks),
    ...generateExplorationCollectionTasks(explorationSites),
  ]
}
