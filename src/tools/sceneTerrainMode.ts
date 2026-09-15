import * as THREE from 'three'

import {
  BUILDABLE_TERRACE_LEVELS,
  TERRACE_STEP_HEIGHT,
  TerraceField,
  shapeContainsCell,
  type TerraceShape,
} from '../themes/shared/terraceTerrain'
import { createTerracedTerrain } from '../themes/shared/terraceTerrainGeometry'
import { TERRACE_MODULE_PATHS, formatTerraceRegionModule } from './terraceRegionModuleFormat'
import type { ThemePack, WorldRuntime } from '../themes/types'

/**
 * 场景编辑器的**地形模式**——画台地区域，实时看到台面与崖面，导出 `TerraceRegion[]`。
 *
 * 立项与拍板见 `docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md`。三条设计前提：
 *
 * - **笔刷是区域不是格子**（该文档 D7）。逐格涂色要落盘 JSON，破坏编辑器"只导出不
 *   写文件"的护栏，而且 72×300 的 diff 等同二进制大块，code review 就失效了。
 * - **地形模式下把主题自己的世界藏起来。** 你要判断的是地貌，不是和既有布景抢画面；
 *   而且新场景在有 `createWorld()` 之前根本没有世界可显示。
 * - **多边形只能整体平移，不能编辑顶点。** 顶点编辑是另一套交互（增删点、拖点、
 *   闭合校验），而峡谷/冰架用椭圆加矩形已经够描述；真需要异形时手写字面量更省事。
 */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

interface EditorRegion {
  id: string
  name?: string
  group?: string
  level: number
  shape: TerraceShape
}

export interface SceneTerrainModeHandle {
  /** 左栏区块，由编辑器挂进主面板。 */
  readonly panelSection: HTMLElement
  /** 右栏区块（详情 + 导出）。 */
  readonly detailSection: HTMLElement
  setTheme(theme: ThemePack): void
  setActive(active: boolean): void
  dispose(): void
}

interface SceneTerrainModeOptions {
  scene: THREE.Scene
  camera: THREE.Camera
  domElement: HTMLElement
  /** 切模式时用来收起主题自己的世界。 */
  setWorldVisible(visible: boolean): void
}

/** 预览配色：只为读出地貌层次，不是最终美术。0 层取中性，越高越亮越暖。 */
function previewSurfaceColor(level: number): THREE.Color {
  const color = new THREE.Color()
  color.setHSL(0.09 - level * 0.006, 0.32, 0.42 + level * 0.07)
  return color
}

function shapeCenter(shape: TerraceShape): { x: number; y: number } {
  switch (shape.kind) {
    case 'ellipse':
      return { x: shape.cx, y: shape.cy }
    case 'rect':
      return { x: (shape.minX + shape.maxX) / 2, y: (shape.minY + shape.maxY) / 2 }
    case 'polygon': {
      let x = 0
      let y = 0
      for (const [px, py] of shape.points) {
        x += px
        y += py
      }
      return { x: x / shape.points.length, y: y / shape.points.length }
    }
  }
}

function translateShape(shape: TerraceShape, dx: number, dy: number): TerraceShape {
  switch (shape.kind) {
    case 'ellipse':
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy }
    case 'rect':
      return {
        ...shape,
        minX: shape.minX + dx,
        maxX: shape.maxX + dx,
        minY: shape.minY + dy,
        maxY: shape.maxY + dy,
      }
    case 'polygon':
      return { ...shape, points: shape.points.map(([x, y]) => [x + dx, y + dy] as const) }
  }
}

function describeShape(shape: TerraceShape): string {
  switch (shape.kind) {
    case 'ellipse':
      return `椭圆 ${shape.rx}×${shape.ry} @ (${shape.cx}, ${shape.cy})`
    case 'rect':
      return `矩形 (${shape.minX},${shape.minY})–(${shape.maxX},${shape.maxY})`
    case 'polygon':
      return `多边形 ${shape.points.length} 点`
  }
}

export function createSceneTerrainMode(options: SceneTerrainModeOptions): SceneTerrainModeHandle {
  const { scene, camera, domElement } = options

  let theme: ThemePack | null = null
  let regions: EditorRegion[] = []
  let baseLevel = 0
  let selectedId: string | null = null
  let active = false
  let preview: THREE.Group | null = null
  let previewWorld: WorldRuntime | null = null
  let rebuildQueued = false

  const surfaceMaterials = new Map<number, THREE.MeshStandardMaterial>()
  const cliffMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })
  const selection = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(0xffb347))
  selection.visible = false
  scene.add(selection)

  // ------------------------------------------------------------------ 预览

  function surfaceMaterialFor(level: number): THREE.MeshStandardMaterial {
    let material = surfaceMaterials.get(level)
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color: previewSurfaceColor(level),
        flatShading: true,
      })
      // 不可建的层压暗一档，好让"哪儿能盖东西"在预览里一眼看出来——v1 只有 0 层可建。
      if (!BUILDABLE_TERRACE_LEVELS.includes(level)) material.color.multiplyScalar(0.82)
      surfaceMaterials.set(level, material)
    }
    return material
  }

  function disposePreview(): void {
    if (!preview) return
    if (previewWorld) {
      previewWorld.dispose()
      previewWorld = null
      preview = null
      return
    }
    preview.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose()
    })
    scene.remove(preview)
    preview = null
  }

  function currentField(): TerraceField | null {
    if (!theme) return null
    const { width, height } = theme.world.mapGrid
    try {
      return new TerraceField(width, height, regions, { baseLevel })
    } catch {
      // 编辑中途出现非法区域（半径拖到 0 之类）时保留上一帧的预览，别把画面清空。
      return null
    }
  }

  function rebuild(): void {
    if (!active || !theme) return
    const field = currentField()
    if (!field) return
    disposePreview()
    if (theme.id === 'red-rock-canyon') {
      // Render the same authored world with draft regions, including eroded peaks
      // and recessed water, instead of a different striped proxy scene.
      previewWorld = theme.createWorld({ ...theme.world, terrain: { regions, baseLevel } })
      preview = previewWorld.root
      scene.add(preview)
      syncSelectionBox()
      return
    }
    const { cellSize, originWorldX, originWorldZ } = theme.world.mapGrid
    preview = createTerracedTerrain({
      field,
      cellSize,
      originWorldX,
      originWorldZ,
      groundSurfaceY: theme.world.environment.groundSurfaceY,
      surfaceMaterialFor,
      cliffMaterial,
      // 预览用的层理只为让崖面读出高度，最终配色在主题里定。
      strata: {
        bandHeight: TERRACE_STEP_HEIGHT / 4,
        colors: [0x9c6b4a, 0xb98058, 0x8a5c40, 0xc98f63],
      },
    })
    scene.add(preview)
    syncSelectionBox()
  }

  /** 拖动时每帧最多重建一次：`TerraceField` 是整图 O(格数 × 区域数) 的。 */
  function queueRebuild(): void {
    if (rebuildQueued) return
    rebuildQueued = true
    requestAnimationFrame(() => {
      rebuildQueued = false
      rebuild()
    })
  }

  function syncSelectionBox(): void {
    const region = regions.find((item) => item.id === selectedId)
    if (!region || !theme || !active) {
      selection.visible = false
      return
    }
    const { cellSize, originWorldX, originWorldZ } = theme.world.mapGrid
    const groundY = theme.world.environment.groundSurfaceY
    const center = shapeCenter(region.shape)
    const half =
      region.shape.kind === 'ellipse'
        ? { x: region.shape.rx, y: region.shape.ry }
        : region.shape.kind === 'rect'
          ? {
              x: (region.shape.maxX - region.shape.minX + 1) / 2,
              y: (region.shape.maxY - region.shape.minY + 1) / 2,
            }
          : { x: 2, y: 2 }
    const y = groundY + region.level * TERRACE_STEP_HEIGHT
    selection.box.set(
      new THREE.Vector3(
        originWorldX + (center.x - half.x) * cellSize,
        y - 0.5,
        originWorldZ + (center.y - half.y) * cellSize,
      ),
      new THREE.Vector3(
        originWorldX + (center.x + half.x + 1) * cellSize,
        y + 0.5,
        originWorldZ + (center.y + half.y + 1) * cellSize,
      ),
    )
    selection.visible = true
  }

  // ------------------------------------------------------------------ 面板

  const panelSection = el('div', 'scene-editor-terrain')
  panelSection.appendChild(el('p', 'scene-editor-label')).textContent = '台地区域'
  const list = panelSection.appendChild(el('div', 'scene-editor-list'))

  const addRow = panelSection.appendChild(el('div', 'scene-editor-modes'))
  const addEllipse = addRow.appendChild(el('button', 'scene-editor-mode'))
  addEllipse.type = 'button'
  addEllipse.textContent = '＋ 椭圆'
  const addRect = addRow.appendChild(el('button', 'scene-editor-mode'))
  addRect.type = 'button'
  addRect.textContent = '＋ 矩形'

  const note = panelSection.appendChild(el('p', 'scene-editor-note'))
  note.textContent =
    '后写的区域覆盖先写的——列表顺序就是图层顺序。0 层是主建设面，v1 只有它可建，其余层压暗显示。多边形可以整体拖动但不能改顶点。'

  const detailSection = el('div', 'scene-editor-terrain-detail')

  function addRegion(shape: TerraceShape): void {
    if (!theme) return
    const id = `terrace-${regions.length + 1}`
    regions = [...regions, { id, name: `新区域 ${regions.length + 1}`, level: 1, shape }]
    selectedId = id
    render()
    rebuild()
  }

  addEllipse.addEventListener('click', () => {
    if (!theme) return
    const { width, height } = theme.world.mapGrid
    addRegion({
      kind: 'ellipse',
      cx: Math.round(width / 2),
      cy: Math.round(height / 2),
      rx: Math.max(2, Math.round(width / 8)),
      ry: Math.max(2, Math.round(height / 8)),
    })
  })
  addRect.addEventListener('click', () => {
    if (!theme) return
    const { width, height } = theme.world.mapGrid
    const w = Math.max(2, Math.round(width / 8))
    const h = Math.max(2, Math.round(height / 8))
    addRegion({
      kind: 'rect',
      minX: Math.round(width / 2 - w),
      minY: Math.round(height / 2 - h),
      maxX: Math.round(width / 2 + w),
      maxY: Math.round(height / 2 + h),
    })
  })

  function renderList(): void {
    list.replaceChildren()
    for (const region of regions) {
      const row = list.appendChild(el('button', 'scene-editor-item'))
      row.type = 'button'
      if (region.id === selectedId) row.classList.add('is-selected')
      // 名字在前、层号形状在后。只显示「+3 层椭圆 3.5×2.5 @ (20, 8)」时，八个区域里
      // 根本认不出哪个是哪座孤峰——这正是「这三座柱子不能移动」那个观感的一半来源。
      row.appendChild(el('strong')).textContent = region.name ?? region.id
      row.appendChild(el('small')).textContent =
        `${region.level >= 0 ? '+' : ''}${region.level} 层 · ${describeShape(region.shape)}`
      row.addEventListener('click', () => {
        selectedId = region.id
        render()
        syncSelectionBox()
      })
    }
  }

  function slider(
    parent: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    onInput: (next: number) => void,
  ): void {
    const row = parent.appendChild(el('div', 'scene-editor-row'))
    const text = row.appendChild(el('label', 'scene-editor-label'))
    text.textContent = `${label}：${value}`
    const input = row.appendChild(el('input'))
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = '1'
    input.value = String(value)
    input.addEventListener('input', () => {
      const next = Number(input.value)
      text.textContent = `${label}：${next}`
      onInput(next)
      queueRebuild()
      renderExport()
      renderList()
      refreshHeading()
      syncSelectionBox()
    })
  }

  /**
   * 刷新详情面板标题下那行形状摘要。
   *
   * 单独拎出来是因为**滑杆回调里不能调 `renderDetail()`**——那会把面板连同正在
   * 拖的那根滑杆一起重建，拖动当场中断。只改这一行文本就没这个问题。
   */
  let headingSummary: HTMLElement | null = null
  function refreshHeading(): void {
    const region = regions.find((item) => item.id === selectedId)
    if (!headingSummary || !region) return
    headingSummary.textContent = region.group
      ? `${describeShape(region.shape)} · 与「${region.group}」同组，拖动时一起走`
      : describeShape(region.shape)
  }

  let exportBox = el('textarea')
  /** 保存端点只在 `npm run dev` 下存在（vite 插件 `apply: 'serve'`）。 */
  let canSave = false
  void fetch('/__scene-editor/terrain')
    .then((response) => (response.ok ? response.json() : null))
    .then((body: unknown) => {
      canSave = typeof body === 'object' && body !== null && 'available' in body
      if (canSave) renderDetail()
    })
    .catch(() => {
      /* 生产环境没有这个端点，保持只读导出即可 */
    })

  function renderExport(): void {
    exportBox.value = theme ? formatTerraceRegionModule(theme.id, regions) : ''
  }

  function renderDetail(): void {
    detailSection.replaceChildren()
    headingSummary = null
    const region = regions.find((item) => item.id === selectedId)

    const heading = detailSection.appendChild(el('div', 'scene-editor-detail-heading'))
    heading.appendChild(el('h2')).textContent = region ? (region.name ?? region.id) : '未选中区域'
    if (region) {
      headingSummary = heading.appendChild(el('small'))
      refreshHeading()

      slider(detailSection, '层号', region.level, -3, 4, (next) => {
        region.level = next
      })

      const width = theme?.world.mapGrid.width ?? 100
      const height = theme?.world.mapGrid.height ?? 100
      const center = shapeCenter(region.shape)

      /**
       * 位置滑杆——**和场景里拖动一样带上整组**。
       *
       * 不带的话两条路径行为不一致：拖动时一座孤峰的裙摆和峰体一起走，改滑杆却只动
       * 一块，剪影当场散掉。半径类滑杆不走这里，那是在改单块的大小。
       */
      const moveGroup = (dx: number, dy: number) => {
        const moving = region.group
          ? regions.filter((item) => item.group === region.group)
          : [region]
        for (const item of moving) item.shape = translateShape(item.shape, dx, dy)
      }
      slider(detailSection, '位置 X', Math.round(center.x), 0, width, (next) => {
        moveGroup(next - Math.round(shapeCenter(region.shape).x), 0)
      })
      slider(detailSection, '位置 Y', Math.round(center.y), 0, height, (next) => {
        moveGroup(0, next - Math.round(shapeCenter(region.shape).y))
      })

      if (region.shape.kind === 'ellipse') {
        const shape = region.shape
        slider(detailSection, '半径 X', shape.rx, 1, 80, (next) => {
          shape.rx = next
        })
        slider(detailSection, '半径 Y', shape.ry, 1, 80, (next) => {
          shape.ry = next
        })
      } else if (region.shape.kind === 'rect') {
        const shape = region.shape
        slider(detailSection, '宽（格）', shape.maxX - shape.minX + 1, 1, width, (next) => {
          shape.maxX = shape.minX + next - 1
        })
        slider(detailSection, '深（格）', shape.maxY - shape.minY + 1, 1, height, (next) => {
          shape.maxY = shape.minY + next - 1
        })
      }

      const remove = detailSection.appendChild(el('button', 'scene-editor-reset'))
      remove.type = 'button'
      remove.textContent = '删除这个区域'
      remove.addEventListener('click', () => {
        regions = regions.filter((item) => item.id !== region.id)
        selectedId = null
        render()
        rebuild()
      })
    }

    detailSection.appendChild(el('hr'))
    detailSection.appendChild(el('p', 'scene-editor-label')).textContent = '台地区域模块'
    detailSection.appendChild(el('p', 'scene-editor-note')).textContent =
      '「保存」整文件写回主题目录下的 xxxTerraceRegions.ts（只有开发服务器下才有这个端点）。改动落在 git 工作区里，照常走 diff 复核与测试闸门。'
    exportBox = detailSection.appendChild(el('textarea', 'scene-editor-export'))
    exportBox.readOnly = true
    renderExport()

    if (theme && canSave && TERRACE_MODULE_PATHS[theme.id]) {
      const save = detailSection.appendChild(el('button', 'scene-editor-copy'))
      save.type = 'button'
      save.textContent = '⌸ 保存到主题文件'
      save.addEventListener('click', () => {
        const currentTheme = theme
        if (!currentTheme) return
        save.disabled = true
        save.textContent = '保存中…'
        void fetch('/__scene-editor/terrain', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ themeId: currentTheme.id, source: exportBox.value }),
        })
          .then(async (response) => {
            const body: unknown = await response.json().catch(() => null)
            if (!response.ok) {
              const message =
                typeof body === 'object' && body !== null && 'error' in body
                  ? String((body as { error: unknown }).error)
                  : `HTTP ${response.status}`
              throw new Error(message)
            }
            save.textContent = '已保存 ✓ 页面即将刷新'
          })
          .catch((caught: unknown) => {
            save.disabled = false
            save.textContent = `保存失败：${caught instanceof Error ? caught.message : String(caught)}`
          })
      })
    }

    const copy = detailSection.appendChild(el('button', 'scene-editor-reset'))
    copy.type = 'button'
    copy.textContent = '复制整份文件'
    copy.addEventListener('click', () => {
      void navigator.clipboard.writeText(exportBox.value)
    })
  }

  function render(): void {
    renderList()
    renderDetail()
  }

  // -------------------------------------------------------------- 场景交互

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const dragPlane = new THREE.Plane()
  const dragPoint = new THREE.Vector3()
  let dragging: { region: EditorRegion; fromX: number; fromY: number } | null = null

  function pointerCell(event: PointerEvent): { x: number; y: number } | null {
    if (!theme) return null
    const rect = domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    // 一律打 0 层平面：区域坐标是格坐标，与它落在哪一层无关；打台面会让高层的
    // 区域跟着崖高一起偏移，拖起来手感是飘的。
    dragPlane.set(new THREE.Vector3(0, 1, 0), -theme.world.environment.groundSurfaceY)
    if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return null
    const { cellSize, originWorldX, originWorldZ } = theme.world.mapGrid
    return {
      x: Math.floor((dragPoint.x - originWorldX) / cellSize),
      y: Math.floor((dragPoint.z - originWorldZ) / cellSize),
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (!active || event.button !== 0) return
    const cell = pointerCell(event)
    if (!cell) return
    if (
      cell.x < 0 ||
      cell.y < 0 ||
      cell.x >= theme!.world.mapGrid.width ||
      cell.y >= theme!.world.mapGrid.height
    ) {
      return
    }
    // 后写的赢，所以命中测试从后往前找——和渲染出来的层号保持一致。
    for (let index = regions.length - 1; index >= 0; index -= 1) {
      const region = regions[index]!
      if (!shapeContainsCell(region.shape, cell.x, cell.y)) continue
      selectedId = region.id
      dragging = { region, fromX: cell.x, fromY: cell.y }
      render()
      syncSelectionBox()
      event.stopPropagation()
      return
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging) return
    const cell = pointerCell(event)
    if (!cell) return
    const dx = cell.x - dragging.fromX
    const dy = cell.y - dragging.fromY
    if (dx === 0 && dy === 0) return
    // 同组一起走：一座孤峰在数据上是裙摆 + 峰体两个区域，它们的相对位置就是那个
    // 「裙摆托着平顶」的剪影。只拖其中一个，两次拖动之间剪影就散了。
    const moving = dragging.region.group
      ? regions.filter((item) => item.group === dragging!.region.group)
      : [dragging.region]
    for (const item of moving) item.shape = translateShape(item.shape, dx, dy)
    dragging.fromX = cell.x
    dragging.fromY = cell.y
    queueRebuild()
    renderExport()
    renderList()
    syncSelectionBox()
  }

  function onPointerUp(): void {
    if (!dragging) return
    dragging = null
    renderDetail()
  }

  domElement.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)

  return {
    panelSection,
    detailSection,
    setTheme(next: ThemePack): void {
      theme = next
      regions = (next.world.terrain?.regions ?? []).map((region) => ({
        id: region.id,
        name: region.name,
        group: region.group,
        level: region.level,
        shape: region.shape,
      }))
      baseLevel = next.world.terrain?.baseLevel ?? 0
      selectedId = null
      render()
      rebuild()
    },
    setActive(next: boolean): void {
      active = next
      panelSection.hidden = !next
      detailSection.hidden = !next
      options.setWorldVisible(!next)
      if (next) rebuild()
      else {
        disposePreview()
        selection.visible = false
      }
    },
    dispose(): void {
      domElement.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      disposePreview()
      scene.remove(selection)
      selection.dispose()
      cliffMaterial.dispose()
      for (const material of surfaceMaterials.values()) material.dispose()
    },
  }
}
