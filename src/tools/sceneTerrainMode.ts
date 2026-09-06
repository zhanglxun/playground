import * as THREE from 'three'

import {
  BUILDABLE_TERRACE_LEVELS,
  TERRACE_STEP_HEIGHT,
  TerraceField,
  shapeContainsCell,
  type TerraceShape,
} from '../themes/shared/terraceTerrain'
import { createTerracedTerrain } from '../themes/shared/terraceTerrainGeometry'
import type { ThemePack } from '../themes/types'

/**
 * 场景编辑器的**地形模式**——画台地区域，实时看到台面与崖面，导出 `TerraceRegion[]`。
 *
 * 立项与拍板见 `docs/planning/台地地形系统与红岩峡谷场景-实施计划.md`。三条设计前提：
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

function shapeSource(shape: TerraceShape): string {
  switch (shape.kind) {
    case 'ellipse':
      return `{ kind: 'ellipse', cx: ${shape.cx}, cy: ${shape.cy}, rx: ${shape.rx}, ry: ${shape.ry}${
        shape.rotation ? `, rotation: ${shape.rotation}` : ''
      } }`
    case 'rect':
      return `{ kind: 'rect', minX: ${shape.minX}, minY: ${shape.minY}, maxX: ${shape.maxX}, maxY: ${shape.maxY} }`
    case 'polygon':
      return `{ kind: 'polygon', points: [${shape.points
        .map(([x, y]) => `[${x}, ${y}]`)
        .join(', ')}] }`
  }
}

/** 导出成可直接粘进 `xxxTheme.ts` 的 `terrain` 字面量。 */
export function terrainModuleSource(regions: readonly EditorRegion[], baseLevel: number): string {
  const body = regions
    .map(
      (region) =>
        `        { id: '${region.id}', level: ${region.level}, shape: ${shapeSource(region.shape)} },`,
    )
    .join('\n')
  return [
    '    // 由场景编辑器「地形模式」导出。层号 0 = 主建设面 = groundSurfaceY。',
    '    terrain: {',
    baseLevel === 0 ? null : `      baseLevel: ${baseLevel},`,
    '      regions: [',
    body,
    '      ],',
    '    },',
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
}

export function createSceneTerrainMode(options: SceneTerrainModeOptions): SceneTerrainModeHandle {
  const { scene, camera, domElement } = options

  let theme: ThemePack | null = null
  let regions: EditorRegion[] = []
  let baseLevel = 0
  let selectedId: string | null = null
  let active = false
  let preview: THREE.Group | null = null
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
    regions = [...regions, { id, level: 1, shape }]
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
      row.appendChild(el('strong')).textContent =
        `${region.level >= 0 ? '+' : ''}${region.level} 层`
      row.appendChild(el('small')).textContent = describeShape(region.shape)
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
      syncSelectionBox()
    })
  }

  let exportBox = el('textarea')

  function renderExport(): void {
    exportBox.value = terrainModuleSource(regions, baseLevel)
  }

  function renderDetail(): void {
    detailSection.replaceChildren()
    const region = regions.find((item) => item.id === selectedId)

    const heading = detailSection.appendChild(el('div', 'scene-editor-detail-heading'))
    heading.appendChild(el('h2')).textContent = region ? region.id : '未选中区域'
    if (region) {
      heading.appendChild(el('small')).textContent = describeShape(region.shape)

      slider(detailSection, '层号', region.level, -3, 4, (next) => {
        region.level = next
      })
      if (region.shape.kind === 'ellipse') {
        const shape = region.shape
        slider(detailSection, '中心 X', shape.cx, 0, theme?.world.mapGrid.width ?? 100, (next) => {
          shape.cx = next
        })
        slider(detailSection, '中心 Y', shape.cy, 0, theme?.world.mapGrid.height ?? 100, (next) => {
          shape.cy = next
        })
        slider(detailSection, '半径 X', shape.rx, 1, 80, (next) => {
          shape.rx = next
        })
        slider(detailSection, '半径 Y', shape.ry, 1, 80, (next) => {
          shape.ry = next
        })
      } else if (region.shape.kind === 'rect') {
        const shape = region.shape
        const width = theme?.world.mapGrid.width ?? 100
        const height = theme?.world.mapGrid.height ?? 100
        slider(detailSection, '左 X', shape.minX, 0, width, (next) => {
          shape.minX = Math.min(next, shape.maxX)
        })
        slider(detailSection, '右 X', shape.maxX, 0, width, (next) => {
          shape.maxX = Math.max(next, shape.minX)
        })
        slider(detailSection, '上 Y', shape.minY, 0, height, (next) => {
          shape.minY = Math.min(next, shape.maxY)
        })
        slider(detailSection, '下 Y', shape.maxY, 0, height, (next) => {
          shape.maxY = Math.max(next, shape.minY)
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
    detailSection.appendChild(el('p', 'scene-editor-label')).textContent =
      '导出（粘进主题的 world 里）'
    exportBox = detailSection.appendChild(el('textarea', 'scene-editor-export'))
    exportBox.readOnly = true
    renderExport()
    const copy = detailSection.appendChild(el('button', 'scene-editor-copy'))
    copy.type = 'button'
    copy.textContent = '复制片段'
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
    dragging.region.shape = translateShape(dragging.region.shape, dx, dy)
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
