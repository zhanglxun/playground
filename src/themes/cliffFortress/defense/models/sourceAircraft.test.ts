import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AIR_MODELS } from './index'
import { createHeliKits } from '../../../coralArchipelago/rigHeli/heliModel'
import { buildSeaplane } from '../../../../rendering/facilities/facilityModels/seaplaneDockModel'
import {
  createFacilityModelParts,
  disposeFacilityModelParts,
} from '../../../../rendering/facilities/facilityModels/facilityModelCtx'

function triangleCount(g: THREE.BufferGeometry) {
  return (g.index?.count ?? g.getAttribute('position').count) / 3
}

describe('战斗飞机复用原设施模型', () => {
  it('保留直升机的原始机身、主旋翼和多种原配色', () => {
    const source = createHeliKits()
    for (const id of ['gunheli']) {
      const model = AIR_MODELS[id]!()
      expect(model.body.getAttribute('position').count).toBe(
        (source.body.positions.length + source.tail.kit.positions.length) / 3,
      )
      expect(model.rotor!.getAttribute('position').count).toBe(source.main.kit.positions.length / 3)
      expect(Array.from(model.body.getAttribute('color').array)).toEqual(
        [...source.body.colors, ...source.tail.kit.colors].map(Math.fround),
      )
      model.body.dispose()
      model.rotor!.dispose()
    }
  })
  it('保留潟湖飞机原始机体和螺旋桨，仅省略翼尖灯与桨毂', () => {
    const parts = createFacilityModelParts('source')
    const plane = new THREE.Group()
    parts.group.add(plane)
    buildSeaplane(parts, plane)
    const prop = parts.spinningParts.find((part) => part.object.name === 'Propeller')!.object
    let bodyTriangles = 0,
      rotorTriangles = 0
    plane.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (parts.runningLights.some((light) => light.material === object.material)) return
      let rotor = false
      for (let node: THREE.Object3D | null = object; node && node !== plane; node = node.parent)
        if (node === prop) rotor = true
      if (rotor && object.geometry.type === 'SphereGeometry') return
      if (rotor) rotorTriangles += triangleCount(object.geometry)
      else bodyTriangles += triangleCount(object.geometry)
    })
    const model = AIR_MODELS.seabomber!()
    expect(triangleCount(model.body)).toBe(bodyTriangles)
    expect(triangleCount(model.rotor!)).toBe(rotorTriangles)
    expect(bodyTriangles + rotorTriangles).toBeLessThanOrEqual(700)
    model.body.dispose()
    model.rotor!.dispose()
    disposeFacilityModelParts(parts)
  })
})
