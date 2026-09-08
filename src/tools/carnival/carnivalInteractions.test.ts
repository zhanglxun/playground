import { expect, it } from 'vitest'
import * as THREE from 'three'
import { buildCarnivalModel, type CarnivalModel } from './carnivalModels'
import { buildCarnivalEntranceMarker } from './carnivalEntranceMarker'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'

const movingParts = [
  ['popcorn-cart', 'popcorn-burst'],
  ['balloon-cart', 'balloon-bouquet'],
  ['candy-kiosk', 'candy-pinwheel'],
  ['ticket-kiosk', 'ticket-feed'],
  ['circus-tent', 'circus-trapeze'],
] as const satisfies ReadonlyArray<readonly [CarnivalModel['key'], string]>
for (const [key, name] of movingParts) {
  it(`${key}: distinct assembly moves, freezes and resumes without a jump`, () => {
    const model = buildCarnivalModel(key)
    try {
      const part = model.group.getObjectByName(name)!
      expect(part).toBeDefined()
      const pose = () => {
        part.updateMatrix()
        return part.matrix.toArray()
      }
      model.update!(0, 1, true)
      const initial = pose()
      model.update!(0.6, 1, true)
      const active = pose()
      expect(active).not.toEqual(initial)
      model.update!(10, 1, false)
      expect(pose()).toEqual(active)
      model.update!(10, 1, true)
      expect(pose()).toEqual(active)
      model.update!(10.1, 1, true)
      expect(pose()).not.toEqual(active)
    } finally {
      model.dispose()
    }
  })
}
it('preview green entrance is on the outside road cell and follows placement rotation', () => {
  const marker = buildCarnivalEntranceMarker('popcorn-cart')!
  try {
    const flag = marker.group.getObjectByName('Facility Entrance')!
    expect(flag.position.toArray()).toEqual([1, 0, 3])
    for (let turn = 0; turn < 4; turn++) {
      marker.group.rotation.y = (turn * Math.PI) / 2
      marker.group.updateMatrixWorld(true)
      const expected = new THREE.Vector3(1, 0, 3).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        (turn * Math.PI) / 2,
      )
      expect(flag.getWorldPosition(new THREE.Vector3()).distanceTo(expected)).toBeLessThan(1e-6)
    }
    expect(marker.materials[0]!.color.getHex()).toBe(0x65c788)
  } finally {
    disposeFacilityModelParts(marker)
  }
  expect(buildCarnivalEntranceMarker('parade-lane')).toBeNull()
  expect(buildCarnivalEntranceMarker('star-moon-float')).toBeNull()
})
