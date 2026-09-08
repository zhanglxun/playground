import type { FacilityDefinition } from '../domain/facilities/Facility'

export type FacilityRules = Omit<FacilityDefinition, 'id' | 'name' | 'description' | 'modelKey'>

export interface FacilityPresentation {
  name: string
  description: string
  modelKey: string
  icon: string
  menuOrder: number
  /** Optional build-menu grouping; simulation category stays on the definition. */
  menuCategory?: string
  followable?: boolean
  accentColor?: string
}

export interface ThemeFacilityCategory {
  id: string
  label: string
  icon: string
  order: number
  kind: 'facility' | 'road'
}

export interface ThemeFacilityMenuItem {
  definitionId: string
  icon: string
  order: number
}

export interface ThemeFacilityCatalog {
  definitions: Readonly<Record<string, FacilityDefinition>>
  presentations: Readonly<Record<string, FacilityPresentation>>
  menuItems: readonly ThemeFacilityMenuItem[]
  categories: readonly ThemeFacilityCategory[]
  sharedFacilityIds: readonly string[]
  themeSpecificFacilityIds: readonly string[]
}

interface CreateThemeFacilityCatalogInput {
  categories: readonly ThemeFacilityCategory[]
  sharedRules: Readonly<Record<string, FacilityRules>>
  sharedPresentations: Readonly<Record<string, FacilityPresentation>>
  presentationOverrides?: Readonly<Record<string, Partial<FacilityPresentation>>>
  themeSpecificRules?: Readonly<Record<string, FacilityRules>>
  themeSpecificPresentations?: Readonly<Record<string, FacilityPresentation>>
}

export function createThemeFacilityCatalog({
  categories,
  sharedRules,
  sharedPresentations,
  presentationOverrides = {},
  themeSpecificRules = {},
  themeSpecificPresentations = {},
}: CreateThemeFacilityCatalogInput): ThemeFacilityCatalog {
  const rules = { ...sharedRules, ...themeSpecificRules }
  const presentations = { ...sharedPresentations, ...themeSpecificPresentations }
  const definitions: Record<string, FacilityDefinition> = {}
  const resolvedPresentations: Record<string, FacilityPresentation> = {}

  for (const [id, rule] of Object.entries(rules)) {
    const basePresentation = presentations[id]
    if (!basePresentation) throw new Error(`设施 ${id} 缺少主题展示配置`)
    const presentation = { ...basePresentation, ...presentationOverrides[id] }
    resolvedPresentations[id] = presentation
    definitions[id] = {
      ...rule,
      id,
      name: presentation.name,
      description: presentation.description,
      modelKey: presentation.modelKey,
    }
  }

  const menuItems = Object.entries(resolvedPresentations)
    .map(([definitionId, presentation]) => ({
      definitionId,
      icon: presentation.icon,
      order: presentation.menuOrder,
    }))
    .sort((left, right) => left.order - right.order)

  return {
    definitions,
    presentations: resolvedPresentations,
    menuItems,
    categories: [...categories].sort((left, right) => left.order - right.order),
    sharedFacilityIds: Object.keys(sharedRules),
    themeSpecificFacilityIds: Object.keys(themeSpecificRules),
  }
}

export function splitFacilityDefinitions(
  definitions: Readonly<Record<string, FacilityDefinition>>,
  menuMetadata: Readonly<
    Record<string, Pick<FacilityPresentation, 'icon' | 'menuOrder' | 'followable' | 'accentColor'>>
  >,
): { rules: Record<string, FacilityRules>; presentations: Record<string, FacilityPresentation> } {
  const rules: Record<string, FacilityRules> = {}
  const presentations: Record<string, FacilityPresentation> = {}
  for (const [id, definition] of Object.entries(definitions)) {
    const { id: _id, name, description, modelKey, ...rule } = definition
    void _id
    const metadata = menuMetadata[id]
    if (!metadata) throw new Error(`设施 ${id} 缺少菜单元数据`)
    rules[id] = rule
    presentations[id] = { name, description, modelKey, ...metadata }
  }
  return { rules, presentations }
}
