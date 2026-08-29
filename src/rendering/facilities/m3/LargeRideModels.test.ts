import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  createFerrisWheelModel,
  createM3LargeRideModel,
  createRollerCoasterModel,
} from './LargeRideModels'

function measure(group: THREE.Group): { width: number; height: number } {
  const box = new THREE.Box3().setFromObject(group)
  return { width: box.max.x - box.min.x, height: box.max.y - box.min.y }
}

describe('M3 large ride models', () => {
  it('animates the ferris wheel only while running', () => {
    const model = createFerrisWheelModel(12, 6)
    const wheel = model.group.getObjectByName('Ferris Wheel Animated Root')
    expect(wheel).toBeDefined()
    model.update(1, false)
    expect(wheel?.rotation.z).toBe(0)
    model.update(1, true)
    expect(wheel?.rotation.z).toBeLessThan(0)
    model.dispose()
  })

  it('moves the coaster train around its fixed track', () => {
    const model = createRollerCoasterModel(16, 12)
    const train = model.group.getObjectByName('Coaster Train Animated Root')
    const before = train?.position.clone()
    model.update(1, true)
    expect(train?.position.equals(before ?? train.position)).toBe(false)
    model.dispose()
  })

  it('exposes a ferris wheel cabin as the follow target and moves it as the wheel spins', () => {
    const model = createFerrisWheelModel(12, 6)
    expect(model.followTarget).not.toBeNull()
    const before = new THREE.Vector3()
    model.followTarget?.getWorldPosition(before)
    model.update(1, true)
    const after = new THREE.Vector3()
    model.followTarget?.getWorldPosition(after)
    expect(after.equals(before)).toBe(false)
    model.dispose()
  })

  it('exposes the coaster train as the follow target and moves it along the track', () => {
    const model = createRollerCoasterModel(16, 12)
    expect(model.followTarget).not.toBeNull()
    const before = new THREE.Vector3()
    model.followTarget?.getWorldPosition(before)
    model.update(1, true)
    const after = new THREE.Vector3()
    model.followTarget?.getWorldPosition(after)
    expect(after.equals(before)).toBe(false)
    model.dispose()
  })

  it('dispatches models by their facility model key', () => {
    const model = createM3LargeRideModel('ferris-wheel-harbour-low-poly', 12, 6)
    expect(model.group.name).toBe('M3 Ferris Wheel')
    model.dispose()
  })

  it('scales the ferris wheel footprint with the reserved facility footprint', () => {
    const small = createFerrisWheelModel(8, 4)
    const large = createFerrisWheelModel(16, 8)
    expect(measure(large.group).width).toBeGreaterThan(measure(small.group).width * 1.5)
    small.dispose()
    large.dispose()
  })

  it('reads clearly taller than the near-field skyline landmarks at production scale', () => {
    const model = createFerrisWheelModel(12, 6)
    expect(measure(model.group).height).toBeGreaterThan(9)
    model.dispose()
  })

  it('builds named ferris wheel showcase details without realtime lights', () => {
    const model = createFerrisWheelModel(12, 6)
    expect(model.group.getObjectByName('Ferris Wheel Tiered Base')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Double A-Frame Support')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Front A-Frame')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Back A-Frame')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Front A-Frame Left Leg')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Front A-Frame Right Leg')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Back A-Frame Left Leg')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Back A-Frame Right Leg')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Axle Housing')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Hub Cover Front')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Front Axle Gear')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Rim Light Band')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Spoke Joint 1')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Cabin 1 Door and Window Frames')).toBeDefined()
    expect(model.group.getObjectByName('Ferris Wheel Queue Rails')).toBeDefined()
    const ticketSign = model.group.getObjectByName('Ferris Wheel Ticket Sign') as THREE.Mesh
    expect((ticketSign.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0)
    const pointLights: THREE.PointLight[] = []
    model.group.traverse((object) => {
      if (object instanceof THREE.PointLight) pointLights.push(object)
    })
    expect(pointLights).toHaveLength(0)
    model.dispose()
  })

  it('keeps the ferris wheel entrance platform inside its reserved footprint', () => {
    const footprintWidth = 12
    const footprintDepth = 6
    const model = createFerrisWheelModel(footprintWidth, footprintDepth)
    const entrance = model.group.getObjectByName('Ferris Wheel Entrance Platform')
    expect(entrance).toBeDefined()
    const bounds = new THREE.Box3().setFromObject(entrance!)
    expect(bounds.min.x).toBeGreaterThanOrEqual(-footprintWidth / 2)
    expect(bounds.max.x).toBeLessThanOrEqual(footprintWidth / 2)
    expect(bounds.min.z).toBeGreaterThanOrEqual(-footprintDepth / 2)
    expect(bounds.max.z).toBeLessThanOrEqual(footprintDepth / 2)
    model.dispose()
  })

  it('scales the coaster footprint with the reserved facility footprint', () => {
    const small = createRollerCoasterModel(8, 6)
    const large = createRollerCoasterModel(16, 12)
    expect(measure(large.group).width).toBeGreaterThan(measure(small.group).width * 1.5)
    small.dispose()
    large.dispose()
  })

  it('raises the coaster peak well above the previous flat profile at production scale', () => {
    const model = createRollerCoasterModel(16, 12)
    expect(measure(model.group).height).toBeGreaterThan(8)
    model.dispose()
  })

  it('builds a fixed-track coaster showcase without realtime lights or transparent materials', () => {
    const model = createRollerCoasterModel(16, 12)
    expect(model.group.getObjectByName('Coaster Twin Rail Track')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Support Frames')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Support Columns')).toBeInstanceOf(
      THREE.InstancedMesh,
    )
    expect(model.group.getObjectByName('Coaster Support Crossbeams')).toBeInstanceOf(
      THREE.InstancedMesh,
    )
    expect(model.group.getObjectByName('Coaster Station Canopy')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Station Sign')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Train Cars')).toBeInstanceOf(THREE.InstancedMesh)
    expect(model.group.getObjectByName('Coaster Train Seat Backs')).toBeInstanceOf(
      THREE.InstancedMesh,
    )
    expect(model.group.getObjectByName('Coaster Train Lead Car Nose')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Train Couplers')).toBeInstanceOf(
      THREE.InstancedMesh,
    )
    expect(model.group.getObjectByName('Coaster Queue Railing')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Queue Railing Top Rail')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Queue Line')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Track Sign')).toBeDefined()
    expect(model.group.getObjectByName('Coaster Track Sign Board')).toBeDefined()
    const pointLights: THREE.PointLight[] = []
    const transparentMaterials: THREE.Material[] = []
    model.group.traverse((object) => {
      if (object instanceof THREE.PointLight) pointLights.push(object)
      if (object instanceof THREE.Mesh && object.material instanceof THREE.Material) {
        if (object.material.transparent) transparentMaterials.push(object.material)
      }
    })
    expect(pointLights).toHaveLength(0)
    expect(transparentMaterials).toHaveLength(0)
    model.dispose()
  })

  it('moves the coaster couplers along with the train as it follows the track', () => {
    const model = createRollerCoasterModel(16, 12)
    const couplers = model.group.getObjectByName('Coaster Train Couplers')
    expect(couplers).toBeInstanceOf(THREE.InstancedMesh)
    const before = new THREE.Vector3()
    couplers?.getWorldPosition(before)
    model.update(1, true)
    const after = new THREE.Vector3()
    couplers?.getWorldPosition(after)
    expect(after.equals(before)).toBe(false)
    model.dispose()
  })

  it('places the coaster queue line posts leading up to the station platform', () => {
    const model = createRollerCoasterModel(16, 12)
    const queueLine = model.group.getObjectByName('Coaster Queue Line') as THREE.Group
    expect(queueLine).toBeDefined()
    const posts = queueLine.children.filter((child) => child.name === 'Coaster Queue Line Post')
    expect(posts.length).toBeGreaterThanOrEqual(2)
    expect(posts.length).toBeLessThanOrEqual(4)
    model.dispose()
  })
})
