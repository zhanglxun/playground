import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { SYDNEY_DECORATIONS } from '../../../themes/sydney/sydneyDecorations'
import { SYDNEY_BUSH_DECORATION_MODELS } from './sydneyBushModels'

describe('Sydney bush decoration models', () => {
  it('registers a builder for every australian-bush decoration modelKey', () => {
    const bushModelKeys = Object.values(SYDNEY_DECORATIONS)
      .filter((decoration) => decoration.zonePackId === 'australian-bush')
      .map(({ modelKey }) => modelKey)
    expect(bushModelKeys).toHaveLength(5)
    for (const key of bushModelKeys) {
      expect(SYDNEY_BUSH_DECORATION_MODELS[key], key).toBeDefined()
    }
  })

  it('every model builds a non-empty group and disposes cleanly, twice in a row without throwing', () => {
    for (const build of Object.values(SYDNEY_BUSH_DECORATION_MODELS)) {
      const model = build()
      expect(model.group.children.length).toBeGreaterThan(0)
      model.dispose()
      model.dispose() // idempotent
    }
  })

  it('renders a recognizable koala figure hugging the tree trunk', () => {
    const model = SYDNEY_BUSH_DECORATION_MODELS['sydney-koala-tree-hug']!()
    const koala = model.group.getObjectByName('Koala')!
    expect(koala.getObjectByName('koala-head')).toBeDefined()
    expect(koala.getObjectByName('koala-nose')).toBeDefined()
    expect(koala.getObjectsByProperty('name', 'koala-eye')).toHaveLength(2)
    expect(koala.getObjectsByProperty('name', 'koala-arm')).toHaveLength(2)
    expect(model.group.getObjectByName('Eucalyptus trunk')).toBeDefined()
    expect(model.group.getObjectsByProperty('name', 'eucalyptus-root-flare')).toHaveLength(3)
    model.dispose()
  })

  it('builds a layered low-poly eucalyptus grove with a readable ground footprint', () => {
    const model = SYDNEY_BUSH_DECORATION_MODELS['sydney-eucalyptus-grove']!()
    expect(model.group.getObjectsByProperty('name', 'eucalyptus-trunk')).toHaveLength(3)
    expect(model.group.getObjectsByProperty('name', 'eucalyptus-foliage')).toHaveLength(9)
    expect(model.group.getObjectsByProperty('name', 'grove-ground-rock')).toHaveLength(3)
    expect(model.group.getObjectsByProperty('name', 'grove-leaf-litter')).toHaveLength(4)
    model.dispose()
  })

  it('builds an opaque tensioned shade sail above a compact picnic table', () => {
    const model = SYDNEY_BUSH_DECORATION_MODELS['sydney-picnic-shade-sail']!()
    const sail = model.group.getObjectByName('tensioned-shade-sail') as THREE.Mesh
    const posts = model.group.getObjectsByProperty('name', 'shade-sail-post') as THREE.Mesh[]
    expect(posts).toHaveLength(3)
    expect(model.group.getObjectsByProperty('name', 'shade-sail-footing')).toHaveLength(3)
    expect(model.group.getObjectsByProperty('name', 'shade-sail-collar')).toHaveLength(3)
    expect(new Set(posts.map((post) => post.material))).toHaveLength(1)
    expect((sail.geometry.getAttribute('position') as THREE.BufferAttribute).count).toBe(9)
    expect((sail.material as THREE.MeshStandardMaterial).transparent).toBe(false)
    expect(model.group.getObjectByName('picnic-ground-mat')).toBeDefined()
    expect(model.group.getObjectByName('Picnic table')).toBeDefined()
    expect(model.group.getObjectByName('picnic-basket')).toBeDefined()
    model.dispose()
  })
})
