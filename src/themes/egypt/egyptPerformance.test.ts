import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createEgyptWorld } from './createEgyptWorld'
import { EGYPT_THEME } from './egyptTheme'

describe('Egypt world performance budget', () => {
  it('keeps repeated scenery instanced and survives a simulated one-hour session', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    let objectCount = 0
    let instancedCount = 0
    runtime.root.traverse((object) => {
      objectCount += 1
      if (object instanceof THREE.InstancedMesh) instancedCount += 1
    })

    // Palm groves, papyrus beds, lotus rafts and the torch line are all batched;
    // building them as individual meshes pushed this past 600 objects.
    expect(instancedCount).toBeGreaterThanOrEqual(8)
    expect(objectCount).toBeLessThan(380)
    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })
})
