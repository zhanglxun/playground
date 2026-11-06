import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { disposePreviewRenderer } from '../rendering/webglLifecycle'
import { MECHA_ROBOTS, BOX_EGGS, toyById, type MechaPart } from '../themes/coralArchipelago/blindBox/toyCatalog'
import { toyMaterialParameters } from '../themes/coralArchipelago/blindBox/meshKit'
import { eggKit, toyKit, vehicleKit } from '../themes/coralArchipelago/blindBox/toyModels'
import { robotKit, robotPartKit } from '../themes/coralArchipelago/blindBox/robotModels'
import { MeshKit } from '../themes/coralArchipelago/blindBox/meshKit'

/**
 * 图鉴「盲盒」里的 3D 小展台：默认静止，可手动观察和播放演示。
 * 没有 WebGL 时显示图标。
 */
export function ToyPreview({
  id,
  label,
  emoji,
  color,
  robotForm = 'vehicle',
  ownedParts,
}: {
  /** 玩具 id、彩蛋 id，或者变形金刚的 id（`mecha-1`：画它的车形态）。 */
  id: string
  label: string
  emoji: string
  color: string
  robotForm?: 'robot' | 'vehicle'
  /**
   * 变形金刚还没集齐时拿到了哪几个零件：拿到的画真实颜色，没拿到的画成蓝色虚影（蓝图）。
   * 不传、或四个都有，就画完整的机器人。
   */
  ownedParts?: readonly MechaPart[]
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [auto, setAuto] = useState(false)
  const [paused, setPaused] = useState(false)
  const settings = useRef({ yaw: -0.6, pitch: 0, zoom: 1, auto: false, paused: false, demo: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const endPointer = (id: number) => {
    pointers.current.delete(id)
    const remaining = pointers.current.entries().next().value
    drag.current = remaining ? { id: remaining[0], ...remaining[1] } : null
  }
  const reset = () => {
    settings.current = { yaw: -0.6, pitch: 0, zoom: 1, auto: false, paused: false, demo: 0 }
    setAuto(false)
    setPaused(false)
  }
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
    const kit = toy
      ? toyKit(toy)
      : robot
        ? robotForm === 'robot'
          ? robotKit(robot)
          : vehicleKit(robot)
        : egg
          ? eggKit(egg)
          : null
    if (!kit) {
      disposePreviewRenderer(renderer)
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
    const box = geometry.boundingBox!
    const centre = box.getCenter(new THREE.Vector3())
    const pivot = new THREE.Group()
    const extra: { dispose(): void }[] = []
    const blueprint = robot && robotForm === 'robot' && ownedParts && ownedParts.length < 4
    if (blueprint) {
      // 蓝图：拿到的零件真实颜色，没拿到的是蓝色半透明虚影加线框；位置都按整台机器人的包围盒居中。
      const have = new MeshKit(),
        missing = new MeshKit()
      for (const part of ['head', 'torso', 'arms', 'legs'] as const)
        (ownedParts.includes(part) ? have : missing).append(robotPartKit(robot, part))
      const ghost = new THREE.MeshBasicMaterial({
        color: 0x5fc8ff,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      })
      const lines = new THREE.MeshBasicMaterial({
        color: 0xa8e6ff,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
      extra.push(ghost, lines)
      if (have.positions.length) {
        const owned = new THREE.Mesh(have.build(), material)
        owned.position.sub(centre)
        extra.push(owned.geometry)
        pivot.add(owned)
      }
      if (missing.positions.length) {
        const g = missing.build()
        extra.push(g)
        for (const m of [ghost, lines]) {
          const mesh = new THREE.Mesh(g, m)
          mesh.position.sub(centre)
          pivot.add(mesh)
        }
      }
    } else {
      const model = new THREE.Mesh(geometry, material)
      model.position.sub(centre)
      pivot.add(model)
    }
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
      // 按最窄方向计算相机距离，竖屏和较窄的详情区也不会裁掉模型。
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2)
      const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect))
      const framing = toy?.dino ? (toy.dino.kind === 'brachiosaurus' ? 0.98 : 0.84) : 1
      const distance = Math.max(radius * 3.8, (radius / Math.sin(limitingFov)) * 1.02) * framing
      // 海星和翼龙的轮廓主要向两侧展开，稍高的视角能看清腕与翼膜。
      const flatModel = egg?.kind === 'starfish' || toy?.dino?.kind === 'pterosaur'
      camera.position.set(0, distance * (flatModel ? 0.57 : 0.316), distance * (flatModel ? 0.822 : 0.949))
      camera.lookAt(0, 0, 0)
      camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      settings.current.zoom = THREE.MathUtils.clamp(
        settings.current.zoom * Math.exp(-event.deltaY * 0.001),
        0.7,
        1.65,
      )
    }
    element.addEventListener('wheel', wheel, { passive: false })
    let previous = performance.now()
    const draw = (now: number) => {
      if (disposed) return
      const dt = Math.min(0.05, Math.max(0, (now - previous) / 1000))
      previous = now
      const value = settings.current
      if (!value.paused && !document.hidden && !reduced) {
        if (value.auto) value.yaw += dt * 0.7
        if (value.demo > 0) {
          const step = Math.min(dt, value.demo)
          value.yaw += (step * Math.PI * 2) / 3
          value.demo -= step
        }
      }
      pivot.rotation.set(value.pitch, value.yaw, 0)
      camera.zoom = value.zoom
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      observer.disconnect()
      element.removeEventListener('wheel', wheel)
      geometry.dispose()
      material.dispose()
      extra.forEach((item) => item.dispose())
      disposePreviewRenderer(renderer)
      renderer.domElement.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, label, robotForm, ownedParts?.join(',')])
  return (
    <>
      <div
        className="fish-preview-stage toy-model-stage"
        ref={host}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
          event.currentTarget.setPointerCapture(event.pointerId)
          settings.current.auto = false
          settings.current.demo = 0
          setAuto(false)
        }}
        onPointerMove={(event) => {
          if (pointers.current.size === 2 && pointers.current.has(event.pointerId)) {
            const before = [...pointers.current.values()]
            const oldDistance = Math.hypot(before[0]!.x - before[1]!.x, before[0]!.y - before[1]!.y)
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
            const after = [...pointers.current.values()]
            const distance = Math.hypot(after[0]!.x - after[1]!.x, after[0]!.y - after[1]!.y)
            if (oldDistance > 0)
              settings.current.zoom = THREE.MathUtils.clamp(
                (settings.current.zoom * distance) / oldDistance,
                0.7,
                1.65,
              )
            return
          }
          if (pointers.current.has(event.pointerId))
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
          const previous = drag.current
          if (!previous || previous.id !== event.pointerId) return
          settings.current.yaw += (event.clientX - previous.x) * 0.009
          settings.current.pitch = THREE.MathUtils.clamp(
            settings.current.pitch + (event.clientY - previous.y) * 0.006,
            -0.7,
            0.7,
          )
          previous.x = event.clientX
          previous.y = event.clientY
        }}
        onPointerUp={(event) => {
          endPointer(event.pointerId)
        }}
        onPointerCancel={(event) => {
          endPointer(event.pointerId)
        }}
        onLostPointerCapture={(event) => {
          endPointer(event.pointerId)
        }}
      >
        {failed && (
          <b className="toy-preview-fallback" style={{ background: color }} aria-hidden="true">
            {emoji}
          </b>
        )}
        <span className="fish-preview-instruction">拖动旋转 · 滚轮缩放</span>
      </div>
      <div className="fish-preview-controls" aria-label="模型操作">
        <button
          onClick={() => {
            settings.current.demo = 3
            settings.current.paused = false
            setPaused(false)
          }}
        >
          特色演示
        </button>
        <button
          aria-pressed={auto}
          onClick={() => {
            settings.current.auto = !auto
            setAuto(!auto)
          }}
        >
          自动旋转
        </button>
        <button
          aria-pressed={paused}
          onClick={() => {
            settings.current.paused = !paused
            setPaused(!paused)
          }}
        >
          {paused ? '继续动作' : '暂停动作'}
        </button>
        <button
          aria-label="放大模型"
          onClick={() => {
            settings.current.zoom = Math.min(1.65, settings.current.zoom + 0.15)
          }}
        >
          ＋
        </button>
        <button
          aria-label="缩小模型"
          onClick={() => {
            settings.current.zoom = Math.max(0.7, settings.current.zoom - 0.15)
          }}
        >
          −
        </button>
        <button onClick={reset}>重置视角</button>
      </div>
    </>
  )
}
