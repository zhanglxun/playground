import type { FishingInput } from './boatFishing'

/**
 * 手柄（规划 1.13.0 T9）：只管开船和钓鱼，建造、铺路、装饰仍用鼠标。
 *
 * 每帧 `navigator.getGamepads()` 轮询（不依赖事件），把手柄翻译成和键盘一样的两份输入：
 * 钓鱼的 `FishingInput`、开船的方向键布尔量。只认浏览器报告为标准映射（`mapping ===
 * 'standard'`）的手柄——标准映射按**位置**编号：0 下、1 右、2 左、3 上、6/7 左右扳机、
 * 9 菜单、12～15 十字键；左摇杆是轴 0（左右）和轴 1（上下，往上推是负数）。
 *
 * 按键布局：Xbox 式（默认）下方按钮是动作、右侧按钮是放弃；任天堂式（Switch Pro、Joy-Con，
 * 按 `gamepad.id` 认）反过来——常玩 Switch 的孩子会下意识按右边那个「A」。
 *
 * 不认识的手柄（非标准映射）一律不用，免得按键错位；界面提示切到 Xbox 模式。
 */

export type GamepadLayout = 'xbox' | 'nintendo'
export type GamepadLayoutPreference = 'auto' | GamepadLayout

export type GamepadStatus = 'none' | 'ready' | 'unsupported'

export interface GamepadBoatInput {
  forward: boolean
  reverse: boolean
  left: boolean
  right: boolean
  /** 左侧按钮（X）：刹停，等同 Space。 */
  stop: boolean
  /** 上方按钮（Y）这一帧刚按下：泊位附近停靠，等同 Enter。 */
  dock: boolean
  /** 右扳机（RT）按住：加速，等同 Shift。 */
  boost?: boolean
}

export interface GamepadFrame {
  status: GamepadStatus
  layout: GamepadLayout
  /** 这一帧手柄上有没有任何操作（用来切换界面上的按键提示）。 */
  active: boolean
  fishing: FishingInput
  boat: GamepadBoatInput
  /** 菜单键这一帧刚按下：打开 / 关闭图鉴。 */
  menuPressed: boolean
  /** 选择键（菜单键左边那颗，标准映射 8）这一帧刚按下：打开 / 关闭操作说明。 */
  helpPressed: boolean
  /** 正在用的那只手柄（给振动用）；没有可用手柄时为 null。 */
  pad: Gamepad | null
}

/** 摇杆死区：推过 `ENGAGE` 才算按下，回到 `RELEASE` 以内才算松开（滞回，防抖）。 */
export const STICK_ENGAGE = 0.35
export const STICK_RELEASE = 0.25
/** 扳机压过这么深算按住收线（霍尔扳机是 0～1 的模拟量）。 */
export const TRIGGER_HOLD = 0.5

const BUTTON = {
  bottom: 0,
  right: 1,
  left: 2,
  top: 3,
  leftTrigger: 6,
  rightTrigger: 7,
  view: 8,
  menu: 9,
  up: 12,
  down: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const

/** 任天堂布局的手柄：Switch Pro、Joy-Con，或者任天堂的厂商号 057e。 */
export function detectLayout(id: string): GamepadLayout {
  return /pro controller|joy-?con|057e/i.test(id) ? 'nintendo' : 'xbox'
}

const IDLE_BOAT: GamepadBoatInput = {
  forward: false,
  reverse: false,
  left: false,
  right: false,
  stop: false,
  dock: false,
}
const IDLE_FISHING: FishingInput = {
  action: false,
  actionPressed: false,
  cancelPressed: false,
  steer: 0,
}

export function createGamepadInput(
  options: {
    getGamepads?: () => readonly (Gamepad | null)[]
    layout?: () => GamepadLayoutPreference
  } = {},
) {
  const getGamepads =
    options.getGamepads ??
    (() =>
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : [])
  const layoutPreference = options.layout ?? (() => 'auto' as const)
  let chosen: number | null = null
  let previous: boolean[] = []
  // 摇杆四个方向各自的滞回状态。
  const stick = { left: false, right: false, up: false, down: false }
  const resetState = () => {
    previous = []
    stick.left = stick.right = stick.up = stick.down = false
  }

  const pressed = (pad: Gamepad, index: number) => {
    const button = pad.buttons[index]
    return Boolean(button && (button.pressed || button.value > TRIGGER_HOLD))
  }
  const hysteresis = (on: boolean, value: number) =>
    on ? value > STICK_RELEASE : value > STICK_ENGAGE

  return {
    /**
     * 读这一帧。`enabled` 为 false（暂停、在建造、页面在后台）时照样追踪手柄，但输入全部
     * 归零，免得在后台误响应；按住的键在重新可用后要重新按一次才触发。
     */
    poll(enabled: boolean): GamepadFrame {
      const pads = [...getGamepads()].filter((pad): pad is Gamepad => Boolean(pad?.connected))
      const standard = pads.filter((pad) => pad.mapping === 'standard')
      const status: GamepadStatus = standard.length ? 'ready' : pads.length ? 'unsupported' : 'none'
      // 多只手柄时用最近有操作的那只。
      const anyInput = (pad: Gamepad) =>
        pad.buttons.some((button) => button.pressed || button.value > TRIGGER_HOLD) ||
        pad.axes.slice(0, 2).some((axis) => Math.abs(axis) > STICK_ENGAGE)
      const busy = standard.find(anyInput)
      const current =
        busy ?? standard.find((pad) => pad.index === chosen) ?? standard[0] ?? null
      if (!current || current.index !== chosen) {
        resetState()
        chosen = current?.index ?? null
      }
      const preference = layoutPreference()
      const layout =
        preference === 'auto' ? (current ? detectLayout(current.id) : 'xbox') : preference
      if (!current)
        return {
          status,
          layout,
          active: false,
          fishing: IDLE_FISHING,
          boat: IDLE_BOAT,
          menuPressed: false,
          helpPressed: false,
          pad: null,
        }

      const now = current.buttons.map((_, index) => pressed(current, index))
      const before = previous
      const edge = (index: number) => Boolean(now[index]) && !before[index]
      previous = now
      const x = current.axes[0] ?? 0,
        y = current.axes[1] ?? 0
      stick.left = hysteresis(stick.left, -x)
      stick.right = hysteresis(stick.right, x)
      stick.up = hysteresis(stick.up, -y)
      stick.down = hysteresis(stick.down, y)
      const active = anyInput(current)
      if (!enabled)
        return {
          status,
          layout,
          active,
          fishing: IDLE_FISHING,
          boat: IDLE_BOAT,
          menuPressed: edge(BUTTON.menu),
          helpPressed: edge(BUTTON.view),
          pad: current,
        }

      const actionButton = layout === 'nintendo' ? BUTTON.right : BUTTON.bottom
      const cancelButton = layout === 'nintendo' ? BUTTON.bottom : BUTTON.right
      const left = stick.left || Boolean(now[BUTTON.dpadLeft])
      const right = stick.right || Boolean(now[BUTTON.dpadRight])
      return {
        status,
        layout,
        active,
        fishing: {
          action: Boolean(now[actionButton]) || Boolean(now[BUTTON.rightTrigger]),
          actionPressed: edge(actionButton),
          cancelPressed: edge(cancelButton),
          steer: ((right ? 1 : 0) - (left ? 1 : 0)) as -1 | 0 | 1,
          device: 'gamepad',
          // 上方按钮（Xbox 的 Y、任天堂的 X）：开箱（规划 1.15.0）；靠码头时同一个键是停靠。
          ...(edge(BUTTON.top) ? { openPressed: true } : {}),
        },
        boat: {
          forward: stick.up || Boolean(now[BUTTON.up]),
          reverse: stick.down || Boolean(now[BUTTON.down]),
          left,
          right,
          stop: Boolean(now[BUTTON.left]),
          dock: edge(BUTTON.top),
          boost: Boolean(now[BUTTON.rightTrigger]),
        },
        menuPressed: edge(BUTTON.menu),
        helpPressed: edge(BUTTON.view),
        pad: current,
      }
    },
  }
}

/** 键盘（或面板按钮）与手柄的钓鱼输入合并：任一个为真就是真。 */
export function mergeFishingInput(keyboard: FishingInput, pad: FishingInput): FishingInput {
  const steer = (keyboard.steer ?? 0) || (pad.steer ?? 0)
  const padUsed =
    pad.action || pad.actionPressed || pad.cancelPressed || pad.openPressed || (pad.steer ?? 0) !== 0
  const keyUsed = keyboard.actionPressed || keyboard.cancelPressed || keyboard.openPressed
  const open = keyboard.openPressed || pad.openPressed
  return {
    action: keyboard.action || pad.action,
    actionPressed: keyboard.actionPressed || pad.actionPressed,
    cancelPressed: keyboard.cancelPressed || pad.cancelPressed,
    ...(open ? { openPressed: true } : {}),
    steer: steer as -1 | 0 | 1,
    // 这一帧的「按下」来自手柄就记手柄，否则沿用键盘那边记的设备。
    device: padUsed && !keyUsed ? 'gamepad' : keyboard.device,
  }
}
