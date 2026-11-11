import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildVisitorFigure } from '../rendering/visitors/visitorFigure'
import { CLIFF_COMBAT_CATALOG, type CombatItem } from '../tools/cliffCombatCatalog'
import '../styles/cliffCombatGallery.css'

function Viewer({ item }: { item: CombatItem }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const [stats, setStats] = useState('')
  const [parts, setParts] = useState<string[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [showScale, setShowScale] = useState(true)
  const rootRef = useRef<THREE.Group | null>(null)
  const figureRef = useRef<THREE.Group | null>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    setError('')
    setStats('')
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch (e) {
      // WebGL initialization is an external operation; surface its failure in the UI.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(`无法启动 3D 预览：${String(e)}`)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0xdce6e4)
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x71837d, 2))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(8, 15, 10)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    let root: THREE.Group | undefined
    try {
      root = item.build()
      scene.add(root)
      rootRef.current = root
      setParts(root.children.map((child) => child.name))
      setHidden([])
      const box = new THREE.Box3().setFromObject(root)
      const size = box.getSize(new THREE.Vector3())
      const center = box.getCenter(new THREE.Vector3())
      const figure = buildVisitorFigure({ variant: 0, plain: true })
      figure.root.position.set(box.max.x + Math.max(size.x * 0.08, 0.4), box.min.y, center.z)
      figureRef.current = figure.root
      scene.add(figure.root)
      const frameBox = box.clone().union(new THREE.Box3().setFromObject(figure.root))
      const frameCenter = frameBox.getCenter(new THREE.Vector3())
      const span = Math.max(frameBox.getSize(new THREE.Vector3()).length(), 1)
      const aspect = Math.max(host.clientWidth / Math.max(host.clientHeight, 1), 0.1)
      const halfFov = Math.min(
        THREE.MathUtils.degToRad(camera.fov / 2),
        Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect),
      )
      const distance = (span / (2 * Math.sin(halfFov))) * 1.15
      controls.target.copy(frameCenter)
      camera.position
        .copy(frameCenter)
        .add(new THREE.Vector3(1.25, 0.85, 1.4).normalize().multiplyScalar(distance))
      camera.near = span / 1000
      camera.far = span * 100
      camera.updateProjectionMatrix()
      controls.update()
      let triangles = 0
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const g = o.geometry
          triangles += (g.index?.count ?? g.getAttribute('position').count) / 3
        }
      })
      setStats(
        `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} 世界单位 · 高度约 ${(size.y / 1.34).toFixed(1)} 个游客 · ${Math.round(triangles).toLocaleString()} 三角面`,
      )
    } catch (e) {
      setError(`模型构建失败：${String(e)}`)
    }
    const resize = () => {
      const w = host.clientWidth,
        h = host.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    let frame = 0
    const tick = () => {
      controls.update()
      renderer.render(scene, camera)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      root?.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
          ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
        }
      })
      if (figureRef.current) {
        figureRef.current.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose()
            ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
          }
        })
        figureRef.current = null
      }
      rootRef.current = null
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [item])
  useEffect(() => {
    rootRef.current?.children.forEach((child) => {
      child.visible = !hidden.includes(child.name)
    })
  }, [hidden])
  useEffect(() => {
    if (figureRef.current) figureRef.current.visible = showScale
  }, [showScale, item])
  return (
    <div className="combat-viewer" ref={ref}>
      <div className="combat-viewer-controls">
        <label>
          <input
            type="checkbox"
            checked={showScale}
            onChange={(e) => setShowScale(e.target.checked)}
          />{' '}
          游客标尺（1.34 世界单位）
        </label>
        {parts.length > 1 &&
          parts.map((name) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={!hidden.includes(name)}
                onChange={(e) =>
                  setHidden((prev) =>
                    e.target.checked ? prev.filter((p) => p !== name) : [...prev, name],
                  )
                }
              />{' '}
              {name}
            </label>
          ))}
      </div>
      <div className="combat-viewer-caption">
        {error || stats}
        <br />
        拖动旋转 · 滚轮缩放 · 右键平移
      </div>
    </div>
  )
}
export function CliffCombatGallery() {
  const [side, setSide] = useState<CombatItem['side'] | '全部飞机'>('守护方')
  const [category, setCategory] = useState('全部')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(CLIFF_COMBAT_CATALOG[0]!.id)
  const categories = useMemo(
    () => [
      '全部',
      ...new Set(
        CLIFF_COMBAT_CATALOG.filter((x) =>
          side === '全部飞机'
            ? x.category.includes('飞行器') || x.category === '空中单位'
            : x.side === side,
        ).map((x) => x.category),
      ),
    ],
    [side],
  )
  const items = CLIFF_COMBAT_CATALOG.filter(
    (x) =>
      (side === '全部飞机'
        ? x.category.includes('飞行器') || x.category === '空中单位'
        : x.side === side) &&
      (category === '全部' || x.category === category) &&
      `${x.name} ${x.id}`.toLowerCase().includes(search.toLowerCase()),
  )
  const item = items.find((x) => x.id === selected) ?? items[0]
  return (
    <div className="combat-gallery">
      <aside className="combat-sidebar">
        <h1>崖岛海防 · 战斗模型</h1>
        <p>按阵营和类别检查已建模型</p>
        <div className="combat-tabs">
          {(['守护方', '海盗方', '全部飞机'] as const).map((s) => (
            <button
              key={s}
              className={side === s ? 'active' : ''}
              onClick={() => {
                setSide(s)
                setCategory('全部')
                setSearch('')
              }}
            >
              {s}{' '}
              <small>
                {
                  CLIFF_COMBAT_CATALOG.filter((x) =>
                    s === '全部飞机'
                      ? x.category.includes('飞行器') || x.category === '空中单位'
                      : x.side === s,
                  ).length
                }
              </small>
            </button>
          ))}
        </div>
        <input
          aria-label="搜索模型"
          placeholder="搜索名称或 ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="模型分类"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <div className="combat-list">
          {items.map((x) => (
            <button
              key={x.id}
              className={item?.id === x.id ? 'active' : ''}
              onClick={() => setSelected(x.id)}
            >
              <span>{x.name}</span>
              <small>
                {x.category} · {x.id}
              </small>
            </button>
          ))}
          {!items.length && <p>没有匹配的模型</p>}
        </div>
      </aside>
      <main className="combat-main">
        {item ? (
          <>
            <header>
              <div>
                <span>
                  {item.side} / {item.category}
                </span>
                <h2>{item.name}</h2>
              </div>
              <b>{item.status}</b>
            </header>
            <Viewer item={item} />
            <div className="combat-info">
              <p>{item.description}</p>
              {item.sourceUrl && (
                <p>
                  <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                    查看 Polyfork 原资产与 CC BY 署名
                  </a>
                </p>
              )}
              <p>模型 ID：{item.id} · 展示为独立模型，画廊面数不等于战斗场景总成本。</p>
              <p>视觉验收待人工确认；接线状态依据当前代码，不能代替玩法完整性验证。</p>
            </div>
          </>
        ) : (
          <p>请选择模型。</p>
        )}
      </main>
    </div>
  )
}
