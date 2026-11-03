/**
 * 按键提示跟着最近用的输入设备换（规划 1.13.0 T9）：键盘写 F / Q / A D，手柄写 A / B / 摇杆。
 * 任天堂布局下动作键在右边、也印着「A」，所以手柄统一写 A / B 就对得上。
 */
export interface KeyLabels {
  action: string
  cancel: string
  left: string
  right: string
}
export const KEYBOARD_KEYS: KeyLabels = { action: 'F', cancel: 'Q', left: 'A ←', right: 'D →' }
export const GAMEPAD_KEYS: KeyLabels = { action: 'A', cancel: 'B', left: '◀ 摇杆', right: '摇杆 ▶' }
