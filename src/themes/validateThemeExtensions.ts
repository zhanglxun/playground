import type { ThemeExtensionDefinition, ThemeSceneDefinition } from './types'

export function validateThemeExtensionDefinitions(
  themeId: string,
  scene: ThemeSceneDefinition,
  extensions: readonly ThemeExtensionDefinition[],
): void {
  const sceneElementIds = new Set([
    ...scene.landmarks.map(({ id }) => id),
    ...scene.ambientElements.map(({ id }) => id),
  ])
  const extensionIds = new Set<string>()

  for (const extension of extensions) {
    if (!extension.id.trim() || !extension.name.trim() || extensionIds.has(extension.id)) {
      throw new Error(`主题 ${themeId} 的扩展定义无效或 id 重复`)
    }
    extensionIds.add(extension.id)

    if (extension.kind === 'animal-population') {
      if (
        !extension.speciesId.trim() ||
        !sceneElementIds.has(extension.habitatElementId) ||
        (extension.habitatDecorationId !== undefined && !extension.habitatDecorationId.trim()) ||
        (extension.minimumHabitatCells !== undefined &&
          (!Number.isInteger(extension.minimumHabitatCells) ||
            extension.minimumHabitatCells < 1)) ||
        !Number.isInteger(extension.initialCount) ||
        !Number.isInteger(extension.maximumCount) ||
        extension.initialCount < 1 ||
        extension.maximumCount < extension.initialCount ||
        !Number.isFinite(extension.movementRadius) ||
        extension.movementRadius <= 0 ||
        !Number.isFinite(extension.visitorAppeal) ||
        extension.visitorAppeal < 0
      ) {
        throw new Error(`主题 ${themeId} 的动物群扩展 ${extension.id} 配置无效`)
      }
      continue
    }

    if (extension.kind === 'exploration-site') {
      const discoveryIds = new Set<string>()
      if (!sceneElementIds.has(extension.siteElementId) || extension.discoveries.length === 0) {
        throw new Error(`主题 ${themeId} 的探索点扩展 ${extension.id} 配置无效`)
      }
      for (const discovery of extension.discoveries) {
        if (!discovery.id.trim() || !discovery.label.trim() || discoveryIds.has(discovery.id)) {
          throw new Error(`主题 ${themeId} 的探索点扩展 ${extension.id} 发现项无效`)
        }
        discoveryIds.add(discovery.id)
      }
      continue
    }

    if (
      extension.targetElementIds.length === 0 ||
      extension.targetElementIds.some((id) => !sceneElementIds.has(id)) ||
      !Number.isFinite(extension.intensity) ||
      extension.intensity <= 0 ||
      extension.intensity > 1
    ) {
      throw new Error(`主题 ${themeId} 的环境机制扩展 ${extension.id} 配置无效`)
    }
  }
}
