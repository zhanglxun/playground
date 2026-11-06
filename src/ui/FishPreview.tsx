import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { disposePreviewRenderer } from '../rendering/webglLifecycle'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { FishCatalogEntry } from '../themes/shared/boatFishing'
import { LowPolyModelContext } from '../themes/shared/lowPolyModelContext'
import { createCatchFish } from '../themes/coralArchipelago/fishing/fishModels'
import { FishIcon } from './FishIcon'

/** One live renderer for the open specimen. The catalogue itself stays inexpensive. */
export function FishPreview({ fish, sizeCm, shiny = false }: { fish: FishCatalogEntry; sizeCm: number; shiny?: boolean }) {
  const look = shiny && fish.shinyLook ? fish.shinyLook : fish.look
  const host = useRef<HTMLDivElement>(null)
  const settings = useRef({
    yaw: look.shape === 'octopus' ? -0.2 : -Math.PI / 2,
    pitch: look.shape === 'ray' ? 0.65 : 0.1,
    zoom: 1,
    auto: false,
    paused: false,
    demo: 0,
  })
  const [auto, setAuto] = useState(false)
  const [paused, setPaused] = useState(false)
  const [compare, setCompare] = useState(false)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const reduced = useRef(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const endPointer = (id: number) => {
    pointers.current.delete(id)
    const remaining = pointers.current.entries().next().value
    drag.current = remaining ? { id: remaining[0], ...remaining[1] } : null
  }

  useEffect(() => {
    const element = host.current!
    const ctx = new LowPolyModelContext(() => 0)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      ctx.dispose()
      queueMicrotask(() => setFailed(true))
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.setAttribute('aria-label', `${fish.name}的可旋转3D模型`)
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
    camera.position.set(0, 0.1, 4)
    camera.lookAt(0, 0, 0)
    scene.add(new THREE.HemisphereLight(0xe5f8ff, 0x7d9a97, 2.5))
    const key = new THREE.DirectionalLight(0xffefd8, 3)
    key.position.set(-3, 4, 5)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x78dfe6, 2)
    rim.position.set(3, 1, -2)
    scene.add(rim)
    const specimen = createCatchFish(ctx, 'Book specimen', look)
    specimen.show(look, 1.6)
    const pivot = new THREE.Group()
    pivot.add(specimen.group)
    scene.add(pivot)
    // Only the active shape contributes to framing; hidden variants must not shrink the fish.
    specimen.group.updateMatrixWorld(true)
    const box = new THREE.Box3()
    specimen.group.children
      .filter((child) => child.visible)
      .forEach((child) => box.expandByObject(child))
    const centre = box.getCenter(new THREE.Vector3())
    specimen.group.position.sub(centre)
    let radius = Math.max(0.5, box.getSize(new THREE.Vector3()).length() / 2)
    let disposed = false
    let detailedModel: THREE.Object3D | null = null
    const sharkTime = { value: 0 }
    const disposeModel = (model: THREE.Object3D) => {
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      const textures = new Set<THREE.Texture>()
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          materials.add(material)
          for (const value of Object.values(material))
            if (value instanceof THREE.Texture) textures.add(value)
        }
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      textures.forEach((texture) => {
        const bitmap = texture.source.data
        if (typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap) bitmap.close()
        texture.dispose()
      })
    }
    if (fish.id === 'blue-shark') {
      element.dataset.model = 'loading'
      const url = `${import.meta.env.BASE_URL}assets/fish/blue-shark.glb`
      new GLTFLoader().load(
        url,
        (gltf) => {
          if (disposed) {
            disposeModel(gltf.scene)
            return
          }
          detailedModel = gltf.scene
          // This scan's long axis is X. Match the existing preview's head-to-tail Z axis.
          detailedModel.rotation.y = Math.PI / 2
          detailedModel.updateMatrixWorld(true)
          const scanBox = new THREE.Box3().setFromObject(detailedModel)
          const scanSize = scanBox.getSize(new THREE.Vector3())
          const longest = Math.max(scanSize.x, scanSize.y, scanSize.z)
          if (!Number.isFinite(longest) || longest <= 0) {
            disposeModel(detailedModel)
            detailedModel = null
            element.dataset.model = 'fallback'
            return
          }
          const wrapper = new THREE.Group()
          wrapper.add(detailedModel)
          const scanCentre = scanBox.getCenter(new THREE.Vector3())
          // All scan fragments use the same fish-space wave, including their seams.
          const configured = new Set<THREE.Material>()
          detailedModel.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            const geometry = object.geometry
            const positions = geometry.getAttribute('position')
            const swim = new Float32Array(positions.count * 4)
            const toFish = object.matrixWorld
            const fromFish = new THREE.Matrix3().setFromMatrix4(toFish).invert()
            const side = new THREE.Vector3(longest, 0, 0).applyMatrix3(fromFish)
            const point = new THREE.Vector3()
            for (let i = 0; i < positions.count; i++) {
              point.fromBufferAttribute(positions, i).applyMatrix4(toFish)
              const offset = i * 4
              swim[offset] = side.x
              swim[offset + 1] = side.y
              swim[offset + 2] = side.z
              swim[offset + 3] = THREE.MathUtils.clamp(
                0.5 - (point.z - scanCentre.z) / longest,
                0,
                1,
              )
            }
            geometry.setAttribute('aSharkSwim', new THREE.BufferAttribute(swim, 4))
            const fishMaterials: THREE.Material[] = Array.isArray(object.material)
              ? object.material
              : [object.material]
            for (const material of fishMaterials) {
              if (configured.has(material)) continue
              configured.add(material)
              material.onBeforeCompile = (shader) => {
                shader.uniforms.uSharkTime = sharkTime
                if (shiny) {
                  shader.uniforms.uShinyColor = { value: new THREE.Color(look.color) }
                  shader.fragmentShader = 'uniform vec3 uShinyColor;\n' + shader.fragmentShader
                }
                shader.vertexShader = shader.vertexShader
                  .replace(
                    '#include <common>',
                    '#include <common>\nattribute vec4 aSharkSwim;\nuniform float uSharkTime;',
                  )
                  .replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
                    float tail = smoothstep(0.32, 1.0, aSharkSwim.w);
                    transformed += aSharkSwim.xyz * sin(uSharkTime * 1.6 - aSharkSwim.w * 3.0) * tail * tail * 0.035;`,
                  )
                // A small mip bias softens scan speckle without repainting UVs or changing the source texture.
                shader.fragmentShader = shader.fragmentShader.replace(
                  '#include <map_fragment>',
                  THREE.ShaderChunk.map_fragment.replace(
                    'texture2D( map, vMapUv )',
                    'texture2D( map, vMapUv, 0.65 )',
                  ) + (shiny ? '\ndiffuseColor.rgb = uShinyColor;' : ''),
                )
              }
              material.customProgramCacheKey = () => shiny ? 'shark-shiny-preview' : 'shark-normal-preview'
              material.needsUpdate = true
            }
          })
          detailedModel.position.sub(scanCentre)
          wrapper.scale.setScalar(1.8 / longest)
          pivot.add(wrapper)
          radius = Math.max(0.5, (scanSize.length() * (1.8 / longest)) / 2)
          specimen.group.visible = false
          element.dataset.model = 'detailed'
        },
        undefined,
        () => {
          if (!disposed) element.dataset.model = 'fallback'
        },
      )
    }
    const resize = () => {
      const width = Math.max(1, element.clientWidth),
        height = Math.max(1, element.clientHeight)
      renderer.setSize(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => {
      reduced.current = motion.matches
    }
    updateMotion()
    motion.addEventListener('change', updateMotion)
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      settings.current.zoom = THREE.MathUtils.clamp(
        settings.current.zoom * Math.exp(-event.deltaY * 0.001),
        0.7,
        1.65,
      )
    }
    element.addEventListener('wheel', wheel, { passive: false })
    const lost = (event: Event) => {
      event.preventDefault()
      setFailed(true)
    }
    renderer.domElement.addEventListener('webglcontextlost', lost)
    let frame = 0,
      previous = performance.now(),
      time = 0
    const render = (now: number) => {
      const dt = Math.min(0.05, (now - previous) / 1000)
      previous = now
      const value = settings.current
      if (!value.paused && !document.hidden) {
        if (!reduced.current) time += dt
        value.demo = Math.max(0, value.demo - dt)
        if (value.auto && !reduced.current) value.yaw += dt * 0.22
      }
      const demo = value.demo > 0
      const progress = demo ? 1 - value.demo / 3 : 0
      const turn =
        demo && fish.id === 'blue-shark' && detailedModel
          ? progress * Math.PI * 2
          : demo && ['salmon', 'cod'].includes(look.shape)
            ? Math.sin(progress * Math.PI * 2) * 0.8
            : 0
      pivot.rotation.set(value.pitch, value.yaw + turn, 0)
      pivot.position.x =
        demo && ['tuna', 'bluefin', 'yellowfin'].includes(look.shape)
          ? Math.sin(progress * Math.PI * 2) * 0.3
          : 0
      const dark = demo && look.shape === 'lantern'
      element.dataset.dark = String(dark)
      scene.children
        .filter((child) => child instanceof THREE.HemisphereLight)
        .forEach((light) => {
          ;(light as THREE.HemisphereLight).intensity = dark ? 0.35 : 2.5
        })
      key.intensity = dark ? 0.45 : 3
      sharkTime.value = time
      specimen.animate(
        time * (demo ? 8 : 2),
        demo ? 1.1 : 0.35,
        look.inflates && demo ? Math.sin(Math.PI * (1 - value.demo / 3)) : 0,
      )
      const fov = THREE.MathUtils.degToRad(camera.fov / 2)
      // 程序鱼的鳍和体型在着色器中拉伸，长鳍需要比原始几何包围盒留更多余量。
      let framing = 0.68
      if (fish.id === 'blue-shark' && detailedModel) framing = 0.5
      else if (['angel', 'butterfly'].includes(look.body ?? '')) framing = 1.45
      else if (['box-jelly', 'siphonophore'].includes(look.body ?? '')) framing = 1.22
      else if (['seahorse', 'garden-eel', 'jellyfish'].includes(look.shape)) framing = 0.95
      else if (look.fins === 'filament') framing = 1.9
      else if (look.fins) framing = 1.15
      else if (['ray', 'swallower', 'fangtooth', 'lamprey'].includes(look.shape)) framing = 0.82
      camera.position.z =
        (radius * framing) /
        Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * camera.aspect))) /
        value.zoom
      renderer.render(scene, camera)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => {
      disposed = true
      if (detailedModel) disposeModel(detailedModel)
      delete element.dataset.model
      cancelAnimationFrame(frame)
      observer.disconnect()
      motion.removeEventListener('change', updateMotion)
      element.removeEventListener('wheel', wheel)
      renderer.domElement.removeEventListener('webglcontextlost', lost)
      renderer.domElement.remove()
      ctx.dispose()
      disposePreviewRenderer(renderer)
    }
  }, [fish, look, shiny, retry])

  return (
    <>
      <div
        className="fish-preview-stage"
        ref={host}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
          event.currentTarget.setPointerCapture(event.pointerId)
          settings.current.auto = false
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
        <div className="fish-preview-fallback">
          <FishIcon look={look} />
        </div>
        {failed && (
          <div className="fish-preview-error">
            3D 展示暂不可用
            <button
              onClick={() => {
                setFailed(false)
                setRetry((value) => value + 1)
              }}
            >
              重新加载
            </button>
          </div>
        )}
        <span className="fish-preview-instruction">拖动旋转 · 滚轮缩放</span>
      </div>
      <div className="fish-preview-controls" aria-label="模型操作">
        {look.shape === 'shark' && (
          <button aria-pressed={compare} onClick={() => setCompare(!compare)}>
            体型对比
          </button>
        )}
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
        <button
          onClick={() => {
            settings.current = {
              yaw: look.shape === 'octopus' ? -0.2 : -Math.PI / 2,
              pitch: look.shape === 'ray' ? 0.65 : 0.1,
              zoom: 1,
              auto: false,
              paused: false,
              demo: 0,
            }
            setAuto(false)
            setPaused(false)
          }}
        >
          重置视角
        </button>
      </div>
      {compare && look.shape === 'shark' && (
        <div className="fish-size-comparison">
          <div>
            <span>本次纪录 · 鲸鲨 {(sizeCm / 100).toFixed(2)} m</span>
            <i style={{ width: '100%' }} />
          </div>
          <div>
            <span>参考小艇 · 3 m</span>
            <i style={{ width: `${Math.min(100, (300 / sizeCm) * 100)}%` }} />
          </div>
          <small>长度示意，参考小艇为 3 米。</small>
        </div>
      )}
    </>
  )
}
