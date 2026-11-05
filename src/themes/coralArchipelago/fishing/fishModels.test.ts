import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createCatchFish, createFishBatch, FISH_SHAPES } from './fishModels'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { FISH_SPECIES, FISHING_TUNING, pickSpecies, speciesActive } from './fishingRules'
import type { FishLook } from '../../shared/boatFishing'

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
      // 有自己解剖表的鱼（石斑鱼等）举鱼时用身子变体，名字后面带 `:变体`。
      expect(visible[0]!.name.startsWith(`specimen · ${species.look.shape}`)).toBe(true)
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
    // 钓场独有的鱼不在这四片水里出，另有测试（fishingGrounds.test.ts）。
    expect(ids).toEqual(new Set(FISH_SPECIES.filter((s) => !s.grounds).map((species) => species.id)))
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

describe('沉船礁的新鱼模型（规划 1.14.0 A1）', () => {
  const wreck = FISH_SPECIES.filter((species) => species.grounds?.wreck)
  const sizeOf = (look: FishLook, preview = false) => {
    const ctx = new LowPolyModelContext(() => 0)
    const fish = createCatchFish(ctx, 'x', preview ? look : undefined)
    fish.show(look)
    const mesh = fish.group.children.find((child) => child.visible) as THREE.InstancedMesh
    mesh.geometry.computeBoundingBox()
    const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3())
    const tris = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position!.count) / 3
    ctx.dispose()
    return { size, tris, name: mesh.name }
  }

  it('shows each of them held in the hand and in the book, with finite geometry', () => {
    for (const species of wreck)
      for (const preview of [false, true]) {
        const { size, tris } = sizeOf(species.look, preview)
        expect(tris, species.id).toBeGreaterThan(20)
        expect([size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0), species.id).toBe(true)
      }
  })

  it('builds the fish with their own body, so they are not the same fish in different paint', () => {
    const plain = sizeOf(FISH_SPECIES.find((s) => s.id === 'clownfish')!.look).size
    for (const id of ['grouper', 'butterflyfish', 'angelfish', 'boxfish', 'barracuda']) {
      const species = wreck.find((s) => s.id === id)!
      const { size, name } = sizeOf(species.look)
      expect(name, id).toContain(`:${species.look.body}`)
      expect(size.distanceTo(plain), id).toBeGreaterThan(0.05)
    }
    // 梭鱼又细又长，蝴蝶鱼又扁又高。
    const barracuda = sizeOf(wreck.find((s) => s.id === 'barracuda')!.look).size
    expect(barracuda.z / barracuda.y).toBeGreaterThan((plain.z / plain.y) * 1.05)
    const butterfly = sizeOf(wreck.find((s) => s.id === 'butterflyfish')!.look).size
    expect(butterfly.y / butterfly.x).toBeGreaterThan((plain.y / plain.x) * 1.3)
  })

  it('draws jellyfish upright: a bell on top, tentacles hanging below, light in the water', () => {
    const jelly = wreck.find((s) => s.id === 'moon-jelly')!
    const { size } = sizeOf(jelly.look)
    expect(size.y).toBeGreaterThan(size.x * 0.9)
    const ctx = new LowPolyModelContext(() => 0)
    const water = createFishBatch(ctx, 'jellyfish', 1, { underwater: true, sink: true })
    const tris = (water.mesh.geometry.index?.count ?? water.mesh.geometry.attributes.position!.count) / 3
    expect(tris).toBeLessThan(400)
    ctx.dispose()
  })
})
