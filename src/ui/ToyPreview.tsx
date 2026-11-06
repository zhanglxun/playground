import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { MECHA_ROBOTS, BOX_EGGS, toyById } from '../themes/coralArchipelago/blindBox/toyCatalog'
import { toyMaterialParameters } from '../themes/coralArchipelago/blindBox/meshKit'
import { eggKit, toyKit, vehicleKit } from '../themes/coralArchipelago/blindBox/toyModels'
import { robotKit } from '../themes/coralArchipelago/blindBox/robotModels'

/**
 * 图鉴「盲盒」里的 3D 小展台（规划 1.15.0 B3）：一件玩具（或一台变形金刚的车形态）慢慢转。
 * 没有 WebGL 时显示图标。
 */
export function ToyPreview({
  id,
  label,
  emoji,
  color,
  robotForm = 'vehicle',
}: {
  /** 玩具 id、彩蛋 id，或者变形金刚的 id（`mecha-1`：画它的车形态）。 */
  id: string
  label: string
  emoji: string
  color: string
  robotForm?: 'robot' | 'vehicle'
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      queueMicrotask(() => setFailed(true))
      return
    }
    const toy = toyById(id)
    const robot = MECHA_ROBOTS.find((one) => one.id === id)
    const egg = BOX_EGGS.find((one) => one.id === id)
    const kit = toy ? toyKit(toy) : robot ? (robotForm === 'robot' ? robotKit(robot) : vehicleKit(robot)) : egg ? eggKit(egg) : null
    if (!kit) {
      renderer.dispose()
      queueMicrotask(() => setFailed(true))
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.setAttribute('aria-label', `${label}的可旋转3D模型`)
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xe5f8ff, 0x7d9a97, 2.4))
    const key = new THREE.DirectionalLight(0xffefd8, 2.8)
    key.position.set(-3, 4, 5)
    scene.add(key)
    const geometry = kit.build()
    const material = new THREE.MeshStandardMaterial(toyMaterialParameters)
    const model = new THREE.Mesh(geometry, material)
    const box = geometry.boundingBox!
    const centre = box.getCenter(new THREE.Vector3())
    model.position.sub(centre)
    const pivot = new THREE.Group()
    pivot.add(model)
    scene.add(pivot)
    const radius = Math.max(0.3, box.getSize(new THREE.Vector3()).length() / 2)
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50)
    camera.position.set(0, radius * 1.2, radius * 3.6)
    camera.lookAt(0, 0, 0)
    let frame = 0
    let disposed = false
    const resize = () => {
      const width = element.clientWidth || 260,
        height = element.clientHeight || 220
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    resize()
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const start = performance.now()
    const draw = () => {
      if (disposed) return
      pivot.rotation.y = reduced ? -0.6 : -0.6 + ((performance.now() - start) / 1000) * 0.7
      renderer.render(scene, camera)
      frame = requestAnimationFrame(draw)
    }
    draw()
    window.addEventListener('resize', resize)
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [id, label, robotForm])
  return (
    <div className="toy-preview" ref={host}>
      {failed && (
        <b className="toy-preview-fallback" style={{ background: color }} aria-hidden="true">
          {emoji}
        </b>
      )}
    </div>
  )
}
