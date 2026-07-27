import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { themeRegistry } from './index'
import type { ThemePack } from './types'

/**
 * Standalone art-direction harness for whole-theme worlds.
 *
 * It reproduces `SceneManager` + `ParkCameraController` exactly (orthographic
 * camera framed by `viewHeight`, the same hemisphere/sun rig, the same
 * FogExp2 driven by the theme's weather palette) so colour and contrast
 * judgements made here transfer to the real game. Open
 * `/theme-scene-preview.html?theme=paris` and pass `&daylight=`, `&weather=`,
 * `&zoom=`, `&target=x,z` to inspect other lighting states.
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

const sky = new THREE.Color(palette.sky[weather].night).lerp(
  new THREE.Color(palette.sky[weather].day),
  daylight,
)

const scene = new THREE.Scene()
scene.background = sky
scene.fog = new THREE.FogExp2(sky.getHex(), palette.fogDensity[weather])

const hemisphere = new THREE.HemisphereLight(0xdaf4ff, 0x557044, 1 + daylight * 1.3)
const sun = new THREE.DirectionalLight(0xfff1cd, palette.sunIntensity[weather] * daylight)
sun.position.set(-35, 55, 24)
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

let elapsed = Number(params.get('time') ?? 0)
renderer.setAnimationLoop(() => {
  elapsed += 1 / 60
  world.update(elapsed)
  controls.update()
  renderer.render(scene, camera)
})

window.addEventListener('resize', () => {
  const nextAspect = window.innerWidth / window.innerHeight
  camera.left = -halfHeight * nextAspect
  camera.right = halfHeight * nextAspect
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
