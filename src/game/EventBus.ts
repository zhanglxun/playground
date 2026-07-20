type EventKey<TEvents extends object> = Extract<keyof TEvents, string>
type EventHandler<TPayload> = (payload: TPayload) => void

export class EventBus<TEvents extends object> {
  private readonly listeners = new Map<EventKey<TEvents>, Set<EventHandler<unknown>>>()

  on<TKey extends EventKey<TEvents>>(
    eventName: TKey,
    handler: EventHandler<TEvents[TKey]>,
  ): () => void {
    const eventListeners = this.listeners.get(eventName) ?? new Set<EventHandler<unknown>>()
    eventListeners.add(handler as EventHandler<unknown>)
    this.listeners.set(eventName, eventListeners)

    return () => {
      this.off(eventName, handler)
    }
  }

  off<TKey extends EventKey<TEvents>>(eventName: TKey, handler: EventHandler<TEvents[TKey]>): void {
    const eventListeners = this.listeners.get(eventName)
    eventListeners?.delete(handler as EventHandler<unknown>)

    if (eventListeners?.size === 0) {
      this.listeners.delete(eventName)
    }
  }

  emit<TKey extends EventKey<TEvents>>(eventName: TKey, payload: TEvents[TKey]): void {
    const eventListeners = this.listeners.get(eventName)
    if (!eventListeners) return

    for (const listener of [...eventListeners]) {
      listener(payload)
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}
