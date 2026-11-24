import { useEffect, useState } from 'react'

import { DEFAULT_VIEWING_HOUR, formatViewingHour, photoFileName } from './viewingModeFormat'

/**
 * 观赏 / 拍照模式的底部工具条（`玩法深度与长线目标-评估方案.md` §5）。
 *
 * 只负责界面：光照时刻滑块、拍照、退出。进入观赏模式时其余 HUD 由 `.game-shell.is-viewing`
 * 的样式统一藏起来；截图只取画布，所以这条工具条不会出现在照片里。
 */
export interface ViewingModeBarProps {
  cityName: string
  onHourChange: (hour: number | null) => void
  onCapture: () => Promise<Blob | null>
  onExit: () => void
}

export function ViewingModeBar({ cityName, onHourChange, onCapture, onExit }: ViewingModeBarProps) {
  const [followClock, setFollowClock] = useState(true)
  const [hour, setHour] = useState(DEFAULT_VIEWING_HOUR)
  const [capturing, setCapturing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 2400)
    return () => window.clearTimeout(timer)
  }, [notice])

  const changeHour = (next: number) => {
    setHour(next)
    setFollowClock(false)
    onHourChange(next)
  }

  const toggleFollow = (follow: boolean) => {
    setFollowClock(follow)
    onHourChange(follow ? null : hour)
  }

  const capture = async () => {
    if (capturing) return
    setCapturing(true)
    try {
      const blob = await onCapture()
      if (!blob) {
        setNotice('这次没拍成，再试一次吧')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = photoFileName(cityName, new Date())
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      setNotice('📸 照片已保存到下载文件夹')
    } finally {
      setCapturing(false)
    }
  }

  return (
    <section className="viewing-bar" aria-label="观赏模式">
      <p className="viewing-bar-hint">左键拖动环绕 · 右键平移 · 滚轮缩放 · Esc 退出</p>
      <div className="viewing-bar-row">
        <label className="viewing-bar-time">
          <span aria-hidden="true">☀️</span>
          <span className="viewing-bar-clock">
            {followClock ? '跟随时间' : formatViewingHour(hour)}
          </span>
          <input
            type="range"
            min={0}
            max={23.75}
            step={0.25}
            value={hour}
            aria-label="光照时刻"
            aria-valuetext={formatViewingHour(hour)}
            onChange={(event) => changeHour(Number(event.target.value))}
          />
        </label>
        <label className="viewing-bar-follow">
          <input
            type="checkbox"
            checked={followClock}
            onChange={(event) => toggleFollow(event.target.checked)}
          />
          跟随时间
        </label>
        <button
          type="button"
          className="viewing-bar-capture"
          disabled={capturing}
          onClick={() => void capture()}
        >
          📷 拍照
        </button>
        <button type="button" className="viewing-bar-exit" onClick={onExit}>
          退出观赏
        </button>
      </div>
      {notice && (
        <p className="viewing-bar-notice" role="status">
          {notice}
        </p>
      )}
    </section>
  )
}
