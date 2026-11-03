import type { FishingCastRecord } from '../themes/shared/boatFishing'
import type { FishingCastPort, FishingCastUpload } from './CloudFishingCastGateway'

const STORAGE_KEY = 'fishing-cast-log:v1'

interface QueuedCast {
  id: string
  ownerScope: string
  slotId: string
  record: FishingCastRecord
}

export interface FishingCastLogOptions {
  /** 本机队列最多留几条；超出丢最旧的。 */
  limit?: number
  /** 同一个账号攒够这么多条就上传一次。 */
  batchSize?: number
  createId?: () => string
}

/**
 * 挥杆日志（规划 1.13.0 T0）：每一竿先进本机队列（localStorage），登录账号的再批量
 * 传到云端表 `fishing_casts`。
 *
 * - 未登录（游客乐园）**只记本机**，永远不上传；登录后也不补传，免得挂错乐园。
 * - 上传失败（没网、表还没建、乐园还没上云被 RLS 拒）安静地留着，下次再发；不弹错。
 * - 重发是幂等的：客户端生成 id，云端 `on conflict do nothing`。
 */
export class FishingCastLog {
  private readonly limit: number
  private readonly batchSize: number
  private readonly createId: () => string
  private flushing: Promise<void> | null = null

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null,
    private readonly cloud: FishingCastPort | null,
    options: FishingCastLogOptions = {},
  ) {
    this.limit = options.limit ?? 500
    this.batchSize = options.batchSize ?? 10
    this.createId = options.createId ?? (() => crypto.randomUUID())
  }

  record(record: FishingCastRecord, owner: { ownerScope: string; slotId: string }): void {
    const queue = this.read()
    queue.push({
      id: this.createId(),
      ownerScope: owner.ownerScope,
      slotId: owner.slotId,
      record,
    })
    if (queue.length > this.limit) queue.splice(0, queue.length - this.limit)
    this.write(queue)
    if (queue.filter((item) => item.ownerScope === owner.ownerScope).length >= this.batchSize)
      void this.flush(owner.ownerScope)
  }

  /** 本机队列里某个账号（或游客）的待传条数。 */
  pending(ownerScope: string): number {
    return this.read().filter((item) => item.ownerScope === ownerScope).length
  }

  /** 把这个账号攒下的日志传上去。游客、没配云端时什么也不做。 */
  flush(ownerScope: string): Promise<void> {
    const userId = ownerScope.startsWith('user:') ? ownerScope.slice('user:'.length) : null
    const cloud = this.cloud
    if (!userId || !cloud) return Promise.resolve()
    if (this.flushing) return this.flushing
    const run = this.upload(cloud, ownerScope, userId).finally(() => {
      this.flushing = null
    })
    this.flushing = run
    return run
  }

  private async upload(cloud: FishingCastPort, ownerScope: string, userId: string) {
    const mine = this.read().filter((item) => item.ownerScope === ownerScope)
    // 按乐园分批：某个乐园还没上云被拒，不连累别的乐园。
    const bySlot = new Map<string, QueuedCast[]>()
    for (const item of mine) bySlot.set(item.slotId, [...(bySlot.get(item.slotId) ?? []), item])
    for (const items of bySlot.values()) {
      for (let start = 0; start < items.length; start += 100) {
        const chunk = items.slice(start, start + 100)
        const rows: FishingCastUpload[] = chunk.map((item) => ({
          id: item.id,
          userId,
          saveId: item.slotId,
          appVersion: item.record.revision,
          record: item.record,
        }))
        try {
          await cloud.insert(rows)
        } catch (error) {
          console.warn('挥杆日志上传失败，下次再试', error)
          break
        }
        const sent = new Set(chunk.map((item) => item.id))
        this.write(this.read().filter((item) => !sent.has(item.id)))
      }
    }
  }

  private read(): QueuedCast[] {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? (parsed as QueuedCast[]) : []
    } catch {
      return []
    }
  }

  private write(queue: QueuedCast[]): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(queue))
    } catch {
      // 存储满了或被禁用：日志只是调参用的，丢了不影响游戏。
    }
  }
}
