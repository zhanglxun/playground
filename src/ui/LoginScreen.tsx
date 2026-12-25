import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import {
  createLoginAmbience,
  loadSoundPref,
  saveSoundPref,
  type LoginAmbience,
} from '../audio/loginAmbience'
import type { SupabaseAuthState } from '../auth/useSupabaseAuth'
import type { LoginIslandScene } from '../rendering/login/LoginIslandScene'
import {
  LEGAL_DOCS,
  hasAcceptedCurrentLegal,
  recordLegalConsent,
  type LegalDocId,
} from '../legal/legalDocs'
import {
  LOGIN_PHASES,
  getLoginTimeOfDay,
  getLoginTimeOfDayForPhase,
  loadPhaseChoice,
  savePhaseChoice,
  shouldRunLiveScene,
  type LoginPhase,
  type LoginPhaseChoice,
} from './loginTimeOfDay'

type LoginMode = 'sign-in' | 'sign-up' | 'verify' | 'forgot-password' | 'new-password'

interface LoginScreenProps {
  auth: SupabaseAuthState
  onTryGuest: () => void
  /** 已登录或已选择游客：播放「俯冲入岛」转场，结束后调用 `onFinished`。 */
  signedIn?: boolean
  onFinished?: () => void
}

interface Ripple {
  id: number
  x: number
  y: number
}

const DIVE_MS = 1200

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

const DRAG_HINT_KEY = 'wonder-park:login-drag-hint'
function readDragHintSeen(): boolean {
  try {
    return window.localStorage.getItem(DRAG_HINT_KEY) === 'seen'
  } catch {
    return false
  }
}
function writeDragHintSeen(): void {
  try {
    window.localStorage.setItem(DRAG_HINT_KEY, 'seen')
  } catch {
    // 存储不可用：本次会话内不再出现即可。
  }
}

function canRunLiveScene(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  return shouldRunLiveScene({
    reducedMotion: prefersReducedMotion(),
    saveData: Boolean(nav.connection?.saveData),
    cores: navigator.hardwareConcurrency,
    // 手机与小平板：触控 + 窄屏。实时场景只给桌面级设备，其余是静帧 + 轻视差。
    narrowCoarse:
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches,
    hasWebGL: !/jsdom/i.test(navigator.userAgent),
  })
}

export function LoginScreen({ auth, onTryGuest, signedIn = false, onFinished }: LoginScreenProps) {
  const [mode, setMode] = useState<LoginMode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [phaseChoice, setPhaseChoice] = useState<LoginPhaseChoice>(() =>
    loadPhaseChoice(window.localStorage),
  )
  const [autoTimeOfDay] = useState(() => getLoginTimeOfDay())
  const timeOfDay = phaseChoice === 'auto' ? autoTimeOfDay : getLoginTimeOfDayForPhase(phaseChoice)
  const choosePhase = (choice: LoginPhaseChoice): void => {
    setPhaseChoice(choice)
    savePhaseChoice(window.localStorage, choice)
    // 换时段会换一块新画布重建场景：先回到「未出画」，新场景由模糊再聚焦。
    liveRef.current = false
    setLive(false)
  }
  const [live, setLive] = useState(false)
  // 静帧只做兜底：3D 在 1.5 秒内出画就完全不用它（避免「图片→3D」的清晰度跳变）；
  // 设备跑不了实时场景、或网络慢到 3D 迟迟出不来，才淡入静帧。
  const [stillShown, setStillShown] = useState(() => !canRunLiveScene())
  const liveRef = useRef(false)
  const [legalAccepted, setLegalAccepted] = useState(() =>
    hasAcceptedCurrentLegal(window.localStorage),
  )
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null)
  const [ripples, setRipples] = useState<Ripple[]>([])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<LoginIslandScene | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const signRef = useRef<HTMLElement>(null)
  const [dragging, setDragging] = useState(false)
  const [dragHint, setDragHint] = useState(false)
  const rippleId = useRef(0)
  const ambienceRef = useRef<LoginAmbience | null>(null)
  const [soundOn, setSoundOn] = useState(() => loadSoundPref(window.localStorage))
  const [soundStarted, setSoundStarted] = useState(false)

  const activeMode: LoginMode = auth.passwordRecovery ? 'new-password' : mode

  // —— 构图：岛摆在登录框之外的空位中心，宽屏、窄屏都不被挡 ——
  const updateFocus = (): void => {
    const sign = signRef.current
    const width = window.innerWidth
    const height = window.innerHeight
    if (!sign || width === 0 || height === 0) return
    const rect = sign.getBoundingClientRect()
    const sideBySide = rect.width < width * 0.6
    const fx = sideBySide ? rect.left / 2 / width : 0.5
    const fy = sideBySide ? 0.5 : Math.max(rect.top, height * 0.3) / 2 / height
    sceneRef.current?.setFocusPoint(fx, fy)
    stageRef.current?.style.setProperty('--focus-x', `${(fx * 100).toFixed(1)}%`)
  }
  useEffect(() => {
    updateFocus()
    const observer = new ResizeObserver(() => updateFocus())
    observer.observe(document.documentElement)
    if (signRef.current) observer.observe(signRef.current)
    return () => observer.disconnect()
  }, [])

  // —— 拖动提示：3D 出画、开场引导转完后出现一次，拖过一次就不再出现 ——
  useEffect(() => {
    if (!live || readDragHintSeen()) return
    const show = window.setTimeout(() => setDragHint(true), 3600)
    const hide = window.setTimeout(() => setDragHint(false), 3600 + 6000)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [live])

  // —— 实时场景：3D 立即加载，静帧只做慢网兜底 ——
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canRunLiveScene()) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void import('../rendering/login/LoginIslandScene')
        .then(({ createLoginIslandScene }) => {
          if (cancelled) return
          sceneRef.current = createLoginIslandScene({
            canvas,
            hour: timeOfDay.hour,
            onFirstFrame: () => {
              liveRef.current = true
              setLive(true)
            },
            onContextLost: () => {
              liveRef.current = false
              setLive(false)
              setStillShown(true)
            },
          })
          updateFocus()
        })
        .catch(() => {
          // 创建失败（设备不支持等）：保持静帧，不打扰用户。
          sceneRef.current = null
        })
    }, 0)
    const fallback = window.setTimeout(() => {
      if (!liveRef.current) setStillShown(true)
    }, 1500)
    const onVisibility = () => sceneRef.current?.setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.clearTimeout(fallback)
      document.removeEventListener('visibilitychange', onVisibility)
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [timeOfDay.hour])

  // —— 登录成功：俯冲入岛，约 1.2 秒；点击或按键可跳过 ——
  useEffect(() => {
    if (!signedIn) return
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      onFinished?.()
    }
    const scene = sceneRef.current
    const dive =
      scene && !prefersReducedMotion()
        ? scene.dive(DIVE_MS)
        : new Promise<void>((resolve) =>
            window.setTimeout(resolve, prefersReducedMotion() ? 0 : 900),
          )
    void dive.then(() => window.setTimeout(finish, 120))
    const safety = window.setTimeout(finish, DIVE_MS + 1400)
    window.addEventListener('keydown', finish)
    window.addEventListener('pointerdown', finish)
    return () => {
      window.clearTimeout(safety)
      window.removeEventListener('keydown', finish)
      window.removeEventListener('pointerdown', finish)
    }
  }, [signedIn, onFinished])

  // 海浪声：默认开启。先尝试直接播放；被浏览器拦下（需要手势）就在第一次点击/按键时开始。
  const applySound = (on: boolean): void => {
    if (on && !ambienceRef.current)
      ambienceRef.current = createLoginAmbience(() => setSoundStarted(true))
    const running = ambienceRef.current?.setEnabled(on) ?? false
    setSoundStarted(on && running)
    if (!on) setSoundStarted(false)
  }
  // 只在开关里改：soundOn 也只由开关改变。
  const soundOnRef = useRef(soundOn)
  const toggleSound = (): void => {
    const next = !soundOn
    soundOnRef.current = next
    setSoundOn(next)
    saveSoundPref(window.localStorage, next)
    applySound(next)
  }
  useEffect(() => {
    if (!soundOn || soundStarted) return
    // 打开音频设备会卡住主线程一两百毫秒：等登录框画出来再开。
    const start = window.setTimeout(() => applySound(true), 300)
    // 点在声音开关上的那一下交给开关自己处理，否则「关」刚生效就被这里又打开。
    const resume = (event: Event) => {
      if ((event.target as Element | null)?.closest?.('.login-sound')) return
      if (soundOnRef.current) applySound(true)
    }
    window.addEventListener('pointerdown', resume)
    window.addEventListener('keydown', resume)
    window.addEventListener('touchend', resume)
    window.addEventListener('click', resume)
    return () => {
      window.clearTimeout(start)
      window.removeEventListener('pointerdown', resume)
      window.removeEventListener('keydown', resume)
      window.removeEventListener('touchend', resume)
      window.removeEventListener('click', resume)
    }
  }, [soundOn, soundStarted])
  useEffect(
    () => () => {
      ambienceRef.current?.dispose()
      ambienceRef.current = null
    },
    [],
  )
  useEffect(() => {
    if (signedIn) ambienceRef.current?.setEnabled(false)
  }, [signedIn])

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (activeMode === 'sign-in') {
      void auth.signInWithPassword(email, password)
      return
    }
    if (activeMode === 'sign-up') {
      if (!legalAccepted) return
      recordLegalConsent(window.localStorage)
      void auth.signUp(email, password).then((sent) => {
        if (sent) setMode('verify')
      })
      return
    }
    if (activeMode === 'verify') {
      void auth.verifySignUpCode(email, confirmation)
      return
    }
    if (activeMode === 'forgot-password') {
      void auth.resetPassword(email)
      return
    }
    void auth.updatePassword(password)
  }

  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const DRAG_THRESHOLD = 6

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const x = (event.clientX / window.innerWidth) * 2 - 1
    const y = (event.clientY / window.innerHeight) * 2 - 1
    // 正在登录框里输入时画面冻结，给人「稳住了」的确定感。
    const typing = signRef.current?.contains(document.activeElement) ?? false
    if (!typing) {
      sceneRef.current?.setParallax(x, y)
      const stage = stageRef.current
      if (stage) {
        stage.style.setProperty('--px', x.toFixed(3))
        stage.style.setProperty('--py', y.toFixed(3))
      }
    }
    // 按住拖动：自由转动镜头（水平转角度，竖直调俯瞰倾斜）。
    const drag = dragRef.current
    if (drag) {
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      if (!drag.moved) {
        drag.moved = true
        setDragging(true)
        setDragHint(false)
        writeDragHintSeen()
      }
      sceneRef.current?.orbit(-dx * 0.004, dy * 0.003)
      drag.x = event.clientX
      drag.y = event.clientY
    }
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    if ((event.target as HTMLElement).closest('.login-sign, .login-now, .login-sound')) return
    dragRef.current = { x: event.clientX, y: event.clientY, moved: false }
  }

  // 没有拖动的点按才算「点水面」：鱼群缓缓游过来，并泛起涟漪。
  const handlePointerUp = (event: ReactPointerEvent<HTMLElement>): void => {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!drag || drag.moved) return
    sceneRef.current?.pulse(event.clientX, event.clientY)
    const id = ++rippleId.current
    setRipples((current) => [...current.slice(-3), { id, x: event.clientX, y: event.clientY }])
    window.setTimeout(() => setRipples((current) => current.filter((r) => r.id !== id)), 1600)
  }

  const title =
    activeMode === 'sign-in'
      ? '欢迎回到你的小岛'
      : activeMode === 'sign-up'
        ? '在云端安一个家'
        : activeMode === 'verify'
          ? '查收一封瓶中信'
          : activeMode === 'forgot-password'
            ? '找不到钥匙了？'
            : '换一把新钥匙'

  const subtitle =
    activeMode === 'verify'
      ? `瓶中信（验证码）已送往 ${email || '你的邮箱'}，填入 6 位数字就能登录。`
      : activeMode === 'forgot-password'
        ? '输入注册邮箱，我们会寄一封重设密码的邮件。'
        : activeMode === 'sign-up'
          ? '注册后，你的乐园会同步到云端，换设备也能接着玩。'
          : activeMode === 'new-password'
            ? '设置一个新密码，下次用它登录。'
            : '登录后，你的乐园会在云端等你。'

  return (
    <main
      className={`login-screen login-phase-${timeOfDay.phase}${live ? ' is-live' : ''}${
        signedIn ? ' is-leaving' : ''
      }${dragging ? ' is-dragging' : ''}`}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragRef.current = null
        setDragging(false)
      }}
    >
      <div className="login-stage" ref={stageRef} aria-hidden="true">
        {stillShown && (
          <img className="login-still" src={timeOfDay.still} alt="" decoding="async" />
        )}
        <canvas key={timeOfDay.hour} className="login-canvas" ref={canvasRef} />
        <div className="login-veil" />
        {dragHint && (
          <div className="login-drag-hint" aria-hidden="true">
            按住拖动，转一转小岛
          </div>
        )}
      </div>
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="login-ripple"
          style={{ left: ripple.x, top: ripple.y }}
          aria-hidden="true"
        />
      ))}

      <header className="login-brand">
        <span className="login-brand-mark" aria-hidden="true">
          奇
        </span>
        <div>
          <strong>奇境乐园</strong>
          <small>口袋里的治愈小世界</small>
        </div>
      </header>

      <label className="login-now">
        <i aria-hidden="true" />
        <span className="login-now-text">{live ? '实时场景' : '珊瑚秘湾'} ·</span>
        <select
          aria-label="切换场景时段"
          value={phaseChoice}
          onChange={(event) => choosePhase(event.target.value as LoginPhaseChoice)}
        >
          <option value="auto">此刻 · {autoTimeOfDay.label}</option>
          {LOGIN_PHASES.map((phase: LoginPhase) => (
            <option key={phase} value={phase}>
              {getLoginTimeOfDayForPhase(phase).label}
            </option>
          ))}
        </select>
        <span className="login-now-caret" aria-hidden="true">
          ▾
        </span>
      </label>
      <button type="button" className="login-sound" aria-pressed={soundOn} onClick={toggleSound}>
        {soundOn ? (soundStarted ? '🔊 海浪声 · 开' : '🔈 点一下开启海浪声') : '🔈 海浪声 · 关'}
      </button>

      <section className="login-sign" aria-label="账号登录" ref={signRef}>
        <div className="login-ropes" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="login-panel">
          <div className="login-card-heading">
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>

          {!auth.enabled && (
            <p className="login-offline-notice" role="status">
              云端账号尚未配置，暂时只能使用游客体验。
            </p>
          )}

          <form className="login-form" onSubmit={submit}>
            {activeMode !== 'new-password' && (
              <label>
                邮箱
                <input
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            )}
            {activeMode === 'verify' ? (
              <label>
                6 位验证码
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  minLength={6}
                  maxLength={6}
                  pattern="[0-9]{6}"
                  placeholder="123456"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value.replace(/\D/g, ''))}
                />
              </label>
            ) : activeMode !== 'forgot-password' ? (
              <label>
                {activeMode === 'new-password' ? '新密码' : '密码'}
                <input
                  type="password"
                  autoComplete={activeMode === 'sign-in' ? 'current-password' : 'new-password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
            ) : null}
            {activeMode === 'sign-up' && (
              <label className="login-consent">
                <input
                  type="checkbox"
                  checked={legalAccepted}
                  onChange={(event) => setLegalAccepted(event.target.checked)}
                />
                <span>
                  我已阅读并同意
                  <button type="button" onClick={() => setLegalDoc('terms')}>
                    《用户协议》
                  </button>
                  与
                  <button type="button" onClick={() => setLegalDoc('privacy')}>
                    《隐私政策》
                  </button>
                  ；未满 14 周岁请在监护人陪同下注册。
                </span>
              </label>
            )}
            <button
              type="submit"
              className="login-primary"
              disabled={!auth.enabled || (activeMode === 'sign-up' && !legalAccepted)}
            >
              {activeMode === 'sign-in'
                ? '登录 · 回到岛上'
                : activeMode === 'sign-up'
                  ? '发送验证码 · 放出漂流瓶'
                  : activeMode === 'verify'
                    ? '确认并登录'
                    : activeMode === 'forgot-password'
                      ? '发送重设邮件'
                      : '更新密码'}
            </button>
          </form>

          {auth.message && (
            <p className="login-message" role="status">
              {auth.message}
            </p>
          )}
          {auth.error && (
            <p className="login-error" role="alert">
              {auth.error}
            </p>
          )}

          <div className="login-links">
            {activeMode === 'sign-in' && (
              <>
                <button type="button" onClick={() => setMode('sign-up')}>
                  第一次来？注册
                </button>
                <button type="button" onClick={() => setMode('forgot-password')}>
                  找不到钥匙了？
                </button>
              </>
            )}
            {activeMode === 'sign-up' && (
              <button type="button" onClick={() => setMode('sign-in')}>
                返回登录
              </button>
            )}
            {activeMode === 'verify' && (
              <button type="button" onClick={() => setMode('sign-up')}>
                返回重新注册
              </button>
            )}
            {activeMode === 'forgot-password' && (
              <button type="button" onClick={() => setMode('sign-in')}>
                返回登录
              </button>
            )}
          </div>

          <div className="login-or" aria-hidden="true">
            <span>或者</span>
          </div>
          <div className="guest-entry">
            <button type="button" aria-label="先以游客模式体验" onClick={onTryGuest}>
              先上岛逛逛
            </button>
            <span>无需注册。游客进度只保存在这台设备的浏览器里，不会上传云端。</span>
          </div>
          <p className="login-legal-links">
            <button type="button" onClick={() => setLegalDoc('terms')}>
              用户协议
            </button>
            ·
            <button type="button" onClick={() => setLegalDoc('privacy')}>
              隐私政策
            </button>
          </p>
        </div>
      </section>
      {legalDoc && (
        <div className="login-legal-backdrop" onClick={() => setLegalDoc(null)}>
          <section
            className="login-legal"
            role="dialog"
            aria-modal="true"
            aria-label={LEGAL_DOCS[legalDoc].title}
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <h2>{LEGAL_DOCS[legalDoc].title}</h2>
              <button type="button" onClick={() => setLegalDoc(null)} aria-label="关闭">
                ✕
              </button>
            </header>
            <p className="login-legal-draft">内测版草案，正式上线前将由法务审阅更新。</p>
            {LEGAL_DOCS[legalDoc].sections.map((section) => (
              <div key={section.heading}>
                <h3>{section.heading}</h3>
                <p>{section.body}</p>
              </div>
            ))}
          </section>
        </div>
      )}
    </main>
  )
}
