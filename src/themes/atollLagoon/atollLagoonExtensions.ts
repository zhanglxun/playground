import type { ThemeExtensionDefinition } from '../types'

/**
 * 热带环礁的环境生命 —— **批次 C**（M12 §5.2）。
 *
 * 三个物种全部走 `animal-population` 扩展 + `ANIMAL_MODEL_REGISTRY`。这批是 M12 §13
 * D-2 拍板"先把 `AnimalPopulationRenderer` 注册表化再加物种"的直接受益方：三个物种
 * 各是一个 builder 文件 + 注册表一行，渲染器一行未改。
 *
 * ⚠ **鱼群、帆船、浮标不在这里，这是被校验器逼出来的一条边界，值得记下来。**
 *
 * 一开始鱼群也是写成 `animal-population` 的，锚点给了礁湖里的一个水格。
 * `validateThemePack()` 当场拒绝：
 *
 * ```
 * 主题 atoll-lagoon 的场景交互锚点不可达: atoll-lagoon-water
 * ```
 *
 * 校验器是对的（[validateThemePack.ts:324](../validateThemePack.ts#L324) 要求
 * `interactionAnchor` 必须是可建造格）。`interactionAnchor` 的语义是"**游客能站上去
 * 交互的那一格**"，不是一个通用坐标；把水格塞进去是在滥用这个字段。
 *
 * 于是边界定成这样：
 *
 * | | 走 `animal-population` 扩展 | 住在世界文件的 `update()` 里 |
 * |---|---|---|
 * | 判据 | 栖息地锚点落在**可建造格**上的种群 | 在水上/沿固定航线运动的物件 |
 * | 本主题 | 寄居蟹（沙滩）、海鸟（灯塔，地标锚点自动投影） | 热带鱼群、帆船、浮标 |
 * | 拿得到 | 数量成长、`visitorAppeal`、日后的收集接入 | 只有画面 |
 *
 * 鱼群仍然**复用注册表里的 `reef-fish` 模型**（`getAnimalModelBuilder('reef-fish')`），
 * 只是换了个每帧驱动——builder 是纯数据，本来就允许被两套运行时消费。
 *
 * ⚠ **锚点的选择是有讲究的，别随便改坐标。** `AnimalPopulationSystem` 的游走**不做
 * 地形判定**——它只在锚点周围 `movementRadius` 内取确定性随机位置。所以：
 *
 * - 鱼的锚点必须离岸够远，`锚点到岛心距离 − movementRadius > 该方位的岸线半径`，
 *   否则鱼会游上沙滩；
 * - 螃蟹的锚点必须在岸边的陆地格上，半径小，才会待在沙滩带上。
 *
 * 这几个数都由 `atollLagoonExtensions.test.ts` 逐个钉住。
 */
export const ATOLL_LAGOON_EXTENSIONS = [
  {
    id: 'lagoon-hermit-crabs',
    name: '礁湖寄居蟹',
    kind: 'animal-population',
    speciesId: 'hermit-crab',
    // 东南岸的沙滩，紧邻南侧入口——玩家一进园就走过它们旁边
    habitatElementId: 'atoll-beaches',
    // **两只，不再是一群。** 12–24 只挤在 2.6 格里读成一摊蠕动的红点，而且个体越多
    // 越容易看出它们的轨迹是同一族曲线。两只各爬各的，反而像"沙滩上真有螃蟹"
    // （2026-09-03 管理员反馈）。
    initialCount: 2,
    maximumCount: 2,
    // 半径从 2.6 放到 4.2：只剩两只，得让它们**分得开**；挤在一起就白改了
    movementRadius: 4.2,
    visitorAppeal: 7,
  },
  {
    id: 'lagoon-seabirds',
    name: '环礁海鸟',
    kind: 'animal-population',
    speciesId: 'seabird',
    // 锚点用灯塔地标：`resolveSceneElementAnchors()` 对地标会自动把摆放坐标投影成
    // 网格锚点，不必手写 `interactionAnchor`
    habitatElementId: 'atoll-reef-lighthouse',
    // **两只，不再是 5–8 只。** 满天海鸟读成一群蚊子；两只在灯塔上空各飞各的，反而
    // 是"海岛"该有的密度（2026-09-03 管理员反馈）。
    initialCount: 2,
    maximumCount: 2,
    // 半径从 12 放到 17：两只鸟要在画面上明显分开，各占灯塔一侧的天空
    movementRadius: 17,
    visitorAppeal: 6,
  },
] as const satisfies readonly ThemeExtensionDefinition[]
