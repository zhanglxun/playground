/**
 * 昼夜光影模型：把「几点了」翻译成太阳方向与三盏灯的颜色权重。
 *
 * 为什么颜色要打在灯上、而不是画一个渐变天空球——参考视频里那层紫粉晚霞是天空
 * 球做的，占了它画面的四成；我们的画面里天空占 **0%**：正交投影下所有视线平行，
 * 无限延伸的地平面覆盖整个屏幕、根本不存在地平线，加上每个主题的海面/地面都铺
 * 到出画，`scene.background` 一个像素都露不出来（五主题 × 三档缩放实测全为
 * 0.0%）。天空球加进去只会渲染在海面后面。
 *
 * 但全项目 372 个材质里有 367 个是 `MeshStandardMaterial`（海面也是），屏幕上
 * 几乎每个像素都对光色有反应——我们的「天空」就是那片水，而它是受光表面。所以
 * 晚霞画在 `sun.color` / `hemisphere.color` / `fog.color` 上，效果等价，代价是
 * 几个 uniform：0 新增 draw call、0 新增 pass。
 *
 * 本模块保持无 THREE 依赖，方便纯函数单测。
 */

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night'

export const DAY_PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night']

export interface PhaseLightColors {
  /** 方向光颜色（白天是太阳，夜里是月亮）。 */
  sun: number
  /** 半球光的上半色，压倒性地决定整个画面的色调——它照到所有表面，包括背光面。 */
  hemisphereSky: number
  /** 半球光的下半色，模拟地面反弹。 */
  hemisphereGround: number
}

/**
 * 四个关键帧的光色。
 *
 * 定色原则：**暖色只给直射光，环境光一律保持冷而低饱和。**
 *
 * 第一版把黄昏的半球光也调成了饱和的品红紫（`#b98bb0`），结果看起来「像物体本身
 * 变了色」而不是「光打在物体上」——原因是半球光是环境光，不分朝向地照到每一个
 * 表面，所以一个高饱和的环境色等于把整幅画面乘上同一个色相，数学上和直接改材质
 * 的 albedo 没有区别。真实的晚霞之所以读作光，靠的是**冷暖分离**：朝向太阳的面
 * 被暖光染，背光面留在冷色天光里，两者的对比才是「光」这个信息本身。第一版把两
 * 边都调暖，等于把这个线索抹掉了。
 *
 * 所以现在：`sun` 承担色相（晨金、昏玫瑰、夜冷月），`hemisphereSky` 始终待在一条
 * 偏冷、低饱和的窄带里，只用明度表达时间。`day` 一档保持与改动前完全一致。
 */
export const DAY_CYCLE_LIGHTS: Record<DayPhase, PhaseLightColors> = {
  dawn: { sun: 0xffd8b0, hemisphereSky: 0xbcc4dc, hemisphereGround: 0x75737e },
  day: { sun: 0xfff1cd, hemisphereSky: 0xdaf4ff, hemisphereGround: 0x557044 },
  dusk: { sun: 0xffb98d, hemisphereSky: 0xa3a9c8, hemisphereGround: 0x726c78 },
  night: { sun: 0xb3c6e8, hemisphereSky: 0x6a77a8, hemisphereGround: 0x4a5068 },
}

export type PhaseWeights = Record<DayPhase, number>

/**
 * 月光强度占该天气「正午太阳强度基准」的比例。
 *
 * 取比例而非绝对值，是为了让雾夜/雨夜自动跟着暗下来——晴天基准 3.2 得到 0.54，
 * 雾天基准 0.85 只得到 0.14。改动前夜里 `intensity = 基准 × daylight = 0`，只剩
 * 均匀半球光，整个夜景是没有体积感的平光；给了地板值之后才有形体和柔和月影。
 */
export const MOONLIGHT_FRACTION = 0.17

/**
 * 改动前写死的太阳偏移量 `SUN_OFFSET`。
 *
 * 正午的仰角和方位角直接从它推导（而不是抄一个四舍五入的角度），这样正午的太阳
 * 方向与改动前**逐位一致**——四个已验收主题的白天观感完全不受本次改动影响，
 * 变化只发生在晨、昏、夜三档。
 *
 * 试过把正午抬到 62°，确实更「顶」也更亮，但水面这类水平面受光按 `sin(仰角)`
 * 走，平白多了 12% 亮度；那是在改一个已经验收过的东西，不在本次范围内。
 */
const PREVIOUS_SUN_OFFSET = { x: -35, y: 55, z: 24 } as const

/** 正午仰角 ≈ 52.4°。 */
const MAX_SUN_ELEVATION_DEG = toDegrees(
  Math.atan2(PREVIOUS_SUN_OFFSET.y, Math.hypot(PREVIOUS_SUN_OFFSET.x, PREVIOUS_SUN_OFFSET.z)),
)
/** 日出/日落时的最低仰角。压得再低投影会长过 `SHADOW_EXTENT` 被硬切掉。 */
const MIN_SUN_ELEVATION_DEG = 10
/** 夜里月亮的固定仰角：比黄昏高，免得整夜拖着极长的月影。 */
const MOON_ELEVATION_DEG = 40
/** 正午方位角 ≈ 304.4°。 */
const NOON_AZIMUTH_DEG = toDegrees(Math.atan2(PREVIOUS_SUN_OFFSET.x, PREVIOUS_SUN_OFFSET.z))
/** 一整天扫过的方位角总量。绕满 360° 保证午夜处连续，不会出现投影瞬跳。 */
const AZIMUTH_SWEEP_DEG = 360

/** 方向光相对目标点的单位方向向量。 */
export interface SunDirection {
  x: number
  y: number
  z: number
}

/**
 * 四个关键帧的权重，和恒为 1。
 *
 * `daylight` 单独不够用：它在正午前后是对称的（`sin` 曲线），同一个 0.22 既可能
 * 是清晨六点也可能是傍晚六点，光靠它分不出晨和昏。所以晨昏的归属由
 * `dayFraction` 决定——这正是 `WeatherState` 新增该字段的唯一原因。
 */
export function computePhaseWeights(daylight: number, dayFraction: number): PhaseWeights {
  const lit = clamp01(daylight)
  const day = smoothstep(0.3, 0.62, lit)
  const night = 1 - smoothstep(0, 0.1, lit)
  const twilight = Math.max(0, 1 - day - night)
  // 正午附近 twilight 已经是 0，这里平滑一下只是为了避免恰好跨 12:00 时的硬切换。
  const morningness = 1 - smoothstep(0.48, 0.52, wrap01(dayFraction))
  return {
    dawn: twilight * morningness,
    day,
    dusk: twilight * (1 - morningness),
    night,
  }
}

/**
 * 太阳（夜里是月亮）相对视点的单位方向。
 *
 * 调用方应当把它乘上一个固定距离再加到视点上，而不是当成世界坐标里的绝对位置——
 * 「阴影贴图跟着镜头视点重定心」那套机制必须保留，见 `SceneManager` 里
 * `SHADOW_EXTENT` 的注释。
 */
export function computeSunDirection(daylight: number, dayFraction: number): SunDirection {
  const lit = clamp01(daylight)
  const { night } = computePhaseWeights(lit, dayFraction)
  const daytimeElevation = clamp(
    MAX_SUN_ELEVATION_DEG * lit,
    MIN_SUN_ELEVATION_DEG,
    MAX_SUN_ELEVATION_DEG,
  )
  const elevation = toRadians(lerp(daytimeElevation, MOON_ELEVATION_DEG, night))
  const azimuth = toRadians(NOON_AZIMUTH_DEG + (wrap01(dayFraction) - 0.5) * AZIMUTH_SWEEP_DEG)
  const horizontal = Math.cos(elevation)
  return {
    x: horizontal * Math.sin(azimuth),
    y: Math.sin(elevation),
    z: horizontal * Math.cos(azimuth),
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clamp01(value: number): number {
  return clamp(value, 0, 1)
}

/** 把任意实数折进 [0, 1)，负数也正确——`elapsedGameSeconds` 理论上可为负。 */
function wrap01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return ((value % 1) + 1) % 1
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0
  const t = clamp01((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI
}

/** 玩家可见的时段名。比四个光照关键帧细，纯展示用。 */
export type TimeOfDayLabel = '破晓' | '清晨' | '上午' | '正午' | '下午' | '黄昏' | '暮色' | '深夜'

export interface TimeOfDay {
  /** 0~23 的园区钟点。 */
  hour: number
  /** 0~59 的分钟。 */
  minute: number
  label: TimeOfDayLabel
}

/**
 * 时段名的起始钟点，按顺序排列，最后一档跨午夜回卷。
 *
 * 边界刻意对齐光照模型：日出 05:00、日落 19:00、晚霞带 17:00–19:00，所以玩家读到
 * 「黄昏」的那一刻，正是暖玫瑰直射光权重开始上来的那一刻。
 */
/**
 * 时段名的起始钟点，按顺序排列，最后一档跨午夜回卷。
 *
 * 边界刻意对齐光照模型：日出 05:00、日落 19:00、晚霞带 17:00–19:00，所以玩家读到
 * 「黄昏」的那一刻，正是暖玫瑰直射光权重开始上来的那一刻。
 */
export interface TimeOfDayBand {
  fromHour: number
  label: TimeOfDayLabel
}

export const TIME_OF_DAY_BANDS: readonly TimeOfDayBand[] = [
  { fromHour: 5, label: '破晓' },
  { fromHour: 6.5, label: '清晨' },
  { fromHour: 9, label: '上午' },
  { fromHour: 11, label: '正午' },
  { fromHour: 13, label: '下午' },
  { fromHour: 17, label: '黄昏' },
  { fromHour: 18.25, label: '暮色' },
  { fromHour: 19.5, label: '深夜' },
]

/** 时段名，按一天的顺序排列——顶部时间刻度尺按这个顺序铺刻度。 */
export const TIME_OF_DAY_LABELS: readonly TimeOfDayLabel[] = TIME_OF_DAY_BANDS.map(
  ({ label }) => label,
)

/**
 * 一个时段的代表时刻，取该档区间的中点。
 *
 * 玩家在刻度尺上钉住某个时段时，昼夜系统就冻结在这个 `dayFraction` 上。取中点
 * 而不是起点，是因为起点恰好是与前一档的交界，光照权重在那里还没完全过渡过去，
 * 钉「黄昏」会得到一个半下午的光。
 *
 * 「深夜」跨午夜（19:30 → 次日 05:00），跨度 9.5 小时，中点落在 00:15。
 */
export function dayFractionForLabel(label: TimeOfDayLabel): number {
  const index = TIME_OF_DAY_BANDS.findIndex((band) => band.label === label)
  if (index < 0) return 0.5
  const fromHour = TIME_OF_DAY_BANDS[index]!.fromHour
  const nextBand = TIME_OF_DAY_BANDS[(index + 1) % TIME_OF_DAY_BANDS.length]!
  // 最后一档回卷到第一档，所以要 +24 才是它真正的终点。
  const toHour = index === TIME_OF_DAY_BANDS.length - 1 ? nextBand.fromHour + 24 : nextBand.fromHour
  return wrap01((fromHour + toHour) / 2 / 24)
}

/** 把一天进度翻译成园区钟点和时段名。 */
export function describeTimeOfDay(dayFraction: number): TimeOfDay {
  const hourOfDay = wrap01(dayFraction) * 24
  const hour = Math.min(23, Math.floor(hourOfDay))
  const minute = Math.min(59, Math.floor((hourOfDay - hour) * 60))
  // 19:30 之后与 05:00 之前都是深夜，所以从后往前找第一个不晚于当前钟点的档，
  // 找不到就说明还没到 05:00，落回跨午夜的那一档。
  const band =
    [...TIME_OF_DAY_BANDS].reverse().find((entry) => hourOfDay >= entry.fromHour) ??
    TIME_OF_DAY_BANDS[TIME_OF_DAY_BANDS.length - 1]
  return { hour, minute, label: (band as { label: TimeOfDayLabel }).label }
}
