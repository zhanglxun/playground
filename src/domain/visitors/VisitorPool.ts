import type { CreateVisitorOptions, VisitorInstance } from './Visitor'
import { cloneVisitor, createVisitorInstance, resetVisitorInstance } from './Visitor'

export interface VisitorPoolOptions {
  initialSize?: number
  maxSize?: number
}

interface PoolEntry {
  inUse: boolean
  visitor: VisitorInstance
}

export class VisitorPool {
  private readonly entries: PoolEntry[] = []
  private readonly activeById = new Map<string, PoolEntry>()
  readonly maxSize: number

  constructor(options: VisitorPoolOptions = {}) {
    const initialSize = options.initialSize ?? 20
    this.maxSize = options.maxSize ?? 80
    if (!Number.isInteger(initialSize) || initialSize < 0)
      throw new RangeError('对象池初始大小必须是非负整数')
    if (!Number.isInteger(this.maxSize) || this.maxSize <= 0 || initialSize > this.maxSize) {
      throw new RangeError('对象池上限必须是正整数且不小于初始大小')
    }
    for (let index = 0; index < initialSize; index += 1) this.entries.push(this.createEntry(index))
  }

  acquire(options: CreateVisitorOptions): VisitorInstance | null {
    if (this.activeById.has(options.id)) throw new Error(`游客 id 已在使用: ${options.id}`)
    let entry = this.entries.find((candidate) => !candidate.inUse)
    if (!entry && this.entries.length < this.maxSize) {
      entry = this.createEntry(this.entries.length)
      this.entries.push(entry)
    }
    if (!entry) return null
    resetVisitorInstance(entry.visitor, options)
    entry.inUse = true
    this.activeById.set(entry.visitor.id, entry)
    return entry.visitor
  }

  release(visitorId: string): boolean {
    const entry = this.activeById.get(visitorId)
    if (!entry) return false
    entry.visitor.state = 'exited'
    entry.visitor.target = null
    entry.visitor.currentPath.length = 0
    entry.visitor.visitedFacilityIds.length = 0
    entry.inUse = false
    this.activeById.delete(visitorId)
    return true
  }

  getActive(visitorId: string): VisitorInstance | null {
    return this.activeById.get(visitorId)?.visitor ?? null
  }

  getActiveVisitors(): VisitorInstance[] {
    return [...this.activeById.values()].map(({ visitor }) => visitor)
  }

  getSnapshot(): VisitorInstance[] {
    return this.getActiveVisitors().map(cloneVisitor)
  }

  getStats(): { active: number; available: number; allocated: number; max: number } {
    return {
      active: this.activeById.size,
      available: this.entries.length - this.activeById.size,
      allocated: this.entries.length,
      max: this.maxSize,
    }
  }

  restore(visitors: readonly VisitorInstance[]): void {
    for (const visitorId of [...this.activeById.keys()]) this.release(visitorId)
    for (const source of visitors.slice(0, this.maxSize)) {
      const visitor = this.acquire({
        id: source.id,
        name: source.name,
        type: source.type,
        entrance: source.currentGridPosition,
        enteredAtGameSeconds: source.enteredAtGameSeconds,
        budget: source.budget,
      })
      if (visitor) Object.assign(visitor, cloneVisitor(source))
    }
  }

  private createEntry(index: number): PoolEntry {
    return {
      inUse: false,
      visitor: createVisitorInstance({
        id: `pooled-visitor-${index}`,
        name: '等待入园',
        entrance: { x: 0, y: 0 },
        enteredAtGameSeconds: 0,
        budget: 0,
      }),
    }
  }
}
