import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { cameraControlScheme, VIEWING_MAX_ZOOM_SCALE } from './ParkCameraController'

describe('相机操作映射', () => {
  it('建造模式：左键与单指平移，中键环绕，缩放上限不放宽', () => {
    const scheme = cameraControlScheme(false)
    expect(scheme.left).toBe(THREE.MOUSE.PAN)
    expect(scheme.middle).toBe(THREE.MOUSE.ROTATE)
    expect(scheme.oneFinger).toBe(THREE.TOUCH.PAN)
    expect(scheme.maxZoomScale).toBe(1)
  })

  it('观赏模式：左键与单指环绕，右键仍能平移，缩放上限放宽', () => {
    const scheme = cameraControlScheme(true)
    expect(scheme.left).toBe(THREE.MOUSE.ROTATE)
    expect(scheme.right).toBe(THREE.MOUSE.PAN)
    expect(scheme.oneFinger).toBe(THREE.TOUCH.ROTATE)
    expect(scheme.maxZoomScale).toBe(VIEWING_MAX_ZOOM_SCALE)
    expect(VIEWING_MAX_ZOOM_SCALE).toBeGreaterThan(1)
  })
})
