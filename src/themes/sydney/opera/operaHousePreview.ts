import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { createOperaHouseModel } from './createOperaHouseModel'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.appendChild(renderer.domElement)
renderer.domElement.id = 'c'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fd0ee)
scene.fog = new THREE.Fog(0x8fd0ee, 120, 260)

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000)
camera.position.set(48, 32, -58)

const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 6, 0)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI * 0.49
controls.minDistance = 20
controls.maxDistance = 120

// Golden-hour lighting matching the reference photo.
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xb08d6a, 0.75)
scene.add(hemi)

const sun = new THREE.DirectionalLight(0xffe1b0, 2.6)
sun.position.set(-30, 38, -52)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.near = 1
sun.shadow.camera.far = 200
sun.shadow.camera.left = -60
sun.shadow.camera.right = 60
sun.shadow.camera.top = 60
sun.shadow.camera.bottom = -60
sun.shadow.bias = -0.0004
scene.add(sun)
// Cool sky fill from the opposite side so shell undersides never read black.
const fill = new THREE.DirectionalLight(0xcfe2ff, 0.7)
fill.position.set(38, 22, 40)
scene.add(fill)
scene.add(new THREE.AmbientLight(0xffffff, 0.32))

// Harbour water.
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600),
  new THREE.MeshStandardMaterial({ color: 0x1f6f8c, roughness: 0.25, metalness: 0.1 }),
)
water.rotation.x = -Math.PI / 2
water.position.y = -0.05
water.receiveShadow = true
scene.add(water)

const opera = createOperaHouseModel()
scene.add(opera.group)

let triangles = 0
opera.group.traverse((node) => {
  if (node instanceof THREE.Mesh)
    triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3
})
document.getElementById('model-stats')!.textContent =
  `${triangles.toLocaleString()} 三角面 · 3 网格 · 0 贴图`
const views: Record<string, [number, number, number]> = {
  oblique: [48, 32, -58],
  side: [0, 18, -74],
  front: [72, 18, 0],
  top: [0, 80, 0.01],
}
for (const [name, position] of Object.entries(views)) {
  document.getElementById(`view-${name}`)!.addEventListener('click', () => {
    camera.position.set(...position)
    controls.target.set(0, 6, 0)
    controls.update()
  })
}
document.getElementById('wireframe')!.addEventListener('click', () => {
  opera.group.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial)
      node.material.wireframe = !node.material.wireframe
  })
})

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// Debug hook so tooling can frame specific angles; harmless in normal use.
;(window as unknown as { __view?: unknown }).__view = { camera, controls }

renderer.setAnimationLoop(() => {
  controls.update()
  renderer.render(scene, camera)
})
