import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { SYDNEY_THEME } from '../sydneyTheme'
import { createSydneyWorld } from '../createSydneyWorld'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9adcf7)

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000)
camera.position.set(-30, 44, 30)

const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(-30, 4, -44)
controls.enableDamping = true

scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x9a7b57, 0.7))
const sun = new THREE.DirectionalLight(0xffe1b0, 2.2)
sun.position.set(-60, 80, -20)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -120
sun.shadow.camera.right = 120
sun.shadow.camera.top = 120
sun.shadow.camera.bottom = -120
sun.shadow.camera.far = 400
scene.add(sun, new THREE.AmbientLight(0xffffff, 0.25))

const world = createSydneyWorld(SYDNEY_THEME.world)
scene.add(world.root)

// Debug hook so tooling can frame specific angles.
;(window as unknown as { __view?: unknown }).__view = { camera, controls }

let t = 0
renderer.setAnimationLoop(() => {
  t += 1 / 60
  world.update(t)
  controls.update()
  renderer.render(scene, camera)
})

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
