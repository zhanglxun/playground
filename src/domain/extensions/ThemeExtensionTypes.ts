/**
 * 主题扩展契约：动物群 / 探索点 / 环境机制。这三套类型是领域层的公共契约——
 * `ThemePack.extensions`（主题层）依赖领域层，而不是反过来，因此定义放在这里，
 * `src/themes/types.ts` 只做重新导出。领域层其余代码（系统实现）同样从这里导入，
 * 不允许改为从 `src/themes/*` 导入，否则会违反 domain 不依赖 themes 的架构边界
 * （见 `src/themes/themeArchitecture.test.ts`）。
 */

interface ThemeExtensionBase {
  id: string
  name: string
}

export interface AnimalPopulationExtension extends ThemeExtensionBase {
  kind: 'animal-population'
  speciesId: string
  habitatElementId: string
  /**
   * 可选的玩家建造栖息地边界。声明后，只有这些装饰围出至少
   * minimumHabitatCells 个可建造格时才会激活动物群。
   */
  habitatDecorationId?: string
  minimumHabitatCells?: number
  initialCount: number
  maximumCount: number
  movementRadius: number
  visitorAppeal: number
}

export interface ExplorationSiteExtension extends ThemeExtensionBase {
  kind: 'exploration-site'
  siteElementId: string
  discoveries: readonly {
    id: string
    label: string
  }[]
}

export interface EnvironmentalModifierExtension extends ThemeExtensionBase {
  kind: 'environmental-modifier'
  modifier: 'sandstorm' | 'eco-season'
  targetElementIds: readonly string[]
  /** 该元素对季节色调/形态变化的响应强度（0~1）。季节推进由 WeatherSystem 的四季时钟统一驱动，扩展不自带时钟。 */
  intensity: number
}

export type ThemeExtensionDefinition =
  AnimalPopulationExtension | ExplorationSiteExtension | EnvironmentalModifierExtension
