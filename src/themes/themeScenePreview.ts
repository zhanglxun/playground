import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { resolveFogView } from '../rendering/environment/EnvironmentRenderer'
import { themeRegistry } from './index'
import type { ThemePack } from './types'

/**
 * Standalone art-direction harness for whole-theme worlds.
 *
 * It reproduces `SceneManager` + `ParkCameraController` exactly (orthographic
 * camera framed by `viewHeight`, the same hemisphere/sun rig, the same linear
 * fog solved from the theme's weather palette) so colour and contrast
 * judgements made here transfer to the real game. Open
 * `/theme-scene-preview.html?theme=paris` and pass `&daylight=`, `&weather=`,
 * `&zoom=`, `&target=x,z` to inspect other lighting states. Art-direction
 * overrides — `&fogNear=`/`&fogFar=`, `&sunColor=`/`&hemiSky=`/`&hemiGround=`/
 * `&skyColor=`/`&sunFloor=`, `&sunElev=`/`&sunAzim=` — let candidate values be
 * judged against a real scene before they are written into a palette or the
 * renderer.
 */
const params = new URLSearchParams(window.location.search)
const themeId = params.get('theme') ?? 'paris'
const theme = themeRegistry.get(themeId) as ThemePack
const weather = (params.get('weather') ?? 'sunny') as 'sunny' | 'cloudy' | 'rain' | 'fog'
const daylight = Number(params.get('daylight') ?? 1)
const palette = theme.weatherPalette

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.appendChild(renderer.domElement)

const sky = params.has('skyColor')
  ? new THREE.Color(Number.parseInt(params.get('skyColor') as string, 16))
  : new THREE.Color(palette.sky[weather].night).lerp(
      new THREE.Color(palette.sky[weather].day),
      daylight,
    )

const scene = new THREE.Scene()
scene.background = sky
// near/far are solved once the camera below exists — see `resolveFogView`.
scene.fog = new THREE.Fog(sky.getHex(), 1, 2)

/** `&sunColor=`/`&hemiSky=`/`&hemiGround=`/`&skyColor=` (hex, no `#`) override the
 * rig's fixed light colours, so candidate dawn/dusk/night palettes can be judged
 * against a real scene before they are written into the renderer. `&sunFloor=`
 * adds a moonlight floor under `sunIntensity * daylight`. */
function colorParam(name: string, fallback: number): number {
  const raw = params.get(name)
  return raw === null ? fallback : Number.parseInt(raw, 16)
}

const hemisphere = new THREE.HemisphereLight(
  colorParam('hemiSky', 0xdaf4ff),
  colorParam('hemiGround', 0x557044),
  1 + daylight * 1.3,
)
const sun = new THREE.DirectionalLight(
  colorParam('sunColor', 0xfff1cd),
  Math.max(Number(params.get('sunFloor') ?? 0), palette.sunIntensity[weather] * daylight),
)
/** `&sunElev=`/`&sunAzim=` (degrees) swing the sun off its fixed 52-degree
 * perch, at the same 69.5-unit distance the game rig uses. */
if (params.has('sunElev') || params.has('sunAzim')) {
  const elev = THREE.MathUtils.degToRad(Number(params.get('sunElev') ?? 52))
  const azim = THREE.MathUtils.degToRad(Number(params.get('sunAzim') ?? 145))
  sun.position.set(
    Math.cos(elev) * Math.sin(azim) * 69.5,
    Math.sin(elev) * 69.5,
    Math.cos(elev) * Math.cos(azim) * 69.5,
  )
} else {
  sun.position.set(-35, 55, 24)
}
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -90
sun.shadow.camera.right = 90
sun.shadow.camera.top = 90
sun.shadow.camera.bottom = -90
sun.shadow.camera.near = 1
sun.shadow.camera.far = 220
scene.add(hemisphere, sun)

const world = theme.createWorld(theme.world)
scene.add(world.root)

const { camera: cameraConfig } = theme.world
const aspect = window.innerWidth / window.innerHeight
const halfHeight = cameraConfig.viewHeight / 2
const camera = new THREE.OrthographicCamera(
  -halfHeight * aspect,
  halfHeight * aspect,
  halfHeight,
  -halfHeight,
  0.1,
  400,
)
const positionParam = params.get('pos')?.split(',').map(Number)
camera.position.set(
  positionParam?.[0] ?? cameraConfig.initialPosition[0],
  positionParam?.[1] ?? cameraConfig.initialPosition[1],
  positionParam?.[2] ?? cameraConfig.initialPosition[2],
)
camera.zoom = Number(params.get('zoom') ?? 1)
camera.updateProjectionMatrix()

const controls = new OrbitControls(camera, renderer.domElement)
const targetParam = params.get('target')?.split(',').map(Number)
controls.target.set(
  targetParam?.[0] ?? cameraConfig.initialTarget[0],
  targetParam?.[2] ?? cameraConfig.initialTarget[1],
  targetParam?.[1] ?? cameraConfig.initialTarget[2],
)
controls.enableDamping = true
controls.update()

/** Mirrors `EnvironmentRenderer`: fog is anchored to the live camera, so it
 * has to be re-solved after every zoom, orbit and resize. */
/** `&fogNear=`/`&fogFar=` override the palette so fog strength can be dialled
 * in against a live scene before the numbers are written back to the theme. */
const fogOverride = {
  near: params.has('fogNear') ? Number(params.get('fogNear')) : null,
  far: params.has('fogFar') ? Number(params.get('fogFar')) : null,
}

function solveFog(): void {
  const view = resolveFogView(camera, controls.target)
  const paletteRange = palette.fogRange[weather]
  const range = {
    near: fogOverride.near ?? paletteRange.near,
    far: fogOverride.far ?? paletteRange.far,
  }
  const fog = scene.fog as THREE.Fog
  fog.near = Math.max(0, view.depth + range.near * view.span)
  fog.far = Math.max(fog.near + 1, view.depth + range.far * view.span)
}
solveFog()

let elapsed = Number(params.get('time') ?? 0)
renderer.setAnimationLoop(() => {
  elapsed += 1 / 60
  world.update(elapsed)
  controls.update()
  solveFog()
  renderer.render(scene, camera)
})

window.addEventListener('resize', () => {
  const nextAspect = window.innerWidth / window.innerHeight
  camera.left = -halfHeight * nextAspect
  camera.right = halfHeight * nextAspect
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
