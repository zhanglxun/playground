# 悉尼小小乐园经理

面向儿童的轻量 Web3D 主题公园经营游戏。玩家在程序化建模的悉尼海港场景中铺路、建造游乐设施、经营公园，看游客抵达、排队、游玩并带来收入。

技术栈：Vite + React 19 + TypeScript（strict）+ Three.js + Zustand，Vitest 做单元/集成测试，Playwright 做关键玩法 E2E。

## 快速开始

```bash
npm install
npm run dev        # 本地开发，默认 http://localhost:5173
npm run build       # tsc -b + vite build
npm run test        # Vitest 单元/集成测试
npm run test:e2e    # Playwright E2E
npm run lint         # ESLint
npm run typecheck    # tsc -b --pretty false
npm run format        # Prettier 格式化
```

## 当前进度

开发按里程碑推进，详细任务拆解和执行记录见 [`docs/planning/悉尼小小乐园经理-实施规划与任务拆解.md`](./docs/planning/悉尼小小乐园经理-实施规划与任务拆解.md)，产品需求见 [`docs/requirements/悉尼小小乐园经理.md`](./docs/requirements/悉尼小小乐园经理.md)。全部需求、规划与设计文档的组织方式见 [`docs/README.md`](./docs/README.md)。

| 里程碑 | 状态 | 说明 |
|---|---|---|
| M0 工程与技术底座 | ✅ 已完成 | Vite/React/TS 工程、`GameClock`/`GameLoop`/`EventBus`、悉尼场景与经营摄像机、HUD 与调试面板 |
| M0+ 场景保真度加强 | ✅ 已完成 | 歌剧院球面切壳、海港大桥双拱管建模、极坐标天际线、树木/棕榈树变体 |
| M1 旋转木马最小经营闭环 | ✅ 已完成 | 建造/道路/寻路/游客状态机/旋转木马轮次/门票收入/教程任务 1-3/IndexedDB 存档/E2E |
| M2 游客需求与公共服务 | ✅ 已完成 | 四类游客、开心度/饥饿度/体力、冰淇淋店/长椅/洗手间/垃圾桶、清洁度、教程任务 4-6 |
| M3 大型设施、成长与事件 | ✅ 已完成 | 摩天轮、固定轨道过山车、跳楼机、激流勇进、观景塔、海港咖啡厅、快乐星星与公园等级解锁、设施故障与维修、随机事件、自由建造模式、V1→V2 存档迁移 |
| M4 体验视角与产品打磨 | 🚧 进行中 | 游客跟随/设施随乘视角、昼夜天气与灯光音效、无障碍与低动效模式、移动端适配、性能与长时运行验证、可用性测试 |
| M5 多主题乐园架构 | ✅ 已完成 | 共享经营内核、悉尼/广州主题包、V3 多主题存档、主题选择与隔离、巴黎配置样例、新西兰扩展契约和新增主题检查清单 |

当前共 166 个单元/集成测试（34 个测试文件）通过，`lint`/`typecheck`/`build` 均可正常执行。

## 项目结构

```text
src/
├── app/                 # React 应用装配、页面和启动流程
├── game/                # Game、GameLoop、GameClock、EventBus
├── domain/              # 纯 TypeScript 领域模型和规则（build/events/facilities/missions/visitors/world）
├── systems/             # 游客、寻路、设施、进度、事件等模拟系统
├── rendering/            # Three.js 场景、模型、灯光与渲染同步器
├── camera/               # 经营摄像机控制
├── input/                # 建造预览、道路绘制等输入模式
├── ui/                   # HUD、建造菜单、对象/游客面板
├── store/                # Zustand 状态
├── data/                 # 设施、事件等内容与配置
├── config/                # 世界与地图配置
└── save/                  # 存档 Schema、仓储（IndexedDB/内存）与迁移

e2e/        # Playwright 关键玩法 E2E
demo/       # 单文件原型（迁移与建模参考，不进入生产工程）
```

架构原则（详见规划文档第 4.2 节）：领域规则不依赖 Three.js 或 React；渲染层只负责场景/模型/动画/拾取/摄像机；游戏逻辑固定时间步，画面用 `requestAnimationFrame`；系统间通过类型化事件通信；存档只保存可序列化的领域状态。

## 测试

- `npm run test` — Vitest 单元与跨系统集成测试
- `npm run test:watch` — 监听模式
- `npm run test:e2e` — Playwright 端到端测试（覆盖建造连路、4 倍速经营、存档刷新恢复、教程闭环等）
