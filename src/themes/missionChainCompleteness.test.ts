import { describe, expect, it } from 'vitest'

import { MISSION_METRICS, type MissionDefinition } from '../domain/missions/TutorialMissionSystem'
import { themeRegistry } from './index'
import { listThemesForTools } from './drafts'

/**
 * 教程任务链的完整性闸门。
 *
 * ## 为什么需要它
 *
 * 建造菜单的解锁**完全**由主题自己的任务链决定：`TutorialMissionSystem` 从
 * `initialUnlockedFacilityIds` 起步，只靠 `mission.reward.unlockFacilityIds` 增长，
 * 最后由 `unlockFreeBuild` 一次放开全部（见 `BuildMenu.tsx` 读的
 * `missions.unlockedFacilityIds` / `missions.freeBuildUnlocked`）。
 *
 * `ProgressionSystem` 里另有一张「摩天轮 3 星、过山车 6 星…」的 `facilityUnlocks` 表，
 * 以及它自己的 `freeBuildUnlocked`（10 星 + 5 级）——**这两样都没有接到建造菜单上**。
 * 靠它们是靠不住的。
 *
 * 2026-09-06 红岩峡谷上线时正是漏了收尾那条任务的 `unlockFreeBuild`：摩天轮、过山车、
 * 跳楼机、激流勇进、滑翔伞、热气球、直升机、双翼机、咖啡厅、垃圾桶、钟楼、小屋组
 * 全部永远建不了，而主题文案还写着「继续自由建设」。`validateThemePack` 只校验任务
 * 引用的设施存在，管不到这件事。
 *
 * **只管已上线主题与在建草稿**，不管 `samples/` 下的设计样例——那些是刻意不完整的。
 */
const THEMES = listThemesForTools(themeRegistry.list())

function precedingHappyStars(definitions: readonly MissionDefinition[], index: number): number {
  let total = 0
  for (let i = 0; i < index; i += 1) total += definitions[i]!.reward.happyStars ?? 0
  return total
}

describe('教程任务链的完整性', () => {
  it('每个主题都有主题包与至少一条任务', () => {
    expect(THEMES.length).toBeGreaterThan(0)
    for (const theme of THEMES) {
      expect(theme.missions.definitions.length, `${theme.id} 没有任务`).toBeGreaterThan(0)
    }
  })

  it('任务链必须走得到自由建造——否则大半个建造菜单永远锁着', () => {
    for (const theme of THEMES) {
      const startsOpen =
        theme.missions.initialUnlockedFacilityIds.length ===
        Object.keys(theme.facilities.definitions).length
      if (startsOpen) {
        expect(
          theme.missions.definitions.some((mission) => mission.reward.unlockFreeBuild),
          `${theme.id} 开放式主题不应保留没有实际效果的 unlockFreeBuild 奖励`,
        ).toBe(false)
        continue
      }
      const granting = theme.missions.definitions.filter(
        (mission) => mission.reward.unlockFreeBuild,
      )
      expect(
        granting.length,
        `${theme.id}（${theme.branding.cityName}）的任务链没有任何一条给 unlockFreeBuild：` +
          `教程走完之后摩天轮、过山车等设施仍然建不了`,
      ).toBeGreaterThanOrEqual(1)
      // **不要求它是最后一条。** 环礁在放开自由建造之后还有一条珊瑚探索任务，那是
      // 有意的收尾内容而不是缺陷；这里只管「走得到」，不管它排第几。
    }
  })

  it('要求快乐星星的目标必须靠链条自己给得起——不能卡着等每日任务', () => {
    for (const theme of THEMES) {
      const definitions = theme.missions.definitions
      for (const [index, mission] of definitions.entries()) {
        for (const objective of mission.objectives) {
          if (objective.metric !== MISSION_METRICS.happyStars) continue
          const available = precedingHappyStars(definitions, index)
          expect(
            available,
            `${theme.id} 的「${mission.title}」要 ${objective.target} 颗星，但前面的任务只给了 ` +
              `${available} 颗——差的那几颗只能等每日任务刷新，教程会卡在这里`,
          ).toBeGreaterThanOrEqual(objective.target)
        }
      }
    }
  })

  it('任务只解锁本主题目录里真实存在的设施', () => {
    for (const theme of THEMES) {
      const catalog = new Set(Object.keys(theme.facilities.definitions))
      const referenced = [
        ...theme.missions.initialUnlockedFacilityIds,
        ...theme.missions.definitions.flatMap((mission) => mission.reward.unlockFacilityIds ?? []),
      ]
      for (const id of referenced) {
        expect(catalog.has(id), `${theme.id} 解锁了目录里没有的设施 ${id}`).toBe(true)
      }
    }
  })
})
