/**
 * 按键提示跟着最近用的输入设备换（规划 1.13.0 T9）：键盘写 F / Q / A D，手柄写 A / B / 摇杆。
 * 任天堂布局下动作键在右边、也印着「A」，所以手柄统一写 A / B 就对得上。
 */
export interface KeyLabels {
  action: string
  cancel: string
  left: string
  right: string
  /** 开箱（规划 1.15.0）：键盘空格，手柄上方按钮（Xbox 的 Y；任天堂布局印着 X，面板按布局换）。 */
  open: string
}
export const KEYBOARD_KEYS: KeyLabels = {
  action: 'F',
  cancel: 'Q',
  left: 'A ←',
  right: 'D →',
  open: '空格',
}
export const GAMEPAD_KEYS: KeyLabels = {
  action: 'A',
  cancel: 'B',
  left: '◀ 摇杆',
  right: '摇杆 ▶',
  open: 'Y',
}
