import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { FISH_SPECIES, ODDITIES } from './fishingRules'
import { createCatchFish } from './fishModels'

const shown = (group: THREE.Group) =>
  group.children.filter((child) => child.visible).map((child) => child.name)

describe('钓上来的怪东西的模型（规划 1.13.0 T6）', () => {
  it('shows exactly the one oddity in hand, and swaps back to a fish', () => {
    const catchModel = createCatchFish(new LowPolyModelContext(() => 0), 'Held catch')
    for (const oddity of ODDITIES) {
      catchModel.show(oddity.look)
      expect(shown(catchModel.group)).toEqual([`Held catch · ${oddity.look.shape}`])
      // 硬邦邦的东西：扑腾的动画对它不起作用，也不能出错。
      expect(() => catchModel.animate(1, 1)).not.toThrow()
    }
    catchModel.show(FISH_SPECIES[0]!.look)
    expect(shown(catchModel.group)).toEqual([`Held catch · ${FISH_SPECIES[0]!.look.shape}`])
  })

  it('builds a single-oddity preview for the book without any fish batches', () => {
    const preview = createCatchFish(new LowPolyModelContext(() => 0), 'Book', ODDITIES[2]!.look)
    expect(preview.group.children.map((child) => child.name)).toEqual(['Book · chest'])
    preview.show(ODDITIES[2]!.look, 1.6)
    const box = new THREE.Box3().expandByObject(preview.group)
    expect(box.getSize(new THREE.Vector3()).length()).toBeGreaterThan(0.5)
  })
})
