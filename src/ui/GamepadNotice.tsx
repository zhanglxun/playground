import { useGameStore } from '../store/gameStore'

/**
 * 手柄连上了、但浏览器报告的不是标准映射（规划 1.13.0 T9）：按键会错位，所以不用它，
 * 只提示切到 Xbox 模式。只在能开船钓鱼的主题里出现。
 */
export function GamepadNotice() {
  const status = useGameStore((state) => state.gamepadStatus)
  const fishing = useGameStore((state) => state.fishCatalog !== null)
  if (status !== 'unsupported' || !fishing) return null
  return (
    <p className="gamepad-notice" role="status">
      🎮 认出了手柄，但读不懂它的按键。请把手柄切换到 <b>Xbox（XInput）模式</b>再试。
    </p>
  )
}
