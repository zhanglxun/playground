# 奇境乐园

项目中文名：**奇境乐园**。

一个运行在浏览器里的轻量 Web3D 主题公园经营游戏。玩家在程序化搭建的悉尼海港场景中铺路、建造游乐设施、经营公园，看游客抵达、排队、游玩并带来收入。

技术栈：Vite + React 19 + TypeScript（strict）+ Three.js + Zustand，Vitest 做单元/集成测试，Playwright 做关键玩法 E2E。

## 游戏画面

两张已纳入版本管理的稳定场景图用于项目展示；开发中的截图、录屏和性能采集报告会在本地生成，不再随评审记录提交。

<p align="center">
  <img src="./docs/design/reviews/coral-cove-evidence/round-2/main.png" alt="珊瑚秘湾：椰林小屋、码头、珊瑚和航行中的小船" width="48%" />
  <img src="./docs/design/reviews/island-video-evidence/current-atoll-overview.png" alt="热带环礁：主岛、灯塔、海湾和外岛" width="48%" />
</p>

## X 社区宣传文案（可直接发布）

> 我们想做的，不是又一个“能转动的 3D 游乐园”。
>
> 而是把一个小朋友会反复打开、也会愿意慢慢经营的乐园，放进浏览器里。
>
> **《奇境乐园》** 从一个很简单的出发点开始：让“看起来很可爱”的 3D 场景，真正成为一个会运转、会反馈、会长大的小世界。
>
> 你可以从一条路开始。摆下旋转木马、摩天轮、过山车或咖啡厅；游客会沿道路进园、排队、游玩，也会因为饥饿、疲劳、环境清洁度和设施状态改变心情。一次设施故障、一场天气变化，或一个突然发生的随机事件，都会重新影响这座乐园的经营节奏。
>
> 我们尤其在意“城市不是贴图背景”。悉尼歌剧院、海港大桥、天际线、海面、植被和夜间灯光，都是在 Three.js 中用几何体、曲线和材质一步步搭起来的。歌剧院的帆壳采用参数化球面切片建模，并用 Canvas 生成的纹理补上瓷砖与花岗岩细节；海港大桥则由管线、桁架和拱结构组合而成。少依赖外部模型资源，让风格、性能和交互边界都留在项目自己手里。
>
> 技术上，这是一个 React UI 与 Three.js/WebGL 场景并行协作的小游戏：WebGL 负责实时画面、阴影、色彩空间与 PBR 材质；游戏模拟采用固定时间步，画面通过 `requestAnimationFrame` 更新；领域规则不依赖渲染层，因此道路网络、游客状态机、设施容量、任务、成长、天气和存档都可以独立验证。镜头既能自由经营，也能平滑跟随游客或设施的运动部件。
>
> 现在它已经不止一个城市皮肤：共享经营内核之上，悉尼、广州等主题包可以各自带着地标、设施、任务、天气和存档演进。我们想验证的是：一套克制的 Web3D 技术底座，也能持续长出不同城市、不同故事、不同玩法的乐园。
>
> 浏览器打开，建一条路；然后看一座城市慢慢变成你的乐园。🎡
>
> #ThreeJS #WebGL #React #TypeScript #IndieGameDev #WebGame #ProceduralModeling

### 文案要点

| 维度 | 项目表达 |
|---|---|
| 出发点 | 让可爱的 3D 城市场景成为有经营反馈、可长期游玩的乐园，而不是一次性的展示页。 |
| 模型构建 | 以 Three.js 程序化建模为主：歌剧院帆壳、海港大桥、天际线、植被和设施由基础几何体、曲线、共享材质与 Canvas 纹理组合。 |
| 可玩性 | 铺路建造、游客寻路与状态、排队/游玩/收入、公共服务、成长解锁、维护故障、随机事件、任务与多主题乐园。 |
| 画面效果 | 实时 WebGL 渲染，含 PBR 材质、阴影、昼夜、天气、雨雪、彩虹、烟花、季节色调与夜间灯光。 |
| 技术方案 | React 负责界面；Three.js 负责场景、模型、拾取和相机；固定时间步模拟保证规则稳定；Zustand 管理界面状态；IndexedDB 存档支持本机持续经营。 |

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
