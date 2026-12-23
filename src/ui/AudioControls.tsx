import { spinBeats } from './spinBeats'
import { GUIDE_PING_SECONDS, type GuideBand } from '../themes/shared/guideArrow'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { AudioManager } from '../audio/AudioManager'
import { setDefenseAudioSink } from '../themes/cliffFortress/defense/audio/defenseAudioBus'
import { createDefenseSfx } from '../themes/cliffFortress/defense/audio/defenseSfx'
import { setTidalAudioSink } from '../themes/tidalFlats/tidalAudioBus'
import { createTidalSoundscape } from '../themes/tidalFlats/tidalSoundscape'
import * as synth from '../audio/synthEffects'
import { AUDIO_EFFECTS, STORY_SOUNDS, getParkMusic } from '../audio/themeAudioCatalog'
import { useGameStore } from '../store/gameStore'

interface AudioControlsProps {
  themeId: string
  cityName: string
}

/** 钓到鱼后多久响「噔噔～」：对上鱼跃出水面（CATCH_PRESENTATION.leap 0.7 秒）、镜头推近到举鱼。 */
const CATCH_JINGLE_DELAY_MS = 700

/** 挣扎中张力到这一档就叠上激烈搅水声（0～1，满了断线）。 */
const THRASH_TENSION = 0.55

const STATUS_LABELS = {
  idle: '未加载',
  waiting: '等待播放',
  playing: '正在播放',
  muted: '音乐已关闭',
  error: '播放失败',
} as const

const GAMEPAD_STATUS = {
  none: '没连接（连上后按任意键唤醒）',
  ready: '已连接',
  unsupported: '认不出按键：请切到 Xbox 模式',
} as const

/** 手柄设置（规划 1.13.0 T9）：只在能开船钓鱼的主题里出现。 */
function GamepadSettings() {
  const fishing = useGameStore((state) => state.fishCatalog !== null)
  const status = useGameStore((state) => state.gamepadStatus)
  const preferences = useGameStore((state) => state.gamepadPreferences)
  const setPreferences = useGameStore((state) => state.setGamepadPreferences)
  if (!fishing) return null
  return (
    <div className="audio-gamepad" aria-label="手柄设置">
      <div className="audio-channel-switch">
        <span>🎮 手柄</span>
        <output>{GAMEPAD_STATUS[status]}</output>
      </div>
      <label className="audio-channel-switch">
        <span>
          <input
            type="checkbox"
            checked={preferences.vibration}
            onChange={(event) => setPreferences({ vibration: event.target.checked })}
          />
          手柄振动
        </span>
      </label>
      <label className="audio-channel-switch">
        <span>按键布局</span>
        <select
          value={preferences.layout}
          onChange={(event) =>
            setPreferences({ layout: event.target.value as typeof preferences.layout })
          }
        >
          <option value="auto">自动识别</option>
          <option value="xbox">Xbox 式（下面的键钓鱼）</option>
          <option value="nintendo">任天堂式（右边的键钓鱼）</option>
        </select>
      </label>
    </div>
  )
}

/** 指路提示音的音高：越近越高。 */
const GUIDE_PING_PITCH: Record<GuideBand, number> = { far: 1, near: 0.85, close: 1, here: 1.25 }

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
  const musicVariant = useGameStore((state) => state.story?.music ?? null)
  const music = getParkMusic(themeId, paradeStatus, musicVariant)
  const musicSource = music.source
  const musicTitle = music.title ?? `${cityName}主题音乐`

  useEffect(() => {
    manager.setMusicSource(musicSource, music.group)
  }, [manager, musicSource, music.group])

  useEffect(() => {
    // Preserve initial theme activation; a parade source change never activates audio.
    void manager.activate()
    return () => manager.dispose()
  }, [manager])

  // 崖岛海防的战斗 / 后勤 / 环境音：控制器把事件与逐帧单位快照经 defenseAudioBus 送进来。
  useEffect(() => {
    const sfx = createDefenseSfx(manager)
    setDefenseAudioSink(sfx)
    return () => {
      setDefenseAudioSink(null)
      sfx.dispose()
    }
  }, [manager])

  // 潮汐滩涂的声景（海浪、海鸥、泥滩冒泡、芦苇风）：世界每帧把潮位与昼夜经 tidalAudioBus 送进来。
  useEffect(() => {
    const soundscape = createTidalSoundscape(manager)
    setTidalAudioSink(soundscape)
    return () => {
      setTidalAudioSink(null)
      soundscape.dispose()
    }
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
    // 鱼挣扎时的水声：一般挣扎一段；张力涨高（鱼在猛冲）时再叠一段更密集的搅水。每次略变音高和音量。
    let thrashed = false
    const play = (source: string, gain: number, spread: number) =>
      manager.playEffect(
        source,
        gain * (0.88 + Math.random() * 0.24),
        1 - spread + Math.random() * 2 * spread,
      )
    return useGameStore.subscribe((state) => {
      const next = state.fishing
      if (state.fishBookOpen || state.isPaused || document.hidden) {
        previous = next
        return
      }
      if (next?.phase === 'waiting' && previous?.phase === 'casting')
        manager.playEffect(AUDIO_EFFECTS.fishingCast, 0.55)
      // 每一下假咬开始时轻点一声，声音按鱼的大小：小鱼连点两下就响两声。
      if (
        next?.phase === 'waiting' &&
        next.nibble &&
        !(previous?.phase === 'waiting' && previous.nibble)
      ) {
        const nibble =
          next.nibbleKind === 'tap'
            ? AUDIO_EFFECTS.fishingNibbleSmall
            : next.nibbleKind === 'drag'
              ? AUDIO_EFFECTS.fishingNibbleLarge
              : AUDIO_EFFECTS.fishingNibbleMedium
        play(nibble, 0.5, 0.04)
      }
      if (next?.phase === 'reeling') {
        const old = previous?.phase === 'reeling' ? previous : null
        if (next.struggling && !old?.struggling) {
          thrashed = false
          play(AUDIO_EFFECTS.fishingWaterStruggle, 0.6, 0.05)
        } else if (next.struggling && !thrashed && next.tension >= THRASH_TENSION) {
          thrashed = true
          play(AUDIO_EFFECTS.fishingWaterThrash, 0.55, 0.05)
        }
      }
      // 盲盒（规划 1.15.0 第二轮）：换抓钩、甩出去「锵」、钩住再「锵」一声、拖箱水声；中央仪式
      // 越转越快的「咚—咚—咚咚咚咚」（越来越密、越来越高），炸开时按稀有度的「噔噔～」。
      if (next?.phase === 'box') {
        const stage = previous?.phase === 'box' ? previous.stage : null
        if (next.stage !== stage) {
          if (next.stage === 'hook') manager.playEffect(AUDIO_EFFECTS.coin, 0.5, 0.75)
          if (next.stage === 'pull') {
            manager.playEffect(AUDIO_EFFECTS.coin, 0.65, 1.15)
            play(AUDIO_EFFECTS.fishingWaterStruggle, 0.45, 0.05)
          }
          if (next.stage === 'spin')
            spinBeats(next.duration ?? 2.6).forEach(({ at, rate, gain }) =>
              window.setTimeout(() => {
                // 跳过了就不再响剩下的拍子。
                const now = useGameStore.getState().fishing
                if (now?.phase === 'box' && now.stage === 'spin')
                  manager.playEffect(AUDIO_EFFECTS.fishingNibbleLarge, gain, rate)
              }, at * 1000),
            )
          if (
            next.stage === 'burst' ||
            (next.stage === 'card' && stage !== 'reveal' && stage !== 'burst')
          ) {
            const tier = next.reveal?.tier
            manager.playEffect(
              tier === 'hidden' || tier === 'rare'
                ? AUDIO_EFFECTS.fishingCatchRare
                : tier === 'common'
                  ? AUDIO_EFFECTS.fishingCatchUncommon
                  : AUDIO_EFFECTS.fishingCatchCommon,
              tier === 'empty' ? 0.5 : 0.75,
              tier === 'empty' ? 1.25 : 1,
            )
          }
        }
      }
      // 找到漂流瓶指的宝物：响最热闹的那一档「噔噔～」。
      if (next?.phase === 'found' && previous?.phase !== 'found')
        manager.playEffect(AUDIO_EFFECTS.fishingCatchRare, 0.75)
      if (next?.phase === 'result' && next.outcome === 'caught' && previous?.phase !== 'result') {
        play(AUDIO_EFFECTS.fishingWaterCatch, 0.7, 0.04)
        // 鱼跃出水面、镜头推近到举鱼的那一刻再响「噔噔～」，稀有度越高音越多。
        const jingle =
          next.catch?.rarity === 'rare'
            ? AUDIO_EFFECTS.fishingCatchRare
            : next.catch?.rarity === 'uncommon'
              ? AUDIO_EFFECTS.fishingCatchUncommon
              : AUDIO_EFFECTS.fishingCatchCommon
        window.setTimeout(() => manager.playEffect(jingle, 0.7), CATCH_JINGLE_DELAY_MS)
      }
      previous = next
    })
  }, [manager])

  // 货轮的汽笛、海上发射台的倒计时 / 点火 / 升空（规划 1.15.0、1.16.0）：合成音效（`synthEffects.ts`）。
  // 货轮到了三声长鸣、走了两声；发射台：T-20 警报，T-10 双音报时，最后十秒每秒一声「嘀」（最后三秒更高），
  // T-7 低频隆隆渐强，T-3 点火爆燃，T-0 升空持续轰鸣慢慢远去。
  useEffect(() => {
    let last = useGameStore.getState().horn?.id ?? 0
    return useGameStore.subscribe((state) => {
      const horn = state.horn
      if (!horn || horn.id === last) return
      last = horn.id
      if (state.isPaused || document.hidden) return
      switch (horn.kind) {
        case 'arrive':
          manager.playSynth(synth.horn, 1)
          break
        case 'leave':
          manager.playSynth(synth.hornLeave, 0.9)
          break
        case 'launch-warn':
          manager.playSynth(synth.launchWarning, 0.9)
          break
        case 'launch-mark':
          manager.playSynth(synth.launchMark, 0.85)
          break
        case 'launch-tick':
          manager.playSynth(synth.launchTick, 0.75)
          break
        case 'launch-tick-final':
          manager.playSynth(synth.launchTickFinal, 0.9)
          break
        case 'launch-rumble':
          manager.playSynth(synth.launchRumble, 1)
          break
        case 'launch-ignite':
          manager.playSynth(synth.launchIgnite, 1)
          break
        case 'launch-liftoff':
          manager.playSynth(synth.launchLiftoff, 1)
          break
      }
    })
  }, [manager])

  // 主题剧情的一次性声音（鲸屿：醒来、喷水、起飞……）。
  useEffect(() => {
    let last = useGameStore.getState().storySound?.id ?? 0
    return useGameStore.subscribe(({ storySound, isPaused }) => {
      if (!storySound || storySound.id === last) return
      last = storySound.id
      const sound = STORY_SOUNDS[storySound.name]
      if (sound && !isPaused && !document.hidden) manager.playEffect(sound.src, sound.gain)
    })
  }, [manager])

  // 寻宝指路的提示音（规划 1.14.0 N2）：离目标越近越密、音越高。远处不响；正在钓鱼时不响。
  useEffect(() => {
    let last = 0
    const timer = window.setInterval(() => {
      const state = useGameStore.getState()
      const guide = state.guide
      if (!guide || state.fishBookOpen || state.isPaused || document.hidden) return
      if (state.fishing && state.fishing.phase !== 'ready') return
      const interval = GUIDE_PING_SECONDS[guide.band]
      if (interval === null) return
      const now = performance.now()
      if (now - last < interval * 1000) return
      last = now
      manager.playEffect(AUDIO_EFFECTS.fishingNibbleSmall, 0.32, GUIDE_PING_PITCH[guide.band])
    }, 150)
    return () => window.clearInterval(timer)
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

          <GamepadSettings />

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
