import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createParisWorld } from './createParisWorld'
import { PARIS_THEME } from './parisTheme'

describe('Paris world performance budget', () => {
  it('keeps repeated scenery instanced and survives a simulated one-hour session', () => {
    const runtime = createParisWorld(PARIS_THEME.world)
    let objectCount = 0
    let instancedCount = 0
    runtime.root.traverse((object) => {
      objectCount += 1
      if (object instanceof THREE.InstancedMesh) instancedCount += 1
    })

    expect(instancedCount).toBeGreaterThanOrEqual(2)
    expect(objectCount).toBeLessThan(450)
    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })
})
