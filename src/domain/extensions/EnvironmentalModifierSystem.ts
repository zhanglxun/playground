import type { EnvironmentalModifierExtension } from './ThemeExtensionTypes'
import type { Season } from '../weather/Weather'

/** 某个场景元素在当前季节下的响应强度，供渲染层查表使用。 */
export interface EnvironmentalElementResponse {
  elementId: string
  extensionId: string
  modifier: EnvironmentalModifierExtension['modifier']
  season: Season
  /** 0~1，该元素对季节色调/形态变化的响应强度。 */
  intensity: number
}

/**
 * 通用生态/环境机制运行时：消费 ThemePack.extensions 中的 environmental-modifier 条目。
 *
 * 本系统**不拥有自己的时钟**——季节推进完全由外部传入的 `Season`（来自
 * `WeatherSystem.getState().season`）驱动，每次查询都是纯函数，没有内部可变状态、
 * 没有 update()。这是刻意的设计：仓库已经有一套四季时钟，扩展只描述"哪些元素以多大
 * 强度参与季节表现"，避免出现第二套与主时钟打架的季节循环。
 */
export class EnvironmentalModifierSystem {
  private readonly byElementId = new Map<string, EnvironmentalModifierExtension[]>()

  constructor(private readonly extensions: readonly EnvironmentalModifierExtension[]) {
    for (const extension of extensions) {
      for (const elementId of extension.targetElementIds) {
        const list = this.byElementId.get(elementId) ?? []
        list.push(extension)
        this.byElementId.set(elementId, list)
      }
    }
  }

  get isActive(): boolean {
    return this.extensions.length > 0
  }

  /** 给定当前季节，返回全部受影响元素的响应表。 */
  getElementResponses(season: Season): EnvironmentalElementResponse[] {
    const responses: EnvironmentalElementResponse[] = []
    for (const extension of this.extensions) {
      for (const elementId of extension.targetElementIds) {
        responses.push({
          elementId,
          extensionId: extension.id,
          modifier: extension.modifier,
          season,
          intensity: extension.intensity,
        })
      }
    }
    return responses
  }

  /** 查询单个场景元素在当前季节下的响应（可能被多个扩展同时引用）。 */
  getResponsesForElement(elementId: string, season: Season): EnvironmentalElementResponse[] {
    const extensions = this.byElementId.get(elementId) ?? []
    return extensions.map((extension) => ({
      elementId,
      extensionId: extension.id,
      modifier: extension.modifier,
      season,
      intensity: extension.intensity,
    }))
  }
}
