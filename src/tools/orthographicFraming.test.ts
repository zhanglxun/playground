import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { frameOrthographicView, type FramingControls } from './orthographicFraming'

const CANVAS_WIDTH = 1600
const CANVAS_HEIGHT = 900

/**
 * 一台和两个工具同构的正交相机：视高固定、左右按宽高比展开，斜四十五度俯视。
 *
 * 控制器用一个只做 `lookAt` 的替身，而不是真的 `OrbitControls`——后者的构造函数
 * 要一个 DOM 元素，而这里要测的是纯数学。`FramingControls` 的契约恰好就是
 * "`update()` 之后相机对准 `target`"，替身把这一条如实实现。
 */
function createRig(viewHeight = 100) {
  const aspect = CANVAS_WIDTH / CANVAS_HEIGHT
  const half = viewHeight / 2
  const camera = new THREE.OrthographicCamera(-half * aspect, half * aspect, half, -half, 0.1, 900)
  camera.position.set(80, 80, 100)
  const controls: FramingControls = {
    target: new THREE.Vector3(0, 0, 0),
    update() {
      camera.lookAt(controls.target)
      camera.updateMatrixWorld(true)
    },
  }
  controls.update()
  return { camera, controls }
}

/** 世界坐标 → 画布像素。取景是否居中，只有在这个坐标系里才说得清。 */
function toPixels(camera: THREE.OrthographicCamera, point: THREE.Vector3) {
  const ndc = point.clone().project(camera)
  return {
    x: ((ndc.x + 1) / 2) * CANVAS_WIDTH,
    y: ((1 - ndc.y) / 2) * CANVAS_HEIGHT,
  }
}

function boxAt(x: number, y: number, z: number, size = 4): THREE.Box3 {
  const half = size / 2
  return new THREE.Box3(
    new THREE.Vector3(x - half, y - half, z - half),
    new THREE.Vector3(x + half, y + half, z + half),
  )
}

/** 全部盒子的八个角投到画布上之后的像素包围框。 */
function projectedBounds(camera: THREE.OrthographicCamera, boxes: readonly THREE.Box3[]) {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const box of boxes) {
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const pixel = toPixels(camera, new THREE.Vector3(x, y, z))
          minX = Math.min(minX, pixel.x)
          maxX = Math.max(maxX, pixel.x)
          minY = Math.min(minY, pixel.y)
          maxY = Math.max(maxY, pixel.y)
        }
      }
    }
  }
  return { minX, maxX, minY, maxY }
}

describe('frameOrthographicView', () => {
  it('把内容的投影包围框放到画布正中', () => {
    const { camera, controls } = createRig()
    const boxes = [boxAt(-30, 0, -20), boxAt(40, 12, 25), boxAt(5, 3, 60)]

    expect(
      frameOrthographicView({ camera, controls, boxes, canvasWidth: CANVAS_WIDTH }),
    ).toBe(true)

    const bounds = projectedBounds(camera, boxes)
    expect((bounds.minX + bounds.maxX) / 2).toBeCloseTo(CANVAS_WIDTH / 2, 3)
    expect((bounds.minY + bounds.maxY) / 2).toBeCloseTo(CANVAS_HEIGHT / 2, 3)
  })

  it('内容完整落在画布内，并按 margin 留出余白', () => {
    const { camera, controls } = createRig()
    const boxes = [boxAt(-60, 0, -60, 10), boxAt(60, 20, 60, 10)]
    frameOrthographicView({ camera, controls, boxes, canvasWidth: CANVAS_WIDTH, margin: 0.9 })

    const bounds = projectedBounds(camera, boxes)
    expect(bounds.minX).toBeGreaterThan(0)
    expect(bounds.maxX).toBeLessThan(CANVAS_WIDTH)
    expect(bounds.minY).toBeGreaterThan(0)
    expect(bounds.maxY).toBeLessThan(CANVAS_HEIGHT)
    // 至少有一个方向刚好被 margin 卡住——否则说明取景过松，白留了画幅。
    const filledX = (bounds.maxX - bounds.minX) / CANVAS_WIDTH
    const filledY = (bounds.maxY - bounds.minY) / CANVAS_HEIGHT
    expect(Math.max(filledX, filledY)).toBeCloseTo(0.9, 2)
  })

  /**
   * 这一条守的是"内容被塞到浮层面板底下"。画廊的道路块曾整块躲在控制面板后面，
   * 场景编辑器的地标也一样——按整块画布取景就会这样。
   */
  it('避开两侧浮层面板，居中到它们之间的可用带', () => {
    const { camera, controls } = createRig()
    const boxes = [boxAt(-40, 0, -40), boxAt(40, 6, 40)]
    const insetLeftPx = 300
    const insetRightPx = 500

    frameOrthographicView({
      camera,
      controls,
      boxes,
      canvasWidth: CANVAS_WIDTH,
      insetLeftPx,
      insetRightPx,
      margin: 1,
    })

    const bounds = projectedBounds(camera, boxes)
    expect(bounds.minX).toBeGreaterThanOrEqual(insetLeftPx - 1)
    expect(bounds.maxX).toBeLessThanOrEqual(CANVAS_WIDTH - insetRightPx + 1)
    // 居中到带子的中点（900），不是画布的中点（800）
    expect((bounds.minX + bounds.maxX) / 2).toBeCloseTo(
      insetLeftPx + (CANVAS_WIDTH - insetLeftPx - insetRightPx) / 2,
      3,
    )
  })

  it('maxZoom 封住"比游戏内默认取景还近"的情况', () => {
    const { camera, controls } = createRig()
    // 一个很小的物件：不封顶的话会被放到糊脸
    const boxes = [boxAt(0, 1, 0, 2)]
    frameOrthographicView({ camera, controls, boxes, canvasWidth: CANVAS_WIDTH, maxZoom: 1 })
    expect(camera.zoom).toBe(1)
  })

  it('没有可用包围盒时不动相机，也不谎报取过景', () => {
    const { camera, controls } = createRig()
    const before = camera.position.clone()
    const zoomBefore = camera.zoom

    expect(frameOrthographicView({ camera, controls, boxes: [], canvasWidth: CANVAS_WIDTH })).toBe(
      false,
    )
    expect(
      frameOrthographicView({
        camera,
        controls,
        boxes: [new THREE.Box3()],
        canvasWidth: CANVAS_WIDTH,
      }),
    ).toBe(false)

    expect(camera.position.distanceTo(before)).toBe(0)
    expect(camera.zoom).toBe(zoomBefore)
  })

  it('保留当前的视角方向，只改缩放与看向的点', () => {
    const { camera, controls } = createRig()
    const directionBefore = camera.position.clone().sub(controls.target).normalize()
    frameOrthographicView({
      camera,
      controls,
      boxes: [boxAt(120, 0, -80), boxAt(-30, 10, 50)],
      canvasWidth: CANVAS_WIDTH,
    })
    const directionAfter = camera.position.clone().sub(controls.target).normalize()
    expect(directionAfter.angleTo(directionBefore)).toBeCloseTo(0, 6)
  })
})
