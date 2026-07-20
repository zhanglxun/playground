import { describe, expect, it, vi } from 'vitest'

import { EventBus } from './EventBus'

interface TestEvents {
  changed: { value: number }
}

describe('EventBus', () => {
  it('delivers typed payloads and supports unsubscribe', () => {
    const eventBus = new EventBus<TestEvents>()
    const listener = vi.fn()
    const unsubscribe = eventBus.on('changed', listener)

    eventBus.emit('changed', { value: 3 })
    unsubscribe()
    eventBus.emit('changed', { value: 5 })

    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith({ value: 3 })
  })
})
