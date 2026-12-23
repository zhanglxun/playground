import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { applyShot, createShotPath } from './cameraShot'
import { restoreOrbitRadius } from './orbitRadius'

describe('演出镜头', () => {
  it('朝向从头到尾不变，哪怕目标给了高度、每帧还被自由镜头夹回地面', () => {
    const position = new THREE.Vector3(-76, 190, 292)
    const target = new THREE.Vector3(4, 0, 10)
    const offset = position.clone().sub(target)
    const path = createShotPath({ position, zoom: 1.6 }, target, {
      target: [40, 3, -20],
      zoom: 0.8,
      seconds: 4,
    })
    let zoom = 0
    for (let elapsed = 0; elapsed <= 6; elapsed += 1 / 60) {
      zoom = applyShot(path, elapsed, position, target)
      // ParkCameraController.clampTarget 每次 change 都做的两件事。
      target.y = 0
      restoreOrbitRadius(position, target, offset.length())
      expect(position.clone().sub(target).distanceTo(offset)).toBeLessThan(1e-6)
    }
    expect(target.toArray()).toEqual([40, 0, -20])
    expect(zoom).toBeCloseTo(0.8, 6)
  })
})
