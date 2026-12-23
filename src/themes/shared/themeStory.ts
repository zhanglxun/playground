import type * as THREE from 'three'

import type { BaseWeather } from '../../domain/weather/Weather'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { VisitorType } from '../../domain/visitors/Visitor'
import type { FacilityDefinition } from '../../domain/facilities/Facility'

/**
 * 主题自己的"剧情线"（鲸屿是第一个用户）：会随经营推进而改变世界的那些事——苏醒、
 * 每天选航线、岛长大、飞天。
 *
 * 分工和 `themeInteractable.ts` 一样：控制器挂在世界根节点的 `userData` 上，`Game` 找出来，
 * 每四分之一秒喂一次经营现状；控制器要动世界以外的东西（发金币、锁天气、放开格子、
 * 调镜头、弹界面），一律通过 {@link StoryHost}。`Game` 里没有任何一行认识具体主题。
 *
 * **进度全部记成任务指标**（`metrics`，非负数，本来就随存档保存）：不加存档字段、
 * 不升存档版本号。
 */
export interface StoryInput {
  /** 游戏内累计秒数，与 `WorldRuntime.update` 同一个钟。 */
  time: number
  dayLength: number
  metrics: Readonly<Record<string, number>>
  completedMissionIds: readonly string[]
  /** 已达成的园区星级（只升不降）。 */
  stars: number
  /** 在园游客的平均满意度 0..100；没有游客时为 `null`。 */
  happiness: number | null
  cleanliness: number
  /** 每座设施的世界坐标与占地格数。 */
  facilities: readonly { x: number; z: number; cells: number }[]
}

export interface StoryShot {
  target: readonly [number, number, number]
  zoom: number
  /** 缓动过去的秒数（真实时间）。 */
  seconds: number
  /** 到位后停多久再把镜头还给玩家。 */
  hold: number
}

/** 游客这一趟更爱去哪儿：给设施打分时加这么多。 */
export type VisitorTaste = (definition: FacilityDefinition, type: VisitorType) => number

export interface StoryHost {
  setMetric(metric: string, value: number): void
  message(text: string): void
  grantCoins(amount: number): void
  /** 锁一段天气；玩家自己用天气魔法时以玩家为准。 */
  /** `keep`：只在天空已经是这种天气时续上，不去改它（读档用）。 */
  lockWeather(weather: BaseWeather, seconds: number, keep?: boolean): void
  /** 傍晚提前、夜更长（只改观感，不动时钟）；`false` 恢复。 */
  setLongNight(on: boolean): void
  /** 新露出来的地：放开格子并刷新建造网格。 */
  openCells(cells: readonly GridCoordinate[]): void
  setVisitorTaste(taste: VisitorTaste | null): void
  /** 镜头演出；玩家一动镜头就立刻放手。 */
  shoot(shot: StoryShot): void
  endShot(): void
  /** 演出要和镜头、声音对得上：把倍速调回 1×。 */
  normalSpeed(): void
  publish(view: ThemeStoryView | null): void
  /** 一次性的声音事件，由界面层按 id 播放。 */
  sound(id: string): void
}

/** 给界面看的一份快照；内容由主题填，界面组件照着画。 */
export interface ThemeStoryView {
  /** 正在演出：界面收起来，只留字幕。 */
  scene: { caption: string } | null
  /** 一天一次的选择；`null` 表示现在不用选。 */
  choice: {
    title: string
    hint: string
    options: readonly {
      id: string
      icon: string
      name: string
      detail: string
      current: boolean
    }[]
  } | null
  /** 常驻的几枚小标。 */
  chips: readonly { id: string; icon: string; text: string; title: string }[]
  actions: readonly { id: string; label: string }[]
  /** 该放哪一版配乐（`ThemeAudioScene.music.variants` 的键）。 */
  music: string | null
}

export interface ThemeStory {
  /** 进园时接上宿主。`visitedThemes`：玩家经营过的主题。 */
  start(host: StoryHost, context: { visitedThemes: readonly { id: string; name: string }[] }): void
  /** 读档时、恢复道路和设施**之前**调用：先把已经长出来的地放开，设施才放得回去。 */
  restore(input: Pick<StoryInput, 'metrics' | 'stars' | 'completedMissionIds'>): void
  tick(input: StoryInput): void
  /** 射线点中了哪个能摸的东西；没点中返回 `null`。 */
  pick(ray: THREE.Ray): string | null
  touch(id: string): void
  /** 界面按钮：选项 id、动作 id。 */
  command(id: string): void
}

const KEY = 'themeStory'
export function attachThemeStory(root: THREE.Object3D, story: ThemeStory): void {
  root.userData[KEY] = story
}
export function getThemeStory(root: THREE.Object3D): ThemeStory | undefined {
  return root.userData[KEY] as ThemeStory | undefined
}
