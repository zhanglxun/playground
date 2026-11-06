import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FISH_SPECIES, pickSpecies } from './fishingRules'
import { newMarineGeometry } from './newMarineShapes'

const day = { night: false, rain: false }
const night = { night: true, rain: false }
const rig = ['rig-lobster', 'rig-king-crab']
const glow = ['box-jellyfish', 'glowing-bream']
const deep = ['oarfish', 'gulper-eel', 'siphonophore']

function pool(ground: 'rig' | 'glow' | undefined, conditions = day) {
  return new Set(
    Array.from(
      { length: 10000 },
      (_, i) => pickSpecies('open', false, (i + 0.5) / 10000, conditions, undefined, ground).id,
    ),
  )
}

describe('新增海洋生物', () => {
  it('places each animal in its intended water and keeps the ground species exclusive', () => {
    const open = pool(undefined)
    const platform = pool('rig')
    const bay = pool('glow', night)
    for (const id of rig) {
      expect(platform.has(id), id).toBe(true)
      expect(open.has(id), id).toBe(false)
      expect(bay.has(id), id).toBe(false)
    }
    for (const id of glow) {
      expect(bay.has(id), id).toBe(true)
      expect(open.has(id), id).toBe(false)
      expect(pool('glow').has(id), id).toBe(false)
    }
    for (const id of deep) expect(open.has(id), id).toBe(true)
    expect(new Set(FISH_SPECIES.map((one) => one.id)).size).toBe(FISH_SPECIES.length)
  })
  it('builds separate finite three-dimensional shapes for the six special bodies', () => {
    for (const variant of [
      'lobster',
      'king-crab',
      'oarfish',
      'gulper-eel',
      'box-jelly',
      'siphonophore',
    ]) {
      const geometry = newMarineGeometry(variant)
      const positions = geometry.getAttribute('position')
      expect(positions.count, variant).toBeGreaterThan(100)
      for (const n of positions.array) expect(Number.isFinite(n), variant).toBe(true)
      geometry.computeBoundingBox()
      expect(geometry.boundingBox!.getSize(new THREE.Vector3()).x).toBeGreaterThan(0)
      geometry.dispose()
    }
  })
})
