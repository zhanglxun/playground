import { useEffect, useRef, useState } from 'react'
import { mountCoralCoveScenic, type ScenicHost } from '../scenic/mountCoralCoveScenic'
import type { BaseWeather } from '../domain/weather/Weather'

/** A separate runtime: entering this screen never constructs Game or a save slot. */
export function ScenicSceneScreen({ onBack }: { onBack: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const host = useRef<ScenicHost | null>(null)
  const [driving, setDriving] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [weather, setWeather] = useState<BaseWeather>('sunny')
  const [hour, setHour] = useState(13)
  useEffect(() => {
    if (!canvas.current) return
    let cancelled = false
    try {
      host.current = mountCoralCoveScenic(canvas.current)
    } catch (cause) {
      queueMicrotask(() => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : '无法启动观赏场景')
      })
    }
    return () => {
      cancelled = true
      host.current?.dispose()
      host.current = null
    }
  }, [])
  return (
    <main
      aria-label="珊瑚秘湾观赏驾驶"
      style={{ position: 'fixed', inset: 0, background: '#075174' }}
    >
      <canvas
        ref={canvas}
        aria-label="海岛观赏画面"
        tabIndex={0}
        style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
      />
      <header
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          color: 'white',
          width: 'fit-content',
          maxWidth: 'calc(100% - 32px)',
          padding: '8px 12px',
          borderRadius: 12,
          background: '#063c4cdd',
        }}
      >
        <button className="button button-secondary" onClick={onBack}>
          返回场景列表
        </button>
        <strong>珊瑚秘湾 · 观赏驾驶</strong>
        <button
          className="button button-secondary"
          onClick={() => {
            const next = !driving
            host.current?.setDriving(next)
            setDriving(next)
          }}
        >
          {driving ? '退出驾驶' : '开始驾驶'}
        </button>
        <button className="button button-secondary" onClick={() => host.current?.returnToBoat()}>
          回到小艇
        </button>
        <label>
          天气{' '}
          <select
            aria-label="天气"
            value={weather}
            onChange={(event) => {
              const next = event.target.value as BaseWeather
              setWeather(next)
              host.current?.setAtmosphere(next, hour)
            }}
          >
            <option value="sunny">晴天</option>
            <option value="cloudy">阴天</option>
            <option value="rain">雨天</option>
            <option value="fog">薄雾</option>
          </select>
        </label>
        <label>
          时段{' '}
          <select
            aria-label="时段"
            value={hour}
            onChange={(event) => {
              const next = Number(event.target.value)
              setHour(next)
              host.current?.setAtmosphere(weather, next)
            }}
          >
            <option value={7}>晨光</option>
            <option value={13}>白昼</option>
            <option value={18}>黄昏</option>
            <option value={0}>夜晚</option>
          </select>
        </label>
      </header>
      <p
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          margin: 0,
          padding: '10px 16px',
          borderRadius: 12,
          color: 'white',
          background: '#063c4cdd',
          pointerEvents: 'none',
        }}
      >
        {driving
          ? '按住右键驶向水面 · W 前进 / S 减速倒车 · A D 转向 · Space 停船'
          : '观赏模式 · 左键拖动观察 · 右键平移'}
        <br />
        左键拖动自由观察 · 滚轮缩放 · 每次进入从默认位置开始，不保存驾驶进度
      </p>
      {error && (
        <p role="alert" style={{ position: 'absolute', top: 100, left: 20, color: 'white' }}>
          {error}
        </p>
      )}
    </main>
  )
}
