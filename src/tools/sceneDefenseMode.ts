import * as THREE from 'three'

import { gateCoverage, COVERAGE_RANGE, BLOCK_REACH } from '../themes/cliffFortress/defense/defenseCoverage'
import {
  DEFENSE_LAYOUT,
  type DefenseLayout,
  type LayoutGate,
  type LayoutGateId,
  type LayoutPad,
  type LayoutPadSite,
} from '../themes/cliffFortress/defense/defenseLayout'
import defenseLayoutSource from '../themes/cliffFortress/defense/defenseLayout.ts?raw'
import { PADS } from '../themes/cliffFortress/defense/defensePads'
import {
  RING_OFFSET,
  buildSeaMap,
  seaMapTerrain,
  type SeaMap,
} from '../themes/cliffFortress/defense/map/seaMap'
import { cliffHeightAt, islandAt, nearBridge } from '../themes/cliffFortress/cliffFortressLand'
import type { ThemePack } from '../themes/types'
import { defenseLayoutHeader, formatDefenseLayout } from './defenseLayoutFormat'

/**
 * 场景编辑器的**海防布局模式**（只有崖岛要塞有）——人工摆放登陆口、岸边炮位 / 拦截位和母船环线，
 * 走廊随登陆口与环线实时重算，并给出每个登陆口的火力覆盖读数。
 *
 * 数据落在 `defenseLayout.ts`（整文件覆盖，同其它两类模块）；要塞角楼、补给站、码头位仍由地形推导，
 * 这里只读显示（灰色），免得误挪。
 */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

const GATE_IDS: readonly LayoutGateId[] = ['beach', 'shoal', 'fortGate', 'lighthouse']
const GATE_NAMES: Readonly<Record<LayoutGateId, string>> = {
  beach: '海湾沙滩',
  shoal: '东岸浅滩',
  fortGate: '要塞城门',
  lighthouse: '灯塔码头',
}
const GATE_COLORS: Readonly<Record<LayoutGateId, number>> = {
  beach: 0xff5a4a,
  shoal: 0xffa63a,
  fortGate: 0xd9a6ff,
  lighthouse: 0x59c8ff,
}
const SITE_NAMES: Readonly<Record<LayoutPadSite, string>> = {
  tower: '塔位',
  high: '高地位（可建侦察链）',
  block: '拦截位（只能建工事链）',
}
const SITE_COLORS: Readonly<Record<LayoutPadSite, number>> = {
  tower: 0xffb347,
  high: 0xb77cff,
  block: 0x6bd36b,
}
const DERIVED_COLOR = 0x8a949b
const RING_COLOR = 0xffe14a
/** 选中框：与地标的选中框同一个橙色方框。 */
const SELECTION_COLOR = 0xffb347

type Selection =
  | { kind: 'gate'; id: LayoutGateId }
  | { kind: 'pad'; id: string }
  | { kind: 'ring'; index: number }
  | { kind: 'hq' }
  | { kind: 'march'; gate: LayoutGateId; index: number }

interface Draft {
  gates: Record<LayoutGateId, LayoutGate>
  pads: LayoutPad[]
  ring: [number, number][] | null
  hq: [number, number]
  march: Record<LayoutGateId, [number, number][]>
}

function cloneLayout(layout: DefenseLayout): Draft {
  return {
    gates: Object.fromEntries(
      GATE_IDS.map((id) => [id, { ...layout.gates[id] }]),
    ) as Record<LayoutGateId, LayoutGate>,
    pads: layout.pads.map((p) => ({ ...p })),
    ring: layout.ring ? layout.ring.map(([x, z]) => [x, z] as [number, number]) : null,
    hq: [layout.hq[0], layout.hq[1]],
    march: Object.fromEntries(
      GATE_IDS.map((id) => [id, layout.march[id].map(([x, z]) => [x, z] as [number, number])]),
    ) as Record<LayoutGateId, [number, number][]>,
  }
}

const round3 = (v: number) => Math.round(v * 1000) / 1000

export interface SceneDefenseModeHandle {
  readonly panelSection: HTMLElement
  readonly detailSection: HTMLElement
  /** 这个主题有没有海防布局可编辑。 */
  supports(theme: ThemePack): boolean
  setTheme(theme: ThemePack): void
  setActive(active: boolean): void
  /** 切进来 / 点「回到画面中心」时取景用的包围盒。 */
  frameBoxes(): THREE.Box3[]
  dispose(): void
}

interface Options {
  scene: THREE.Scene
  camera: THREE.Camera
  controls: { enabled: boolean }
  domElement: HTMLElement
  canSave(): boolean
  /** 射线打到的地面点（放置新炮位用）；没打中返回 null。 */
  pickGround(raycaster: THREE.Raycaster): THREE.Vector3 | null
}

export function createSceneDefenseMode(options: Options): SceneDefenseModeHandle {
  const { scene, camera, domElement, controls } = options
  let theme: ThemePack | null = null
  let active = false
  let draft: Draft = cloneLayout(DEFENSE_LAYOUT)
  let selection: Selection | null = null
  let map: SeaMap | null = null
  let derivedRing: [number, number][] = []
  let buildError: string | null = null
  let rebuildTimer = 0

  const panelSection = el('div', 'scene-editor-section')
  const detailSection = el('div', 'scene-editor-section')
  panelSection.hidden = true
  detailSection.hidden = true

  const root = new THREE.Group()
  root.name = 'Defense layout editor'
  root.visible = false
  scene.add(root)
  const markerGroup = new THREE.Group()
  const lineGroup = new THREE.Group()
  const rangeGroup = new THREE.Group()
  root.add(lineGroup, rangeGroup, markerGroup)

  const markers = new Map<string, THREE.Group>()
  const geometries: THREE.BufferGeometry[] = []
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g)
    return g
  }
  const materials: THREE.Material[] = []
  const solid = (color: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true })
    materials.push(m)
    return m
  }
  const flat = (color: number, opts: { depthTest?: boolean; opacity?: number; side?: THREE.Side } = {}) => {
    const m = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: opts.opacity ?? 1,
      depthTest: opts.depthTest ?? true,
      side: opts.side ?? THREE.FrontSide,
    })
    materials.push(m)
    return m
  }
  const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), SELECTION_COLOR)
  selectionBox.visible = false
  root.add(selectionBox)
  let placing: LayoutPadSite | null = null

  // ------------------------------------------------------------ 几何辅助

  function heightAt(x: number, z: number): number {
    // 真实地形高度：平顶 12、海湾缓坡按剖面、海面取水位。
    return Math.max(cliffHeightAt(x, z), theme?.world.environment.waterLevel ?? 0) + 0.4
  }
  /** 立柱落在地面上的高度（不抬高）。 */
  const groundAt = (x: number, z: number) => heightAt(x, z) - 0.4

  function keyOf(sel: Selection): string {
    if (sel.kind === 'gate') return `gate:${sel.id}`
    if (sel.kind === 'pad') return `pad:${sel.id}`
    if (sel.kind === 'hq') return 'hq:0'
    if (sel.kind === 'march') return `march:${sel.gate}:${sel.index}`
    return `ring:${sel.index}`
  }

  function positionOf(sel: Selection): { x: number; z: number } | null {
    if (sel.kind === 'gate') return draft.gates[sel.id]
    if (sel.kind === 'pad') return draft.pads.find((p) => p.id === sel.id) ?? null
    if (sel.kind === 'hq') return { x: draft.hq[0], z: draft.hq[1] }
    if (sel.kind === 'march') {
      const q = draft.march[sel.gate][sel.index]
      return q ? { x: q[0], z: q[1] } : null
    }
    const p = draft.ring?.[sel.index]
    return p ? { x: p[0], z: p[1] } : null
  }

  function setPosition(sel: Selection, x: number, z: number): void {
    x = round3(x)
    z = round3(z)
    if (sel.kind === 'gate') {
      draft.gates[sel.id].x = x
      draft.gates[sel.id].z = z
    } else if (sel.kind === 'pad') {
      const p = draft.pads.find((q) => q.id === sel.id)
      if (p) {
        p.x = x
        p.z = z
      }
    } else if (sel.kind === 'hq') draft.hq = [x, z]
    else if (sel.kind === 'march') {
      if (draft.march[sel.gate][sel.index]) draft.march[sel.gate][sel.index] = [x, z]
    } else if (draft.ring?.[sel.index]) draft.ring[sel.index] = [x, z]
  }

  function layoutNow(): DefenseLayout {
    return { gates: draft.gates, pads: draft.pads, ring: draft.ring, hq: draft.hq, march: draft.march }
  }

  function isDirty(): boolean {
    return exportSource() !== defenseLayoutSource
  }

  function exportSource(): string {
    return formatDefenseLayout(layoutNow(), defenseLayoutHeader(defenseLayoutSource))
  }

  // -------------------------------------------------------------- 画面

  const labelCache = new Map<string, THREE.CanvasTexture>()
  function labelSprite(text: string, color: number): THREE.Sprite {
    const key = `${text}|${color}`
    let tex = labelCache.get(key)
    if (!tex) {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 48
      const ctx = canvas.getContext('2d')!
      ctx.font = '22px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'
      ctx.strokeText(text, 128, 24)
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`
      ctx.fillText(text, 128, 24)
      tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      labelCache.set(key, tex)
    }
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
    )
    sprite.scale.set(6.4, 1.2, 1)
    sprite.renderOrder = 40
    sprite.raycast = () => undefined // 文字不参与点选
    return sprite
  }

  function clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child)
      child.traverse((o) => {
        const line = o as THREE.Line
        if (line.isLine) {
          line.geometry.dispose()
          ;(line.material as THREE.Material).dispose()
        }
        const sprite = o as THREE.Sprite
        if (sprite.isSprite) sprite.material.dispose()
      })
    }
  }

  /** 标记 = 本体（`userData.body`，选中框与点选都看它）+ 一行小字。 */
  function makeMarker(
    key: string,
    x: number,
    z: number,
    y: number,
    body: THREE.Object3D,
    label: string,
    color: number,
    labelY: number,
    register = true,
  ): THREE.Group {
    const group = new THREE.Group()
    group.add(body)
    const text = labelSprite(label, color)
    text.position.y = labelY
    group.add(text)
    group.position.set(x, y, z)
    group.userData.body = body
    if (register) {
      group.userData.key = key
      markers.set(key, group)
    }
    markerGroup.add(group)
    return group
  }

  /** 炮位：一根立体的柱子（底座 + 柱身 + 顶帽），不是真的建筑。 */
  function padBody(color: number, scale = 1): THREE.Group {
    const body = new THREE.Group()
    const mat = solid(color)
    const base = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.7, 1.9, 0.5, 20)), mat)
    base.position.y = 0.25
    const column = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.05, 1.2, 3.4, 20)), mat)
    column.position.y = 2.2
    const cap = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.5, 1.3, 0.5, 20)), mat)
    cap.position.y = 4.15
    body.add(base, column, cap)
    body.scale.setScalar(scale)
    return body
  }

  /** 登陆口：水面上的双圈 + 中心点（与游戏里的登陆圈同一语汇），中心插一面旗。 */
  function gateBody(color: number): THREE.Group {
    const body = new THREE.Group()
    const overlay = flat(color, { depthTest: false, opacity: 0.9, side: THREE.DoubleSide })
    const outer = new THREE.Mesh(geo(new THREE.RingGeometry(2.6, 3.0, 48)), overlay)
    const inner = new THREE.Mesh(geo(new THREE.RingGeometry(1.2, 1.5, 40)), overlay)
    const dot = new THREE.Mesh(geo(new THREE.CircleGeometry(0.55, 24)), overlay)
    for (const m of [outer, inner, dot]) {
      m.rotation.x = -Math.PI / 2
      m.position.y = 0.15
      m.renderOrder = 30
      body.add(m)
    }
    const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.11, 0.11, 6, 8)), solid(0xe8e2d4))
    pole.position.y = 3
    const flag = new THREE.Mesh(
      geo(new THREE.PlaneGeometry(2.6, 1.5)),
      flat(color, { side: THREE.DoubleSide }),
    )
    flag.position.set(1.4, 5.2, 0)
    // 点选用的透明圆柱：圈 + 旗杆都能点到。
    const hit = new THREE.Mesh(
      geo(new THREE.CylinderGeometry(3.2, 3.2, 7, 16)),
      flat(0xffffff, { opacity: 0, depthTest: false }),
    )
    hit.position.y = 3.5
    ;(hit.material as THREE.Material).depthWrite = false
    body.add(pole, flag, hit)
    return body
  }

  /** 结构变了（增删、环线转手摆）才重建标记；拖动只挪位置。 */
  function rebuildMarkers(): void {
    clearGroup(markerGroup)
    markers.clear()
    // 标记用到的几何与材质每次重建都是新的，旧的在这里释放。
    for (const g of geometries.splice(0)) g.dispose()
    for (const m of materials.splice(0)) m.dispose()
    for (const id of GATE_IDS) {
      const g = draft.gates[id]
      if (g.act > 3) continue
      makeMarker(`gate:${id}`, g.x, g.z, heightAt(g.x, g.z), gateBody(GATE_COLORS[id]), `${GATE_NAMES[id]}·第${g.act}幕`, GATE_COLORS[id], 8)
    }
    for (const p of draft.pads) {
      makeMarker(`pad:${p.id}`, p.x, p.z, groundAt(p.x, p.z), padBody(SITE_COLORS[p.site]), p.id, SITE_COLORS[p.site], 5.6)
    }
    // 只读的推导位：灰色小柱，不进 `markers`（不可选、不可拖）。
    for (const p of PADS) {
      if (p.zone === 'bay' || p.zone === 'coast') continue
      makeMarker(`derived:${p.id}`, p.x, p.z, groundAt(p.x, p.z) + (p.lift ?? 0), padBody(DERIVED_COLOR, 0.7), p.id, DERIVED_COLOR, 4.2, false)
    }
    // 总部：金色的台座 + 立柱 + 旗，比炮位大一圈。
    {
      const body = new THREE.Group()
      const gold = solid(0xf5c542)
      const dais = new THREE.Mesh(geo(new THREE.CylinderGeometry(3.4, 3.8, 0.9, 6)), gold)
      dais.position.y = 0.45
      const keep = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.7, 2.0, 3.6, 6)), solid(0xe6d3a0))
      keep.position.y = 2.7
      const roof = new THREE.Mesh(geo(new THREE.ConeGeometry(2.3, 1.6, 6)), solid(0xb5402f))
      roof.position.y = 5.3
      const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.1, 0.1, 3, 8)), solid(0xe8e2d4))
      pole.position.y = 7.6
      const flag = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.2, 1.3)), flat(0xd8402f, { side: THREE.DoubleSide }))
      flag.position.set(1.2, 8.5, 0)
      body.add(dais, keep, roof, pole, flag)
      makeMarker('hq:0', draft.hq[0], draft.hq[1], groundAt(draft.hq[0], draft.hq[1]), body, '总部基地', 0xf5c542, 10.8)
    }
    for (const id of GATE_IDS) {
      if (draft.gates[id].act > 3) continue
      draft.march[id].forEach(([x, z], i) => {
        const dot = new THREE.Mesh(geo(new THREE.SphereGeometry(0.95, 14, 10)), solid(GATE_COLORS[id]))
        dot.position.y = 0.95
        makeMarker(`march:${id}:${i}`, x, z, groundAt(x, z), dot, String(i + 1), GATE_COLORS[id], 2.8)
      })
    }
    draft.ring?.forEach(([x, z], i) => {
      const ball = new THREE.Mesh(geo(new THREE.SphereGeometry(1.4, 16, 12)), solid(RING_COLOR))
      ball.position.y = 1.4
      makeMarker(`ring:${i}`, x, z, heightAt(x, z), ball, String(i + 1), RING_COLOR, 3.6)
    })
    refreshSelectionLook()
  }

  /** 选中 = 与地标一样的橙色方框；射程圈跟着刷新。 */
  function refreshSelectionLook(): void {
    const marker = selection ? markers.get(keyOf(selection)) : undefined
    if (marker) {
      marker.updateMatrixWorld(true)
      selectionBox.setFromObject(marker.userData.body as THREE.Object3D)
      selectionBox.visible = true
    } else selectionBox.visible = false
    rebuildRange()
  }

  function circle(x: number, z: number, r: number, color: number): THREE.LineLoop {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r
      pts.push(new THREE.Vector3(px, heightAt(x, z), pz))
    }
    const line = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8, depthTest: false }),
    )
    line.renderOrder = 25
    return line
  }

  function rebuildRange(): void {
    clearGroup(rangeGroup)
    if (!selection) return
    const pos = positionOf(selection)
    if (!pos) return
    if (selection.kind === 'gate') {
      rangeGroup.add(circle(pos.x, pos.z, COVERAGE_RANGE, 0xffffff))
      rangeGroup.add(circle(pos.x, pos.z, BLOCK_REACH, 0x6bd36b))
    } else if (selection.kind === 'pad') {
      const padId = selection.id
      const pad = draft.pads.find((p) => p.id === padId)
      if (pad) rangeGroup.add(circle(pad.x, pad.z, pad.site === 'block' ? BLOCK_REACH : COVERAGE_RANGE, SITE_COLORS[pad.site]))
    }
  }

  function rebuildLines(): void {
    clearGroup(lineGroup)
    if (!map) return
    const poly = (pts: readonly { x: number; z: number }[], color: number, closed: boolean, lift = 0.6) => {
      const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, lift, p.z)))
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false })
      const line = closed ? new THREE.LineLoop(g, m) : new THREE.Line(g, m)
      line.renderOrder = 20
      lineGroup.add(line)
    }
    poly(map.ring.points, RING_COLOR, true)
    // 登陆兵行军路线：船泊位 → 路点 … → 总部。
    for (const g of map.gates) {
      const pts = [
        { x: g.x, z: g.z },
        ...draft.march[g.id as LayoutGateId].map(([x, z]) => ({ x, z })),
        { x: draft.hq[0], z: draft.hq[1] },
      ]
      poly(pts, GATE_COLORS[g.id as LayoutGateId], false, 12.6)
    }
    // 陆地上的登陆口：船停到泊位（水面小圈），虚线连回目标点——海盗从泊位上岸。
    for (const g of map.gates) {
      if (!g.inland) continue
      const color = GATE_COLORS[g.id as LayoutGateId]
      lineGroup.add(circle(g.x, g.z, 2.2, color))
      poly(
        [
          { x: g.x, z: g.z },
          { x: g.objective[0], z: g.objective[1] },
        ],
        color,
        false,
        0.9,
      )
    }
    for (const c of map.corridors)
      poly(
        c.points.map(([x, z]) => ({ x, z })),
        GATE_COLORS[c.gate as LayoutGateId],
        false,
        0.7,
      )
  }

  // --------------------------------------------------------------- 海图

  function rebuildMap(): void {
    try {
      map = buildSeaMap(layoutNow())
      buildError = null
    } catch (caught) {
      buildError = caught instanceof Error ? caught.message : String(caught)
    }
    rebuildLines()
    renderDetail()
  }

  function scheduleRebuild(): void {
    window.clearTimeout(rebuildTimer)
    rebuildTimer = window.setTimeout(rebuildMap, 120)
  }

  // ----------------------------------------------------------------- 面板

  function select(next: Selection | null): void {
    selection = next
    refreshSelectionLook()
    renderPanel()
    renderDetail()
  }

  function renderPanel(): void {
    panelSection.replaceChildren()
    panelSection.appendChild(el('hr'))
    panelSection.appendChild(el('p', 'scene-editor-label')).textContent = '海防布局'
    const hint = panelSection.appendChild(el('p', 'scene-editor-note'))
    hint.textContent =
      '在场景里直接拖动标记，或在列表里选中后到右侧输入坐标。红/橙/紫/蓝柱 = 登陆口；橙/紫/绿小柱 = 塔位/高地位/拦截位；黄球 = 母船环线控制点；灰柱 = 由地形推导、只读。'

    const group = (title: string) => {
      panelSection.appendChild(el('p', 'scene-editor-label')).textContent = title
      return panelSection.appendChild(el('div', 'scene-editor-list'))
    }
    const item = (list: HTMLElement, name: string, sub: string, sel: Selection, dim = false) => {
      const row = list.appendChild(el('button', 'scene-editor-item'))
      row.type = 'button'
      if (selection && keyOf(selection) === keyOf(sel)) row.classList.add('is-selected')
      if (dim) row.style.opacity = '0.5'
      row.appendChild(el('strong')).textContent = name
      row.appendChild(el('small')).textContent = sub
      row.addEventListener('click', () => {
        select(sel)
        focus(sel)
      })
    }

    const gl = group('登陆口')
    for (const id of GATE_IDS) {
      const g = draft.gates[id]
      item(gl, GATE_NAMES[id], g.act > 3 ? '已关闭' : `第 ${g.act} 幕开放`, { kind: 'gate', id }, g.act > 3)
    }
    const pl = group('炮位 / 拦截位')
    for (const p of draft.pads) item(pl, p.label, `${p.id} · ${SITE_NAMES[p.site].split('（')[0]}`, { kind: 'pad', id: p.id })
    const add = panelSection.appendChild(el('div', 'scene-editor-row'))
    add.style.flexWrap = 'wrap'
    if (placing) panelSection.appendChild(el('p', 'scene-editor-note')).textContent = '放置模式：在场景里点一下就落一个炮位（点在地面上；可连续放），Esc 结束。落下后随时可拖动调整。'
    for (const site of ['tower', 'high', 'block'] as const) {
      const b = add.appendChild(el('button', 'scene-editor-reset'))
      b.type = 'button'
      b.textContent = placing === site ? `✓ 放置中：${SITE_NAMES[site].split('（')[0]}` : `＋ ${SITE_NAMES[site].split('（')[0]}`
      if (placing === site) b.classList.add('is-active')
      b.addEventListener('click', () => setPlacing(site))
    }
    const hl = group('总部基地')
    item(hl, '总部基地', '要塞中央指挥台', { kind: 'hq' })
    for (const id of GATE_IDS) {
      if (draft.gates[id].act > 3) continue
      const ml = group(`行军路线 · ${GATE_NAMES[id]}`)
      draft.march[id].forEach((_, i) => item(ml, `路点 ${i + 1}`, '', { kind: 'march', gate: id, index: i }))
      const addPoint = ml.appendChild(el('button', 'scene-editor-reset'))
      addPoint.type = 'button'
      addPoint.textContent = '＋ 在路线末尾加一个路点'
      addPoint.addEventListener('click', () => {
        const list = draft.march[id]
        const last = list.at(-1) ?? [draft.gates[id].x, draft.gates[id].z]
        list.push([round3((last[0] + draft.hq[0]) / 2), round3((last[1] + draft.hq[1]) / 2)])
        rebuildMarkers()
        select({ kind: 'march', gate: id, index: list.length - 1 })
        scheduleRebuild()
      })
    }
    const rl = group('母船环线')
    const ringNote = rl.appendChild(el('p', 'scene-editor-note'))
    ringNote.textContent = draft.ring
      ? `手摆：${draft.ring.length} 个控制点（点击选中、拖动）`
      : '当前由地形推导（黄线）。要手摆请点下面的按钮。'
    const toggle = rl.appendChild(el('button', 'scene-editor-reset'))
    toggle.type = 'button'
    toggle.textContent = draft.ring ? '↺ 还原为地形推导' : '✎ 转为手摆控制点'
    toggle.addEventListener('click', () => {
      if (draft.ring) draft.ring = null
      else draft.ring = derivedRing.map(([x, z]) => [round3(x), round3(z)] as [number, number])
      selection = null
      rebuildMarkers()
      renderPanel()
      scheduleRebuild()
    })
    if (draft.ring) {
      draft.ring.forEach((_, i) => item(rl, `控制点 ${i + 1}`, '', { kind: 'ring', index: i }))
    }
  }

  function focus(sel: Selection): void {
    const pos = positionOf(sel)
    const orbit = (controls as unknown as { target?: THREE.Vector3; update?: () => void })
    if (!pos || !orbit.target) return
    const offset = (camera as THREE.Camera).position.clone().sub(orbit.target)
    orbit.target.set(pos.x, heightAt(pos.x, pos.z), pos.z)
    ;(camera as THREE.Camera).position.copy(orbit.target).add(offset)
    orbit.update?.()
  }

  function newPadId(site: LayoutPadSite): string {
    const prefix = site === 'block' ? 'block' : site === 'high' ? 'high' : 'tower'
    let n = 1
    while (draft.pads.some((p) => p.id === `${prefix}-${n}`)) n++
    return `${prefix}-${n}`
  }

  function createPad(site: LayoutPadSite, x: number, z: number, label?: string): string {
    const id = newPadId(site)
    draft.pads.push({
      id,
      site,
      zone: 'coast',
      label: label ?? `${site === 'block' ? '拦截位' : site === 'high' ? '高地位' : '塔位'} ${id}`,
      x: round3(x),
      z: round3(z),
    })
    rebuildMarkers()
    select({ kind: 'pad', id })
    scheduleRebuild()
    return id
  }

  /** 点「＋」进入放置模式：之后每点一下场景就落一个，Esc 或再点一次按钮结束。 */
  function setPlacing(site: LayoutPadSite | null): void {
    placing = placing === site ? null : site
    domElement.style.cursor = placing ? 'crosshair' : ''
    renderPanel()
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (active && placing && event.key === 'Escape') setPlacing(null)
  }
  window.addEventListener('keydown', onKeyDown)

  function numberField(label: string, value: number, onChange: (v: number) => void): HTMLElement {
    const field = el('div', 'scene-editor-field')
    field.appendChild(el('label', 'scene-editor-label')).textContent = label
    const box = field.appendChild(el('input'))
    box.type = 'number'
    box.step = '0.1'
    box.value = String(value)
    box.addEventListener('change', () => {
      const v = Number(box.value)
      if (Number.isFinite(v)) onChange(v)
    })
    return field
  }

  function moveTo(sel: Selection, x: number, z: number): void {
    setPosition(sel, x, z)
    const marker = markers.get(keyOf(sel))
    if (marker) {
      marker.position.set(
        round3(x),
        sel.kind === 'ring' || sel.kind === 'gate' ? heightAt(x, z) : groundAt(x, z),
        round3(z),
      )
      marker.updateMatrixWorld(true)
      selectionBox.setFromObject(marker.userData.body as THREE.Object3D)
    }
    rebuildRange()
    scheduleRebuild()
  }

  function warningsFor(): string[] {
    const out: string[] = []
    if (buildError) out.push(`海图构建失败：${buildError}`)
    if (!map) return out
    for (const g of map.gates) {
      if (!map.corridors.some((c) => c.gate === g.id)) out.push(`${g.name}：没有任何走廊能通到泊位（被礁石围住了？）`)
      if (g.inland && g.lowShore)
        out.push(`ℹ ${g.name}：目标在陆地上，海盗船走水路停到泊位 (${g.x.toFixed(0)}, ${g.z.toFixed(0)}) 的海滩上岸（图上虚线连回目标）`)
      else if (g.inland)
        out.push(`${g.name}：目标在陆地上，附近没有低岸（海滩缓坡）泊位，船只能就近停靠，海盗仍上不来`)
      else if (!g.lowShore)
        out.push(`${g.name}：停船点旁边是崖脚（崖高约 12），海盗上不来；挪到海滩缓坡，或摆到岛上让船自动去海滩`)
    }
    for (const p of draft.pads) {
      if (p.site !== 'block' && map.clearance(p.x, p.z) > 0.5)
        out.push(`${p.id}（${p.label}）：落在水里（离岸 ${map.clearance(p.x, p.z).toFixed(1)}），塔位要摆在陆地上`)
    }
    // 行军路线必须走在陆地或桥上（第一段是从船泊位涉水上岸，不检查）。
    for (const g of map.gates) {
      const pts: [number, number][] = [
        [g.x, g.z],
        ...draft.march[g.id as LayoutGateId],
        [draft.hq[0], draft.hq[1]],
      ]
      for (let i = 1; i < pts.length - 1; i++) {
        const a = pts[i]!,
          b = pts[i + 1]!
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])))
        let bad = 0
        for (let k = 0; k <= n; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / n,
            z = a[1] + ((b[1] - a[1]) * k) / n
          if (!islandAt(x, z) && !nearBridge(x, z, 1.6)) bad++
        }
        if (bad > 1)
          out.push(`${g.name}：行军路线第 ${i} 到 ${i + 1} 个路点之间有 ${bad} 米落在水里、不在桥上，士兵会掉进海里`)
      }
    }
    // 环线离障碍的最小距离（母船半船长 18）。
    let worst = Infinity
    for (const p of map.ring.points) worst = Math.min(worst, map.clearance(p.x, p.z))
    if (worst < RING_OFFSET - 8)
      out.push(`母船环线最近处离陆地/礁石只有 ${worst.toFixed(1)}（推荐 ≥ ${RING_OFFSET}，母船半长约 18）`)
    return out
  }

  function renderDetail(): void {
    detailSection.replaceChildren()
    const heading = detailSection.appendChild(el('div', 'scene-editor-detail-heading'))
    const selName =
      selection?.kind === 'gate'
        ? GATE_NAMES[selection.id]
        : selection?.kind === 'pad'
          ? (draft.pads.find((p) => p.id === (selection as { id: string }).id)?.label ?? '')
          : selection?.kind === 'ring'
            ? `环线控制点 ${selection.index + 1}`
            : selection?.kind === 'hq'
              ? '总部基地'
              : selection?.kind === 'march'
                ? `${GATE_NAMES[selection.gate]} · 行军路点 ${selection.index + 1}`
                : '未选中'
    heading.appendChild(el('h2')).textContent = selName

    if (selection) {
      const pos = positionOf(selection)
      if (pos) {
        const sel = selection
        detailSection.appendChild(numberField('X（东西）', pos.x, (v) => { moveTo(sel, v, positionOf(sel)!.z); renderDetail() }))
        detailSection.appendChild(numberField('Z（南北）', pos.z, (v) => { moveTo(sel, positionOf(sel)!.x, v); renderDetail() }))
      }
      if (selection.kind === 'gate') {
        const g = draft.gates[selection.id]
        const moored = map?.gates.find((m) => m.id === (selection as { id: string }).id)
        if (moored)
          detailSection.appendChild(el('p', 'scene-editor-note')).textContent = moored.inland
            ? `船泊位：(${moored.x.toFixed(1)}, ${moored.z.toFixed(1)})，目标在陆地，海盗从泊位上岸`
            : `船停在这里（水面），离岸 ${map!.clearance(moored.x, moored.z).toFixed(1)}`
        const f = detailSection.appendChild(el('div', 'scene-editor-field'))
        f.appendChild(el('label', 'scene-editor-label')).textContent = '开放时机'
        const sel = f.appendChild(el('select'))
        for (const act of [1, 2, 3, 4] as const) {
          const o = sel.appendChild(el('option'))
          o.value = String(act)
          o.textContent = act === 4 ? '关闭（不参与战役）' : `第 ${act} 幕起开放`
        }
        sel.value = String(g.act)
        const id = selection.id
        sel.addEventListener('change', () => {
          draft.gates[id].act = Number(sel.value) as LayoutGate['act']
          rebuildMarkers()
          renderPanel()
          renderDetail()
          scheduleRebuild()
        })
      }
      if (selection.kind === 'pad') {
        const padId = selection.id
        const pad = draft.pads.find((p) => p.id === padId)
        if (pad) {
          const f = detailSection.appendChild(el('div', 'scene-editor-field'))
          f.appendChild(el('label', 'scene-editor-label')).textContent = '类型'
          const siteSel = f.appendChild(el('select'))
          for (const site of ['tower', 'high', 'block'] as const) {
            const o = siteSel.appendChild(el('option'))
            o.value = site
            o.textContent = SITE_NAMES[site]
          }
          siteSel.value = pad.site
          siteSel.addEventListener('change', () => {
            pad.site = siteSel.value as LayoutPadSite
            rebuildMarkers()
            renderPanel()
            renderDetail()
            scheduleRebuild()
          })
          const nameField = detailSection.appendChild(el('div', 'scene-editor-field'))
          nameField.appendChild(el('label', 'scene-editor-label')).textContent = `名称（id：${pad.id}，不可改）`
          const nameBox = nameField.appendChild(el('input'))
          nameBox.type = 'text'
          nameBox.value = pad.label
          nameBox.addEventListener('change', () => {
            pad.label = nameBox.value.replace(/['\\\n]/g, '').trim() || pad.id
            renderPanel()
            renderExport()
          })
          const dup = detailSection.appendChild(el('button', 'scene-editor-reset'))
          dup.type = 'button'
          dup.textContent = '⧉ 复制这个位'
          dup.addEventListener('click', () => createPad(pad.site, pad.x + 3, pad.z + 3, pad.label))
          const del = detailSection.appendChild(el('button', 'scene-editor-reset'))
          del.type = 'button'
          del.textContent = '🗑 删除这个位'
          del.addEventListener('click', () => {
            draft.pads = draft.pads.filter((p) => p.id !== pad.id)
            selection = null
            rebuildMarkers()
            renderPanel()
            renderDetail()
            scheduleRebuild()
          })
          detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
            '删除或改类型会让已经建在这个位上的旧存档塔失效（存档按位 id 记录）。'
        }
      }
      if (selection.kind === 'hq')
        detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
          '海盗唯一的军事目标：登陆兵走完行军路线后攻击这里，耐久归零即失败。默认在要塞中央的指挥台。'
      if (selection.kind === 'march') {
        const { gate: mg, index: mi } = selection
        const row = detailSection.appendChild(el('div', 'scene-editor-row'))
        const ins = row.appendChild(el('button', 'scene-editor-reset'))
        ins.type = 'button'
        ins.textContent = '＋ 在它后面插入一点'
        ins.addEventListener('click', () => {
          const list = draft.march[mg]
          const a = list[mi]!
          const b = list[mi + 1] ?? draft.hq
          list.splice(mi + 1, 0, [round3((a[0] + b[0]) / 2), round3((a[1] + b[1]) / 2)])
          rebuildMarkers()
          select({ kind: 'march', gate: mg, index: mi + 1 })
          scheduleRebuild()
        })
        const del = row.appendChild(el('button', 'scene-editor-reset'))
        del.type = 'button'
        del.textContent = '🗑 删除此点'
        del.addEventListener('click', () => {
          draft.march[mg].splice(mi, 1)
          selection = null
          rebuildMarkers()
          renderPanel()
          renderDetail()
          scheduleRebuild()
        })
        detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
          '路线要走在能走的地方：陆地（岛的轮廓内）或桥上。从船泊位到第一个路点那一段是涉水上岸，不检查。'
      }
      if (selection.kind === 'ring' && draft.ring) {
        const i = selection.index
        const row = detailSection.appendChild(el('div', 'scene-editor-row'))
        const ins = row.appendChild(el('button', 'scene-editor-reset'))
        ins.type = 'button'
        ins.textContent = '＋ 在它后面插入一点'
        ins.addEventListener('click', () => {
          const a = draft.ring![i]!,
            b = draft.ring![(i + 1) % draft.ring!.length]!
          draft.ring!.splice(i + 1, 0, [round3((a[0] + b[0]) / 2), round3((a[1] + b[1]) / 2)])
          selection = { kind: 'ring', index: i + 1 }
          rebuildMarkers()
          renderPanel()
          renderDetail()
          scheduleRebuild()
        })
        const del = row.appendChild(el('button', 'scene-editor-reset'))
        del.type = 'button'
        del.textContent = '🗑 删除此点'
        del.disabled = draft.ring.length <= 6
        del.addEventListener('click', () => {
          draft.ring!.splice(i, 1)
          selection = null
          rebuildMarkers()
          renderPanel()
          renderDetail()
          scheduleRebuild()
        })
      }
    } else {
      detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
        '点一个标记或左侧列表项开始编辑。'
    }

    // ---- 覆盖度读数
    detailSection.appendChild(el('hr'))
    detailSection.appendChild(el('p', 'scene-editor-label')).textContent =
      `火力覆盖（炮位按 ${COVERAGE_RANGE} 射程、拦截位按 ${BLOCK_REACH} 内计，不看崖高与视线）`
    if (map) {
      const all = [
        ...draft.pads.map((p) => ({ id: p.id, site: p.site, x: p.x, z: p.z })),
        ...PADS.filter((p) => p.zone !== 'bay' && p.zone !== 'coast' && (p.site === 'tower' || p.site === 'high')),
      ]
      for (const gate of map.gates) {
        const cov = gateCoverage(map, gate, all)
        const weakTail = cov.corridors.some((c) => c.tailCovered < 1)
        const bad = cov.guns < 6 || cov.blocks < 1 || weakTail
        const p = detailSection.appendChild(el('p', 'scene-editor-note'))
        p.style.color = bad ? '#ffb347' : ''
        p.textContent =
          `${bad ? '⚠ ' : '✓ '}${gate.name}（第${gate.act}幕）· 炮位 ${cov.guns} · 拦截位 ${cov.blocks} · 走廊末段 ` +
          cov.corridors.map((c) => `${Math.round(c.tailCovered * 100)}%×${c.tailAverage.toFixed(1)}`).join(' / ')
      }
      detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
        '参考线：每个开放登陆口建议 ≥ 6 个炮位、≥ 1 个拦截位，三条走廊末段 40 米 100% 被覆盖（`defenseCoverage.test.ts` 同一标准）。末尾「覆盖率×平均炮数」。'
    }
    const warnings = warningsFor()
    if (warnings.length) {
      detailSection.appendChild(el('p', 'scene-editor-label')).textContent = '提示'
      for (const w of warnings) {
        const p = detailSection.appendChild(el('p', 'scene-editor-note'))
        p.style.color = '#ff8a7a'
        p.textContent = `· ${w}`
      }
    }

    // ---- 导出
    detailSection.appendChild(el('hr'))
    exportHeading = detailSection.appendChild(el('p', 'scene-editor-label'))
    exportBox = detailSection.appendChild(el('textarea', 'scene-editor-export'))
    exportBox.readOnly = true
    exportBox.rows = 8
    if (options.canSave()) {
      const save = detailSection.appendChild(el('button', 'scene-editor-copy'))
      save.type = 'button'
      save.textContent = '💾 保存到 defenseLayout.ts'
      save.addEventListener('click', () => {
        save.disabled = true
        save.textContent = '保存中…'
        void fetch('/__scene-editor/defense', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ themeId: theme!.id, source: exportBox.value }),
        })
          .then(async (response) => {
            const body: unknown = await response.json().catch(() => null)
            if (!response.ok)
              throw new Error(
                typeof body === 'object' && body !== null && 'error' in body
                  ? String((body as { error: unknown }).error)
                  : `HTTP ${response.status}`,
              )
            save.textContent = '已保存 ✓ 页面即将刷新'
          })
          .catch((caught: unknown) => {
            save.disabled = false
            save.textContent = '保存失败：' + (caught instanceof Error ? caught.message : '未知错误')
          })
      })
    }
    const copy = detailSection.appendChild(el('button', 'scene-editor-copy'))
    copy.type = 'button'
    copy.textContent = '复制整份文件（备用）'
    copy.addEventListener('click', () => {
      exportBox.select()
      void navigator.clipboard?.writeText(exportBox.value).catch(() => undefined)
      copy.textContent = '已复制 ✓'
      window.setTimeout(() => (copy.textContent = '复制整份文件（备用）'), 1200)
    })
    renderExport()
  }

  let exportBox = el('textarea')
  let exportHeading = el('p')
  function renderExport(): void {
    exportBox.value = exportSource()
    exportHeading.textContent = isDirty() ? '导出（有未保存的改动）' : '导出（与文件一致）'
  }

  // ----------------------------------------------------------------- 交互

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const dragPlane = new THREE.Plane()
  const dragPoint = new THREE.Vector3()
  const dragOffset = new THREE.Vector3()
  let dragging: Selection | null = null
  let dragY = 0

  function setPointer(event: PointerEvent): void {
    const rect = domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }

  function selectionOfKey(key: string): Selection {
    const [kind, id, index] = key.split(':') as [string, string, string]
    if (kind === 'gate') return { kind: 'gate', id: id as LayoutGateId }
    if (kind === 'pad') return { kind: 'pad', id }
    if (kind === 'hq') return { kind: 'hq' }
    if (kind === 'march') return { kind: 'march', gate: id as LayoutGateId, index: Number(index) }
    return { kind: 'ring', index: Number(id) }
  }

  function onPointerDown(event: PointerEvent): void {
    if (!active || event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return
    setPointer(event)
    raycaster.setFromCamera(pointer, camera)
    if (placing) {
      const point = options.pickGround(raycaster)
      if (point) {
        createPad(placing, point.x, point.z)
        renderPanel()
      }
      event.preventDefault()
      return
    }
    const hits = raycaster.intersectObjects([...markers.values()], true)
    let marker: THREE.Object3D | null = hits[0]?.object ?? null
    while (marker && marker.userData.key === undefined) marker = marker.parent
    if (!marker) return
    const sel = selectionOfKey(marker.userData.key as string)
    select(sel)
    const hit = marker
    dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.position)
    raycaster.setFromCamera(pointer, camera)
    if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return
    dragOffset.set(hit.position.x - dragPoint.x, 0, hit.position.z - dragPoint.z)
    dragY = hit.position.y
    dragging = sel
    controls.enabled = false
    domElement.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function onPointerMove(event: PointerEvent): void {
    if (!active || !dragging) return
    setPointer(event)
    raycaster.setFromCamera(pointer, camera)
    // 拖到悬崖上 / 水里时，标记高度会变；让拖动平面跟着地形高度迭代几次，鼠标才始终压在标记上。
    let y = dragY
    for (let i = 0; i < 3; i++) {
      dragPlane.constant = -y
      if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return
      y = heightAt(dragPoint.x + dragOffset.x, dragPoint.z + dragOffset.z)
    }
    dragY = y
    moveTo(dragging, dragPoint.x + dragOffset.x, dragPoint.z + dragOffset.z)
    renderExport()
  }

  function onPointerUp(event: PointerEvent): void {
    if (!dragging) return
    dragging = null
    controls.enabled = true
    if (domElement.hasPointerCapture(event.pointerId)) domElement.releasePointerCapture(event.pointerId)
    // 抬起时按新高度归位（拖到悬崖上 / 水里，标记要贴着地形走），并重算海图。
    rebuildMarkers()
    renderPanel()
    renderDetail()
  }

  domElement.addEventListener('pointerdown', onPointerDown)
  domElement.addEventListener('pointermove', onPointerMove)
  domElement.addEventListener('pointerup', onPointerUp)
  domElement.addEventListener('pointercancel', onPointerUp)

  // ----------------------------------------------------------------- 对外

  function supports(next: ThemePack): boolean {
    return next.id === 'cliff-fortress'
  }

  function frameBoxes(): THREE.Box3[] {
    const box = new THREE.Box3()
    const pts: [number, number][] = [
      ...draft.pads.map((p) => [p.x, p.z] as [number, number]),
      ...GATE_IDS.map((id) => [draft.gates[id].x, draft.gates[id].z] as [number, number]),
      [draft.hq[0], draft.hq[1]],
    ]
    for (const [x, z] of pts) box.expandByPoint(new THREE.Vector3(x, 0, z))
    box.expandByVector(new THREE.Vector3(30, 8, 30))
    return [box]
  }

  return {
    panelSection,
    detailSection,
    supports,
    setTheme(next) {
      theme = next
      if (!supports(next)) return
      draft = cloneLayout(DEFENSE_LAYOUT)
      selection = null
      const terrain = seaMapTerrain()
      // 环线推导路点每 5° 一个（72 个），手摆起点取每 3 个一个（24 个），够拖也够平滑。
      derivedRing = terrain.ringWaypoints.filter((_, i) => i % 3 === 0)
      rebuildMarkers()
      renderPanel()
      rebuildMap()
    },
    setActive(next) {
      active = next && !!theme && supports(theme)
      root.visible = active
      panelSection.hidden = !active
      detailSection.hidden = !active
    },
    frameBoxes,
    dispose() {
      window.clearTimeout(rebuildTimer)
      domElement.removeEventListener('pointerdown', onPointerDown)
      domElement.removeEventListener('pointermove', onPointerMove)
      domElement.removeEventListener('pointerup', onPointerUp)
      domElement.removeEventListener('pointercancel', onPointerUp)
      clearGroup(markerGroup)
      clearGroup(lineGroup)
      clearGroup(rangeGroup)
      window.removeEventListener('keydown', onKeyDown)
      for (const t of labelCache.values()) t.dispose()
      for (const m of materials) m.dispose()
      for (const g of geometries) g.dispose()
      selectionBox.dispose()
      scene.remove(root)
      panelSection.remove()
      detailSection.remove()
    },
  }
}
