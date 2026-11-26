import * as THREE from 'three'

import {
  DAY_CYCLE_LIGHTS,
  DAY_PHASES,
  MOONLIGHT_FRACTION,
  computePhaseWeights,
  computeSunDirection,
} from '../../domain/weather/dayCycle'
import { CORAL_COVE_THEME } from '../../themes/coralCove/coralCoveTheme'
import { islandHeight } from '../../themes/coralCove/coveGeometry'
import { EnvironmentRenderer, resolveFogView } from '../environment/EnvironmentRenderer'
import { HorizonBackdrop } from '../environment/HorizonBackdrop'
import { disposePreviewRenderer } from '../webglLifecycle'

/**
 * 登录页的「活背景」：珊瑚秘湾，缓慢漂移的镜头 + 本地时间决定的昼夜。
 *
 * 它是 `themeScenePreview.ts`（预览工具）的精简、可销毁版本——同一套天光、雾和渲染器配置，
 * 所以这里看到的颜色就是游戏里的颜色。区别是：不带 OrbitControls、不放设施和动物群，
 * 只跑世界自己的 `update`（小艇尾迹、鱼群、海鸟都在世界里）；渲染比例封顶、阴影图更小，
 * 因为登录页只需要「好看」，而且要比游戏更轻。
 *
 * 生命周期：`dispose()` 释放几何、材质、纹理和 WebGL 上下文（登录成功后必须调用）。
 */

export interface LoginIslandSceneOptions {
  canvas: HTMLCanvasElement
  /** 本地时间，0–24 的小时数（含小数）。 */
  hour: number
  /** 画面成像的第一帧之后调用一次，调用方据此把静帧淡出。 */
  onFirstFrame?: () => void
  /** WebGL 上下文丢失时调用，调用方应退回静帧。 */
  onContextLost?: () => void
}

export interface LoginIslandScene {
  /** -1…1：指针在屏幕上的归一化位置，镜头据此做轻微视差。 */
  setParallax(x: number, y: number): void
  /**
   * 画面里「空着的那块」的中心（屏幕比例 0–1）：岛会被平移到这里，不被登录框挡住。
   * 侧边布局传登录框左侧空位的中心；窄屏传登录框上方空位的中心。
   */
  setFocusPoint(fx: number, fy: number): void
  /** 按住拖动：在指针视差之外再手动转动镜头（弧度增量，内部限幅，松手后保持）。 */
  orbit(deltaYaw: number, deltaPitch: number): void
  /** 点击水面：把屏幕坐标投到海面，鱼群朝那里聚拢几秒。 */
  pulse(clientX: number, clientY: number): void
  /** 登录成功的「俯冲入岛」。返回在转场结束时兑现的 Promise。 */
  dive(durationMs: number): Promise<void>
  setPaused(paused: boolean): void
  dispose(): void
}

/** 主岛陆地的重心：镜头绕它转、构图也以它为准（采样地形高度求得，不手填坐标）。 */
function islandCentroid(): THREE.Vector3 {
  let sx = 0,
    sz = 0,
    n = 0
  for (let x = -60; x <= 60; x += 1.5)
    for (let z = -60; z <= 60; z += 1.5)
      if (islandHeight(x, z) > 0.2) {
        sx += x
        sz += z
        n++
      }
  return n > 0 ? new THREE.Vector3(sx / n, 0, sz / n) : new THREE.Vector3(-6, 0, -9)
}
const BASE_TARGET = islandCentroid()
const BASE_ZOOM = 1.12
/** 小屋附近：俯冲的终点。 */
const DIVE_TARGET = new THREE.Vector3(0, 0.6, -1)
const DIVE_ZOOM = 3.1
/** 开场引导的起始偏转（弧度，约 13°）。 */
const INTRO_YAW = 0.22

export function createLoginIslandScene(options: LoginIslandSceneOptions): LoginIslandScene {
  const { canvas, hour } = options
  const theme = CORAL_COVE_THEME
  const palette = theme.weatherPalette
  const weather = 'sunny' as const

  const dayFraction = (((hour / 24) % 1) + 1) % 1
  const daylight = Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI)))
  const phase = computePhaseWeights(daylight, dayFraction)

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 0.72 + daylight * 0.28
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  const blendPhase = (channel: 'sun' | 'hemisphereSky' | 'hemisphereGround'): THREE.Color => {
    const out = new THREE.Color(0, 0, 0)
    for (const key of DAY_PHASES) {
      const weight = phase[key]
      if (weight <= 0) continue
      const source = new THREE.Color(
        (palette.lighting?.phases?.[key] ?? DAY_CYCLE_LIGHTS[key])[channel],
      )
      out.r += source.r * weight
      out.g += source.g * weight
      out.b += source.b * weight
    }
    return out
  }

  const hemisphere = new THREE.HemisphereLight(undefined, undefined, 1 + daylight * 1.3)
  hemisphere.color.copy(blendPhase('hemisphereSky'))
  hemisphere.groundColor.copy(blendPhase('hemisphereGround'))
  const sunBasis = palette.sunIntensity[weather]
  const sun = new THREE.DirectionalLight(
    undefined,
    Math.max(sunBasis * MOONLIGHT_FRACTION * phase.night, sunBasis * daylight),
  )
  sun.color.copy(blendPhase('sun'))
  const direction = computeSunDirection(daylight, dayFraction)
  const sunOffset = new THREE.Vector3(direction.x, direction.y, direction.z).multiplyScalar(69.5)
  sun.position.copy(sunOffset)
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = theme.world.environment.shadowRadius ?? 1
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -90,
    right: 90,
    top: 90,
    bottom: -90,
    near: 1,
    far: 220,
  })
  scene.add(hemisphere, sun, sun.target)

  const environment = new EnvironmentRenderer(scene, renderer, hemisphere, sun, palette)
  const backdrop = new HorizonBackdrop(scene, theme.world.environment)
  const world = theme.createWorld(theme.world)
  scene.add(world.root)

  const cameraConfig = theme.world.camera
  const halfHeight = cameraConfig.viewHeight / 2
  const camera = new THREE.OrthographicCamera(-1, 1, halfHeight, -halfHeight, 0.1, 400)
  const basePosition = new THREE.Vector3(...cameraConfig.initialPosition)
  /** 相机相对注视点的偏移；漂移与视差都是绕注视点转这个偏移，不改变构图中心。 */
  const baseOffset = basePosition.clone().sub(BASE_TARGET)
  const target = BASE_TARGET.clone()
  camera.zoom = BASE_ZOOM

  let halfWidth = halfHeight
  /** 构图焦点（屏幕比例）；平滑跟随，窗口缩放时岛不会跳。 */
  const focusPoint = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5 }
  let focusSet = false
  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth
    const height = canvas.clientHeight || window.innerHeight
    renderer.setSize(width, height, false)
    halfWidth = halfHeight * (width / height)
  }
  /** 平移视锥，让注视点落在屏幕的 (fx, fy) 处（正交相机，平移不变形）。 */
  const applyFrustum = (zoom: number, fx: number, fy: number): void => {
    const shiftX = (1 - 2 * fx) * (halfWidth / zoom)
    const shiftY = (2 * fy - 1) * (halfHeight / zoom)
    camera.left = -halfWidth + shiftX
    camera.right = halfWidth + shiftX
    camera.top = halfHeight + shiftY
    camera.bottom = -halfHeight + shiftY
  }
  resize()
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)

  // —— 视差与漂移 ——
  const parallax = { x: 0, y: 0, sx: 0, sy: 0 }
  /** 拖动得到的手动转角（弧度）；与指针视差相加，各自限幅。 */
  const manual = { yaw: 0, pitch: 0, sYaw: 0, sPitch: 0 }
  const YAW_RANGE = 1.15
  const PITCH_UP = 0.4
  const PITCH_DOWN = 0.3
  const baseElevation = Math.atan2(baseOffset.y, Math.hypot(baseOffset.x, baseOffset.z))
  let diveStart = -1
  let diveDuration = 1
  let diveResolve: (() => void) | null = null

  const applyCamera = (elapsed: number): void => {
    // 指针视差与手动转角都做指数平滑，不抖。
    parallax.sx += (parallax.x - parallax.sx) * 0.05
    parallax.sy += (parallax.y - parallax.sy) * 0.05
    manual.sYaw += (manual.yaw - manual.sYaw) * 0.08
    manual.sPitch += (manual.pitch - manual.sPitch) * 0.08
    focusPoint.sx += (focusPoint.x - focusPoint.sx) * 0.08
    focusPoint.sy += (focusPoint.y - focusPoint.sy) * 0.08
    // 开场引导：从一侧缓缓转到正位（约 3.2 秒），之后镜头静止，只听用户的。
    const intro = Math.min(1, Math.max(0, (elapsed - 3) / 3.2))
    const introYaw = INTRO_YAW * Math.pow(1 - intro, 3)
    // 指针视差只留 2–3°：让人觉得画面是活的，又不会跟着鼠标跑。
    const yaw = introYaw + parallax.sx * 0.045 + manual.sYaw
    // 俯仰：指针往下 → 更俯瞰；往上 → 更平视。限制在不穿帮的范围内。
    const elevation = THREE.MathUtils.clamp(
      baseElevation + parallax.sy * 0.03 + manual.sPitch,
      baseElevation - 0.32,
      Math.min(1.35, baseElevation + 0.45),
    )
    let focus = target
    let zoom = BASE_ZOOM
    let fx = focusPoint.sx
    let fy = focusPoint.sy
    if (diveStart >= 0) {
      const u = Math.min(1, (performance.now() - diveStart) / diveDuration)
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      focus = target.clone().lerp(DIVE_TARGET, e)
      zoom = THREE.MathUtils.lerp(BASE_ZOOM, DIVE_ZOOM, e)
      // 俯冲时登录框已淡出，构图回到屏幕正中。
      fx = THREE.MathUtils.lerp(fx, 0.5, e)
      fy = THREE.MathUtils.lerp(fy, 0.5, e)
      if (u >= 1 && diveResolve) {
        diveResolve()
        diveResolve = null
      }
    }
    const radius = baseOffset.length()
    const flat = Math.cos(elevation) * radius
    const baseAzimuth = Math.atan2(baseOffset.x, baseOffset.z)
    const offset = new THREE.Vector3(
      Math.sin(baseAzimuth + yaw) * flat,
      Math.sin(elevation) * radius,
      Math.cos(baseAzimuth + yaw) * flat,
    )
    camera.position.copy(focus).add(offset)
    camera.zoom = zoom
    camera.lookAt(focus)
    applyFrustum(zoom, fx, fy)
    camera.updateProjectionMatrix()
    applyFog(focus)
  }

  const applyFog = (focus: THREE.Vector3): void => {
    environment.update(
      {
        baseWeather: weather,
        previousWeather: weather,
        transitionProgress: 1,
        daylight,
        dayFraction,
        clockDayFraction: dayFraction,
        pinnedTimeOfDay: null,
        windLevel: 'calm',
        season: 'spring',
        rainbowActive: false,
        rainbowRemainingSeconds: 0,
      },
      resolveFogView(camera, focus),
    )
    backdrop.update(focus)
    const view = resolveFogView(camera, focus)
    const range = palette.fogRange[weather]
    const fog = scene.fog as THREE.Fog
    fog.near = Math.max(0, view.depth + range.near * view.span)
    fog.far = Math.max(fog.near + 1, view.depth + range.far * view.span)
    sun.target.position.copy(focus)
    sun.position.copy(focus).add(sunOffset)
  }

  let elapsed = 3
  let firstFrameReported = false
  let disposed = false
  let lastFrame = performance.now()

  const frame = (): void => {
    const now = performance.now()
    // 切回标签页后不补帧，避免时间一下子跳很远。
    elapsed += Math.min(0.1, (now - lastFrame) / 1000)
    lastFrame = now
    world.root.userData.coveDaylight = daylight
    world.root.userData.worldAmbient = { dayFraction, daylight, fog: 0, rain: 0 }
    world.update(elapsed)
    applyCamera(elapsed)
    renderer.render(scene, camera)
    if (!firstFrameReported) {
      firstFrameReported = true
      options.onFirstFrame?.()
    }
  }

  const onContextLost = (event: Event): void => {
    event.preventDefault()
    options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)

  const start = (): void => {
    lastFrame = performance.now()
    renderer.setAnimationLoop(frame)
  }
  start()

  return {
    setParallax(x, y) {
      parallax.x = THREE.MathUtils.clamp(x, -1, 1)
      parallax.y = THREE.MathUtils.clamp(y, -1, 1)
    },
    setFocusPoint(fx, fy) {
      focusPoint.x = THREE.MathUtils.clamp(fx, 0.25, 0.75)
      focusPoint.y = THREE.MathUtils.clamp(fy, 0.25, 0.75)
      // 第一次设置直接到位，免得出画时岛从正中滑过去。
      if (!focusSet) {
        focusSet = true
        focusPoint.sx = focusPoint.x
        focusPoint.sy = focusPoint.y
      }
    },
    orbit(deltaYaw, deltaPitch) {
      manual.yaw = THREE.MathUtils.clamp(manual.yaw + deltaYaw, -YAW_RANGE, YAW_RANGE)
      manual.pitch = THREE.MathUtils.clamp(manual.pitch + deltaPitch, -PITCH_DOWN, PITCH_UP)
    },
    dive(durationMs) {
      diveDuration = Math.max(1, durationMs)
      diveStart = performance.now()
      return new Promise<void>((resolve) => {
        diveResolve = resolve
      })
    },
    pulse(clientX, clientY) {
      const rect = canvas.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -(((clientY - rect.top) / rect.height) * 2 - 1),
      )
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.ray.intersectPlane(
        new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
        new THREE.Vector3(),
      )
      if (!hit) return
      world.root.userData.coveAttractor = { x: hit.x, z: hit.z, start: elapsed, duration: 10 }
    },
    setPaused(paused) {
      if (disposed) return
      if (paused) renderer.setAnimationLoop(null)
      else start()
    },
    dispose() {
      if (disposed) return
      disposed = true
      renderer.setAnimationLoop(null)
      resizeObserver.disconnect()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      diveResolve?.()
      diveResolve = null
      environment.dispose()
      backdrop.dispose()
      world.dispose()
      disposePreviewRenderer(renderer)
    },
  }
}
