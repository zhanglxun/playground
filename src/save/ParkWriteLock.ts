/**
 * 同一浏览器同一账号同一乐园只允许一个活动写入者（design §8.7）。
 * 优先用 Web Locks API 抢占式加锁；不支持时降级为 BroadcastChannel 心跳协商。
 * 两条路径都做不到时（非浏览器环境/测试）放行，因为没有协调手段可用。
 */
export interface ParkWriteLock {
  release(): void
}

export interface ParkWriteLockPort {
  /** 尝试成为该 key 的唯一写入者；已被其他标签页占用时返回 null，不阻塞等待。 */
  acquire(key: string): Promise<ParkWriteLock | null>
}

interface WebLocksLike {
  request<T>(
    name: string,
    options: { ifAvailable: true },
    callback: (lock: { name: string } | null) => Promise<T>,
  ): Promise<T>
}

export class WebLocksSingleWriter implements ParkWriteLockPort {
  constructor(private readonly locks: WebLocksLike) {}

  async acquire(key: string): Promise<ParkWriteLock | null> {
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let resolveGranted!: (granted: boolean) => void
    const granted = new Promise<boolean>((resolve) => {
      resolveGranted = resolve
    })
    this.locks
      .request(`park-write:${key}`, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          resolveGranted(false)
          return
        }
        resolveGranted(true)
        await held
      })
      .catch(() => resolveGranted(false))
    return (await granted) ? { release } : null
  }
}

export interface BroadcastChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  close(): void
}

interface LockMessage {
  type: 'claim' | 'heartbeat' | 'release'
  writerId: string
  at: number
}

function isLockMessage(value: unknown): value is LockMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as LockMessage).type === 'string' &&
    typeof (value as LockMessage).writerId === 'string' &&
    typeof (value as LockMessage).at === 'number'
  )
}

/**
 * Web Locks 不可用时的降级方案：广播「有没有人在用」，短暂等待既有写入者的心跳；
 * 没人应答就宣布占用并周期性发心跳。持有者标签页崩溃时不会再发心跳，之后新来的
 * 探测自然听不到任何应答从而正常接管——不需要主动过期机制。staleAfterMs 只是
 * 防御性上限，避免极端场景下一条陈旧心跳被误判为仍然存活。
 */
export class BroadcastChannelSingleWriter implements ParkWriteLockPort {
  constructor(
    private readonly createChannel: (name: string) => BroadcastChannelLike,
    private readonly options: {
      probeWindowMs?: number
      heartbeatIntervalMs?: number
      staleAfterMs?: number
      randomId?: () => string
    } = {},
  ) {}

  async acquire(key: string): Promise<ParkWriteLock | null> {
    const probeWindowMs = this.options.probeWindowMs ?? 150
    const heartbeatIntervalMs = this.options.heartbeatIntervalMs ?? 2000
    const staleAfterMs = this.options.staleAfterMs ?? 5000
    const writerId = (this.options.randomId ?? (() => Math.random().toString(36).slice(2)))()

    const channel = this.createChannel(`park-write-lock:${key}`)
    let activeHolder: string | null = null
    let holderLastSeen = 0

    const onMessage = (event: { data: unknown }): void => {
      if (!isLockMessage(event.data) || event.data.writerId === writerId) return
      if (event.data.type === 'release') {
        if (event.data.writerId === activeHolder) activeHolder = null
        return
      }
      activeHolder = event.data.writerId
      holderLastSeen = event.data.at
    }
    channel.addEventListener('message', onMessage)

    await sleep(probeWindowMs)

    if (activeHolder && Date.now() - holderLastSeen < staleAfterMs) {
      channel.removeEventListener('message', onMessage)
      channel.close()
      return null
    }

    channel.postMessage({ type: 'claim', writerId, at: Date.now() } satisfies LockMessage)
    const heartbeat = setInterval(() => {
      channel.postMessage({ type: 'heartbeat', writerId, at: Date.now() } satisfies LockMessage)
    }, heartbeatIntervalMs)

    return {
      release: () => {
        clearInterval(heartbeat)
        channel.postMessage({ type: 'release', writerId, at: Date.now() } satisfies LockMessage)
        channel.removeEventListener('message', onMessage)
        channel.close()
      },
    }
  }
}

/** 没有任何协调手段（非浏览器环境）时直接放行——没法做得更好，但也不应该阻塞游戏启动。 */
export class NoopSingleWriter implements ParkWriteLockPort {
  async acquire(): Promise<ParkWriteLock | null> {
    return { release: () => {} }
  }
}

export function createParkWriteLockCoordinator(): ParkWriteLockPort {
  const nav = globalThis.navigator as (Navigator & { locks?: WebLocksLike }) | undefined
  if (nav?.locks) return new WebLocksSingleWriter(nav.locks)
  if (typeof BroadcastChannel !== 'undefined') {
    return new BroadcastChannelSingleWriter((name) => new BroadcastChannel(name))
  }
  return new NoopSingleWriter()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
