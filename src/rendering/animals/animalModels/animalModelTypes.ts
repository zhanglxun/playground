import type * as THREE from 'three'

/**
 * 动物模型的数据契约 —— 与 `FACILITY_MODEL_REGISTRY` / `DECORATION_MODEL_REGISTRY` 同构。
 *
 * 为什么要这一层：`AnimalPopulationRenderer` 原来是 L2 之前的**内联 if 分派**，
 * 每加一个物种就在 `createBatch()` 里加一条 `if (speciesId === …)` 加一个私有方法；
 * 兜底还是 `createSheepBatch`，`speciesId` 写错时不报错，会在沙滩上静默渲染出一群羊。
 * M12 §13 D-2 拍板清掉，理由与 [L2 §10](../../../../docs/planning/milestones/L2-设施模型注册表化-实施计划.md)
 * 一致：往共享运行时里加的公共行为（悬停、夜光、朝向偏置），注册表里的物种**全部
 * 自动获得**，内联分支则要逐个补写。
 *
 * 分工与 L2 一致：**builder 只建造，不含每帧逻辑**。每帧行为用下面这些数据字段描述，
 * 由 `AnimalPopulationRenderer.update()` 这一处统一驱动。
 */

/** 一个部件：一份几何 + 一份材质 + 一个相对个体原点的局部变换。 */
export interface AnimalPartSpec {
  geometry: THREE.BufferGeometry
  material: THREE.MeshStandardMaterial
  position: readonly [number, number, number]
  scale?: readonly [number, number, number]
  /** 欧拉角（弧度）。鱼鳍、鸟翼靠它张开，不必为每个角度做一份几何。 */
  rotation?: readonly [number, number, number]
}

/**
 * 悬停：让个体离开它所锚定的水平面。
 *
 * 三种用法都由同一组参数表达——萤火虫飘在草地上方、鱼群沉在水面之下、海鸟高飞。
 * 这原来是 `update()` 里一条 `const isGlowworm = extension.speciesId === 'glowworm'`。
 */
export interface AnimalHover {
  /** 锚定面：陆生动物贴地，水生动物贴水面。水位由渲染器传入，物种自己不知道主题的水位。 */
  anchor?: 'ground' | 'water'
  /** 相对锚定面的基准高度（世界单位）。负数表示沉在水面下。 */
  base: number
  amplitude: number
  speed: number
}

/** 夜间发光：白天与夜晚各给一组 `emissiveIntensity` / `opacity`，渲染器按日照插值。 */
export interface AnimalNightGlow {
  material: THREE.MeshStandardMaterial
  emissiveIntensity: { day: number; night: number }
  opacity: { day: number; night: number }
}

/** builder 通过 ctx push 部件，只返回这些**每帧行为**字段。 */
export interface AnimalModelTraits {
  hover?: AnimalHover
  nightGlow?: AnimalNightGlow
  /**
   * 朝向偏置（弧度）。个体的朝向由位移方向算出，但不是所有动物都"头朝前走"——
   * 寄居蟹横着爬，身体要相对行进方向转 90°。
   */
  yawOffset?: number
  /** 是否投影。默认投；发光或水下的物种不投（影子会把"在水里/在发光"的读感抵掉）。 */
  castShadow?: boolean
  /**
   * 整体放大倍数，默认 1。**这是一个镜头参数，不是造型参数。**
   *
   * builder 里的尺寸都是按"游客头顶 1.34 世界单位"这把尺子定的，而那把尺子隐含了
   * 一个前提：主题镜头的 `viewHeight` 在 76–100 之间（悉尼 76、广州 76、埃及 82、
   * 新西兰 96、巴黎 100）。热带环礁的 `viewHeight` 是 **200**——环礁直径 184 世界
   * 单位，镜头必须拉到那么远才装得下整圈（M12 §1）。同一个模型在那个画幅里只有
   * 一半大小：实测寄居蟹壳宽 0.71 单位 ≈ 3 像素，海鸟翼展 1.26 单位 ≈ 6 像素，
   * 两者都在默认镜头下**完全看不见**——2026-09-03 的批次 C 验收就卡在这里，而且
   * 因为它们确实在渲染（拉到 zoom=4 就看得见），很容易被误判成"没接上线"。
   *
   * 放在这里而不是逐个改 builder 里的几何尺寸，是因为造型比例本身是对的，要改的
   * 只是它相对画幅的大小；也因为模型画廊与游戏共用同一份源码，逐个改几何会把画廊
   * 里的比例一起改掉。
   */
  viewScale?: number
}

export interface AnimalModelParts extends AnimalModelTraits {
  parts: readonly AnimalPartSpec[]
  /** 待 dispose 的资源。ctx 自动收集，builder 不用管。 */
  geometries: readonly THREE.BufferGeometry[]
  materials: readonly THREE.MeshStandardMaterial[]
}

export interface AnimalModelContext {
  /** 登记一个材质并返回它自己——登记只为 dispose 时不漏。 */
  material(parameters: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial
  /** 追加一个部件；`geometry` 一并登记待 dispose。 */
  part(spec: AnimalPartSpec): void
}

export type AnimalModelBuilder = (ctx: AnimalModelContext) => AnimalModelTraits
