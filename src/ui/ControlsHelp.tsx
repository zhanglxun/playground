import { useEffect } from 'react'

import { useGameStore } from '../store/gameStore'
import type { GamepadLayout } from '../themes/shared/bindGamepad'
import { controlGroups } from './controlsHelpData'

/**
 * 操作说明（键位表）：新手任务做完、左侧任务卡收起以后，从小艇浮层的「🎮 操作说明」、
 * 键盘 H、手柄选择键随时回来查。不暂停游戏，开着也能照着试；正在用的设备那一栏高亮。
 * 只在能开船的主题出现。
 */
export function ControlsHelp() {
  const boat = useGameStore((state) => state.boatHud !== null)
  const open = useGameStore((state) => state.controlsHelpOpen)
  const setOpen = useGameStore((state) => state.setControlsHelpOpen)
  const device = useGameStore((state) => state.lastInputDevice)
  const layout = useGameStore((state) => state.gamepadLayout)

  useEffect(() => {
    if (!boat) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (event.code === 'KeyH' && !event.repeat && !event.ctrlKey && !event.metaKey) setOpen()
      else if (event.code === 'Escape' && useGameStore.getState().controlsHelpOpen) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [boat, setOpen])

  if (!boat || !open) return null
  return <ControlsHelpView device={device} layout={layout} onClose={() => setOpen(false)} />
}

/** 键位表正文（单测直接渲染这一层，不经过全局 store）。 */
export function ControlsHelpView({
  device,
  layout,
  onClose,
}: {
  device: 'keyboard' | 'gamepad'
  layout: GamepadLayout
  onClose: () => void
}) {
  return (
    <section className="controls-help" aria-label="操作说明">
      <header>
        <strong>操作说明</strong>
        <button type="button" className="fishing-cancel" onClick={onClose}>
          关闭 <kbd>{device === 'gamepad' ? '⧉' : 'H'}</kbd>
        </button>
      </header>
      <table>
        <thead>
          <tr>
            <th scope="col">做什么</th>
            <th scope="col" className={device === 'keyboard' ? 'is-current' : undefined}>
              ⌨️ 键盘鼠标
            </th>
            <th scope="col" className={device === 'gamepad' ? 'is-current' : undefined}>
              🎮 手柄{layout === 'nintendo' ? '（任天堂式）' : ''}
            </th>
          </tr>
        </thead>
        {controlGroups(layout).map((group) => (
          <tbody key={group.title}>
            <tr className="controls-help-group">
              <th colSpan={3} scope="rowgroup">
                {group.title}
                {group.note && <small>{group.note}</small>}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.action}>
                <th scope="row">{row.action}</th>
                <td className={device === 'keyboard' ? 'is-current' : undefined}>{row.keyboard}</td>
                <td className={device === 'gamepad' ? 'is-current' : undefined}>{row.gamepad}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </section>
  )
}
