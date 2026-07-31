import { describe, expect, it } from 'vitest'

import {
  BroadcastChannelSingleWriter,
  WebLocksSingleWriter,
  type BroadcastChannelLike,
} from './ParkWriteLock'

class FakeWebLocks {
  private readonly held = new Set<string>()

  async request<T>(
    name: string,
    _options: { ifAvailable: true },
    callback: (lock: { name: string } | null) => Promise<T>,
  ): Promise<T> {
    if (this.held.has(name)) return callback(null)
    this.held.add(name)
    try {
      return await callback({ name })
    } finally {
      this.held.delete(name)
    }
  }
}

class FakeBroadcastBus {
  private readonly listeners = new Map<string, Set<(event: { data: unknown }) => void>>()

  channel(name: string): BroadcastChannelLike {
    const listenersFor = (): Set<(event: { data: unknown }) => void> => {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set())
      return this.listeners.get(name)!
    }
    return {
      postMessage: (message) => {
        queueMicrotask(() => {
          for (const listener of listenersFor()) listener({ data: message })
        })
      },
      addEventListener: (_type, listener) => listenersFor().add(listener),
      removeEventListener: (_type, listener) => listenersFor().delete(listener),
      close: () => {},
    }
  }
}

const flush = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('WebLocksSingleWriter', () => {
  it('同一 key 只有一个调用方能拿到锁，release 后可以被下一个调用方拿到', async () => {
    const writer = new WebLocksSingleWriter(new FakeWebLocks())
    const first = await writer.acquire('park-1')
    expect(first).not.toBeNull()

    const second = await writer.acquire('park-1')
    expect(second).toBeNull()

    first?.release()
    await flush()

    const third = await writer.acquire('park-1')
    expect(third).not.toBeNull()
  })

  it('不同 key 互不影响', async () => {
    const writer = new WebLocksSingleWriter(new FakeWebLocks())
    const a = await writer.acquire('park-a')
    const b = await writer.acquire('park-b')
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
  })
})

describe('BroadcastChannelSingleWriter', () => {
  it('探测窗口内没有人应答时，宣布占用并成功拿到锁', async () => {
    const bus = new FakeBroadcastBus()
    const writer = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      randomId: () => 'writer-a',
    })
    const lock = await writer.acquire('park-1')
    expect(lock).not.toBeNull()
    lock?.release()
  })

  it('另一个写入者正在心跳时，探测窗口内会拒绝加锁', async () => {
    const bus = new FakeBroadcastBus()
    const writerA = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      heartbeatIntervalMs: 10,
      randomId: () => 'writer-a',
    })
    const lockA = await writerA.acquire('park-1')
    expect(lockA).not.toBeNull()

    const writerB = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 30,
      randomId: () => 'writer-b',
    })
    const lockB = await writerB.acquire('park-1')
    expect(lockB).toBeNull()

    lockA?.release()
  })

  it('持有者 release 之后，新的写入者可以拿到锁', async () => {
    const bus = new FakeBroadcastBus()
    const writerA = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      heartbeatIntervalMs: 200,
      randomId: () => 'writer-a',
    })
    const lockA = await writerA.acquire('park-1')
    expect(lockA).not.toBeNull()
    lockA?.release()
    await flush(10)

    const writerB = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      randomId: () => 'writer-b',
    })
    const lockB = await writerB.acquire('park-1')
    expect(lockB).not.toBeNull()
  })

  it('不同 key 互不影响', async () => {
    const bus = new FakeBroadcastBus()
    const writerA = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      heartbeatIntervalMs: 200,
      randomId: () => 'writer-a',
    })
    const lockA = await writerA.acquire('park-1')
    const writerB = new BroadcastChannelSingleWriter((name) => bus.channel(name), {
      probeWindowMs: 5,
      randomId: () => 'writer-b',
    })
    const lockB = await writerB.acquire('park-2')
    expect(lockA).not.toBeNull()
    expect(lockB).not.toBeNull()
    lockA?.release()
    lockB?.release()
  })
})
