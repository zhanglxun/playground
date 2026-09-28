import console from 'node:console'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'

// Inventory effective playable catalogs, including injected shared content.
// This report is regenerated separately; never overwrite the manual task checklist.
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const { themeRegistry } = await server.ssrLoadModule('/src/themes/index.ts')
  const { FACILITY_MODEL_REGISTRY } = await server.ssrLoadModule(
    '/src/rendering/facilities/facilityModels/facilityModelRegistry.ts',
  )
  const { DECORATION_MODEL_REGISTRY } = await server.ssrLoadModule(
    '/src/rendering/decorations/decorationModels/decorationModelRegistry.ts',
  )
  const facilitySource = await readFile('src/rendering/build/BuildPreviewRenderer.ts', 'utf8')
  const usesRealModels = facilitySource.includes('PlacedFacilityRenderer')
  const previewTypes = usesRealModels ? ['shared-real-model-pipeline'] : []
  const facilityVariants = new Map()
  const decorationVariants = new Map()
  const themes = themeRegistry.list()
  function collect(map, definition, theme, fields) {
    const key = `${definition.id}:${definition.modelKey}`
    if (!map.has(key))
      map.set(key, {
        id: definition.id,
        name: definition.name,
        modelKey: definition.modelKey,
        footprint: definition.footprint,
        themes: [],
        names: [],
        ...fields,
      })
    const item = map.get(key)
    item.themes.push(theme.id)
    if (!item.names.includes(definition.name)) item.names.push(definition.name)
  }
  for (const theme of themes) {
    for (const definition of Object.values(theme.facilities.definitions)) {
      collect(facilityVariants, definition, theme, {
        type: definition.type,
        entranceOffset: definition.entranceOffset,
        preview: usesRealModels ? 'real-model' : 'footprint-only',
        realModel: FACILITY_MODEL_REGISTRY[definition.modelKey]
          ? 'registry'
          : ['ferris-wheel', 'roller-coaster'].includes(definition.type)
            ? 'legacy-large-ride'
            : 'missing',
        waterfront: Boolean(definition.waterfront),
      })
    }
    for (const definition of Object.values(theme.content?.decorations ?? {})) {
      collect(decorationVariants, definition, theme, {
        preview: 'real-model',
        realModel: DECORATION_MODEL_REGISTRY[definition.modelKey] ? 'registry' : 'legacy-inline',
      })
    }
  }
  const facilities = [...facilityVariants.values()]
  const decorations = [...decorationVariants.values()]
  const report = {
    date: new Date().toISOString(),
    previewTypes,
    note: 'Shared placed-model preview pipeline. Item verification is recorded separately in the manual checklist and output/build-preview-evidence.',
    themes: themes.map((theme) => ({
      id: theme.id,
      name: theme.branding.cityName,
      facilities: Object.keys(theme.facilities.definitions).length,
      decorations: Object.keys(theme.content?.decorations ?? {}).length,
      skins: Object.values(theme.content?.facilitySkins ?? {}).map((skin) => ({
        id: skin.id,
        name: skin.name,
        modelKey: skin.modelKey,
      })),
    })),
    counts: {
      facilityIds: new Set(facilities.map((item) => item.id)).size,
      facilityVariants: facilities.length,
      realModelVariants: facilities.filter((item) => item.preview === 'real-model').length,
      facilityModels: new Set(facilities.map((item) => item.modelKey)).size,
      simplifiedVariants: facilities.filter((item) => item.preview === 'simplified-model').length,
      footprintOnlyVariants: facilities.filter((item) => item.preview === 'footprint-only').length,
      decorationIds: new Set(decorations.map((item) => item.id)).size,
      decorationVariants: decorations.length,
    },
    facilities,
    decorations,
  }
  await mkdir('output', { recursive: true })
  await writeFile('output/build-preview-audit.json', `${JSON.stringify(report, null, 2)}\n`)
  console.log(
    JSON.stringify({ counts: report.counts, report: 'output/build-preview-audit.json' }, null, 2),
  )
} finally {
  await server.close()
}
