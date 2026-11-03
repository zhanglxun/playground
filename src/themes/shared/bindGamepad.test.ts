import { describe, expect, it } from 'vitest'
import {
  STICK_ENGAGE,
  createGamepadInput,
  detectLayout,
  mergeFishingInput,
  type GamepadLayoutPreference,
} from './bindGamepad'

/** 伪造一只手柄：`held` 是按住的按钮编号，`axes` 是摇杆。 */
function pad(
  options: {
    index?: number
    id?: string
    mapping?: GamepadMappingType
    held?: number[]
    values?: Record<number, number>
    axes?: number[]
  } = {},
): Gamepad {
  const held = new Set(options.held ?? [])
  return {
    id: options.id ?? 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    index: options.index ?? 0,
    connected: true,
    mapping: options.mapping ?? 'standard',
    timestamp: 0,
    axes: options.axes ?? [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: held.has(i),
      touched: held.has(i),
      value: options.values?.[i] ?? (held.has(i) ? 1 : 0),
    })),
    hapticActuators: [],
    vibrationActuator: null,
  } as unknown as Gamepad
}

function harness(layout: GamepadLayoutPreference = 'auto') {
  let pads: (Gamepad | null)[] = []
  const input = createGamepadInput({ getGamepads: () => pads, layout: () => layout })
  return {
    set: (...next: (Gamepad | null)[]) => (pads = next),
    poll: (enabled = true) => input.poll(enabled),
  }
}

describe('手柄输入（规划 1.13.0 T9）', () => {
  it('maps the bottom button to cast / strike / hold-to-reel, firing the press only once', () => {
    const h = harness()
    h.set(pad({ held: [0] }))
    const first = h.poll()
    expect(first.status).toBe('ready')
    expect(first.fishing).toMatchObject({ action: true, actionPressed: true, device: 'gamepad' })
    // 按住不放：一直在收线，但不会连发抛竿。
    expect(h.poll().fishing).toMatchObject({ action: true, actionPressed: false })
    h.set(pad())
    expect(h.poll().fishing.action).toBe(false)
    h.set(pad({ held: [1] }))
    expect(h.poll().fishing.cancelPressed).toBe(true)
  })

  it('lets the right trigger hold the reel past half way', () => {
    const h = harness()
    h.set(pad({ values: { 7: 0.4 } }))
    expect(h.poll().fishing.action).toBe(false)
    h.set(pad({ values: { 7: 0.7 } }))
    expect(h.poll().fishing).toMatchObject({ action: true, actionPressed: false })
  })

  it('swaps action and cancel for Nintendo-layout pads, by id or by setting', () => {
    expect(detectLayout('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe(
      'nintendo',
    )
    expect(detectLayout('Joy-Con (L/R)')).toBe('nintendo')
    expect(detectLayout('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')

    const auto = harness()
    auto.set(pad({ id: 'Pro Controller', held: [1] }))
    const frame = auto.poll()
    expect(frame.layout).toBe('nintendo')
    expect(frame.fishing).toMatchObject({ actionPressed: true, cancelPressed: false })

    const forced = harness('xbox')
    forced.set(pad({ id: 'Pro Controller', held: [1] }))
    expect(forced.poll().fishing).toMatchObject({ actionPressed: false, cancelPressed: true })
  })

  it('steers with the stick through a dead zone with hysteresis, or with the d-pad', () => {
    const h = harness()
    const steer = (x: number) => {
      h.set(pad({ axes: [x, 0, 0, 0] }))
      return h.poll().fishing.steer
    }
    expect(steer(STICK_ENGAGE - 0.05)).toBe(0)
    expect(steer(0.5)).toBe(1)
    // 回到死区边上还算按着（滞回），再往回才松开——不会在边界上抖。
    expect(steer(0.3)).toBe(1)
    expect(steer(0.2)).toBe(0)
    expect(steer(-0.6)).toBe(-1)
    h.set(pad({ held: [15] }))
    expect(h.poll().fishing.steer).toBe(1)
  })

  it('drives the boat: stick or d-pad to sail and turn, X to stop, Y once to dock', () => {
    const h = harness()
    h.set(pad({ axes: [0.8, -0.9, 0, 0] }))
    expect(h.poll().boat).toMatchObject({ forward: true, reverse: false, right: true })
    h.set(pad({ held: [13, 14] }))
    expect(h.poll().boat).toMatchObject({ reverse: true, left: true, forward: false })
    h.set(pad({ held: [2] }))
    expect(h.poll().boat.stop).toBe(true)
    h.set(pad({ held: [3] }))
    expect(h.poll().boat.dock).toBe(true)
    expect(h.poll().boat.dock).toBe(false)
  })

  it('opens the book with the menu button, even while other input is switched off', () => {
    const h = harness()
    h.set(pad({ held: [9] }))
    expect(h.poll(false).menuPressed).toBe(true)
    expect(h.poll(false).menuPressed).toBe(false)
  })

  it('goes quiet while disabled, and a button held through that needs a fresh press', () => {
    const h = harness()
    h.set(pad({ held: [0], axes: [0.9, -0.9, 0, 0] }))
    const off = h.poll(false)
    expect(off.active).toBe(true)
    expect(off.fishing).toMatchObject({ action: false, actionPressed: false, steer: 0 })
    expect(off.boat).toMatchObject({ forward: false, right: false })
    expect(h.poll(true).fishing).toMatchObject({ action: true, actionPressed: false })
  })

  it('ignores non-standard pads and asks for Xbox mode instead of guessing', () => {
    const h = harness()
    h.set(pad({ mapping: '', held: [0] }))
    const frame = h.poll()
    expect(frame.status).toBe('unsupported')
    expect(frame.pad).toBeNull()
    expect(frame.fishing.actionPressed).toBe(false)
  })

  it('clears everything when the pad disconnects, and follows whichever pad is being used', () => {
    const h = harness()
    h.set(pad({ held: [0] }))
    h.poll()
    h.set(null)
    const gone = h.poll()
    expect(gone).toMatchObject({ status: 'none', pad: null })
    expect(gone.fishing.action).toBe(false)

    const a = pad({ index: 0 }),
      b = pad({ index: 1, held: [0] })
    h.set(a, b)
    const frame = h.poll()
    expect(frame.pad?.index).toBe(1)
    expect(frame.fishing.actionPressed).toBe(true)
  })

  it('merges keyboard and pad: either one counts, and the press remembers its device', () => {
    const keyboard = {
      action: false,
      actionPressed: false,
      cancelPressed: false,
      steer: 0 as const,
      device: 'panel' as const,
    }
    const fromPad = { action: true, actionPressed: true, cancelPressed: false, steer: -1 as const }
    expect(mergeFishingInput(keyboard, fromPad)).toMatchObject({
      action: true,
      actionPressed: true,
      steer: -1,
      device: 'gamepad',
    })
    const idle = { action: false, actionPressed: false, cancelPressed: false, steer: 0 as const }
    expect(mergeFishingInput({ ...keyboard, actionPressed: true }, idle)).toMatchObject({
      actionPressed: true,
      device: 'panel',
    })
  })
})

describe('操作说明的手柄键', () => {
  it('toggles the controls help with the view button (left of menu)', () => {
    let pads: Gamepad[] = []
    const input = createGamepadInput({ getGamepads: () => pads })
    pads = [pad({ held: [8] })]
    expect(input.poll(false).helpPressed).toBe(true)
    expect(input.poll(false).helpPressed).toBe(false)
  })
})
