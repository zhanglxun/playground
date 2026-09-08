import { buildCarnivalEntranceMarker } from './carnivalEntranceMarker'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'
import type { FacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelTypes'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildCarnivalModel, type CarnivalModelInstance } from './carnivalModels'
import {
  CARNIVAL_SCALE_THEMES,
  CARNIVAL_SCALE_SAMPLES,
  findCarnivalReviewSite,
} from './carnivalScaleReviewData'
import type { WorldRuntime } from '../../themes/types'

/** Isolated review scene: uses real terrain but never edits the park or save. */
export function mountCarnivalScaleReview(onClose: () => void): { dispose(): void } {
  const mount = document.createElement('div')
  mount.dataset.carnivalScaleReview = ''
  mount.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#eaf4f6;color:#243846'
  document.body.append(mount)
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  mount.append(renderer.domElement)
  const panel = document.createElement('details')
  panel.open = true
  panel.style.cssText =
    'position:absolute;top:12px;left:12px;padding:14px;background:#fffffff0;border-radius:10px;max-width:460px;font:14px/1.7 sans-serif'
  mount.append(panel)
  const title = document.createElement('summary')
  title.textContent = '嘉年华 · 三主题尺度评审（候选尺寸）'
  panel.append(title)
  const themeSelect = document.createElement('select')
  themeSelect.setAttribute('aria-label', '尺度对照主题')
  CARNIVAL_SCALE_THEMES.forEach((theme, i) =>
    themeSelect.add(new Option(theme.branding.cityName, String(i))),
  )
  panel.append(themeSelect)
  const rotation = document.createElement('select')
  rotation.setAttribute('aria-label', '模型朝向')
  ;[0, 90, 180, 270].forEach((angle) => rotation.add(new Option(`${angle}°`, String(angle))))
  panel.append(rotation)
  const info = document.createElement('div')
  const metrics = document.createElement('pre')
  metrics.style.cssText = 'font:12px/1.6 monospace;white-space:pre-wrap;margin:8px 0'
  const note = document.createElement('div')
  note.textContent =
    '同机位、同布局；青色线为占地，黄色线为正面与入口方向。拖动旋转、滚轮缩放。像素包围盒不代表无遮挡。'
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)
  const controls = new OrbitControls(camera, renderer.domElement)
  const ambient = new THREE.HemisphereLight(0xffffff, 0xa6ada7, 2)
  const sun = new THREE.DirectionalLight(0xfff4dc, 3)
  sun.position.set(40, 70, 30)
  scene.add(ambient, sun)
  let theme = CARNIVAL_SCALE_THEMES[0] as (typeof CARNIVAL_SCALE_THEMES)[number]
  let world: WorldRuntime | undefined
  let instances: CarnivalModelInstance[] = []
  let markers: FacilityModelParts[] = []
  let guides: THREE.LineSegments | undefined
  let disposed = false
  function resize() {
    const width = mount.clientWidth,
      height = mount.clientHeight
    renderer.setSize(width, height)
    const half = theme.world.camera.viewHeight / 2
    camera.left = (-half * width) / height
    camera.right = -camera.left
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
  }
  function clear() {
    if (world) {
      scene.remove(world.root)
      world.dispose()
      world = undefined
    }
    instances.forEach((instance) => {
      scene.remove(instance.group)
      instance.dispose()
    })
    instances = []
    markers.forEach((parts) => {
      scene.remove(parts.group)
      disposeFacilityModelParts(parts)
    })
    markers = []
    if (guides) {
      scene.remove(guides)
      guides.geometry.dispose()
      ;(guides.material as THREE.Material).dispose()
      guides = undefined
    }
  }
  function load() {
    clear()
    theme = CARNIVAL_SCALE_THEMES[Number(themeSelect.value)]!
    world = theme.createWorld(theme.world)
    scene.add(world.root)
    scene.background = new THREE.Color(theme.world.environment.backgroundColor)
    const site = findCarnivalReviewSite(theme)
    const ground = theme.world.environment.groundSurfaceY
    const vertices: number[] = [],
      colors: number[] = []
    const line = (a: THREE.Vector3, b: THREE.Vector3, color: number) => {
      vertices.push(...a.toArray(), ...b.toArray())
      const c = new THREE.Color(color)
      colors.push(...c.toArray(), ...c.toArray())
    }
    for (const sample of CARNIVAL_SCALE_SAMPLES) {
      const instance = buildCarnivalModel(sample.key)
      instance.group.position.set(site.x + sample.x, ground, site.z + sample.z)
      instance.group.rotation.y = (Number(rotation.value) * Math.PI) / 180
      const marker = buildCarnivalEntranceMarker(sample.key)
      if (marker) {
        marker.group.position.copy(instance.group.position)
        marker.group.rotation.copy(instance.group.rotation)
        markers.push(marker)
        scene.add(marker.group)
      }
      scene.add(instance.group)
      instances.push(instance)
      instance.group.updateMatrixWorld(true)
      const w = sample.key === 'entrance-gate' || sample.key === 'circus-tent' ? 3 : 2
      const d = sample.key === 'entrance-gate' ? 1 : w
      const p = (x: number, z: number) =>
        instance.group.localToWorld(new THREE.Vector3(x, 0.025, z))
      const corners = [p(-w, -d), p(w, -d), p(w, d), p(-w, d)]
      corners.forEach((corner, i) => line(corner, corners[(i + 1) % 4]!, 0x168d9c))
      line(p(0, d), p(0, d + 2), 0xf0ac18)
      line(p(-0.5, d + 1.5), p(0, d + 2), 0xf0ac18)
      line(p(0.5, d + 1.5), p(0, d + 2), 0xf0ac18)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    guides = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true }))
    scene.add(guides)
    controls.target.set(site.x, ground, site.z)
    camera.position.copy(controls.target).add(new THREE.Vector3(74, 70, 74))
    camera.zoom = 1
    controls.minZoom = theme.world.camera.minZoom
    controls.maxZoom = theme.world.camera.maxZoom
    controls.update()
    resize()
    info.textContent = `viewHeight ${theme.world.camera.viewHeight} · 地面 ${ground.toFixed(2)} · 参考占地：摊车 2×2、门 3×1、帐篷 3×3 格`
  }
  function button(label: string, action: () => void) {
    const element = document.createElement('button')
    element.textContent = label
    element.style.margin = '4px'
    element.onclick = action
    panel.append(element)
  }
  button('全景 1×', () => {
    camera.zoom = 1
    camera.updateProjectionMatrix()
  })
  button('近景 4.5×', () => {
    camera.zoom = theme.world.camera.maxZoom
    camera.updateProjectionMatrix()
  })
  button('同屏比例', () => {
    camera.zoom = theme.world.camera.viewHeight / 76
    camera.updateProjectionMatrix()
  })
  button('关闭尺度评审', () => {
    dispose()
    onClose()
  })
  panel.append(info, metrics, note)
  themeSelect.onchange = load
  rotation.onchange = load
  const observer = new ResizeObserver(resize)
  observer.observe(mount)
  load()
  let raf = 0
  function render(time: number) {
    if (disposed) return
    world?.update(time / 1000)
    instances.forEach((instance) => instance.update?.(time / 1000, 1, false))
    controls.update()
    renderer.render(scene, camera)
    metrics.textContent =
      `缩放 ${camera.zoom.toFixed(2)}× · 屏幕包围盒（宽×高 px）\n` +
      instances
        .map((instance, i) => {
          const bounds = new THREE.Box3().setFromObject(instance.group)
          const projected = new THREE.Box2()
          for (const x of [bounds.min.x, bounds.max.x])
            for (const y of [bounds.min.y, bounds.max.y])
              for (const z of [bounds.min.z, bounds.max.z]) {
                const p = new THREE.Vector3(x, y, z).project(camera)
                projected.expandByPoint(
                  new THREE.Vector2((p.x * mount.clientWidth) / 2, (p.y * mount.clientHeight) / 2),
                )
              }
          const size = projected.getSize(new THREE.Vector2())
          return `${CARNIVAL_SCALE_SAMPLES[i]!.key}: ${size.x.toFixed(0)}×${size.y.toFixed(0)} · 高 ${(bounds.max.y - bounds.min.y).toFixed(2)}`
        })
        .join('\n')
    raf = requestAnimationFrame(render)
  }
  raf = requestAnimationFrame(render)
  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(raf)
    observer.disconnect()
    controls.dispose()
    clear()
    renderer.dispose()
    mount.remove()
  }
  return { dispose }
}
