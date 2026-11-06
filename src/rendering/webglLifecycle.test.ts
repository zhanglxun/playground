import { describe, expect, it, vi } from 'vitest'
import { disposePreviewRenderer, watchWebGLContext } from './webglLifecycle'

describe('WebGL lifecycle', () => {
  it('disposes temporary renderers and actively releases their contexts', () => {
    const calls: string[] = []
    disposePreviewRenderer({ dispose: () => calls.push('dispose'), forceContextLoss: () => calls.push('loss') })
    expect(calls).toEqual(['dispose', 'loss'])
  })
  it('allows the browser to restore the main context and unregisters listeners', () => {
    const canvas = new EventTarget(), lost = vi.fn(), restored = vi.fn()
    const stop = watchWebGLContext(canvas, lost, restored)
    const event = new Event('webglcontextlost', { cancelable: true })
    canvas.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(lost).toHaveBeenCalledOnce()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(restored).toHaveBeenCalledOnce()
    stop()
    canvas.dispatchEvent(new Event('webglcontextlost'))
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect(lost).toHaveBeenCalledOnce()
    expect(restored).toHaveBeenCalledOnce()
  })
})
