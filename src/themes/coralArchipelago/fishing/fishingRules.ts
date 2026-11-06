import type { FishCatalog, FishLook, FishingRarity } from '../../shared/boatFishing'

/**
 * 珊瑚群岛钓鱼的全部数据：水域、鱼种、手感参数。
 *
 * 手感（力度条、咬钩窗口、张力曲线）**只能靠试玩调**，单测守不住——所以全部集中
 * 在 `FISHING_TUNING` 一处，改数字不用碰状态机。规划 §6.3、阶段 D。
 */

export type FishingZone = 'shallow' | 'reef' | 'drop' | 'open'

/**
 * 按钓点中心的海床深度分区（与海床配色的分层一致，见 `seabedColor`）。
 *
 * 可航行水面最浅就是 2.5（岸边浅滩船开不进去），原来 1.5 的浅滩界线上从来没有钓点，
 * 小丑鱼、海马、花园鳗这些浅滩鱼只能靠礁坪的零头权重出现（2026-11-03 对照用户图鉴数据发现）。
 * 浅滩界线抬到 2.8，让最浅的那一圈真的成为一个水域（候选钓点约 14 个）。
 */
export function fishingZoneAt(seabedY: number): FishingZone {
  const depth = -seabedY
  if (depth < 2.8) return 'shallow'
  if (depth < 3.2) return 'reef'
  if (depth < 6.2) return 'drop'
  return 'open'
}

export const ZONE_LABELS: Record<FishingZone, string> = {
  shallow: '沙晕浅滩',
  reef: '礁坪',
  drop: '断崖边',
  open: '外海',
}

/**
 * 只在某种条件下才咬钩（也只在那时候出现在水里）：夜里、雨天，以及清晨、黄昏（内容扩充 5）。
 */
export type FishCondition = 'night' | 'rain' | 'dawn' | 'dusk'

/**
 * 此刻的昼夜和天气，由世界每帧从 `SceneManager` 写的环境里读出来交给钓鱼会话。
 * 清晨、黄昏按钟点算（`fishingTimeOfDay`）；没给就当不是。
 */
export interface FishingConditions {
  night: boolean
  rain: boolean
  dawn?: boolean
  dusk?: boolean
}

/**
 * 一天进度（0 与 1 是午夜，`worldAmbient.dayFraction`）→ 是不是清晨、黄昏。钟点见
 * `FISHING_TUNING.dawnHours` / `duskHours`，和顶部时间刻度尺的「破晓、清晨」「黄昏、暮色」对齐。
 */
export function fishingTimeOfDay(dayFraction: number): { dawn: boolean; dusk: boolean } {
  if (!Number.isFinite(dayFraction)) return { dawn: false, dusk: false }
  const hour = (((dayFraction % 1) + 1) % 1) * 24
  const within = ([from, to]: readonly [number, number]) => hour >= from && hour < to
  return { dawn: within(FISHING_TUNING.dawnHours), dusk: within(FISHING_TUNING.duskHours) }
}

export interface FishSpecies {
  id: string
  name: string
  rarity: FishingRarity
  sizeCm: readonly [number, number]
  /** 挣扎力度：越大张力涨得越快、挣扎越久。 */
  strength: number
  /** 各水域里的出现权重；不出现的水域写 0。 */
  zones: Readonly<Record<FishingZone, number>>
  condition?: FishCondition
  look: FishLook
  /** 出没提示（图鉴里未钓到时显示）。 */
  hint: string
  observation?: string
  /** 咬钩预告的大小档，默认按 `sizeCm` 上限算（`sizeClassOf`）；个别鱼要人工指定时才写。 */
  sizeClass?: FishSizeClass
  /** 挣扎的性格（T2）；不写就是原来的挣扎。 */
  behavior?: Exclude<FishBehavior, 'default'>
  /** 不是鱼，是钓上来的怪东西（T6）：收线不挣扎，记进「怪东西」那一页。 */
  oddity?: true
  /** 小收藏（内容扩充 3）：和怪东西一样不挣扎，但记进「小收藏」那一页，有集齐进度。 */
  keepsake?: true
  /** 钓法小贴士（图鉴里钓到过才显示）；不写就用性格的那句（`BEHAVIOR_TIPS`）。 */
  tip?: string
  /**
   * 只在某个钓场出的鱼（规划 1.14.0）：钓场里的相对权重。`zones` 全写 0 就是「只在那里出」。
   * 钓场里抽到这类鱼的几率见 `FishingGround.exclusiveChance`。
   */
  grounds?: Partial<Record<GroundId, number>>
  /**
   * 夜里发光的鱼（灯笼鱼的灯、发光水母）：水下的影子上亮一个会呼吸的光点，颜色就是这个。
   * 光点是不受光照的叠加发光，白天（鱼不出现时）不画。
   */
  glow?: string
}

/**
 * 1.12.1 在首版 10 种上增加灯笼鱼、三文鱼、鲸鲨、金枪鱼、章鱼和黑鳕鱼。
 * 首版（2026-10-27 用户定）：按辨识度排，前两种是招牌——蝠鲼、翻车鲀。
 * 普通 5、少见 3、稀有 2；每个水域 3～5 种；狮子鱼只在夜里、翻车鲀只在雨天。
 * 原来阶段 D 的金鲳、珊瑚石斑辨识度一般，换掉（没进过存档）。
 */
export const FISH_SPECIES: readonly FishSpecies[] = [
  {
    id: 'manta-ray',
    name: '蝠鲼',
    rarity: 'rare',
    sizeCm: [180, 420],
    strength: 1.35,
    behavior: 'glider',
    zones: { shallow: 0, reef: 0, drop: 0.5, open: 1.5 },
    look: {
      shape: 'ray',
      proportions: [1, 1, 1],
      color: '#2b3440',
      accent: '#eeeae0',
      pattern: 'back',
    },
    hint: '外海的大影子，扇着翼滑过去。',
  },
  {
    id: 'ocean-sunfish',
    name: '翻车鲀',
    rarity: 'rare',
    sizeCm: [90, 220],
    strength: 1.25,
    zones: { shallow: 0, reef: 0, drop: 1, open: 1.4 },
    condition: 'rain',
    look: {
      shape: 'disc',
      proportions: [1, 1, 1],
      color: '#9fb0bb',
      accent: '#dfe6ea',
      pattern: 'back',
    },
    hint: '下雨天浮到断崖外的水面上。',
  },
  {
    id: 'clownfish',
    name: '小丑鱼',
    rarity: 'common',
    sizeCm: [6, 11],
    strength: 0.45,
    zones: { shallow: 9, reef: 3, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      body: 'clown',
      proportions: [0.75, 1.1, 1.1],
      color: '#f07a2a',
      accent: '#ffffff',
      pattern: 'bands',
      patternCount: 3,
    },
    hint: '浅滩的珊瑚丛边上。',
  },
  {
    id: 'porcupine-puffer',
    name: '刺鲀',
    rarity: 'uncommon',
    sizeCm: [18, 40],
    strength: 0.8,
    zones: { shallow: 3, reef: 4, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.85, 1.3, 1.3],
      color: '#d2bd84',
      accent: '#5a4630',
      pattern: 'spots',
      patternCount: 5,
      inflates: true,
    },
    hint: '慢吞吞地在浅水里转悠。',
  },
  {
    id: 'lionfish',
    name: '狮子鱼',
    rarity: 'uncommon',
    sizeCm: [20, 38],
    strength: 0.9,
    zones: { shallow: 0, reef: 4, drop: 3, open: 0 },
    condition: 'night',
    look: {
      shape: 'fish',
      proportions: [0.95, 1.15, 1],
      color: '#f1e6da',
      accent: '#b8402f',
      pattern: 'bands',
      patternCount: 7,
      fins: 'fan',
    },
    hint: '天黑以后才从礁石缝里出来。',
  },
  {
    id: 'moorish-idol',
    name: '镰鱼',
    rarity: 'common',
    sizeCm: [12, 22],
    strength: 0.55,
    zones: { shallow: 1, reef: 6, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.7, 1.9, 0.7],
      color: '#f4f0e2',
      accent: '#1c1c1c',
      tail: '#f2c94c',
      pattern: 'bands',
      patternCount: 2,
      fins: 'filament',
    },
    hint: '礁坪上成对游，背鳍拖一根长丝。',
  },
  {
    id: 'blue-tang',
    name: '蓝倒吊',
    rarity: 'common',
    sizeCm: [12, 28],
    strength: 0.6,
    zones: { shallow: 2, reef: 7, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      body: 'tang',
      proportions: [0.9, 1.45, 0.8],
      color: '#2f6fd6',
      accent: '#16233f',
      tail: '#f2c94c',
      pattern: 'back',
    },
    hint: '礁坪上一小群宝蓝色。',
  },
  {
    id: 'mahi-mahi',
    name: '鬼头刀',
    rarity: 'uncommon',
    sizeCm: [60, 140],
    strength: 1.05,
    zones: { shallow: 0, reef: 0, drop: 2.5, open: 3 },
    look: {
      shape: 'fish',
      body: 'mahi',
      proportions: [1.45, 1, 0.8],
      color: '#7cc04a',
      accent: '#2f8fd6',
      tail: '#e8c547',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '断崖外追着沙丁鱼群。',
  },
  {
    id: 'silver-sardine',
    name: '银带沙丁鱼',
    rarity: 'common',
    sizeCm: [10, 20],
    strength: 0.4,
    zones: { shallow: 0, reef: 0, drop: 3.5, open: 3.5 },
    look: {
      shape: 'fish',
      body: 'sardine',
      proportions: [1.15, 0.7, 0.8],
      color: '#c9d6dc',
      accent: '#3a78a8',
      pattern: 'back',
    },
    hint: '深水里一大群银光。',
  },
  {
    id: 'blue-stripe-damsel',
    name: '蓝纹雀鲷',
    rarity: 'common',
    sizeCm: [6, 12],
    strength: 0.45,
    zones: { shallow: 7, reef: 5, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      body: 'damsel',
      proportions: [0.7, 1.05, 0.9],
      color: '#3f9fe3',
      accent: '#1d5fa8',
      pattern: 'back',
    },
    hint: '浅水里到处都是的小蓝鱼。',
  },
  {
    id: 'lantern-fish',
    name: '灯笼鱼',
    rarity: 'rare',
    sizeCm: [18, 55],
    strength: 0.95,
    zones: { shallow: 0, reef: 0, drop: 1.2, open: 0.8 },
    condition: 'night',
    glow: '#ffb43a',
    look: {
      shape: 'lantern',
      proportions: [0.9, 1, 1],
      color: '#566080',
      accent: '#283445',
      pattern: 'back',
      tail: '#69778d',
    },
    hint: '夜幕下，断崖边亮起一盏小灯。',
    observation:
      '这位深海小邻居把灯笼顶在头上。慢慢转动模型，可以看见弯弯的灯杆、大嘴和小小的鱼鳍。点亮提灯，看看它在暗水中的暖光。',
  },
  {
    id: 'salmon',
    name: '三文鱼',
    rarity: 'uncommon',
    sizeCm: [45, 95],
    strength: 1.05,
    zones: { shallow: 0, reef: 0, drop: 1.3, open: 0.7 },
    look: {
      shape: 'salmon',
      proportions: [1.35, 0.85, 1.2],
      color: '#bacdd0',
      accent: '#405f72',
      pattern: 'spots',
      patternCount: 7,
      tail: '#637c86',
    },
    hint: '断崖边掠过一道银色的身影。',
    observation:
      '银色侧腹像把海面的光收进了身体。转到侧面，观察它细长的身体、背上的小斑点和尾前那片小鳍。',
  },
  {
    id: 'whale-shark',
    name: '鲸鲨',
    rarity: 'rare',
    sizeCm: [450, 900],
    strength: 1.4,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0.9 },
    look: {
      shape: 'shark',
      proportions: [1.5, 1.2, 1],
      color: '#3d6b7c',
      accent: '#d8e7d8',
      pattern: 'spots',
      patternCount: 9,
      tail: '#3d6b7c',
    },
    hint: '外海的巨大斑点身影，安静地游过。',
    observation:
      '宽宽的头、铺满身体的浅色斑点，以及缓慢摆动的尾巴，是认出它的线索。相遇时，它会浮到小艇旁边，和你一起留下这次海上记录。',
  },
  {
    id: 'tuna',
    name: '金枪鱼',
    rarity: 'uncommon',
    sizeCm: [80, 220],
    strength: 1.2,
    zones: { shallow: 0, reef: 0, drop: 0.5, open: 1.25 },
    look: {
      shape: 'tuna',
      proportions: [1.3, 1, 1],
      color: '#a8c9d4',
      accent: '#234d72',
      pattern: 'back',
      tail: '#d8b94a',
    },
    hint: '外海一道快影，月牙尾划开水波。',
    observation:
      '厚实的身体在细细的尾柄处收紧，尾巴像一弯月牙。背腹两排黄色小鳍很显眼；试试特色演示，看看它短促加速的姿态。',
  },
  {
    id: 'octopus',
    name: '章鱼',
    rarity: 'uncommon',
    sizeCm: [20, 70],
    strength: 0.85,
    behavior: 'clinger',
    zones: { shallow: 2.2, reef: 3, drop: 0, open: 0 },
    look: {
      shape: 'octopus',
      proportions: [1, 1, 1],
      color: '#c37764',
      accent: '#824b52',
      tail: '#bc705d',
      pattern: 'none',
    },
    hint: '礁石旁，一圈卷卷的腕足轻轻展开。',
    observation:
      '转动它，数一数八条腕足。每条腕足都有自己的弯曲方向，下面藏着浅色吸盘。它会收拢身体，再把腕足轻轻舒展开。',
  },
  {
    id: 'sablefish',
    name: '黑鳕鱼',
    rarity: 'uncommon',
    sizeCm: [40, 100],
    strength: 0.95,
    zones: { shallow: 0, reef: 0, drop: 1.1, open: 0.5 },
    look: {
      shape: 'cod',
      proportions: [1.4, 0.85, 1.25],
      color: '#77888c',
      accent: '#303d46',
      tail: '#425660',
      pattern: 'back',
    },
    hint: '断崖的暗水里，藏着深灰色的长身鱼。',
    observation:
      '它的深色背部与浅色腹部在侧光下更容易看清。放慢动作，观察圆润的头、修长的身体和彼此分开的背鳍。',
  },
  {
    id: 'bluefin-tuna',
    name: '蓝鳍金枪鱼',
    rarity: 'rare',
    sizeCm: [100, 280],
    strength: 1.25,
    zones: { shallow: 0, reef: 0, drop: 0.4, open: 0.9 },
    look: {
      shape: 'bluefin',
      proportions: [1.15, 1.16, 1.18],
      color: '#99b3c0',
      accent: '#183754',
      tail: '#c6a34b',
      pattern: 'back',
    },
    hint: '外海一条粗壮的深蓝色快影。',
    observation:
      '蓝鳍金枪鱼身体结实，背部深蓝、腹部银白。看看尾柄附近一排小鳍，再比较它和黄鳍金枪鱼的体形。',
  },
  {
    id: 'yellowfin-tuna',
    name: '黄鳍金枪鱼',
    rarity: 'uncommon',
    sizeCm: [80, 200],
    strength: 1.15,
    behavior: 'darter',
    zones: { shallow: 0, reef: 0, drop: 0.4, open: 0.9 },
    look: {
      shape: 'yellowfin',
      proportions: [1.4, 0.95, 0.92],
      color: '#b5cdd2',
      accent: '#23557a',
      tail: '#e7c230',
      pattern: 'back',
    },
    hint: '外海掠过一道亮黄色的鳍。',
    observation: '黄鳍金枪鱼比蓝鳍更修长；背部与腹部各有长长的黄色鳍，尾柄旁还有一排小鳍。',
  },
  {
    id: 'blue-shark',
    name: '大青鲨',
    rarity: 'rare',
    sizeCm: [140, 300],
    strength: 1.3,
    behavior: 'heavy',
    zones: { shallow: 0, reef: 0, drop: 0, open: 0.9 },
    look: {
      shape: 'blue-shark',
      proportions: [1.4, 0.9, 0.9],
      color: '#4382aa',
      accent: '#d2e5ed',
      tail: '#336e98',
      pattern: 'none',
    },
    hint: '外海游过一道蓝色的长身影。',
    observation:
      '大青鲨有修长的身体、蓝色背部和较浅的腹部；看看它两侧长长的胸鳍。真实海洋里请与野生鲨鱼保持距离。',
  },
  {
    id: 'sea-lamprey',
    name: '海七鳃鳗',
    rarity: 'uncommon',
    sizeCm: [30, 75],
    strength: 0.9,
    zones: { shallow: 0, reef: 0, drop: 0.8, open: 0.35 },
    look: {
      shape: 'lamprey',
      proportions: [1.3, 0.9, 0.9],
      color: '#a08d62',
      accent: '#4a4a2e',
      tail: '#7a6c47',
      pattern: 'none',
      patternCount: 6,
    },
    hint: '断崖边游过一条细长的身影。',
    observation:
      '海七鳃鳗没有鳞，身体像鳗，褐黄带绿，背上有深色大理石状斑；嘴是一个圆形吸盘，里面一圈圈尖齿。眼睛后面每侧有七个鳃孔，背上有两个分得很开的背鳍。它的一生会经历淡水和海洋阶段。',
  },
  {
    id: 'spotted-garden-eel',
    name: '哈氏异康吉鳗',
    rarity: 'uncommon',
    sizeCm: [20, 55],
    strength: 0.55,
    zones: { shallow: 2, reef: 1.4, drop: 0, open: 0 },
    look: {
      shape: 'garden-eel',
      proportions: [1.2, 0.9, 0.9],
      color: '#e6e1ce',
      accent: '#313a37',
      tail: '#c4b48c',
      pattern: 'spots',
      patternCount: 9,
    },
    hint: '浅海沙地附近有小小的斑点身影。',
    observation: '这条花园鳗身体细长、白底黑点；真实海洋中它常在珊瑚礁附近的沙洞里探出身体。',
  },
  {
    id: 'monkfish',
    name: '安康鱼',
    rarity: 'rare',
    sizeCm: [30, 100],
    strength: 1.0,
    zones: { shallow: 0, reef: 0, drop: 0.7, open: 0.35 },
    look: {
      shape: 'monkfish',
      proportions: [1.0, 1.0, 1.0],
      color: '#776452',
      accent: '#b0a28b',
      pattern: 'spots',
      patternCount: 5,
    },
    hint: '暗水中，宽宽的头藏在海底附近。',
    observation: '安康鱼有宽大的头和嘴，胸鳍从身体两侧伸出；这里展示的是底栖鮟鱇的造型。',
  },
  {
    id: 'seahorse',
    name: '海马',
    rarity: 'uncommon',
    sizeCm: [7, 25],
    strength: 0.5,
    zones: { shallow: 1.6, reef: 1.2, drop: 0, open: 0 },
    look: {
      shape: 'seahorse',
      proportions: [1.0, 1.0, 1.0],
      color: '#df9a57',
      accent: '#e8c992',
      pattern: 'none',
      patternCount: 1,
    },
    hint: '海草和珊瑚附近有一条卷尾的小身影。',
    observation: '海马有像马一样的头、细长的管状嘴和卷曲的尾巴。海马属于鱼类，但通常直立游动。',
  },
  {
    id: 'sea-slug',
    name: '海蛞蝓',
    rarity: 'uncommon',
    sizeCm: [3, 12],
    strength: 0.4,
    zones: { shallow: 1.2, reef: 1.2, drop: 0, open: 0 },
    look: {
      shape: 'sea-slug',
      proportions: [1.0, 1.0, 1.0],
      color: '#34479a',
      accent: '#e991ae',
      tail: '#dd9a3c',
      pattern: 'none',
      patternCount: 1,
    },
    hint: '礁坪附近有柔软、色彩鲜亮的小身影。',
    observation: '海蛞蝓是海洋软体动物；有的种类背上长着裸露的鳃和突起。它们的外形和颜色有很多种。',
  },
  {
    id: 'flamboyant-cuttlefish',
    name: '火焰乌贼',
    rarity: 'rare',
    sizeCm: [5, 12],
    strength: 0.55,
    zones: { shallow: 0, reef: 0.9, drop: 0.6, open: 0 },
    look: {
      shape: 'cuttlefish',
      proportions: [1.0, 1.0, 1.0],
      color: '#4a3328',
      accent: '#d6c07a',
      tail: '#8c6a43',
      pattern: 'spots',
      patternCount: 4,
    },
    hint: '礁石附近闪过一团暖色花纹。',
    observation:
      '火焰乌贼体长只有几厘米，身体短宽，两侧有裙边一样的鳍，能用腕在海底“走路”。平时多是深褐色带白黄花纹，受惊或求偶时才会变得鲜艳；它有毒，现实中不要触摸。',
  },
  {
    id: 'blue-ringed-octopus',
    name: '蓝环章鱼',
    rarity: 'rare',
    sizeCm: [5, 20],
    strength: 0.5,
    zones: { shallow: 0, reef: 1, drop: 0.4, open: 0 },
    look: {
      shape: 'blue-octopus',
      proportions: [0.85, 0.9, 0.85],
      color: '#c5a971',
      accent: '#166be5',
      pattern: 'none',
      patternCount: 1,
    },
    hint: '礁石旁偶尔闪出蓝色圆环。',
    observation: '蓝环章鱼的八条腕足和蓝色圆环很醒目。它有剧毒，现实中即使很小也绝不能触摸。',
  },
  {
    id: 'fangtooth',
    name: '尖牙鱼',
    rarity: 'rare',
    sizeCm: [6, 18],
    strength: 0.85,
    zones: { shallow: 0, reef: 0, drop: 0.6, open: 0.6 },
    look: {
      shape: 'fangtooth',
      proportions: [1.0, 1.0, 1.0],
      color: '#322a25',
      accent: '#6a5f55',
      tail: '#4a4038',
      pattern: 'none',
      patternCount: 1,
    },
    hint: '夜色般的暗水里，有一排细长牙齿。',
    observation:
      '尖牙鱼最长只有十几厘米，身体短而深，头和嘴却大得出奇。下颌那两根长牙相对身体可能是所有鱼里最大的，闭嘴时会插进上颌的小窝里。成鱼近黑到深褐，眼睛不大，靠身体两侧一条深色的侧线感觉水流。',
  },
  {
    id: 'black-swallower',
    name: '黑叉齿鱼',
    rarity: 'rare',
    sizeCm: [8, 25],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0.6, open: 0.6 },
    look: {
      shape: 'swallower',
      proportions: [1.2, 0.85, 0.9],
      color: '#2d2623',
      accent: '#5b4f46',
      tail: '#5a4e46',
      pattern: 'none',
      patternCount: 1,
    },
    hint: '深水中，一张大嘴从暗影里出现。',
    observation:
      '黑叉齿鱼全身褐黑、没有鳞，最长约 25 厘米。下颌比上颌更靠前，牙又长又向后弯；它的胃能撑得很大，据说能吞下比自己还长的猎物，所以肚子常常鼓鼓的。',
  },
  {
    id: 'grouper',
    name: '石斑鱼',
    rarity: 'uncommon',
    sizeCm: [40, 120],
    strength: 1.0,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 3 },
    behavior: 'heavy',
    sizeClass: 'large',
    look: {
      shape: 'fish',
      body: 'grouper',
      proportions: [1.15, 1.25, 1.5],
      color: '#8a6b4e',
      accent: '#d2b98c',
      tail: '#6f553d',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '沉船的舱里，一团胖胖的影子一动不动。',
    observation: '石斑鱼喜欢躲在沉船和礁石的缝隙里，身体粗壮、嘴巴很大，是个不爱动的大胃王。',
  },
  {
    id: 'butterflyfish',
    name: '蝴蝶鱼',
    rarity: 'common',
    sizeCm: [10, 22],
    strength: 0.35,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 4 },
    look: {
      shape: 'fish',
      body: 'butterfly',
      proportions: [0.62, 1.2, 0.8],
      color: '#f2d15a',
      accent: '#2a2a2a',
      tail: '#f2d15a',
      pattern: 'bands',
      patternCount: 2,
    },
    hint: '珊瑚丛里一片黄色的小圆盘在转圈。',
    observation:
      '蝴蝶鱼身体又扁又圆，像一片会游泳的叶子。眼睛上有一道黑带，能让捕食者看不清它的眼睛。',
  },
  {
    id: 'angelfish',
    name: '神仙鱼',
    rarity: 'common',
    sizeCm: [15, 30],
    strength: 0.4,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 4 },
    look: {
      shape: 'fish',
      body: 'angel',
      proportions: [0.8, 1.3, 0.7],
      color: '#6aa7d8',
      accent: '#f2c94c',
      tail: '#e9d36a',
      pattern: 'bands',
      patternCount: 3,
      fins: 'filament',
    },
    hint: '船舷边，一条拖着长长鳍的蓝色小鱼慢悠悠地游。',
    observation: '神仙鱼的背鳍和臀鳍又细又长，游起来像在水里飘着一条条飘带。',
  },
  {
    id: 'boxfish',
    name: '箱鲀',
    rarity: 'uncommon',
    sizeCm: [12, 25],
    strength: 0.45,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 3 },
    look: {
      shape: 'fish',
      body: 'boxy',
      proportions: [0.62, 0.95, 1.2],
      color: '#f0d04a',
      accent: '#3a3a2a',
      tail: '#e6c43c',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '一个黄色的小盒子，在船骨旁边滴溜溜地转。',
    observation: '箱鲀的身体长在一层硬壳里，方方正正像个小盒子，所以游得不快，却很结实。',
  },
  {
    id: 'barracuda',
    name: '梭鱼',
    rarity: 'uncommon',
    sizeCm: [60, 180],
    strength: 1.0,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 2 },
    behavior: 'darter',
    sizeClass: 'large',
    look: {
      shape: 'fish',
      body: 'barracuda',
      proportions: [1.55, 0.85, 0.7],
      color: '#9fb0b8',
      accent: '#4d5b63',
      tail: '#7d8c94',
      pattern: 'back',
    },
    hint: '沉船外面，一道细长的银影子一闪就过去了。',
    observation: '梭鱼又细又长，嘴里是尖尖的牙，冲起来快得像一支箭。',
  },
  {
    id: 'moray-eel',
    name: '裸胸鳝',
    rarity: 'rare',
    sizeCm: [60, 150],
    strength: 0.85,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 1.5 },
    behavior: 'clinger',
    look: {
      shape: 'lamprey',
      proportions: [1.05, 1.1, 1.2],
      color: '#a88a3a',
      accent: '#3d2e14',
      tail: '#7d6628',
      pattern: 'none',
      body: 'moray',
    },
    hint: '沉船的窟窿里，探出一个长长的脑袋。',
    observation: '裸胸鳝白天躲在礁石洞里，只露出脑袋，嘴巴一张一合，其实是在呼吸。',
  },
  {
    id: 'moon-jelly',
    name: '月亮水母',
    rarity: 'uncommon',
    sizeCm: [15, 40],
    strength: 0.25,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 3 },
    look: {
      shape: 'jellyfish',
      proportions: [1, 1, 1],
      color: '#cfe8f2',
      accent: '#ffffff',
      tail: '#b8d8e8',
      pattern: 'none',
    },
    hint: '水里飘着一把透明的小伞，伞里有四个圈圈。',
    observation:
      '月亮水母的伞是半透明的，里面有四个圆圈，是它的生殖腺。它几乎不会游，随着海水一张一合地漂。',
  },
  {
    id: 'pink-jelly',
    name: '粉伞水母',
    rarity: 'rare',
    sizeCm: [20, 60],
    strength: 0.3,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 1.2 },
    look: {
      shape: 'jellyfish',
      proportions: [1.1, 1.15, 1.1],
      color: '#f2a3c4',
      accent: '#ffd6e6',
      tail: '#d97ba6',
      pattern: 'none',
    },
    hint: '一把粉红色的伞，拖着长长的飘带，从船底慢慢升上来。',
    observation: '粉伞水母的伞是粉红色的，下面拖着又长又卷的口腕，像一条条飘带。',
  },
  {
    id: 'noctiluca-jelly',
    name: '夜光水母',
    rarity: 'common',
    sizeCm: [10, 25],
    strength: 0.25,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 4 },
    condition: 'night',
    glow: '#9b7bff',
    look: {
      shape: 'jellyfish',
      proportions: [0.9, 0.9, 0.9],
      color: '#b79bff',
      accent: '#e6d9ff',
      tail: '#8f6bd8',
      pattern: 'none',
    },
    hint: '湾里一团紫色的光，一闪一闪地飘。',
    observation: '夜光水母一碰就会发光。夜里它在水里漂，海面就像撒了一把紫色的星星。',
    tip: '水母软软的，几乎不挣扎：一直按住收线就能拉上来。',
  },
  {
    id: 'crystal-jelly',
    name: '水晶水母',
    rarity: 'uncommon',
    sizeCm: [15, 40],
    strength: 0.28,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 3 },
    condition: 'night',
    glow: '#7dffc4',
    look: {
      shape: 'jellyfish',
      proportions: [1.1, 0.95, 1.1],
      color: '#bfeedd',
      accent: '#ffffff',
      tail: '#7fd9b4',
      pattern: 'none',
    },
    hint: '一把透亮的绿伞，伞边亮着一圈小灯。',
    observation: '水晶水母的身体像玻璃一样透明，伞边有一圈会发绿光的小点，是它自己长出来的灯。',
    tip: '水母软软的，几乎不挣扎：一直按住收线就能拉上来。',
  },
  {
    id: 'comb-jelly',
    name: '栉水母',
    rarity: 'uncommon',
    sizeCm: [8, 30],
    strength: 0.25,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 3 },
    condition: 'night',
    glow: '#6fd8ff',
    look: {
      shape: 'jellyfish',
      proportions: [0.75, 1.35, 0.75],
      color: '#c9f1ff',
      accent: '#ffffff',
      tail: '#8fe0ff',
      pattern: 'none',
    },
    hint: '一颗细长的小水珠，身上有一排排彩虹光在跑。',
    observation: '栉水母身上有八排小梳子一样的纤毛，划动的时候像彩虹光一路跑过去。',
    tip: '水母软软的，几乎不挣扎：一直按住收线就能拉上来。',
  },
  {
    id: 'immortal-jelly',
    name: '灯塔水母',
    rarity: 'rare',
    sizeCm: [1, 2],
    strength: 0.3,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 1 },
    condition: 'night',
    glow: '#ff7a7a',
    behavior: 'glider',
    look: {
      shape: 'jellyfish',
      proportions: [0.55, 0.6, 0.55],
      color: '#e8f0ff',
      accent: '#ffffff',
      tail: '#ff9a9a',
      pattern: 'none',
    },
    hint: '一颗指甲盖大的小红灯，在黑黑的水里一明一暗。',
    observation:
      '灯塔水母只有指甲盖那么大，它长大以后还能变回小时候的样子，所以大家叫它“永生水母”。',
  },
  // ——— 发光湾补满到 6 种（内容扩充 4）：一种水母、一种会发光的小鱿鱼，都只在夜里 ———
  {
    id: 'alarm-jelly',
    name: '警报水母',
    rarity: 'rare',
    sizeCm: [8, 20],
    strength: 0.3,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 1.5 },
    condition: 'night',
    glow: '#3d7bff',
    look: {
      shape: 'jellyfish',
      proportions: [1.05, 0.85, 1.05],
      color: '#b0283a',
      accent: '#ff9a9a',
      tail: '#7a1426',
      pattern: 'none',
    },
    hint: '黑黑的水里，一圈蓝光忽然转起来，像警车上的灯。',
    observation:
      '警报水母住在很深的海里，身子是暗红色的。有坏蛋来咬它，它就转着圈闪蓝光，好像在喊“快来帮忙！”，把更大的鱼招过来，吓跑坏蛋。',
    tip: '它几乎不挣扎，一直按住收线就行。难的是遇见它：多在发光湾抛几竿。',
  },
  {
    id: 'firefly-squid',
    name: '萤火鱿',
    rarity: 'uncommon',
    sizeCm: [5, 8],
    strength: 0.6,
    behavior: 'darter',
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 2.5 },
    condition: 'night',
    glow: '#4aa8ff',
    look: {
      shape: 'cuttlefish',
      proportions: [1.2, 0.8, 0.85],
      color: '#3a4a8a',
      accent: '#8fd0ff',
      tail: '#2c3a70',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '水面下一大片蓝色的小点点，一闪一闪地亮。',
    observation:
      '萤火鱿只有手指那么长，身上长着好多会发蓝光的小灯。春天的夜里，它们成千上万地浮上来，把海面照成一片蓝。',
    tip: '它会喷水掉头：冲到一半突然换方向，盯着提示跟着换边。',
  },
  // ——— 清晨、黄昏才出来的鱼（内容扩充 5）：太阳刚出来、快下山的时候最热闹 ———
  {
    id: 'parrotfish',
    name: '鹦嘴鱼',
    rarity: 'uncommon',
    sizeCm: [25, 60],
    strength: 0.7,
    zones: { shallow: 1.5, reef: 3, drop: 0, open: 0 },
    condition: 'dawn',
    look: {
      shape: 'fish',
      body: 'parrot',
      proportions: [1, 1.1, 1.1],
      color: '#3cc0a8',
      accent: '#f28fb5',
      tail: '#e58ab0',
      pattern: 'spots',
      patternCount: 5,
    },
    hint: '太阳刚出来，礁坪上传来“咔嚓咔嚓”啃珊瑚的声音。',
    observation:
      '鹦嘴鱼的牙长成一张硬硬的“鸟嘴”，专门啃珊瑚上的藻。它吃进去的珊瑚渣会变成细细的白沙——海滩上好多沙子都是它做的！晚上它还会吐个泡泡被窝把自己包起来睡觉。',
    tip: '它早上才出来吃早饭：天一亮就去礁坪。收线时它不太闹，一直按住就好。',
  },
  {
    id: 'tarpon',
    name: '大海鲢',
    rarity: 'rare',
    sizeCm: [80, 200],
    strength: 1.15,
    behavior: 'darter',
    zones: { shallow: 0, reef: 0, drop: 0.8, open: 1 },
    condition: 'dawn',
    look: {
      shape: 'salmon',
      proportions: [1.5, 1.05, 1.1],
      color: '#d3dde2',
      accent: '#5f7d8c',
      tail: '#8fa3ad',
      pattern: 'back',
    },
    hint: '清晨的深水里，一道大大的银光跃出水面。',
    observation:
      '大海鲢浑身是一片片像银币那么大的鳞，被钓住会一次次跳出水面，所以大家叫它“银色的王”。',
    tip: '它会突然掉头：冲到一半换方向时，跟着提示马上换边。',
  },
  {
    id: 'red-snapper',
    grounds: { rig: 3 },
    name: '红鲷鱼',
    rarity: 'uncommon',
    sizeCm: [25, 70],
    strength: 0.85,
    zones: { shallow: 0, reef: 2, drop: 2.5, open: 0 },
    condition: 'dusk',
    look: {
      shape: 'fish',
      body: 'snapper',
      proportions: [1.05, 1.15, 1],
      color: '#e2584a',
      accent: '#f5b0a0',
      tail: '#c8433a',
      pattern: 'back',
    },
    hint: '太阳快下山时，断崖边游过一条红通通的鱼，和晚霞一个颜色。',
    observation: '红鲷鱼的身子红得发亮，傍晚天色变暗的时候，它们就从礁石缝里出来找吃的。',
    tip: '黄昏才出来：太阳快下山时去断崖边。它力气不小，鱼冲的时候记得顶住。',
  },
  {
    id: 'eagle-ray',
    name: '斑点鹰鳐',
    rarity: 'rare',
    sizeCm: [80, 250],
    strength: 1.2,
    behavior: 'glider',
    // 大鱼不进浅滩和礁坪（大鱼的「慢慢往下拖」预告只在深水出现，见 fishingBitePreview.test）。
    zones: { shallow: 0, reef: 0, drop: 1.5, open: 1 },
    condition: 'dusk',
    look: {
      shape: 'ray',
      proportions: [0.8, 1, 0.8],
      color: '#2c3a4a',
      accent: '#f2f2ea',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '黄昏时，断崖边一只满身白点点的“大鸟”扇着翅膀飞过。',
    observation:
      '斑点鹰鳐的背上撒满了白点点，游起来像在水里飞的鸟。傍晚它会游到浅浅的沙地上，用尖尖的嘴挖贝壳吃。',
    tip: '它一冲就冲很久：一直往反方向顶住，耐心等它冲完。',
  },
  {
    id: 'mackerel',
    name: '鲭鱼',
    rarity: 'common',
    sizeCm: [20, 45],
    strength: 0.6,
    zones: { shallow: 0, reef: 0, drop: 3, open: 2.5 },
    condition: 'dusk',
    look: {
      shape: 'fish',
      body: 'sardine',
      proportions: [1.2, 0.8, 0.85],
      color: '#7fb3c2',
      accent: '#1f3f5c',
      tail: '#5c8ea0',
      pattern: 'bands',
      patternCount: 8,
    },
    hint: '黄昏时，深水里一大群带着虎皮条纹的鱼在追小鱼。',
    observation:
      '鲭鱼的背上有一道道弯弯的深色条纹，像老虎一样。傍晚它们成群地追着小鱼跑，海面都被搅得哗哗响。',
    tip: '黄昏一大群一大群地来，很好钓：太阳快下山时去深水多抛几竿。',
  },
  {
    id: 'rig-trevally',
    name: '间鲹',
    rarity: 'uncommon',
    sizeCm: [35, 90],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { rig: 3 },
    behavior: 'darter',
    look: {
      shape: 'fish',
      body: 'sardine',
      proportions: [1.25, 0.85, 1],
      color: '#8baeb6',
      accent: '#dbe6dc',
      pattern: 'back',
    },
    hint: '废弃钻井平台的钢柱附近。',
  },
  {
    id: 'rig-black-bream',
    name: '黑鲷',
    rarity: 'common',
    sizeCm: [20, 50],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { rig: 4 },
    look: {
      shape: 'fish',
      body: 'snapper',
      proportions: [0.95, 1.15, 1],
      color: '#46545a',
      accent: '#a7b0a7',
      pattern: 'back',
    },
    hint: '废弃钻井平台的钢柱附近。',
  },
  {
    id: 'rig-striped-grunt',
    name: '条纹石鲈',
    rarity: 'uncommon',
    sizeCm: [25, 55],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { rig: 3 },
    look: {
      shape: 'fish',
      body: 'grouper',
      proportions: [1, 1.1, 1],
      color: '#e8bc4b',
      accent: '#493d30',
      pattern: 'bands',
    },
    hint: '废弃钻井平台的钢柱附近。',
  },
  {
    id: 'rig-scorpionfish',
    name: '锈斑鲉',
    rarity: 'rare',
    sizeCm: [20, 45],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { rig: 1 },
    behavior: 'clinger',
    look: {
      shape: 'fish',
      body: 'grouper',
      proportions: [0.9, 1.15, 1.15],
      color: '#a3543b',
      accent: '#613d32',
      pattern: 'spots',
    },
    hint: '废弃钻井平台的钢柱附近。',
  },
  {
    id: 'rig-blue-sardine',
    name: '青鳞鱼',
    rarity: 'common',
    sizeCm: [10, 25],
    strength: 0.8,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { rig: 4 },
    look: {
      shape: 'fish',
      body: 'sardine',
      proportions: [0.85, 0.75, 0.8],
      color: '#3f9e9c',
      accent: '#b8d8c9',
      pattern: 'back',
    },
    hint: '废弃钻井平台的钢柱附近。',
  },
  {
    id: 'rig-lobster', name: '大龙虾', rarity: 'rare', sizeCm: [35, 85], strength: 1.05,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 }, grounds: { rig: 1 }, behavior: 'clinger',
    look: { shape: 'fish', body: 'lobster', proportions: [1, 1, 1], color: '#ab4431', accent: '#d27a52', tail: '#e39b66', pattern: 'none' },
    hint: '废弃钻井平台的钢柱缝里，藏着长触角和一对大钳子。', observation: '大龙虾挥着长长的触角，在钢柱和石头的缝隙里寻找食物。',
  },
  {
    id: 'rig-king-crab', name: '帝王蟹', rarity: 'rare', sizeCm: [45, 120], strength: 1.25,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 }, grounds: { rig: 0.8 }, behavior: 'heavy',
    look: { shape: 'fish', body: 'king-crab', proportions: [1, 1, 1], color: '#a45137', accent: '#e4a273', tail: '#d88459', pattern: 'none' },
    hint: '废弃钻井平台柱脚下，一只长腿大蟹慢慢走过。', observation: '帝王蟹有坚硬的甲壳和长长的腿，抬起钳子时看起来威风极了。',
  },
  {
    id: 'box-jellyfish', name: '箱水母', rarity: 'rare', sizeCm: [15, 35], strength: 0.35,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 }, grounds: { glow: 1.2 }, condition: 'night', behavior: 'glider', glow: '#82d5ee',
    look: { shape: 'jellyfish', body: 'box-jelly', proportions: [1, 1, 1], color: '#90ccce', accent: '#c8f4e8', tail: '#b5eee9', pattern: 'none' },
    hint: '夜晚的发光湾，方方的伞下垂着细长的触手。', observation: '箱水母的伞近似方形，角上长着触手。现实中的箱水母有危险，不要触摸。',
  },
  {
    id: 'glowing-bream', name: '发光鲷', rarity: 'uncommon', sizeCm: [18, 45], strength: 0.75,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 }, grounds: { glow: 2 }, condition: 'night', glow: '#56e8cb',
    look: { shape: 'fish', body: 'snapper', proportions: [1, 1.1, 1], color: '#2a8f91', accent: '#9cf3ce', tail: '#6de1c6', pattern: 'spots' },
    hint: '发光湾的夜水里，一条青绿色的小鱼闪着光。', observation: '这条发光鲷是游戏里的想象生物，身上的亮点像一串小星星。', tip: '夜里去发光湾，鱼儿冲向哪边就朝反方向拉。',
  },
  {
    id: 'oarfish', name: '皇带鱼', rarity: 'rare', sizeCm: [150, 450], strength: 1.2,
    zones: { shallow: 0, reef: 0, drop: 0.25, open: 0.7 }, behavior: 'glider',
    look: { shape: 'fish', body: 'oarfish', proportions: [1.6, 1, 1], color: '#b8cbd0', accent: '#7d929e', tail: '#cf5b53', pattern: 'spots' },
    hint: '外海深处，一条银色长带顶着红色的鳍。', observation: '皇带鱼的身体像银色长带，头顶有鲜红的长鳍条。',
  },
  {
    id: 'gulper-eel', name: '吞噬鳗', rarity: 'rare', sizeCm: [45, 100], strength: 0.95,
    zones: { shallow: 0, reef: 0, drop: 0.25, open: 0.65 }, behavior: 'darter',
    look: { shape: 'fish', body: 'gulper-eel', proportions: [1.25, 1, 1], color: '#343451', accent: '#7a7293', tail: '#ec86a7', pattern: 'none' },
    hint: '外海深水里，长尾巴前面是一张大大的嘴。', observation: '吞噬鳗有一张能张得很大的嘴，身后拖着细长的尾巴。',
  },
  {
    id: 'siphonophore', name: '管水母', rarity: 'rare', sizeCm: [60, 200], strength: 0.35,
    zones: { shallow: 0, reef: 0, drop: 0.3, open: 0.7 }, behavior: 'glider',
    look: { shape: 'jellyfish', body: 'siphonophore', proportions: [1, 1, 1], color: '#a0cad0', accent: '#ddf4e3', tail: '#9cddd5', pattern: 'none' },
    hint: '深水里飘过一串细细的、像小灯笼一样的身影。', observation: '管水母由许多相互协作的小个体组成，连成一条长长的群体。',
  },

]

/** 这种鱼此刻能不能出现（条件鱼只在夜里 / 雨天 / 清晨 / 黄昏）。 */
export function speciesActive(species: FishSpecies, conditions: FishingConditions): boolean {
  if (species.condition === 'night') return conditions.night
  if (species.condition === 'rain') return conditions.rain
  if (species.condition === 'dawn') return conditions.dawn === true
  if (species.condition === 'dusk') return conditions.dusk === true
  return true
}

/** `#rrggbb` → 色相（度）、饱和度、亮度（0～1）。只给异色配色判断「本来是不是金黄色」用。 */
function hsl(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  const r = ((value >> 16) & 255) / 255,
    g = ((value >> 8) & 255) / 255,
    b = (value & 255) / 255
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h =
    max === r
      ? ((g - b) / d + (g < b ? 6 : 0)) * 60
      : max === g
        ? ((b - r) / d + 2) * 60
        : ((r - g) / d + 4) * 60
  return [h, s, l]
}

/** 异色的三套配色：金色（大多数）、樱粉（本来就是金黄色的鱼）、金水母。 */
const SHINY_PALETTES = {
  gold: { color: '#f3c54a', accent: '#a8621c', plain: '#ffe9a6', tail: '#ffdb6e' },
  rose: { color: '#f7a8cf', accent: '#8a3d78', plain: '#ffe1f0', tail: '#ffc4e1' },
  jelly: { color: '#ffe08a', accent: '#fff6d8', plain: '#fff6d8', tail: '#ffbf3d' },
} as const

const shinyLooks = new WeakMap<FishLook, FishLook>()

/**
 * 异色版的长相（内容扩充 1）：**只换颜色**，形状、比例、花纹、鳍都不变——模型的颜色是每个实例
 * 自己的顶点属性（`setLook`），所以不加材质、不加面。本来就是金黄色的鱼（蝴蝶鱼、箱鲀……）换成
 * 樱粉色，免得异色和原色看不出区别。同一种鱼总是同一个对象（举鱼的模型按对象判断换没换鱼）。
 */
export function shinyLook(look: FishLook): FishLook {
  let shiny = shinyLooks.get(look)
  if (shiny) return shiny
  const [hue, saturation, lightness] = hsl(look.color)
  const golden = hue >= 35 && hue <= 70 && saturation > 0.35 && lightness > 0.3 && lightness < 0.9
  const palette =
    look.shape === 'jellyfish'
      ? SHINY_PALETTES.jelly
      : golden
        ? SHINY_PALETTES.rose
        : SHINY_PALETTES.gold
  shiny = {
    ...look,
    color: palette.color,
    accent: look.pattern === 'none' ? palette.plain : palette.accent,
    tail: palette.tail,
  }
  shinyLooks.set(look, shiny)
  return shiny
}

export const RARITY_LABELS: Record<FishingRarity, string> = {
  common: '普通',
  uncommon: '少见',
  rare: '稀有',
}

export const FISHING_TUNING = {
  /** 钓点涟漪圈半径。 */
  spotRadius: 3.5,
  /** 小艇离钓点中心多近、多慢才能抛竿。 */
  readyDistance: 10.5,
  readySpeed: 0.4,
  /**
   * 图鉴里还没有的鱼，咬钩权重乘这个倍数（钓到过就恢复正常）。
   * 2026-11-03 用户图鉴数据：177 条钓获里 5 种鱼还没见过，小朋友越到后面越挫败；
   * 模拟集齐 28 种的钓获数中位 337 → 约 100。
   */
  unseenBoost: 3,
  /** 同时存在的钓点数、每个钓点有几条鱼、钓点多久不钓会换地方（秒）。 */
  activeSpots: 5,
  fishPerSpot: 4,
  spotLifetime: 240,
  /** 抛竿最远距离：力度 1 = 抛出这么远。 */
  castReach: 13.5,
  /** 力度最小值：船就停在圈心上时也得把饵抛出去一点。 */
  minPower: 0.1,
  /**
   * 力度条往返一趟的秒数。更远的抛距配合放慢游标与更宽的完美区域，
   * 保持玩家能看清并操作。
   */
  powerPeriod: 3.4,
  /** 落点离圈心多近算「完美抛竿」。 */
  perfectRadius: 1.6,
  /** 完美抛竿：等鱼更快、咬钩窗口更宽、稀有鱼权重更高。 */
  perfectWaitScale: 0.65,
  perfectRareBoost: 1.6,
  /** 等鱼：真咬钩前的秒数区间、真咬窗口。 */
  waitSeconds: [2.5, 6] as const,
  /**
   * 咬钩预告（规划 1.13.0 T3）：鱼在抛竿时就定了，假咬的样子暗示它多大——小鱼快速轻点两下、
   * 中鱼正常点一下、大鱼慢慢往下拖一下。只暗示大小、不暗示是哪种鱼；**真咬（整个沉下去 +
   * 橙红圈）三档一样**，是唯一的「该提竿了」。每竿都有预告（原来 0～2 次随机、所有鱼一样）。
   * `gap` 是连点两下之间的空隙。最后一下假咬结束离真咬至少 `nibbleClearance` 秒，免得连成一片。
   */
  nibbles: {
    small: { kind: 'tap', count: 2, seconds: 0.15, gap: 0.14 },
    medium: { kind: 'dip', count: 1, seconds: 0.35, gap: 0 },
    large: { kind: 'drag', count: 1, seconds: 0.7, gap: 0 },
  },
  nibbleClearance: 0.45,
  biteWindow: 1.2,
  perfectBiteWindow: 1.5,
  /** 咬钩后这么多秒内提竿算「完美提竿」：收线进度先拿一截，第一次挣扎来得晚一些。 */
  strikePerfectSeconds: 0.45,
  strikeHeadStart: 0.12,
  strikeStruggleDelay: 0.8,
  /**
   * 收线：按住时进度/秒（一条鱼约 4.8 秒收满）；挣扎时打折。
   * 2026-10-27 第二轮试玩「试了几次都没成功」：原来 0.15，而且光按住不松手 6.2 秒就断线、
   * 收满却要 6.7 秒——不松手必断。改成只有鱼冲的时候张力才会涨。
   */
  reelRate: 0.21,
  struggleReelPenalty: 0.55,
  /**
   * 张力：鱼不挣扎时按住收线，张力停在 `tensionHold` 这一档（绷着但安全），以 `tensionSettle`
   * 的速度靠过去——光按住 F 永远不会断线。鱼冲时额外上涨（乘鱼的力度）；松手回落。
   */
  tensionHold: 0.3,
  tensionSettle: 1.5,
  struggleTensionRise: 0.8,
  tensionFall: 0.55,
  /** 松手且鱼在挣扎时，进度被拉回多少/秒（乘鱼的力度）。 */
  slackLoss: 0.05,
  /**
   * 挣扎时鱼往画面左或右冲。往反方向拉竿（按住 A/← 或 D/→）就是「顶住」：
   * 挣扎带来的张力只涨这么多倍、收线几乎不打折、松手也不被拖回；
   * 顺着鱼的方向拉反而张力涨得更快。
   */
  counterTensionScale: 0.25,
  counterReelPenalty: 0.15,
  wrongWayTensionScale: 1.4,
  /** 挣扎的间隔与持续（秒，持续再乘鱼的力度）。 */
  struggleGap: [1.2, 2.8] as const,
  struggleLength: [0.6, 1.2] as const,
  /** 结果卡片自己消失前停留的秒数（玩家也可以直接开船走）。 */
  resultSeconds: 8,
  /**
   * 软失败（规划 1.13.0 T1）：真咬钩之后连续失败（断线、慢了一步）这么多次，下一竿悄悄放宽——
   * 咬钩窗口多给一截、挣扎时张力涨得慢一些。钓到一条就恢复；只有一档，不叠加；不碰选鱼概率。
   * 太容易就把 `assistAfterFails` 调到 3。
   */
  assistAfterFails: 2,
  assistBiteWindow: 0.4,
  assistTensionScale: 0.85,
  /** 断线时收线进度过了这一档，结果卡片说「差一点！」。 */
  nearMissProgress: 0.7,
  /**
   * 鱼的性格（规划 1.13.0 T2）：同一套按键，不同的鱼挣扎起来不一样。没写性格的鱼走原来的
   * 挣扎（`default`，逐帧不变）。所有倍数都乘在原来的参数上。
   *
   * 硬约束 R1：**按住收线、每次鱼冲都顶对方向，任何性格都不会断线**（单测守着）。
   *
   * - `glider` 滑翔（蝠鲼）：冲得少但很长，一次冲到底不换方向，张力涨得慢——耐心顶住。
   * - `clinger` 扒底（章鱼）：一直按住超过 `clampAfter` 秒就扒住礁石，收线停住 `clampSeconds`
   *   秒（张力不涨，只是白耗时间）；松手 `releaseSeconds` 秒立刻松开——按一下、松一下。
   * - `darter` 急转（黄鳍金枪鱼）：一次冲里会突然掉头 1～2 次——及时换方向。
   * - `heavy` 沉重（大青鲨）：很少冲，但一冲张力涨得很快——必须顶对。
   *
   * `grace`：每次开冲、每次掉头之后这么多秒内，不管玩家往哪拉，张力都按「顶住」算——
   * 孩子要有反应时间，换向不能直接变成断线。
   */
  behaviors: {
    glider: { lengthScale: 1.8, gapScale: 1.5, riseScale: 0.6, grace: 0 },
    clinger: {
      lengthScale: 1,
      gapScale: 1,
      riseScale: 0.7,
      grace: 0,
      clampAfter: 1.5,
      clampSeconds: 2.5,
      releaseSeconds: 0.4,
    },
    darter: { lengthScale: 1.1, gapScale: 1, riseScale: 1, grace: 0.25, reversals: [1, 2] },
    heavy: { lengthScale: 0.8, gapScale: 1.6, riseScale: 1.4, grace: 0.25 },
  },
  /**
   * 鱼汛（规划 1.13.0 T5）：换钓点时偶尔刷出一个「今天运气特别好」的钓点——鱼多、上钩快、
   * 一会儿就散。同时最多一个；开局 `frenzyGraceSeconds` 秒内不出（新玩家先认识普通钓点）。
   * **不改选鱼概率**：多的是数量和节奏，不是稀有鱼。
   */
  frenzyChance: 0.08,
  frenzyFish: 8,
  frenzyWaitScale: 0.6,
  frenzyLifetime: 90,
  frenzyGraceSeconds: 300,
  /**
   * 怪东西（T6）：每竿有这么大概率钓上来的不是鱼，而是漂流瓶、旧靴子、小宝箱。收线不挣扎。
   * 漂流瓶里的纸条指向一座布景岛边上的宝物：开船停过去（`treasureRadius` 以内）就找到了。
   *
   * 2026-11-03 用户试玩：原来 0.04、漂流瓶占一半，平均 47 竿才一个瓶子，太慢；要 10～15 竿一个。
   * 总概率只提到 0.12（约 8 竿一样怪东西，不挤掉太多鱼），还有宝物没找到时漂流瓶的权重
   * 再乘 `bottleBoost`（占怪东西的约四分之三）——约 11～12 竿一个瓶子。宝物都找到了就恢复。
   */
  oddityChance: 0.12,
  bottleBoost: 3,
  treasureRadius: 4.5,
  /** 找到宝物的卡片停留秒数（开船走也会收起）。 */
  foundSeconds: 7,
  /** 按鱼的尺寸上限分小 / 中 / 大三档（cm）：咬钩预告与挥杆日志都用它。 */
  sizeClassBounds: [40, 120] as const,
  /**
   * 异色（闪光）版（内容扩充 1）：钓上来的鱼有这么大概率是金色 / 粉色的异色版。只改颜色、
   * 不改模型和挣扎；怪东西和小收藏不出异色。图鉴里每种鱼一个「异色」小格，钓到过就点亮。
   */
  shinyChance: 0.03,
  /**
   * 小收藏（内容扩充 3）：贝壳、海玻璃、海星……每竿有这么大概率捞上来一件。
   * 切在怪东西那一段（`oddityChance`）后面，不改漂流瓶的节奏（仍约 11～12 竿一个），
   * 只从鱼里让出 3%。收线不挣扎，记进图鉴「小收藏」那一页。
   */
  keepsakeChance: 0.03,
  /**
   * 清晨 / 黄昏的钟点（内容扩充 5）：和顶部时间刻度尺的时段对齐——「破晓」「清晨」算清晨，
   * 「黄昏」「暮色」算黄昏，所以把时间钉在这几档上，对应的鱼就会出来。
   * 黄昏和夜里有一段重叠（傍晚七点前后），那时两种鱼都可能咬钩。
   */
  dawnHours: [5, 9] as const,
  duskHours: [17, 19.5] as const,
} as const

/**
 * 挥杆日志里的 `app_version`：**改了 `FISHING_TUNING`、选鱼权重或挣扎规则就改这个**，
 * 这样云端数据能按调参前后分开看。
 */
export const FISHING_LOG_REVISION = '1.15.0-b1'

export type FishSizeClass = 'small' | 'medium' | 'large'

export type NibbleKind = 'tap' | 'dip' | 'drag'

export type FishBehavior = 'default' | keyof typeof FISHING_TUNING.behaviors

/** 图鉴里的「钓法小贴士」：钓到过这种鱼才显示。 */
export const BEHAVIOR_TIPS: Record<Exclude<FishBehavior, 'default'>, string> = {
  glider: '它一冲就冲很久，方向不变：一直往反方向顶住，耐心等它冲完。',
  clinger: '一直按着收线，它会扒住礁石不动。松开一下再按，它就松手了。',
  darter: '冲到一半会突然掉头：盯着提示，跟着换方向。',
  heavy: '很少冲，但一冲力气特别大：一定要往反方向顶住。',
}

export function sizeClassOf(species: Pick<FishSpecies, 'sizeCm' | 'sizeClass'>): FishSizeClass {
  if (species.sizeClass) return species.sizeClass
  const [small, large] = FISHING_TUNING.sizeClassBounds
  const max = species.sizeCm[1]
  return max < small ? 'small' : max <= large ? 'medium' : 'large'
}

const DAYTIME: FishingConditions = { night: false, rain: false }

/**
 * 按水域、是否完美抛竿和此刻的昼夜天气挑一种鱼；`roll` 是 [0, 1) 的随机数。
 * 条件鱼（狮子鱼、翻车鲀）不在它的条件下时权重为 0。
 */
export function pickSpecies(
  zone: FishingZone,
  perfect: boolean,
  roll: number,
  conditions: FishingConditions = DAYTIME,
  /** 图鉴里已有的鱼 id；没钓到过的鱼权重乘 `unseenBoost`。不传 = 不加成。 */
  collected?: ReadonlySet<string>,
  /** 钓点在某个钓场里（规划 1.14.0）：有一部分几率抽这个钓场独有的鱼。 */
  ground?: GroundId,
): FishSpecies {
  const boost = (species: FishSpecies) =>
    (perfect && species.rarity === 'rare' ? FISHING_TUNING.perfectRareBoost : 1) *
    (collected && !collected.has(species.id) ? FISHING_TUNING.unseenBoost : 1)
  const draw = (weights: number[], list: readonly FishSpecies[], at: number): FishSpecies => {
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    let threshold = at * total
    for (let i = 0; i < list.length; i++) {
      threshold -= weights[i]!
      if (threshold < 0 && weights[i]! > 0) return list[i]!
    }
    return list[weights.findIndex((weight) => weight > 0)]!
  }
  // 钓场里：先按 `exclusiveChance` 决定抽独有的鱼还是这片水原来的鱼；同一个 roll 切开用，
  // 不多抽随机数。
  if (ground) {
    const exclusive = FISH_SPECIES.filter(
      (species) => (species.grounds?.[ground] ?? 0) > 0 && speciesActive(species, conditions),
    )
    const chance = GROUNDS.find((item) => item.id === ground)?.exclusiveChance ?? 0
    if (exclusive.length && roll < chance)
      return draw(
        exclusive.map((species) => species.grounds![ground]! * boost(species)),
        exclusive,
        roll / chance,
      )
    if (exclusive.length) roll = (roll - chance) / (1 - chance)
  }
  const weights = FISH_SPECIES.map((species) =>
    speciesActive(species, conditions) ? species.zones[zone] * boost(species) : 0,
  )
  return draw(weights, FISH_SPECIES, roll)
}

/**
 * 跟船鱼（规划 1.15.0 §12.4）：货轮边的钓点钓到的鱼。**不新建鱼种**，从现有鱼池里挑爱跟着
 * 漂浮物、大船走的外海鱼——鬼头刀（出了名地爱聚在漂浮物底下）、沙丁鱼群、黄鳍金枪鱼、金枪鱼、
 * 黄昏的鲭鱼，偶尔一条跟船的大青鲨。权重只在这几种之间比；条件鱼照旧只在它的时段出。
 */
export const FREIGHTER_FISH: Readonly<Record<string, number>> = {
  'mahi-mahi': 4,
  'silver-sardine': 3,
  'yellowfin-tuna': 2,
  tuna: 1.5,
  mackerel: 2.5,
  'blue-shark': 0.6,
}

/** 货轮边的钓点挑一种鱼：`FREIGHTER_FISH` 的权重，加上完美抛竿和新鱼加成（同 `pickSpecies`）。 */
export function pickFreighterSpecies(
  perfect: boolean,
  roll: number,
  conditions: FishingConditions = DAYTIME,
  collected?: ReadonlySet<string>,
): FishSpecies {
  const pool = FISH_SPECIES.filter(
    (species) => (FREIGHTER_FISH[species.id] ?? 0) > 0 && speciesActive(species, conditions),
  )
  const weights = pool.map(
    (species) =>
      FREIGHTER_FISH[species.id]! *
      (perfect && species.rarity === 'rare' ? FISHING_TUNING.perfectRareBoost : 1) *
      (collected && !collected.has(species.id) ? FISHING_TUNING.unseenBoost : 1),
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let left = roll * total
  for (let i = 0; i < pool.length; i++) if ((left -= weights[i]!) < 0) return pool[i]!
  return pool[pool.length - 1]!
}

const ZONE_ORDER: readonly FishingZone[] = ['shallow', 'reef', 'drop', 'open']
const CONDITION_LABELS: Record<FishCondition, string> = {
  night: '只在夜里',
  rain: '只在雨天',
  dawn: '只在清晨',
  dusk: '只在黄昏',
}

/**
 * 钓上来的怪东西（规划 1.13.0 T6）。按 `FishSpecies` 的样子写，收线、举起来、日志都当一条
 * 「鱼」走；`oddity: true` 让它不挣扎、不进鱼的图鉴进度、不吃新鱼加成。`zones` 是相对权重
 * （哪片水都可能捞到）；咬钩预告统一走中档，免得让人以为是条小鱼。
 */
export const ODDITIES: readonly FishSpecies[] = [
  {
    id: 'drift-bottle',
    name: '漂流瓶',
    rarity: 'uncommon',
    sizeCm: [22, 30],
    strength: 0.3,
    zones: { shallow: 5, reef: 5, drop: 5, open: 5 },
    look: {
      shape: 'bottle',
      proportions: [1, 1, 1],
      color: '#6fae95',
      accent: '#f3e6c4',
      pattern: 'none',
    },
    hint: '海上漂来漂去，里面好像塞着一张纸条。',
    observation: '瓶子里的纸条画着一座小岛：照着它开船过去，岸边浅水里藏着东西。',
    sizeClass: 'medium',
    oddity: true,
  },
  {
    id: 'old-boot',
    name: '旧靴子',
    rarity: 'common',
    sizeCm: [26, 34],
    strength: 0.3,
    zones: { shallow: 3, reef: 3, drop: 3, open: 3 },
    look: {
      shape: 'boot',
      proportions: [1, 1, 1],
      color: '#6b4a2f',
      accent: '#2f2620',
      pattern: 'none',
    },
    hint: '不知道是谁掉进海里的，泡得软软的。',
    sizeClass: 'medium',
    oddity: true,
  },
  {
    id: 'small-chest',
    name: '小宝箱',
    rarity: 'rare',
    sizeCm: [30, 45],
    strength: 0.3,
    zones: { shallow: 1, reef: 1, drop: 2, open: 2 },
    look: {
      shape: 'chest',
      proportions: [1, 1, 1],
      color: '#9a6a3a',
      accent: '#e2b84b',
      pattern: 'none',
    },
    hint: '沉甸甸的，晃一晃里面叮当响。',
    sizeClass: 'medium',
    oddity: true,
  },
]

/**
 * 小收藏（内容扩充 3）：贝壳、海玻璃、海星、海螺……按 `FishSpecies` 的样子写，收线、举起来、
 * 日志都当一条「鱼」走；`oddity: true` 让它不挣扎、不出异色、不吃新鱼加成，`keepsake: true`
 * 让它记进「小收藏」那一页（`collection_id = 'keepsakes'`）。
 *
 * `zones` 是相对权重（只在小收藏里比）；有几件只在深水、外海，或只在某个钓场（`grounds`）才有，
 * 要开船去找。抽中小收藏的几率是 `FISHING_TUNING.keepsakeChance`。
 */
const KEEPSAKE_ITEMS: readonly Omit<FishSpecies, 'oddity' | 'keepsake' | 'sizeClass'>[] = [
  {
    id: 'cowrie',
    name: '宝贝螺',
    rarity: 'common',
    sizeCm: [2, 8],
    strength: 0.2,
    zones: { shallow: 4, reef: 2, drop: 0, open: 0 },
    look: {
      shape: 'cowrie',
      proportions: [1, 1, 1],
      color: '#e9c99a',
      accent: '#7a4f2e',
      pattern: 'none',
    },
    hint: '浅浅的沙地上，一颗亮晶晶的小圆壳。',
    observation: '宝贝螺的壳又圆又滑，像涂了一层油。以前有人把它当钱用呢！',
  },
  {
    id: 'scallop-shell',
    name: '扇贝壳',
    rarity: 'common',
    sizeCm: [5, 15],
    strength: 0.2,
    zones: { shallow: 3, reef: 3, drop: 1, open: 0 },
    look: {
      shape: 'scallop',
      proportions: [1, 1, 1],
      color: '#f19a6b',
      accent: '#fbe1c8',
      pattern: 'none',
    },
    hint: '一把橘红色的小扇子，躺在礁石边。',
    observation: '扇贝的壳上有一道道放射的棱。活着的扇贝会一开一合地「拍」水游泳。',
  },
  {
    id: 'green-sea-glass',
    name: '绿海玻璃',
    rarity: 'common',
    sizeCm: [2, 6],
    strength: 0.2,
    zones: { shallow: 2, reef: 2, drop: 2, open: 2 },
    look: {
      shape: 'sea-glass',
      proportions: [1, 1, 1],
      color: '#8fd1a8',
      accent: '#e6fff0',
      pattern: 'none',
    },
    hint: '哪里都可能捞到：一块被海浪磨圆的绿玻璃。',
    observation: '海玻璃本来是碎掉的瓶子，在海里滚了很多很多年，边角都磨圆了，摸起来不扎手。',
  },
  {
    id: 'blue-sea-glass',
    name: '蓝海玻璃',
    rarity: 'uncommon',
    sizeCm: [2, 5],
    strength: 0.2,
    zones: { shallow: 0, reef: 0, drop: 1, open: 1.5 },
    look: {
      shape: 'sea-glass',
      proportions: [1, 1, 1],
      color: '#5fa6e0',
      accent: '#dff1ff',
      pattern: 'none',
    },
    hint: '深一点的水里，藏着一块天蓝色的小石头。',
    observation: '蓝色的海玻璃比绿色的少见多了，找到一块要好好收着。',
  },
  {
    id: 'red-starfish',
    name: '红海星',
    rarity: 'common',
    sizeCm: [8, 25],
    strength: 0.2,
    zones: { shallow: 3, reef: 2, drop: 0, open: 0 },
    look: {
      shape: 'starfish',
      proportions: [1, 1, 1],
      color: '#e5533d',
      accent: '#f7b26a',
      pattern: 'none',
    },
    hint: '浅水里一颗红色的五角星。',
    observation: '海星有五条腕，断了一条还能慢慢长出来。看看完就放回海里吧！',
  },
  {
    id: 'sea-urchin-shell',
    name: '海胆壳',
    rarity: 'uncommon',
    sizeCm: [5, 12],
    strength: 0.2,
    zones: { shallow: 0, reef: 2, drop: 1.5, open: 0 },
    look: {
      shape: 'urchin',
      proportions: [1, 1, 1],
      color: '#c79bd8',
      accent: '#f4e3f7',
      pattern: 'none',
    },
    hint: '礁坪和断崖边，一个圆圆的、带星星点点的小壳。',
    observation: '海胆的刺掉光以后，就剩下这个圆壳。仔细看，顶上的小点点排成了一颗星星。',
  },
  {
    id: 'triton-shell',
    name: '法螺',
    rarity: 'uncommon',
    sizeCm: [15, 40],
    strength: 0.2,
    zones: { shallow: 0, reef: 0, drop: 1.5, open: 1 },
    look: {
      shape: 'conch',
      proportions: [1, 1, 1],
      color: '#e8b98a',
      accent: '#f6d6c0',
      pattern: 'none',
    },
    hint: '断崖外的深水里，一只尖尖的大海螺。',
    observation: '把法螺放到耳朵边，好像能听见海浪的声音。以前的人还把它当喇叭吹。',
  },
  {
    id: 'nautilus-shell',
    name: '鹦鹉螺',
    rarity: 'rare',
    sizeCm: [12, 25],
    strength: 0.2,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0.8 },
    look: {
      shape: 'nautilus',
      proportions: [1, 1, 1],
      color: '#f4ead8',
      accent: '#b5562f',
      pattern: 'none',
    },
    hint: '只在最远最深的外海，一只带火焰条纹的圆壳。',
    observation: '鹦鹉螺的壳里分成一间一间的小房间，它靠往里面充气、放气在海里上上下下。',
  },
  {
    id: 'wreck-coin',
    name: '沉船铜币',
    rarity: 'rare',
    sizeCm: [3, 5],
    strength: 0.2,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { wreck: 3 },
    look: {
      shape: 'coin',
      proportions: [1, 1, 1],
      color: '#c98a3c',
      accent: '#f3d27a',
      pattern: 'none',
    },
    hint: '只在沉船礁：老船上掉下来的东西。',
    observation: '一枚长了绿锈的老铜币，上面的花纹还看得清。它在沉船旁边睡了好多年。',
  },
  {
    id: 'glow-turban',
    name: '夜光螺',
    rarity: 'rare',
    sizeCm: [4, 10],
    strength: 0.2,
    zones: { shallow: 0, reef: 0, drop: 0, open: 0 },
    grounds: { glow: 3 },
    condition: 'night',
    look: {
      shape: 'conch',
      proportions: [1, 1, 1],
      color: '#8ef0d6',
      accent: '#e7fff8',
      pattern: 'none',
    },
    hint: '只在发光湾的夜里：一只泛着青光的小海螺。',
    observation: '夜光螺的壳里面亮闪闪的，像装着一小片月光。发光湾的水把它照得更亮了。',
  },
]
export const KEEPSAKES: readonly FishSpecies[] = KEEPSAKE_ITEMS.map((item) => ({
  ...item,
  // 和怪东西一样，咬钩预告走中档，免得让人以为是条小鱼。
  sizeClass: 'medium',
  oddity: true,
  keepsake: true,
}))

/** 布景岛边上的宝物（T6a）：第 n 个漂流瓶揭开第 n 件还没找到的宝物。顺序 = 揭开的顺序。 */
export interface Treasure {
  id: string
  name: string
  emoji: string
  island: 'palm-crown' | 'reef-rocks' | 'sandbar' | 'bird' | 'lookout'
  /** 宝物点在岛的哪个方向（岛自己坐标里的角度，同 `shorePoint`）。 */
  bearing: number
  /** 漂流瓶里的纸条。 */
  clue: string
  /** 找到时卡片上的话。 */
  found: string
  /** 海图碎片属于哪个钓场（宝物不写）。 */
  ground?: GroundId
}

export const TREASURES: readonly Treasure[] = [
  {
    id: 'golden-coconut',
    name: '金椰子',
    emoji: '🥥',
    island: 'palm-crown',
    bearing: 1.9,
    clue: '纸条上写着：椰冠岛边的浅水里，有一颗会发光的椰子。',
    found: '一颗金灿灿的椰子，在水里一闪一闪。',
  },
  {
    id: 'shipwreck-bell',
    name: '沉船铃铛',
    emoji: '🔔',
    island: 'reef-rocks',
    bearing: 0.4,
    clue: '纸条上写着：礁石滩旁边，海浪底下有叮当、叮当的声音。',
    found: '一口长满小贝壳的铜铃铛，摇一摇还会响。',
  },
  {
    id: 'driftwood-boat',
    name: '小木船',
    emoji: '⛵',
    island: 'sandbar',
    bearing: 3.6,
    clue: '纸条上写着：漂流沙洲边上，搁浅着一只小小的木船。',
    found: '一只手掌大的木头小船，船帆是用树叶做的。',
  },
  {
    id: 'pearl-shell',
    name: '珍珠贝',
    emoji: '🦪',
    island: 'bird',
    bearing: 4.2,
    clue: '纸条上写着：海鸟最多的那座岛，岸边藏着一颗珍珠。',
    found: '一只大贝壳，里面躺着一颗圆圆的珍珠。',
  },
  {
    id: 'old-spyglass',
    name: '旧望远镜',
    emoji: '🔭',
    island: 'lookout',
    bearing: 5.2,
    clue: '纸条上写着：瞭望岛下面的浅水里，有人掉了一只望远镜。',
    found: '一只黄铜望远镜，镜片擦一擦还能看得很远。',
  },
]

/**
 * 钓场（规划 1.14.0）：海上一块有自己名字、自己鱼群的地方。要先集齐 3 片海图碎片才开放
 * （碎片和宝物一样，靠漂流瓶一件一件揭开），第一次开船到那里，钓场才算「到过」。
 */
export type GroundId = 'wreck' | 'glow' | 'rig'

export interface FishingGround {
  id: GroundId
  name: string
  emoji: string
  /** 钓场中心在群岛中心的哪个方向（弧度，`atan2(z - 中心 z, x - 中心 x)`）；位置由地形推导，不手写坐标。 */
  bearing: number
  /** 钓场半径：钓点都落在这个圈里。 */
  radius: number
  /**
   * 离主岛（建造岛）的岸线至少多远，以及从群岛中心往外依次试哪些距离（先试前面的）。
   * 沉船礁要藏得远：不在经营的岛旁边，而是开出去才「突然发现」。
   */
  minHomeDistance: number
  reaches: readonly number[]
  /** 钓场里抽到这个钓场独有的鱼的几率（有独有的鱼时才生效）。 */
  exclusiveChance: number
  /** 只在夜里开放。 */
  night?: boolean
  /** 图鉴里「这片水长什么样」。 */
  guide: string
  /** 第一次开船到达时卡片上的话。 */
  arrival: string
  /** 还没集齐碎片时图鉴里的提示。 */
  hint: string
}

export const GROUNDS: readonly FishingGround[] = [
  {
    id: 'wreck',
    name: '沉船礁',
    emoji: '⚓',
    bearing: 0.92,
    radius: 16,
    // 2026-11-05 用户：沉船礁要离主岛远一些，开出去才有「突然发现」的惊喜。
    minHomeDistance: 75,
    // 钓点圈（半径 13.5）要整个落在软边界 130 以内，所以最远只到 114。
    reaches: [114, 110, 108, 104, 100],
    exclusiveChance: 0.6,
    guide: '远远的海面上露出歪歪的桅杆，水下是一艘长满珊瑚的老船。',
    arrival: '一艘老船沉在这里，船身上长满了珊瑚。听，鱼儿都在船里游来游去！',
    hint: '集齐 3 片海图碎片，海上就会亮起一个新钓场。先捞漂流瓶，照着纸条去找碎片。',
  },
  {
    id: 'glow',
    name: '发光湾',
    emoji: '✨',
    bearing: -2.35,
    radius: 16,
    minHomeDistance: 30,
    reaches: [80, 90, 70, 100, 60, 110],
    exclusiveChance: 0.7,
    night: true,
    guide: '一片夜里会发光的浅湾，水面泛着蓝绿色的光。只有天黑以后才能钓。',
    arrival: '水面上亮起了蓝绿色的光，一闪一闪的，像满天的星星掉进了海里。',
    hint: '先找到沉船礁，再集齐 3 片新的海图碎片。这里要等天黑才开放。',
  },

  {
    id: 'rig',
    name: '废弃钻井平台',
    emoji: '🏗️',
    bearing: -Math.PI,
    radius: 16,
    minHomeDistance: 75,
    reaches: [110, 106, 102, 98, 114, 94],
    exclusiveChance: 0.7,
    guide: '锈红的钢架立在海里，鱼群在柱子附近游动。',
    arrival: '废弃的平台长满了贝类，钢柱旁边藏着好多鱼！',
    hint: '找到发光湾后，继续寻找三片新的海图碎片。',
  },
]

/**
 * 海图碎片：每个钓场 3 片，藏在布景岛边的浅水里。和宝物排在同一条线上——第 n 个漂流瓶
 * 揭开第 n 件还没找到的东西，宝物全找到后才轮到碎片，沉船礁的碎片找齐后才轮到发光湾的。
 */
export const CHART_PIECES: readonly Treasure[] = [
  {
    id: 'chart-wreck-1',
    name: '海图碎片 1/3',
    emoji: '🗺️',
    island: 'palm-crown',
    bearing: 4.4,
    ground: 'wreck',
    clue: '纸条上画着半张海图：椰冠岛的另一边，浅水里压着一角。',
    found: '一角湿漉漉的海图，上面画着一艘歪歪的小船。',
  },
  {
    id: 'chart-wreck-2',
    name: '海图碎片 2/3',
    emoji: '🗺️',
    island: 'reef-rocks',
    bearing: 2.6,
    ground: 'wreck',
    clue: '纸条上画着半张海图：礁石滩背面的浅水里，有张纸在飘。',
    found: '又一角海图，上面画着一道弯弯的虚线。',
  },
  {
    id: 'chart-wreck-3',
    name: '海图碎片 3/3',
    emoji: '🗺️',
    island: 'sandbar',
    bearing: 0.9,
    ground: 'wreck',
    clue: '纸条上画着半张海图：漂流沙洲的东边，最后一角卡在沙里。',
    found: '最后一角！三片拼在一起，海图上有个叉叉。海上亮起了一个新地方！',
  },
  {
    id: 'chart-glow-1',
    name: '海图碎片 1/3',
    emoji: '🗺️',
    island: 'bird',
    bearing: 1.0,
    ground: 'glow',
    clue: '纸条上画着半张海图：鸟岛的南面，海鸟老在那儿打转。',
    found: '一角发着淡淡蓝光的海图。',
  },
  {
    id: 'chart-glow-2',
    name: '海图碎片 2/3',
    emoji: '🗺️',
    island: 'lookout',
    bearing: 2.9,
    ground: 'glow',
    clue: '纸条上画着半张海图：瞭望岛的背面，浅水里有东西在发亮。',
    found: '又一角蓝莹莹的海图，摸上去凉凉的。',
  },
  {
    id: 'chart-glow-3',
    name: '海图碎片 3/3',
    emoji: '🗺️',
    island: 'reef-rocks',
    bearing: 5.0,
    ground: 'glow',
    clue: '纸条上画着半张海图：礁石滩的南边，最后一角漂在水面下。',
    found: '最后一角！三片拼好了，海图上的星星正在一闪一闪。天黑以后去看看吧！',
  },
  {
    id: 'chart-rig-1',
    name: '海图碎片 1/3',
    emoji: '🗺️',
    island: 'palm-crown',
    bearing: 0,
    ground: 'rig',
    clue: '一张旧海图的碎片藏在椰冠岛边的浅水里。',
    found: '海图上画着锈红的钢架和围绕它的鱼群。',
  },
  {
    id: 'chart-rig-2',
    name: '海图碎片 2/3',
    emoji: '🗺️',
    island: 'palm-crown',
    bearing: 2.9670597284,
    ground: 'rig',
    clue: '一张旧海图的碎片藏在椰冠岛边的浅水里。',
    found: '海图上画着锈红的钢架和围绕它的鱼群。',
  },
  {
    id: 'chart-rig-3',
    name: '海图碎片 3/3',
    emoji: '🗺️',
    island: 'bird',
    bearing: 1.8325957146,
    ground: 'rig',
    clue: '一张旧海图的碎片藏在鸟岛边的浅水里。',
    found: '海图上画着锈红的钢架和围绕它的鱼群。',
  },
]

/** 漂流瓶一件一件揭开的顺序：先宝物，后碎片。 */
export const DISCOVERIES: readonly Treasure[] = [...TREASURES, ...CHART_PIECES]

/** 某个钓场的碎片是不是找齐了。 */
export function groundUnlocked(ground: GroundId, found: ReadonlySet<string>): boolean {
  return CHART_PIECES.filter((piece) => piece.ground === ground).every((piece) =>
    found.has(piece.id),
  )
}

/** 第一次开船到钓场时记进收集的 id（和碎片、宝物一样记在 `collection_entries`）。 */
export const groundVisitId = (ground: GroundId) => `ground-${ground}`

export { discoveryCollection } from '../../shared/boatFishing'

/** 宝物所在的岛（图鉴里没找到时的提示：知道往哪找，不剧透是什么）。 */
const TREASURE_ISLANDS: Record<Treasure['island'], string> = {
  'palm-crown': '椰冠岛',
  'reef-rocks': '礁石滩',
  sandbar: '漂流沙洲',
  bird: '鸟岛',
  lookout: '瞭望岛',
}

/** 所有宝物都找到以后，漂流瓶里的纸条。 */
export const LAST_BOTTLE_NOTE = '纸条上画着一个笑脸：这片海的秘密，你都找到啦！'

/**
 * 每片水域在海上长什么样（图鉴里「去哪里找」）：和海床配色的分层对得上（`seabedColor`），
 * 孩子照着水的颜色就能找到地方。
 */
export const ZONE_GUIDES: Record<FishingZone, string> = {
  shallow: '紧挨着小岛、最浅最亮的那一圈水，水底是浅色的沙。',
  reef: '浅滩外面那一圈碧绿色的水，水底有珊瑚。',
  drop: '碧绿突然变成深蓝的那一道边，海底在这里往下掉。',
  open: '离小岛最远、深蓝色的大海。',
}

/** 「礁坪最多，断崖边也有」：按出现权重排，最多列三片。 */
function whereToFind(species: FishSpecies): string {
  const grounds = GROUNDS.filter((ground) => (species.grounds?.[ground.id] ?? 0) > 0)
  if (grounds.length && !ZONE_ORDER.some((zone) => species.zones[zone] > 0))
    return `只在${grounds.map((ground) => ground.name).join('、')}${species.condition ? `（${CONDITION_LABELS[species.condition]}）` : ''}`
  const zones = ZONE_ORDER.filter((zone) => species.zones[zone] > 0).sort(
    (a, b) => species.zones[b] - species.zones[a],
  )
  const [first, ...rest] = zones.map((zone) => ZONE_LABELS[zone])
  const where = rest.length ? `${first}最多，${rest.slice(0, 2).join('、')}也有` : `只在${first}`
  return species.condition ? `${where}（${CONDITION_LABELS[species.condition]}）` : where
}

function catalogEntry(species: FishSpecies) {
  return {
    id: species.id,
    name: species.name,
    rarity: species.rarity,
    look: species.look,
    hint: species.hint,
    observation: species.observation,
    sizeRangeCm: species.sizeCm,
    whereToFind: whereToFind(species),
    ...(species.tip || species.behavior
      ? { tip: species.tip ?? BEHAVIOR_TIPS[species.behavior!] }
      : {}),
    habitats: [
      ...ZONE_ORDER.filter((candidate) => species.zones[candidate] > 0)
        .sort((a, b) => species.zones[b] - species.zones[a])
        .map((candidate) => ZONE_LABELS[candidate]),
      ...GROUNDS.filter((ground) => (species.grounds?.[ground.id] ?? 0) > 0).map(
        (ground) => ground.name,
      ),
    ],
    ...(species.condition ? { conditionLabel: CONDITION_LABELS[species.condition] } : {}),
    // 只有鱼有异色版；小收藏、怪东西没有。
    ...(species.oddity ? {} : { shinyLook: shinyLook(species.look) }),
  }
}

/** 图鉴目录：从浅到深按水域分页，每种鱼放在出现权重最大的那片水域。 */
export const FISH_CATALOG: FishCatalog = {
  pages: [
    ...ZONE_ORDER.map((zone) => ({
      label: ZONE_LABELS[zone],
      group: '水域',
      entries: FISH_SPECIES.filter(
        (species) => ZONE_ORDER.some((z) => species.zones[z] > 0) && primaryZone(species) === zone,
      ).map(catalogEntry),
    })),
    // 钓场的独有鱼：每个钓场一页，放在四片水域之后。
    ...GROUNDS.map((ground) => ({
      label: ground.name,
      group: '钓场',
      icon: ground.emoji,
      entries: FISH_SPECIES.filter(
        (species) =>
          (species.grounds?.[ground.id] ?? 0) > 0 &&
          !ZONE_ORDER.some((zone) => species.zones[zone] > 0),
      ).map(catalogEntry),
    })),
  ].filter((page) => page.entries.length > 0),
  shinyChance: FISHING_TUNING.shinyChance,
  zoneGuides: {
    ...Object.fromEntries(ZONE_ORDER.map((zone) => [ZONE_LABELS[zone], ZONE_GUIDES[zone]])),
    ...Object.fromEntries(GROUNDS.map((ground) => [ground.name, ground.guide])),
  },
  // 「怪东西」：钓上来的杂物和开船找到的宝物。不算进 28 种鱼的收集进度。
  extras: {
    label: '怪东西',
    entries: [
      ...ODDITIES.map((item) => ({
        id: item.id,
        name: item.name,
        rarity: item.rarity,
        look: item.look,
        hint: item.hint,
        observation: item.observation,
        habitats: ['到处都能捞到'],
        kind: 'oddity' as const,
        collection: 'oddities' as const,
      })),
      ...TREASURES.map((item) => ({
        id: item.id,
        name: item.name,
        rarity: 'rare' as const,
        // 宝物没有 3D 模型：卡片和观察窗画 emoji，`look` 只给剪影的底色用。
        look: ODDITIES[2]!.look,
        hint: `藏在${TREASURE_ISLANDS[item.island]}附近的浅水里：先捞到漂流瓶，照着纸条去找。`,
        observation: item.found,
        habitats: ['布景岛边的浅水'],
        kind: 'treasure' as const,
        emoji: item.emoji,
        collection: 'treasures' as const,
      })),
    ],
  },
  // 「小收藏」（内容扩充 3）：贝壳、海玻璃、海星……页上有自己的集齐进度，不算进鱼的收集进度。
  keepsakes: {
    label: '小收藏',
    entries: KEEPSAKES.map((item) => ({
      ...catalogEntry(item),
      kind: 'keepsake' as const,
      collection: 'keepsakes' as const,
    })),
  },
  // 「海图」：每个钓场 3 片碎片，加上第一次开船到钓场的纪念。
  charts: {
    label: '海图',
    entries: [
      ...CHART_PIECES.map((piece) => ({
        id: piece.id,
        name: `${GROUNDS.find((ground) => ground.id === piece.ground)!.name} · ${piece.name}`,
        rarity: 'rare' as const,
        look: ODDITIES[2]!.look,
        hint: `藏在${TREASURE_ISLANDS[piece.island]}附近的浅水里：先把宝物都找到，再捞漂流瓶，照着纸条去找。`,
        observation: piece.found,
        habitats: ['布景岛边的浅水'],
        kind: 'chart' as const,
        emoji: piece.emoji,
        collection: 'charts' as const,
      })),
      ...GROUNDS.map((ground) => ({
        id: groundVisitId(ground.id),
        name: ground.name,
        rarity: 'rare' as const,
        look: ODDITIES[2]!.look,
        hint: ground.hint,
        observation: ground.arrival,
        habitats: [ground.night ? '海上（只在夜里）' : '海上'],
        kind: 'chart' as const,
        emoji: ground.emoji,
        collection: 'charts' as const,
      })),
    ],
  },
}

function primaryZone(species: FishSpecies): FishingZone {
  return ZONE_ORDER.reduce((best, zone) =>
    species.zones[zone] > species.zones[best] ? zone : best,
  )
}
