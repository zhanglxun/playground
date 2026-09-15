import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountCoralCoveScenic } from './mountCoralCoveScenic'

const fixture = vi.hoisted(() => ({
  loop: null as ((now: number) => void) | null,
  navigation: {
    active: false,
    pose: { x: 9.5, z: 14, heading: 0, speed: 0 },
    reset: vi.fn(),
    clearInput: vi.fn(),
    setInput: vi.fn(),
  },
  dispose: vi.fn(),
}))
vi.mock('three', async (original) => {
  const three = await original<typeof import('three')>()
  return {
    ...three,
    WebGLRenderer: class {
      shadowMap = {}
      setPixelRatio() {}
      setSize() {}
      render() {}
      dispose() {
        fixture.dispose()
      }
      setAnimationLoop(loop: typeof fixture.loop) {
        fixture.loop = loop
      }
    },
  }
})
vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three')
  return {
    OrbitControls: class {
      target = new Vector3()
      mouseButtons = {}
      update() {}
      dispose() {}
    },
  }
})
vi.mock('../themes/coralCove/coralCoveTheme', async () => {
  const { Group } = await import('three')
  return {
    CORAL_COVE_THEME: {
      weatherPalette: {},
      world: {
        environment: {},
        camera: { initialPosition: [58, 68, 86], initialTarget: [0, 0, 1], viewHeight: 36 },
      },
      createWorld: () => ({ root: new Group(), update() {}, dispose() {} }),
    },
  }
})
vi.mock('../themes/coralCove/coveNavigation', () => ({
  getCoveNavigation: () => fixture.navigation,
}))
vi.mock('../rendering/environment/EnvironmentRenderer', () => ({
  EnvironmentRenderer: class {
    update() {}
    dispose() {}
  },
  resolveFogView() {},
}))
vi.mock('../rendering/environment/HorizonBackdrop', () => ({
  HorizonBackdrop: class {
    update() {}
    dispose() {}
  },
}))
vi.mock('../rendering/environment/RainParticles', () => ({
  RainParticles: class {
    update() {}
    setCenter() {}
    dispose() {}
  },
}))

function emit(target: EventTarget, type: string, fields: Record<string, unknown> = {}) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, fields)
  target.dispatchEvent(event)
}
function setup() {
  const windowTarget = new EventTarget()
  Object.assign(windowTarget, { devicePixelRatio: 1 })
  const documentTarget = Object.assign(new EventTarget(), {
    activeElement: null as unknown,
    hidden: false,
  })
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 800,
    clientHeight: 600,
    focus() {
      documentTarget.activeElement = canvas
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 800, height: 600 }
    },
  })
  vi.stubGlobal('window', windowTarget)
  vi.stubGlobal('document', documentTarget)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  return { windowTarget, documentTarget, canvas: canvas as unknown as HTMLCanvasElement }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('scenic input lifecycle', () => {
  it('clears held input on blur and mode exit, and removes listeners on dispose', () => {
    const { canvas, windowTarget } = setup()
    const host = mountCoralCoveScenic(canvas)
    expect(fixture.navigation.active).toBe(true)
    emit(windowTarget, 'keydown', { code: 'KeyW' })
    fixture.loop?.(performance.now() + 16)
    expect(fixture.navigation.setInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ forward: true }),
    )
    emit(windowTarget, 'blur')
    fixture.loop?.(performance.now() + 32)
    expect(fixture.navigation.setInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ forward: false }),
    )
    host.setDriving(false)
    emit(windowTarget, 'keydown', { code: 'KeyW' })
    fixture.loop?.(performance.now() + 48)
    expect(fixture.navigation.setInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ forward: false, stop: true }),
    )
    host.dispose()
    expect(fixture.navigation.active).toBe(false)
    expect(fixture.loop).toBeNull()
    const clears = fixture.navigation.clearInput.mock.calls.length
    emit(windowTarget, 'blur')
    emit(canvas, 'blur')
    expect(fixture.navigation.clearInput).toHaveBeenCalledTimes(clears)
    host.dispose()
    expect(fixture.dispose).toHaveBeenCalledTimes(1)
  })
  it('ignores typing outside the canvas and resets each new visit', () => {
    const { canvas, windowTarget, documentTarget } = setup()
    const host = mountCoralCoveScenic(canvas)
    documentTarget.activeElement = null
    emit(windowTarget, 'keydown', { code: 'KeyW' })
    fixture.loop?.(performance.now() + 16)
    expect(fixture.navigation.setInput).toHaveBeenLastCalledWith(
      expect.objectContaining({ forward: false }),
    )
    expect(fixture.navigation.reset).toHaveBeenCalledTimes(1)
    host.dispose()
    const next = mountCoralCoveScenic(canvas)
    expect(fixture.navigation.reset).toHaveBeenCalledTimes(2)
    next.dispose()
  })
})
