import type { GamepadLayout } from '../themes/shared/bindGamepad'

/**
 * 操作说明（键位表）的内容：开船、钓鱼、镜头三组，键盘鼠标与手柄并排。新手任务做完、
 * 左侧任务卡收起以后，孩子还能从小艇浮层的「🎮 操作说明」、键盘 H、手柄选择键回来查。
 *
 * 手柄按**位置**说话（下方键、右侧键……），再写上键面印的字母：Xbox 式和任天堂式的
 * 字母位置不一样——任天堂式右边才是 A、下面是 B，左边是 Y、上面是 X。
 */
export interface ControlRow {
  action: string
  keyboard: string
  gamepad: string
}

export interface ControlGroup {
  title: string
  note?: string
  rows: ControlRow[]
}

export function padButtons(layout: GamepadLayout) {
  return layout === 'nintendo'
    ? { action: 'A（右侧键）', cancel: 'B（下方键）', stop: 'Y（左侧键）', dock: 'X（上方键）' }
    : { action: 'A（下方键）', cancel: 'B（右侧键）', stop: 'X（左侧键）', dock: 'Y（上方键）' }
}

export function controlGroups(layout: GamepadLayout): ControlGroup[] {
  const pad = padButtons(layout)
  return [
    {
      title: '⛵ 开船',
      rows: [
        { action: '前进 / 倒车', keyboard: 'W / S', gamepad: '左摇杆上下 · 十字键上下' },
        { action: '转向', keyboard: 'A / D', gamepad: '左摇杆左右 · 十字键左右' },
        { action: '加速（按住）', keyboard: 'Shift', gamepad: '右扳机（RT）' },
        { action: '开到鼠标指的地方', keyboard: '按住右键', gamepad: '—' },
        { action: '刹停', keyboard: 'Space', gamepad: pad.stop },
        { action: '靠近码头时停靠', keyboard: 'Enter', gamepad: pad.dock },
      ],
    },
    {
      title: '🎣 钓鱼',
      note: '在白色涟漪圈旁边停船才能抛竿；金色的圈是鱼汛，鱼特别多。',
      rows: [
        { action: '抛竿（力度条走到绿色再按一次）', keyboard: 'F', gamepad: pad.action },
        { action: '提竿（浮标整个沉下去时）', keyboard: 'F', gamepad: pad.action },
        { action: '收线', keyboard: '按住 F', gamepad: `按住 ${pad.action.slice(0, 1)} 或右扳机 RT` },
        { action: '鱼冲的时候往反方向顶住', keyboard: 'A ← / D →', gamepad: '左摇杆 · 十字键' },
        { action: '放弃 / 收竿 / 跳过举鱼', keyboard: 'Q', gamepad: pad.cancel },
      ],
    },
    {
      title: '🎁 开盲盒',
      note: '大货轮边上漂着集装箱：停到箱子旁边，钓手会甩竿把它钩过来。开完一只要等一会儿才能开下一只。',
      rows: [
        { action: '开箱（旁边没有箱子时 F 是抛竿）', keyboard: 'F 或 Space', gamepad: `${pad.action} 或 ${pad.dock}` },
        { action: '钓鱼等鱼时改去开箱（先收线）', keyboard: 'Space', gamepad: pad.dock },
        { action: '钩箱时放弃 / 直接看卡片', keyboard: 'Q', gamepad: pad.cancel },
      ],
    },
    {
      title: '🧭 镜头与其他',
      rows: [
        { action: '放大 / 缩小', keyboard: '滚轮', gamepad: '—' },
        { action: '平移镜头', keyboard: '左键拖动', gamepad: '—（开船时镜头自动跟船）' },
        { action: '旋转镜头', keyboard: 'Shift + 拖动', gamepad: '—' },
        { action: '镜头回到小艇', keyboard: '点「⛵ 回到小艇」', gamepad: '开船就会跟上' },
        { action: '钓鱼图鉴', keyboard: '点「📖 钓鱼图鉴」', gamepad: '菜单键 ☰' },
        { action: '打开 / 关闭这张表', keyboard: 'H', gamepad: '选择键 ⧉（菜单键左边）' },
      ],
    },
  ]
}
