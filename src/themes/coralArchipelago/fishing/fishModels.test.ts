import { describe, expect, it } from 'vitest'
import { createCatchFish, createFishBatch, FISH_SHAPES } from './fishModels'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { FISH_SPECIES, FISHING_TUNING, pickSpecies, speciesActive } from './fishingRules'

describe('shared fish models', () => {
  it('fits every shape in the WebGL minimum attribute budget and releases its instance buffers', () => {
    const ctx = new LowPolyModelContext(() => 0)
    let disposed = 0
    for (const shape of FISH_SHAPES) {
      const batch = createFishBatch(ctx, shape, 1)
      // instanceMatrix takes four locations; Three may also bind instanceColor.
      expect(Object.keys(batch.mesh.geometry.attributes).length + 5).toBeLessThanOrEqual(16)
      expect([...batch.mesh.geometry.attributes.position!.array].every(Number.isFinite)).toBe(true)
      batch.mesh.addEventListener('dispose', () => disposed++)
    }
    ctx.dispose()
    expect(disposed).toBe(FISH_SHAPES.length)
  })

  it('shows exactly the requested shape, even after switching between all sixteen species', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const fish = createCatchFish(ctx, 'specimen')
    for (const species of FISH_SPECIES) {
      fish.show(species.look)
      const visible = fish.group.children.filter((child) => child.visible)
      expect(visible).toHaveLength(1)
      expect(visible[0]!.name).toBe(`specimen · ${species.look.shape}`)
    }
    fish.show(null)
    expect(fish.group.visible).toBe(false)
    ctx.dispose()
  })

  it('adds close-up geometry without changing the underwater or held-fish models', () => {
    const ctx = new LowPolyModelContext(() => 0)
    for (const species of FISH_SPECIES) {
      const regular = createCatchFish(ctx, 'held')
      const preview = createCatchFish(ctx, 'preview', species.look)
      regular.show(species.look)
      preview.show(species.look)
      const active = (fish: typeof preview) =>
        fish.group.children.find((child) => child.visible) as import('three').InstancedMesh
      const ordinaryCount = active(regular).geometry.getAttribute('position').count
      const previewCount = active(preview).geometry.getAttribute('position').count
      expect(previewCount, species.name).toBeGreaterThanOrEqual(ordinaryCount)
      expect(previewCount / 3, species.name).toBeLessThan(12000)
    }
    ctx.dispose()
  })

  it('restricts whale sharks to open water and lantern fish to nighttime', () => {
    for (const zone of ['shallow', 'reef', 'drop', 'open'] as const) {
      for (const night of [false, true]) {
        const found = new Set(
          Array.from(
            { length: 2000 },
            (_, i) => pickSpecies(zone, false, i / 2000, { night, rain: true }).id,
          ),
        )
        expect(found.has('whale-shark')).toBe(zone === 'open')
        expect(found.has('lantern-fish')).toBe(night && (zone === 'drop' || zone === 'open'))
      }
    }
  })
  it('keeps all 28 species reachable without replacing original collection IDs', () => {
    const ids = new Set<string>()
    for (const zone of ['shallow', 'reef', 'drop', 'open'] as const)
      for (const perfect of [false, true])
        for (let i = 0; i < 10000; i++)
          ids.add(pickSpecies(zone, perfect, (i + 0.5) / 10000, { night: true, rain: true }).id)
    expect(ids).toEqual(new Set(FISH_SPECIES.map((species) => species.id)))
    expect(ids.has('tuna')).toBe(true)
    expect(ids.has('whale-shark')).toBe(true)
  })

  it('keeps new species below a quarter of every active pool, including rare bonuses', () => {
    const newIds = new Set([
      'lantern-fish',
      'salmon',
      'whale-shark',
      'tuna',
      'octopus',
      'sablefish',
    ])
    for (const zone of ['shallow', 'reef', 'drop', 'open'] as const)
      for (const night of [false, true])
        for (const rain of [false, true])
          for (const perfect of [false, true]) {
            const weight = (species: (typeof FISH_SPECIES)[number]) =>
              speciesActive(species, { night, rain })
                ? species.zones[zone] *
                  (perfect && species.rarity === 'rare' ? FISHING_TUNING.perfectRareBoost : 1)
                : 0
            const total = FISH_SPECIES.reduce((sum, species) => sum + weight(species), 0)
            const added = FISH_SPECIES.filter((species) => newIds.has(species.id)).reduce(
              (sum, species) => sum + weight(species),
              0,
            )
            expect(added / total).toBeLessThanOrEqual(0.25)
          }
  })
})

describe('new fish close-up anatomy', () => {
  it('keeps the blue shark face details on the narrow head instead of whale-shark offsets', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const fish = FISH_SPECIES.find((entry) => entry.id === 'blue-shark')!
    const specimen = createCatchFish(ctx, 'shark-review', fish.look)
    specimen.show(fish.look)
    const mesh = specimen.group.children[0] as import('three').InstancedMesh
    const position = mesh.geometry.getAttribute('position')
    const shape = mesh.geometry.getAttribute('aShape')
    let faceVertices = 0
    for (let i = 0; i < position.count; i++) {
      if (shape.getY(i) !== 4) continue
      faceVertices++
      expect(Math.abs(position.getX(i))).toBeLessThan(0.085)
    }
    expect(faceVertices).toBeGreaterThan(0)
    ctx.dispose()
  })

  it('builds continuous bodies and close-up features for monkfish, seahorse and sea-slug', () => {
    const ctx = new LowPolyModelContext(() => 0)
    for (const id of ['monkfish', 'seahorse', 'sea-slug']) {
      const fish = FISH_SPECIES.find((entry) => entry.id === id)!
      const specimen = createCatchFish(ctx, `${id}-review`, fish.look)
      specimen.show(fish.look)
      const mesh = specimen.group.children[0] as import('three').InstancedMesh
      expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(120)
    }
    ctx.dispose()
  })

  it('keeps every newly introduced catalogue specimen finite and substantial at close range', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const ids = [
      'sea-lamprey',
      'blue-shark',
      'spotted-garden-eel',
      'monkfish',
      'seahorse',
      'sea-slug',
      'flamboyant-cuttlefish',
      'blue-ringed-octopus',
      'fangtooth',
      'black-swallower',
      'bluefin-tuna',
      'yellowfin-tuna',
    ]
    for (const id of ids) {
      const fish = FISH_SPECIES.find((entry) => entry.id === id)!
      const specimen = createCatchFish(ctx, `${id}-catalogue`, fish.look)
      specimen.show(fish.look)
      const mesh = specimen.group.children.find(
        (child) => child.visible,
      ) as import('three').InstancedMesh
      const positions = mesh.geometry.getAttribute('position')
      expect(positions.count, fish.name).toBeGreaterThan(120)
      expect([...positions.array], fish.name).toSatisfy((values: unknown[]) =>
        values.every((value) => Number.isFinite(value)),
      )
    }
    ctx.dispose()
  })
})
