/**
 * 盲盒里**所有玩家看得见的名字**，集中在这一个文件（规划 1.15.0 §12.2）。
 *
 * 「变形金刚」及其角色名是商标：2026-11-06 用户决定内部自己玩、非商业，直接用原名。
 * **若将来公开发布，必须改名——只改这个文件即可**（造型届时也要再原创化，见规划 R3）。
 * 其余代码只认 id（`mecha-1-head`、`car-07`、`dino-03`、`egg-crab`），不写死任何名字。
 */

export const SERIES_NAMES = {
  mecha: '变形金刚',
  car: '赛车',
  dino: '恐龙',
  space: '航天',
  egg: '空箱彩蛋',
} as const

export const FACTION_NAMES = {
  autobot: '汽车人',
  decepticon: '霸天虎',
} as const

/** 变形金刚：按 `MECHA_ROBOTS` 的顺序（1～21）。 */
export const ROBOT_NAMES = [
  '擎天柱',
  '大黄蜂',
  '救护车',
  '威震天',
  '红蜘蛛',
  '声波',
  '闹翻天',
  '惊天雷',
  '震荡波',
  '粉碎',
  '反弹球',
  '横炮',
  '飞毛腿',
  '飞过山',
  '钢索',
  '闪电',
  '补天士',
  '擎天圣',
  '天火',
  '铁渣',
  '淤泥',
] as const

export const PART_NAMES = { head: '头', torso: '身', arms: '臂', legs: '腿' } as const

/** 变形形态的叫法（图鉴里「变形后：卡车」）。 */
export const VEHICLE_FORM_NAMES = {
  truck: '重型卡车',
  'compact-car': '小轿车',
  ambulance: '救护车',
  tank: '坦克',
  jet: '喷气战斗机',
  cassette: '录音机',
  'laser-cannon': '激光炮',
  'muscle-car': '肌肉跑车',
  helicopter: '武装直升机',
  'sports-car': '超级跑车',
  'super-car': '改装跑车',
  hatchback: '小跑车',
  'mecha-trex': '机械霸王龙',
  'heavy-jet': '重装战机',
  'future-truck': '未来战车',
  gorilla: '机械猩猩',
  'space-jet': '太空战机',
  'mecha-triceratops': '机械三角龙',
  'mecha-bronto': '机械雷龙',
} as const

/** 赛车：`car-01` … `car-10`，加两辆隐藏款 `car-11-gold`、`car-12-gold`。 */
export const CAR_NAMES = [
  '火箭',
  '越野小霸王',
  '小闪电',
  '泥巴跑跑',
  '方程式飞鱼',
  '拉力小旋风',
  '大脚皮卡',
  '喷火老爷车',
  '海浪冲浪车',
  '星光跑车',
  '黄金火箭',
  '黄金大脚',
] as const

/** 恐龙：`dino-01` … `dino-09`，加一只隐藏款 `dino-10-gold`（金蛋里孵出来的小恐龙）。 */
export const DINO_NAMES = [
  '霸王龙',
  '三角龙',
  '剑龙',
  '腕龙',
  '翼龙',
  '迅猛龙',
  '甲龙',
  '棘龙',
  '副栉龙',
  '金蛋小恐龙',
] as const

/** 航天：`space-01` … `space-07`，加一件隐藏款 `space-08-gold`；只从发射回收舱里开出来。 */
export const SPACE_NAMES = [
  '小火箭',
  '探测卫星',
  '小宇航员',
  '月球车',
  '重型火箭',
  '太空站',
  '登月舱',
  '黄金登月火箭',
] as const

/** 空箱子里蹦出来的小彩蛋（逗乐为主，不让孩子沮丧）。 */
export const EGG_NAMES = {
  crab: '小螃蟹',
  bubbles: '一团泡泡',
  starfish: '小海星',
  sticker: '闪亮贴纸',
  duck: '小黄鸭',
  sock: '一只袜子',
} as const

/** 空箱彩蛋的那句话（卡片上、图鉴里）。 */
export const EGG_LINES = {
  crab: '空箱子里蹦出一只小螃蟹，朝你挥了挥钳子！',
  bubbles: '箱盖一开，“噗——”冒出一大团泡泡。',
  starfish: '箱底趴着一只小海星，它好像在睡觉。',
  sticker: '箱子里只贴着一张闪亮的贴纸：下次一定有！',
  duck: '一只小黄鸭漂了出来，嘎嘎！',
  sock: '箱子里只有一只袜子……另一只去哪了？',
} as const

/** 稀有度的叫法。 */
export const TIER_NAMES = {
  empty: '空箱子',
  common: '普通',
  rare: '稀有',
  hidden: '隐藏款',
} as const

export const FREIGHTER_NAME = '大货轮'

/** 跟船钓点的叫法（钓鱼提示条「钓点：货轮边」）。 */
export const FREIGHTER_SPOT_LABEL = '货轮边'

/** 图鉴里「盲盒」大分类的名字。 */
export const BLIND_BOX_BOOK_LABEL = '盲盒'

/** 目标条指向水里被留下的箱子时的叫法。 */
export const BOX_LABEL = '漂着的集装箱'
/** 直升机空投的补给箱（目标条上的名字）。 */
export const AIRDROP_LABEL = '空投补给箱'
/** 发射回收舱、发射台（目标条上的名字）。 */
export const CAPSULE_LABEL = '回收舱'
export const LAUNCH_LABEL = '海上发射台'
