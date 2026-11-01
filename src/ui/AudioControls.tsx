import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { AudioManager } from '../audio/AudioManager'
import { AUDIO_EFFECTS, getParkMusic } from '../audio/themeAudioCatalog'
import { useGameStore } from '../store/gameStore'

interface AudioControlsProps {
  themeId: string
  cityName: string
}

const STATUS_LABELS = {
  idle: '未加载',
  waiting: '等待播放',
  playing: '正在播放',
  muted: '音乐已关闭',
  error: '播放失败',
} as const

export function AudioControls({ themeId, cityName }: AudioControlsProps) {
  const [manager] = useState(() => new AudioManager({ storage: localStorage }))
  /**
   * 声音面板**默认收起**。
   *
   * 它曾经默认展开（`41ae6de`「surface controls」）。但这个面板是
   * `position: absolute; right: 148px; bottom: 18px` 的 286px 宽浮层，展开时正好压在
   * 建造菜单上方**并吃掉那一片的点击**——2026-09-06 的全量 E2E 里 9 条 spec 因此失败，
   * 报错直指 `<small class="audio-status">正在播放</small> … intercepts pointer events`。
   * 玩家进园同样点不动建造菜单，这不是测试专有的问题。
   *
   * 「让控制项可见」这个意图由那颗常驻的切换按钮（`.audio-controls-toggle`）承担，
   * 不需要开局就摊开整个面板。
   */
  const [open, setOpen] = useState(false)
  const snapshot = useSyncExternalStore(manager.subscribe, manager.getSnapshot, manager.getSnapshot)
  const incomeFeedback = useGameStore((state) => state.incomeFeedback)
  const actionMessage = useGameStore((state) => state.actionMessage)
  const completedMissionCount = useGameStore((state) => state.missions.completedMissionIds.length)
  const previousIncomeId = useRef(incomeFeedback?.id)
  const previousActionMessage = useRef(actionMessage)
  const previousMissionCount = useRef(completedMissionCount)
  const paradeStatus = useGameStore((state) => state.parade.status)
  const music = getParkMusic(themeId, paradeStatus)
  const musicSource = music.source
  const musicTitle = music.title ?? `${cityName}主题音乐`

  useEffect(() => {
    manager.setMusicSource(musicSource)
  }, [manager, musicSource])

  useEffect(() => {
    // Preserve initial theme activation; a parade source change never activates audio.
    void manager.activate()
    return () => manager.dispose()
  }, [manager])

  useEffect(() => {
    if (incomeFeedback && incomeFeedback.id !== previousIncomeId.current) {
      manager.playEffect(AUDIO_EFFECTS.coin, 0.72)
    }
    previousIncomeId.current = incomeFeedback?.id
  }, [incomeFeedback, manager])

  useEffect(() => {
    if (
      actionMessage !== previousActionMessage.current &&
      actionMessage &&
      /建造成功|放置成功|铺设完成/.test(actionMessage)
    ) {
      manager.playEffect(AUDIO_EFFECTS.buildComplete)
    }
    previousActionMessage.current = actionMessage
  }, [actionMessage, manager])

  useEffect(() => {
    if (completedMissionCount > previousMissionCount.current) {
      manager.playEffect(AUDIO_EFFECTS.missionComplete)
    }
    previousMissionCount.current = completedMissionCount
  }, [completedMissionCount, manager])

  useEffect(() => {
    // Consume phase edges rather than subscribing React to a 60 Hz snapshot.
    let previous = useGameStore.getState().fishing
    let lastReel = 0
    return useGameStore.subscribe((state) => {
      const next = state.fishing
      if (state.fishBookOpen || state.isPaused || document.hidden) {
        previous = next
        return
      }
      if (next?.phase === 'waiting' && previous?.phase === 'casting')
        manager.playEffect(AUDIO_EFFECTS.fishingCast, 0.55)
      if (next?.phase === 'reeling') {
        const old = previous?.phase === 'reeling' ? previous : null
        if (next.struggling && !old?.struggling)
          manager.playEffect(AUDIO_EFFECTS.fishingSplash, 0.65)
        if (old && next.progress > old.progress && performance.now() - lastReel > 650) {
          manager.playEffect(AUDIO_EFFECTS.fishingReel, 0.45)
          lastReel = performance.now()
        }
      }
      if (next?.phase === 'result' && next.outcome === 'caught' && previous?.phase !== 'result')
        manager.playEffect(AUDIO_EFFECTS.fishingSplash, 0.65)
      previous = next
    })
  }, [manager])

  const preferences = snapshot.preferences
  const startMusic = async (): Promise<void> => {
    await manager.activate()
    if (!preferences.musicEnabled) manager.setPreferences({ musicEnabled: true })
  }

  return (
    <aside className={open ? 'audio-controls is-open' : 'audio-controls'}>
      {open && (
        <div className="audio-controls-panel" aria-label="声音设置">
          <header>
            <div>
              <span>当前声景</span>
              <strong>{musicTitle}</strong>
            </div>
            <small className={`audio-status is-${snapshot.status}`}>
              {musicSource ? STATUS_LABELS[snapshot.status] : '配乐制作中'}
            </small>
            <button
              className="audio-panel-close"
              type="button"
              aria-label="关闭声音设置面板"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          <button
            className={
              snapshot.status === 'playing' ? 'audio-play-button is-stop' : 'audio-play-button'
            }
            type="button"
            disabled={!musicSource}
            onClick={() => {
              if (snapshot.status === 'playing') {
                manager.setPreferences({ musicEnabled: false })
              } else {
                void startMusic()
              }
            }}
          >
            {snapshot.status === 'playing'
              ? '■ 关闭背景音乐'
              : musicSource
                ? '▶ 播放背景音乐'
                : '此主题暂未配置音乐'}
          </button>

          <label className="audio-channel-switch">
            <span>
              <input
                type="checkbox"
                checked={preferences.musicEnabled}
                onChange={(event) => manager.setPreferences({ musicEnabled: event.target.checked })}
              />
              背景音乐
            </span>
            <output>{Math.round(preferences.musicVolume * 100)}%</output>
          </label>
          <input
            className="audio-volume"
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label="背景音乐音量"
            disabled={!preferences.musicEnabled}
            value={preferences.musicVolume}
            onChange={(event) =>
              manager.setPreferences({ musicVolume: Number(event.target.value) })
            }
          />

          <label className="audio-channel-switch">
            <span>
              <input
                type="checkbox"
                checked={preferences.effectsEnabled}
                onChange={(event) =>
                  manager.setPreferences({ effectsEnabled: event.target.checked })
                }
              />
              游戏音效
            </span>
            <output>{Math.round(preferences.effectsVolume * 100)}%</output>
          </label>
          <input
            className="audio-volume"
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label="游戏音效音量"
            disabled={!preferences.effectsEnabled}
            value={preferences.effectsVolume}
            onChange={(event) =>
              manager.setPreferences({ effectsVolume: Number(event.target.value) })
            }
          />

          <button
            className="audio-preview-button"
            type="button"
            disabled={!preferences.effectsEnabled}
            onClick={() => {
              void manager.activate().then(() => manager.playEffect(AUDIO_EFFECTS.missionComplete))
            }}
          >
            ✨ 试听完成音效
          </button>
          {snapshot.errorMessage && <p role="alert">{snapshot.errorMessage}</p>}
        </div>
      )}
      <button
        className="audio-controls-toggle"
        type="button"
        aria-expanded={open}
        aria-label={open ? '关闭声音设置' : '打开声音设置'}
        onClick={() => setOpen((value) => !value)}
      >
        {preferences.musicEnabled ? '🎵' : '🔇'}
        <span>声音</span>
      </button>
    </aside>
  )
}
