import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CORAL_COVE_THEME } from '../themes/coralCove/coralCoveTheme'
import { EnvironmentRenderer, resolveFogView } from '../rendering/environment/EnvironmentRenderer'
import { HorizonBackdrop } from '../rendering/environment/HorizonBackdrop'
import { RainParticles } from '../rendering/environment/RainParticles'
import { getCoveNavigation } from '../themes/coralCove/coveNavigation'
import type { BaseWeather } from '../domain/weather/Weather'
import { scenicWeather } from './scenicWeather'

export interface ScenicHost {
  setDriving(value: boolean): void
  returnToBoat(): void
  setAtmosphere(weather: BaseWeather, hour: number): void
  dispose(): void
}

/** Render-only host. No economy, missions, visitors, save or cloud dependencies. */
export function mountCoralCoveScenic(canvas: HTMLCanvasElement): ScenicHost {
  const theme = CORAL_COVE_THEME
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  const hemisphere = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -90,
    right: 90,
    top: 90,
    bottom: -90,
    near: 1,
    far: 220,
  })
  sun.shadow.normalBias = 0.03
  scene.add(hemisphere, sun)
  const environment = new EnvironmentRenderer(
    scene,
    renderer,
    hemisphere,
    sun,
    theme.weatherPalette,
  )
  const backdrop = new HorizonBackdrop(scene, theme.world.environment)
  const world = theme.createWorld(theme.world)
  scene.add(world.root)
  const navigation = getCoveNavigation(world.root)
  if (!navigation) {
    world.dispose()
    environment.dispose()
    backdrop.dispose()
    renderer.dispose()
    throw new Error('小艇驾驶接口尚未就绪')
  }
  navigation.reset()
  navigation.active = true
  const rain = new RainParticles(scene, theme.world.environment.waterLevel ?? 0, 45, 200)
  const config = theme.world.camera
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500)
  camera.position.fromArray(config.initialPosition)
  const controls = new OrbitControls(camera, canvas)
  controls.target.fromArray(config.initialTarget)
  controls.enableDamping = true
  controls.minPolarAngle = THREE.MathUtils.degToRad(24)
  controls.maxPolarAngle = THREE.MathUtils.degToRad(75)
  controls.minZoom = 0.5
  controls.maxZoom = 4
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN }
  controls.update()
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight)
    const half = config.viewHeight / 2
    camera.left = (-half * width) / height
    camera.right = (half * width) / height
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  let driving = true,
    follow = false,
    mouseHeld = false,
    disposed = false
  const keys = new Set<string>()
  const pointer = new THREE.Vector2(),
    ray = new THREE.Raycaster()
  const sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    hit = new THREE.Vector3()
  let target: { x: number; z: number } | undefined
  const clear = () => {
    keys.clear()
    mouseHeld = false
    target = undefined
    navigation.clearInput()
  }
  const pointerMove = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    )
  }
  const down = (event: PointerEvent) => {
    canvas.focus({ preventScroll: true })
    pointerMove(event)
    if (event.button === 0) follow = false
    if (event.button === 2 && driving) {
      mouseHeld = true
      follow = true
      event.preventDefault()
    }
  }
  const up = (event: PointerEvent) => {
    if (event.button === 2) mouseHeld = false
  }
  const keyDown = (event: KeyboardEvent) => {
    if (
      !driving ||
      document.activeElement !== canvas ||
      !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].includes(event.code)
    )
      return
    event.preventDefault()
    keys.add(event.code)
    follow = true
  }
  const keyUp = (event: KeyboardEvent) => {
    keys.delete(event.code)
  }
  const context = (event: MouseEvent) => event.preventDefault()
  const visibility = () => {
    if (document.hidden) clear()
  }
  canvas.addEventListener('pointerdown', down)
  window.addEventListener('pointermove', pointerMove)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', clear)
  canvas.addEventListener('contextmenu', context)
  canvas.addEventListener('blur', clear)
  window.addEventListener('blur', clear)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  document.addEventListener('visibilitychange', visibility)
  canvas.focus({ preventScroll: true })
  let elapsed = 0,
    previous = performance.now()
  let atmosphere = scenicWeather('sunny', 13)
  const desired = new THREE.Vector3(),
    delta = new THREE.Vector3()
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - previous) / 1000))
    previous = now
    elapsed += dt
    if (mouseHeld) {
      ray.setFromCamera(pointer, camera)
      target = ray.ray.intersectPlane(sea, hit) ? { x: hit.x, z: hit.z } : undefined
    }
    navigation.setInput({
      forward: driving && keys.has('KeyW'),
      reverse: driving && keys.has('KeyS'),
      left: driving && keys.has('KeyA'),
      right: driving && keys.has('KeyD'),
      stop: !driving || keys.has('Space'),
      mouseHeld: driving && mouseHeld,
      target,
    })
    world.update(elapsed)
    if (follow) {
      desired.set(navigation.pose.x, 0, navigation.pose.z)
      delta
        .copy(desired)
        .sub(controls.target)
        .multiplyScalar(1 - Math.exp(-dt * 2.5))
      controls.target.add(delta)
      camera.position.add(delta)
    }
    controls.update()
    environment.update(atmosphere, resolveFogView(camera, controls.target))
    backdrop.update(controls.target)
    rain.setCenter(controls.target.x, controls.target.z)
    rain.update(dt, atmosphere.baseWeather === 'rain' ? 1 : 0, atmosphere.windLevel)
    renderer.render(scene, camera)
  })
  return {
    setAtmosphere(weather, hour) {
      atmosphere = scenicWeather(weather, hour)
    },
    setDriving(value) {
      driving = value
      clear()
      controls.mouseButtons.RIGHT = value ? undefined : THREE.MOUSE.PAN
      if (!value) follow = false
      canvas.focus({ preventScroll: true })
    },
    returnToBoat() {
      follow = true
      canvas.focus({ preventScroll: true })
    },
    dispose() {
      if (disposed) return
      disposed = true
      clear()
      navigation.active = false
      renderer.setAnimationLoop(null)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', pointerMove)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', clear)
      canvas.removeEventListener('contextmenu', context)
      canvas.removeEventListener('blur', clear)
      window.removeEventListener('blur', clear)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      document.removeEventListener('visibilitychange', visibility)
      controls.dispose()
      rain.dispose()
      world.dispose()
      environment.dispose()
      backdrop.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      scene.clear()
    },
  }
}
