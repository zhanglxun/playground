import * as THREE from 'three'

/**
 * 主题世界里"可以用手点一下"的东西（潮汐滩涂的赶海拾取是第一个用户）。
 *
 * 和崖岛海防的战利品拾取（`bindDefensePicking`）同一个做法：世界只回答"这条射线点中了
 * 哪一个"，点中以后的收集、记分、记图鉴都由 `Game` 统一处理。`WorldRuntime` 没有输入
 * 接口，所以控制器挂在世界根节点的 `userData` 上，由 `Game` 找出来绑定。
 */
export interface ThemeFind {
  /** 被点中的那一个实例的 id（本轮里唯一）。 */
  id: string
  /** 记进图鉴的条目 id。 */
  entryId: string
  name: string
  emoji: string
}

export interface ThemeInteractable {
  /** 图鉴：`collection_entries.collection_id`，以及要列在图鉴里的条目。 */
  readonly collectionId: string
  readonly bookTitle: string
  readonly entries: readonly ThemeBookEntry[]
  /** 图鉴左侧目录的分类（按顺序）；条目用 `group` 归类。没有就只有「全部」。 */
  readonly bookGroups?: readonly ThemeBookGroup[]
  /** 图鉴标题上面那行小字（如 `TIDAL FLATS`）。 */
  readonly bookEyebrow?: string
  /** 进度旁边的一句玩法提示。 */
  readonly bookHint?: string
  /** 任务指标前缀：`<prefix>:collected`、`<prefix>:found:<entryId>`。 */
  readonly metricPrefix: string
  /** 射线点中的可拾取物 id；没点中返回 null。 */
  pick(ray: THREE.Ray): string | null
  /** 收下它（播一个小动画，本轮潮水里不再出现）。是不是第一次找到由 `Game` 按任务指标判断。 */
  collect(id: string): ThemeFind | null
}

export interface ThemeBookGroup {
  label: string
  icon: string
  /** 这一类那块地长什么样（分类页顶上一句，照着颜色去找）。 */
  guide?: string
}

export interface ThemeBookEntry {
  id: string
  /** 属于哪个分类（`ThemeBookGroup.label`）。 */
  group?: string
  name: string
  emoji: string
  rarity: 'common' | 'uncommon' | 'rare'
  /** 一句话：在哪里、什么时候找（没找到时也显示）。 */
  whereToFind: string
  /** 找到以后才显示的小知识。 */
  fact: string
}

const KEY = 'themeInteractable'

export function attachThemeInteractable(
  root: THREE.Object3D,
  interactable: ThemeInteractable,
): void {
  root.userData[KEY] = interactable
}

export function getThemeInteractable(root: THREE.Object3D): ThemeInteractable | undefined {
  return root.userData[KEY] as ThemeInteractable | undefined
}

/**
 * 画布上的点击 → 射线 → `pick` → `onPick`。拖动镜头不算点击（按下到抬起超过 6 像素）。
 * 鼠标停在可拾取物上时光标变手型。返回解绑函数。
 */
export function bindThemePicking(
  canvas: HTMLCanvasElement,
  getCamera: () => THREE.Camera,
  interactable: Pick<ThemeInteractable, 'pick'>,
  enabled: () => boolean,
  onPick: (id: string) => void,
): () => void {
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down: { x: number; y: number } | null = null
  const rayAt = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    ndc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(ndc, getCamera())
    return raycaster.ray
  }
  const onDown = (event: PointerEvent) => {
    down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null
  }
  const onUp = (event: PointerEvent) => {
    const start = down
    down = null
    if (!start || event.button !== 0 || !enabled()) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return
    const id = interactable.pick(rayAt(event))
    if (id !== null) onPick(id)
  }
  let hoverFrame = 0
  let hovering = false
  const onMove = (event: PointerEvent) => {
    if (event.buttons !== 0) return
    const now = performance.now()
    if (now - hoverFrame < 60) return
    hoverFrame = now
    const over = enabled() && interactable.pick(rayAt(event)) !== null
    // 只在自己改过光标时才改回来，不抢别的系统（建造预览等）设的光标。
    if (over !== hovering) {
      hovering = over
      canvas.style.cursor = over ? 'pointer' : ''
    }
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)
  return () => {
    canvas.removeEventListener('pointerdown', onDown)
    canvas.removeEventListener('pointerup', onUp)
    canvas.removeEventListener('pointermove', onMove)
    if (hovering) canvas.style.cursor = ''
  }
}
