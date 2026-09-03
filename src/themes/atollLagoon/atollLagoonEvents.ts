import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'

/**
 * 热带环礁乐园的园区事件。
 *
 * `ParkEventType` 是**封闭联合**（`rain-shower | visitor-surge | facility-breakdown`），
 * 而 `ThemePack['events']` 要求三个键齐全——主题能改的只有名称、文案、时长和权重，
 * 不能新增事件种类。同理 `effects` 只有 `visitorTargetBonus` 与
 * `walkingSpeedMultiplier` 两个字段被领域系统消费（检查清单 §6：事件效果必须用已支持
 * 的参数），这里不发明新字段。
 *
 * 数值上的主题特征：热带阵雨**来得勤、去得快**（权重 4、45 秒→35 秒、冷却缩到 90 秒），
 * 与 `weatherPalette.weatherWeights` 里 `rain: 0.16` 的设定同向；
 * 三个事件都换成海岛叙事，`facility-breakdown` 的故障原因改成海风盐蚀而不是积沙/受潮。
 */
export const ATOLL_LAGOON_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '热带阵雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.7 },
    durationSeconds: 35,
    cooldownSeconds: 90,
    weight: 4,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '珊瑚产卵夜',
    kind: 'timed',
    activeLabel: '入园上限 +12',
    effects: { visitorTargetBonus: 12 },
    durationSeconds: 70,
    cooldownSeconds: 150,
    weight: 4,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '海风盐蚀故障',
    kind: 'facility-breakdown',
    activeLabel: '正在维修',
    effects: {},
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>
