import type { Locator, Page } from '@playwright/test'

/**
 * 把「我要点第 (gx, gy) 格」翻译成屏幕坐标。
 *
 * ## 为什么不能写死每格多少像素
 *
 * 三条签名区 spec 原先都用一对常量外推：`screenX + dx * 14.4`、`screenY + dy * 9.2`。
 * 这两个数是某一次镜头参数下量出来的，**任何相机改动都会让它们失效**——2026-09-06
 * 查到的直接原因就是 `a03d892`（按缩放夹紧俯仰角）动了俯仰，于是点击全部落空，
 * spec 停在「装饰放置成功！」等不到。
 *
 * 这里改成**运行时实测**：探两个点算出屏幕→网格的 2×2 基，再求逆把网格增量换成屏幕
 * 增量，最后用真实读数迭代修正。镜头怎么变都不用改这个文件。
 *
 * 探针本身是现成的：移动鼠标后建造抽屉里的 `span.placement-status` 会写出「位置可用 · 网格 X, Y」。
 */

export interface PreviewPoint {
  screenX: number
  screenY: number
  gridX: number
  gridY: number
}

/** 把鼠标移到某个屏幕点，读出它落在哪一格；不可建造时返回 `null`。 */
export async function readPreview(page: Page, x: number, y: number): Promise<PreviewPoint | null> {
  await page.mouse.move(x, y)
  const text = await page.locator('span.placement-status').textContent()
  const match = text?.match(/位置可用 · 网格 (\d+), (\d+)/)
  return match ? { screenX: x, screenY: y, gridX: Number(match[1]), gridY: Number(match[2]) } : null
}

/** 在画布上扫出一个可建造的点。`avoid` 附近 `minDistance` 格以内的点会被跳过。 */
export async function findOpenPoint(
  page: Page,
  canvas: Locator,
  options: { avoid?: PreviewPoint; minDistance?: number } = {},
): Promise<PreviewPoint> {
  const { avoid, minDistance = 6 } = options
  const box = await canvas.boundingBox()
  if (!box) throw new Error('无法读取场景画布')
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 24) {
    // 右侧留出 360px：建造面板压在那儿，点过去会打到 UI 上
    for (let x = box.x + 120; x < box.x + box.width - 360; x += 24) {
      const point = await readPreview(page, x, y)
      if (!point) continue
      if (
        avoid &&
        Math.max(Math.abs(point.gridX - avoid.gridX), Math.abs(point.gridY - avoid.gridY)) <=
          minDistance
      )
        continue
      return point
    }
  }
  throw new Error('未找到可用的建造位置')
}

/** 屏幕增量 → 网格增量的线性映射（`gx = a*sx + c*sy`，`gy = b*sx + d*sy`）及其逆。 */
interface GridBasis {
  inverse: { a: number; b: number; c: number; d: number }
}

const PROBE_STEP = 60

/**
 * 实测屏幕与网格之间的线性关系。
 *
 * 探针步长取 60px：网格读数是整数，步长太小会被量化噪声淹没；太大又容易探到不可建造的
 * 地方。两个探针方向任选其一失败时，往反方向再试一次。
 */
export async function measureGridBasis(page: Page, origin: PreviewPoint): Promise<GridBasis> {
  const probe = async (dx: number, dy: number) =>
    (await readPreview(page, origin.screenX + dx, origin.screenY + dy)) ??
    (await readPreview(page, origin.screenX - dx, origin.screenY - dy))

  const alongX = await probe(PROBE_STEP, 0)
  const alongY = await probe(0, PROBE_STEP)
  if (!alongX || !alongY) throw new Error('无法在基准点附近探到第二个可建造点')

  const signX = alongX.screenX > origin.screenX ? 1 : -1
  const signY = alongY.screenY > origin.screenY ? 1 : -1
  const a = ((alongX.gridX - origin.gridX) * signX) / PROBE_STEP
  const b = ((alongX.gridY - origin.gridY) * signX) / PROBE_STEP
  const c = ((alongY.gridX - origin.gridX) * signY) / PROBE_STEP
  const d = ((alongY.gridY - origin.gridY) * signY) / PROBE_STEP

  const determinant = a * d - b * c
  if (Math.abs(determinant) < 1e-9) throw new Error('屏幕到网格的映射退化，无法求逆')
  return {
    inverse: {
      a: d / determinant,
      b: -b / determinant,
      c: -c / determinant,
      d: a / determinant,
    },
  }
}

/**
 * 找到落在 `(origin.gridX + dx, origin.gridY + dy)` 那一格上的屏幕坐标。
 *
 * 先用基向量估一个点，再用真实读数迭代修正——网格读数是整数，一次线性外推通常差一格，
 * 两三轮就能收敛。收敛不了就抛错，而不是返回一个"差不多"的点让点击静默落空。
 */
export async function findGridPoint(
  page: Page,
  origin: PreviewPoint,
  basis: GridBasis,
  dx: number,
  dy: number,
): Promise<PreviewPoint> {
  const targetX = origin.gridX + dx
  const targetY = origin.gridY + dy
  const { a, b, c, d } = basis.inverse
  let screenX = origin.screenX + a * dx + c * dy
  let screenY = origin.screenY + b * dx + d * dy

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const point = await readPreview(page, Math.round(screenX), Math.round(screenY))
    if (point && point.gridX === targetX && point.gridY === targetY) return point
    if (!point) {
      // 探到不可建造的格子：朝目标方向再挪半格，别原地打转
      screenX += a * 0.5 + c * 0.5
      screenY += b * 0.5 + d * 0.5
      continue
    }
    const residualX = targetX - point.gridX
    const residualY = targetY - point.gridY
    screenX += a * residualX + c * residualY
    screenY += b * residualX + d * residualY
  }
  throw new Error(`无法定位到网格 (${targetX}, ${targetY})`)
}

/**
 * 找一整块 `size × size` 都可建造的区域，返回它的全部格点（行优先）。
 *
 * ⚠ **不能只找一个可建造点然后往右下推。** 扫描是从画布左上角开始的，第一个可建造点
 * 常常贴着地图边缘（实测拿到过网格 x=1），它右边那格直接出界，于是"推出来的点"根本
 * 不存在。这个函数逐块验证，验不过就换下一个候选。
 */
export async function findOpenBlock(
  page: Page,
  canvas: Locator,
  options: { avoid?: PreviewPoint; minDistance?: number; size?: number } = {},
): Promise<PreviewPoint[]> {
  const { avoid, minDistance = 6, size = 2 } = options
  const box = await canvas.boundingBox()
  if (!box) throw new Error('无法读取场景画布')

  let basis: GridBasis | null = null
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 32) {
    for (let x = box.x + 160; x < box.x + box.width - 380; x += 32) {
      const origin = await readPreview(page, x, y)
      if (!origin) continue
      if (
        avoid &&
        Math.max(Math.abs(origin.gridX - avoid.gridX), Math.abs(origin.gridY - avoid.gridY)) <=
          minDistance
      )
        continue

      basis ??= await measureGridBasis(page, origin).catch(() => null)
      if (!basis) continue

      const block: PreviewPoint[] = []
      let complete = true
      for (let dy = 0; dy < size && complete; dy += 1) {
        for (let dx = 0; dx < size && complete; dx += 1) {
          if (dx === 0 && dy === 0) {
            block.push(origin)
            continue
          }
          const point = await findGridPoint(page, origin, basis, dx, dy).catch(() => null)
          if (point) block.push(point)
          else complete = false
        }
      }
      if (complete) return block
    }
  }
  throw new Error(`未找到 ${size}×${size} 的连续可建造区域`)
}

/**
 * 勾上放置面板里的「连续建造」。
 *
 * 建造预览改造之后（`ba13914`），单次建造完成会自动退出放置并选中新物件——旧 spec
 * 「选一次装饰、连点四下」的写法因此只有第一下真的放下去。要连放就必须先勾这个选项；
 * 勾选状态不保证跨选择保留，所以每次重新选中装饰后都调用一次（已勾选时是空操作）。
 */
export async function enableContinuousBuild(page: Page): Promise<void> {
  await page.locator('.continuous-build input').check()
}
