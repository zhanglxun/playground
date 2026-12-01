# Northlight 资产可复用清单与本项目资产库升级评估

> **评估日期**：2026-12-01（2026-12-01 修订：移除未排期的 Steam 商业发行假设，新增 Skill 化落地可行性评估）  
> **参考对象**：`https://northlight-thawhouse.vercel.app/`（底层技术拆解见 [northlight-thawhouse-architecture-study.md](./northlight-thawhouse-architecture-study.md)）  
> **评估基准**：`Three.js 0.185.1`（`WebGLRenderer` + 正交主玩法视角 / 透视观赏模式）、[`AGENTS.md`](../../AGENTS.md) 资产复用规则、[`Polyfork资产复用指南.md`](../design/specs/Polyfork资产复用指南.md)、[`建模视觉升级实施计划.md`](../planning/建模视觉升级实施计划.md) 与 [`M15-C-悉尼港湾P2-资产审计.md`](../planning/M15-C-悉尼港湾P2-资产审计.md)  
> **文档性质**：研究与立项前评估（本轮不改动代码与既有规划文档，待确认优先级后再正式立项）

---

## 1. 评估结论摘要（一页看懂）

**核心判断**：Northlight 中的 3D 模型与特效**不能直接复制代码迁移**，但其中的 **6 组 CC0 实拍贴图可直接取用**，且 **GPU 雪花、航标灯浮标、海鸥关节翼动画、风力机残影/对风、预烘焙体积烟雾、船只摇晃/尾迹与冰川构造手法** 对提升本项目资产精度与表现力有极高参考和重写落地价值。

### 决定迁移方式的三条前提约束

1. **版权定位与工程复用边界**
   - 原文档中曾提及的 `Steam桌面发行与平台服务架构.md` 仅为未排期的分离想法，已通过 `.gitignore` 从本项目 Git 版本跟踪中排除，**不再作为当前研发假设**。
   - `northlight.html` 末尾明确标注内嵌的 6 组实拍 PBR 贴图来自 **Poly Haven**（`snow_02`、`weathered_brown_planks`、`rough_wood`、`pine_bark`、`rusty_metal_sheet`）和 **ambientCG**（`Ice003`），均为 **CC0**，可直接合规复用。
   - Northlight 的 **JS 源码（含程序化建模、Shader、音效合成代码）本身没有开源协议声明**，且强绑定 `WebGPURenderer + three/tsl` 与单体高面数架构，与本项目 `WebGLRenderer + TypeScript + 正交俯视` 存在本质差异。因此**无论是否涉及商业发行，都不应整段拷贝其 JS 源码**，而应将其中的数学建模方法、Shader 思路与音效合成公式提炼为符合本项目工程规范的**可复用 Skill（脚本/模板/规约）**或独立重写。
2. **项目建模优先级规则（[`AGENTS.md`](../../AGENTS.md)）**
   - 新增或替换 3D 模型必须遵守：**先检查项目现有模型 → 再优先从 Polyfork 寻找免费资产（走离线 `bake.mjs` → 本地 JSON 管线）→ 确实无合适资产再自建**；所有模型替换后必须在模型画廊或游戏内人工视觉验收。
3. **渲染后端、视角与面数预算差异**

| 维度 | Northlight | 本项目（Playground） | 迁移改写要求 |
| :--- | :--- | :--- | :--- |
| 渲染后端 | `Three.js 0.187.0` + `WebGPURenderer` + `three/tsl` | `Three.js 0.185.1` + `WebGLRenderer` | TSL 节点需改写为 WebGL `ShaderMaterial` 或 `onBeforeCompile` |
| 主视角 | 透视相机（近景英雄单场景） | 主玩法正交俯视（`OrthographicCamera`）+ 观赏模式透视 | 粒子尺寸与剪影必须针对正交投影实测（避免 `PointsMaterial` 像素退化与远景成点） |
| 几何预算 | 单船 > 30,000 面、单海鸥 ~10,000 面、单冰山 ~45,000 面 | 严格预算（如悉尼世界静态 44,974 面、护卫舰 ≤ 1,500 面、母船 ≤ 6,000 面） | 所有参考自建资产必须按 1/10～1/30 降细分并合并材质桶 |

---

## 2. Northlight 全量资产与效果可复用清单

### 2.1 总览矩阵

| # | 资产 / 效果 | Northlight 原实现与体量 | 本项目对应现状 | 复用策略 | 建议预算 / DrawCall | 推荐度 |
| :-: | :--- | :--- | :--- | :--- | :--- | :-: |
| 1 | **雪花系统**（`snowLayer`） | GPU `gmod` 循环双层雪片+雪丝（2 DrawCall） | [`SnowParticles.ts`](../../src/rendering/environment/SnowParticles.ts)（220 个小球，CPU 逐帧算矩阵） | **独立重写 WebGL GPU Shader** | ~2,000–4,000 粒子 / 2 DC | ★★★★★ |
| 2 | **航标灯浮标**（`buoys`） | 车削浮体+桁架+太阳能板+铜钟+灯罩（~5k–7k 面） | 仅有迷你浮标串与球形杂物浮标，缺标准灯浮标 | **先查 Polyfork，无合适则按结构低面自建** | 600–1,000 面/只（可实例化） | ★★★★★ |
| 3 | **海鸥**（`makeGull`） | 放样身躯+三段关节翼+独立飞羽（~9k–11k 面） | [`seabirdModel.ts`](../../src/rendering/animals/animalModels/seabirdModel.ts)（~60 面静态翼）+ [`archipelagoEcology.ts`](../../src/themes/coralArchipelago/archipelagoEcology.ts) | **远景保低面实例化；近景/观赏升级关节翼+滑翔状态机** | 远景 40–80 面；近景精修 300–600 面 | ★★★★☆ |
| 4 | **船只**（渔船 & 划艇） | 钢壳渔船（>30k 面）+ 鱼鳞板木划艇（~5k+ 面） | Polyfork 母船（4,593 面）/护卫舰（1,426 面）+ [`glacierMarineLife.ts`](../../src/themes/glacierAurora/glacierMarineLife.ts) 破冰船 | **船模优先 Polyfork（如 `rowboat-c42d85`）；借鉴四点摇晃与尾迹 Shader** | 划艇 ~700 面；背景船 1,200–2,500 面 | ★★★★☆ |
| 5 | **风车 / 风力机**（`turbine`） | 拉索钢塔+NACA 扭转叶片+扫掠模糊盘（~8k–10k 面） | [`newZealandPastureModels.ts`](../../src/rendering/decorations/decorationModels/newZealandPastureModels.ts) 荷兰风车（`nz-windmill`） | **不替换牧场风车；可做极地风电新装饰，通用扫掠模糊盘** | 800–1,200 面/座 | ★★★☆☆ |
| 6 | **6 组 CC0 实拍 PBR 贴图** | Poly Haven + ambientCG Base64 内嵌 | 全程序化纯色/顶点色/简易 Canvas 贴图 | **从原站按 CC0 协议下载低分辨率版用于微纹理叠加** | 256–512 px 压缩贴图 | ★★★★★ |
| 7 | **座头鲸**（`whale`） | 放样躯干+跃水弧线+喷水气雾+水圈 | 无通用鲸鱼资产（冰海/群岛缺大型海洋生物奇观） | **按 1/5 细分自建+关键帧跃水** | 1,200–1,800 面 | ★★★★☆ |
| 8 | **马灯 / 串灯 / 飘动旗帜** | 悬链摆动串灯 + 顶点风浪飘动旗帜 | [`streetKit.ts`](../../src/themes/shared/streetKit.ts) 已有串灯；旗帜为刚体或简模 | **复用其悬链摆动与 WebGL 顶点波浪旗帜 Shader** | 旗帜 150–300 面 | ★★★★☆ |
| 9 | **冰山与海蚀拱门**（`bergGeometry`） | 4 类冰山（平顶/尖峰/楔形/双塔）+折痕法线（~45k 面） | `glacierAurora` 冰台与远景冰山 | **借鉴 4 类生成轮廓+水线凹槽，降细分重做** | 1,500–3,000 面/座 | ★★★★☆ |
| 10 | **木雪橇与窗霜/雪檐/冰柱** | 曲木雪橇 + 枝晶窗霜 + 屋顶厚雪檐 | 冰川主题缺小型生活道具与屋顶厚雪语言 | **雪橇低面自建；冰川小屋补雪檐/冰柱语言** | 雪橇 400–700 面 | ★★★☆☆ |
| 11 | **预烘焙三向光照体积烟雾** | 启动烘焙 4 团烟雾左/右/顶透光到 RGBA | 破冰船/火堆/火山烟雾较平 | **100% 兼容 WebGL，独立重写后全项目通用** | 16–40 面片 / 1 DC | ★★★★☆ |
| 12 | **几何合批套件**（`Kit` & `boxUV`） | 按材质分桶合并 + 顶点色抖动 + 顺长轴 UV | [`lowPolyModelContext.ts`](../../src/themes/shared/lowPolyModelContext.ts) | **吸收自动 UV 投影与顶点色抖动逻辑进共用上下文** | 显著压低 DC | ★★★★☆ |
| 13 | **FFT 海洋 & 切片 3D 体积云** | WebGPU Compute Shader 驱动 | `coastSea.ts`（WebGL 海面） | **短期不迁移**（与 `WebGLRenderer` 不兼容），仅借鉴海岸浅水色带 | — | ★☆☆☆☆ |

---

### 2.2 重点资产逐项深度拆解（针对关注度最高的 5 类 + 高收益模块）

#### （1）雪花系统（`snowLayer`）— ★★★★★
- **Northlight 做法**：使用双层 `InstancedBufferGeometry`（9,000 片慢速飘雪 + 1,400 条受风速拉伸的高速风雪线），在顶点着色器用 `gmod` 将粒子位置循环限制在围绕相机移动的 `52×20×52` 包围盒内，CPU 每帧只需更新几个全局 Uniform，**0 次逐粒子遍历与矩阵写入**。
- **本项目现状**：[`SnowParticles.ts`](../../src/rendering/environment/SnowParticles.ts) 用 `SphereGeometry(0.09, 6, 5)` 实例化 **220** 颗雪球，每帧在 CPU 上执行 220 次 `getMatrixAt` → `matrix.decompose` → `updateMatrix` → `setMatrixAt`。在正交俯视下 220 颗显得非常稀疏，且拉高风速时缺少“风雪斜飞”的动势。
- **迁移与改造方案**：
  - 保留 `SnowParticles` 对外接口（`setCenter`, `update`, `dispose`），内部改为 WebGL `ShaderMaterial` + 单一 `InstancedBufferGeometry`（每粒子只需 `aBase` 与 `aRand` 静态属性）。
  - 拆分「飘雪片」与「斜向风雪丝」两层：风小仅出雪片，阵风（`gusty`）自动渐显被速度矢量拉长的雪丝。
  - **关键适配**：因为主玩法使用正交相机，`ShaderMaterial` 中要按相机视口大小做尺度补偿，确保默认俯视镜头与观赏模式近景都能看清雪花又不遮挡操作。

#### （2）航标灯浮标（`buoys`）— ★★★★★
- **Northlight 做法**：构造极其考究——56 段 `LatheGeometry` 浮体（带吃水线红绿涂装、锈渍、水线藻类和盐霜顶点色）、橡胶防撞圈、4 根斜向钢桁架与交叉拉筋、4 块带倾角的太阳能板、内部吊挂铜钟（摇晃超阈值触发钟声）、车削顶棚、带竖向棱纹半透明灯罩（`sin(local.y * 230)` 模拟菲涅尔透镜纹路）、底部锚链以及水面环形破浪泡沫圈，并根据 `waveHeight` 在 4 个偏移点采样水波坡度实现真实俯仰横滚。
- **本项目现状**：全项目搜索确认目前仅有珊瑚群岛的迷你彩色浮标串（[`atollCoralModels.ts`](../../src/rendering/decorations/decorationModels/atollCoralModels.ts)）、水摩码头的球形杂物堆与赛道标杆（[`jetSkiDockModel.ts`](../../src/rendering/facilities/facilityModels/jetSkiDockModel.ts)），**没有标准的大型航海灯浮标**。
- **迁移与改造方案**：
  - 按 `AGENTS.md` 先查 **Polyfork** 是否有免费 CC BY 4.0 航海浮标（如导航浮标/港口浮标）。
  - 若无合适或结构不符，参照 Northlight 的层次结构重写低面版：浮体改 16～18 段车削、桁架简化为 4 根主柱 + 2 圈横环 + 4 块光伏板 + 顶灯罩 + 水面泡沫环，**单只控制在 600～1,000 三角面**；红/绿两型各保留一套共享几何，在海上按 `InstancedMesh` 或轻量独立组摆放，可同时服务 **悉尼港、珊瑚群岛、冰川极光、黑沙火山岸、崖岛海防**。

#### （3）海鸥（`makeGull` + 飞行状态机）— ★★★★☆
- **Northlight 做法**：
  - 模型精度高到“特写级别”：全身放样（`nt=46, nr=28`）、带红斑弯喙与鼻孔、眼白高光点、展开尾羽，双翼分为**肩（`shoulder`）、肘（`elbow`）、腕（`wrist`）三级骨架**及独立初级飞羽，另有一套收翅站立形态（`folded` + `feet`）。按代码分段估算，**单只海鸥约 9,000～11,000 面**。
  - 动画亮点在于 **`effort`（用力度）状态机**：爬升或逆风时用力高频扇翅并带起落微幅反冲；俯冲或顺风滑翔时翅膀定格成微曲滑翔姿；停栖海鸥会定时张望并偶尔展开双翼伸展。
- **本项目现状**：
  - 通用生态海鸟 [`seabirdModel.ts`](../../src/rendering/animals/animalModels/seabirdModel.ts) 仅约 60 面（球身 + 圆锥喙 + 两片固定盒子翼），靠整体上下浮动表现飞行；且注释已点出在正交大画幅下必须靠 `viewScale: 2.8` 才能避免缩成白点。
  - 珊瑚群岛 [`archipelagoEcology.ts`](../../src/themes/coralArchipelago/archipelagoEcology.ts) 已进化出 5 种海鸟的**航线驱动**（起飞/爬升/盘旋/滑翔降落）和实例化渲染，但翼面仍为简单三角片。
- **迁移与改造方案**：
  - **绝对不能把万面级网格搬入多鸟场景**（11 只就超过 10 万面）。
  - 建议走**双层方案**：
    1. **逻辑层全盘吸收**：把 `effort`（爬升扇翅 / 俯冲滑翔切换）和入弯压坡（`bank`）接入现有航线生态控制器；
    2. **模型层做一档“中模精修版（300～600 面）”**：用 2 段折翼（肩+肘）替代平板方块，补出灰背、白腹、黑翼尖和橙红点喙的清晰配色，先用于**冰川极光、悉尼港湾及观赏模式特写镜头**，大群远景继续沿用实例化低面版本。

#### （4）船只（钢壳渔船 `trawler` & 翻扣木划艇 `boat`）— ★★★★☆
- **Northlight 做法**：
  - **钢壳拖网渔船 `NORDLYS`**：船壳由 `nu=150, nv=64` 网格放样而成，加上驾驶楼圆角倒斜挤出、门窗、轮胎防撞垫、救生圈、绞车、船尾龙门架、渔网滚筒、探照灯与甲板鱼箱，整船超过 **30,000 面**；且带有一条动态更新顶点位置的 **V 形拖尾航迹 Mesh**（`WAKE = 60`）与船首飞溅浪花。
  - **翻扣鱼鳞板木划艇**：12 条交错叠压的船壳板（`strakes`）+ 数十颗铜铆钉 + 龙骨与木桨，约 **5,000+ 面**。
- **本项目现状**：
  - 本项目在船只上已有非常成熟的 **Polyfork 资产管线**（[`Polyfork资产复用指南.md`](../design/specs/Polyfork资产复用指南.md)）：已落地第二幕西式海盗母船（4,593 面）与第三幕武装渔船护卫舰（1,426 面），且已登记 [`rowboat-c42d85`](https://polyfork.dev/asset/rowboat-c42d85)（**694 面**）作为划艇候选；另外冰川极光有自建破冰船（[`glacierMarineLife.ts`](../../src/themes/glacierAurora/glacierMarineLife.ts)），悉尼与珊瑚群岛有可驾驶船只。
- **迁移与改造方案**：
  - **船体网格不重复造轮子**：划艇优先导入已评估过的 Polyfork `rowboat-c42d85`（694 面），港口工作船也可先从 Polyfork 筛选低面原模，严格遵循 `AGENTS.md`；
  - **重点迁移其“动态航行感”与涂装细节**：
    1. **四点采波摇晃公式**：在船首、船尾、左舷、右舷 4 个世界点采样海浪高度算出 `pitch` 和 `roll`，再用阻尼平滑，比单纯的正弦晃动真实得多；
    2. **V 形尾迹网格 + 噪声扩散 Shader**：可直接复用到悉尼渡轮、冰川破冰船与珊瑚群岛玩家小船；
    3. **船体分带涂装与水线苔藓/锈渍**：用于精修 [`glacierMarineLife.ts`](../../src/themes/glacierAurora/glacierMarineLife.ts) 里的“极光号”红色破冰船，消除目前的积木拼装感。

#### （5）风车 / 风力发电机（`mast` + `turbine` + `sweptDisc`）— ★★★☆☆
- **Northlight 做法**：塔筒 + 3 根拉索锚固 + 流线型机舱与尾舵 + 基于 NACA 翼型参数扭转生成的 3 片桨叶（`ns=34, np=26`），加上**高速旋转运动模糊**（3 组滞后半透明幽灵叶片 `ghosts` + 随转速显隐的程序化扫描圆盘 `sweptDisc`）。静态本体约 **8,000～10,000 面**。
- **本项目现状**：
  - [`newZealandPastureModels.ts`](../../src/rendering/decorations/decorationModels/newZealandPastureModels.ts) 已有荷兰塔式风车 `nz-windmill`（白灰高塔 + 圆顶 + 木阳台 + 4 叶帆布转轮），属于童话牧场风格。
  - [`建模视觉升级实施计划.md`](../planning/建模视觉升级实施计划.md) P2 规划的“风车”也是同一田园乐园语境。
- **迁移与改造方案**：
  - **题材不可混用**：现代三叶风力发电机**不能**用来替换新西兰荷兰风车。
  - **两处高价值应用**：
    1. 作为**冰川极光（科考营地供电）/ 黑沙火山岸 / 现代海岸**的新增可建造装饰或背景地标，按 12 段塔筒 + 8×10 段翼型叶片降细分重写为 **800～1,200 面**；
    2. **旋转运动模糊圆盘（`sweptDisc`）+ 迎风阻尼转向**写成通用 WebGL 材质，直接复用到现有直立旋翼类资产（如冰川直升机、钻井平台直升机 `heliModel.ts`）和风车转轮上，高速旋转时不再出现肉眼卡顿/频闪。

#### （6）其它高性价比可迁移项（6–13 简评）
- **6 组 CC0 实拍贴图**：可从 Poly Haven / ambientCG 下载原生 512px/256px 版本，优先在“双尺度旋转去重复”模式下试用于冰川雪地与港湾木栈道（需做打包体积增量评估）。
- **座头鲸 & 冰山群**：降细分至 1,500 面级别后，可极大丰富 `glacierAurora` 的冰海生态（目前只有红船和静态动物浮冰）与 `coralArchipelago` 远景奇观。
- **预烘焙三向光照体积烟雾（`TEX_SMOKE`）**：把体积 Ray-Marching 压成一张启动烘焙的 256×256 RGBA 贴图，运行时完全兼容 WebGL，仅需少量 Billboard 就能做出有左右受光立体感的烟柱（适合破冰船烟囱、蒸汽小火车、火山口）。
- **悬链串灯风摆 & 顶点波浪旗帜**：串灯用两头固定、中间下垂的 `pivot` 摆动组；旗帜用顶点着色器按 `s = x / length` 做二次方递增的飘动与无风下垂（`droop`），在所有港湾、舰船、营地上都适用。

---

## 3. 与本项目现有资产库及规划的对照盘点

结合 [`悉尼小小乐园经理-实施规划与任务拆解.md`](../planning/悉尼小小乐园经理-实施规划与任务拆解.md) §0.2 与活跃专题文档核查现状：

| 相关计划 / 主题 | 当前状态 | 与本次研究资产的衔接点 |
| :--- | :--- | :--- |
| **M15-C 悉尼港湾 P2**（[`M15-C-悉尼港湾P2-资产审计.md`](../planning/M15-C-悉尼港湾P2-资产审计.md)） | C2-a/b/c 与 C3 静态基线已完成，已跑通 Polyfork 离线烘焙 → 模型画廊人工验收链路，待人工昼夜截图验收 | 可在后续海港街具扩充时顺带评估航海灯浮标、Polyfork 划艇与精修海鸥 |
| **建模视觉升级实施计划**（[`建模视觉升级实施计划.md`](../planning/建模视觉升级实施计划.md)） | P1/P1.5/P3 已完；**P2**（小屋/城堡/风车/窗光/签名区）与 **P4**（全主题推广/LOD/后处理/观赏镜头）未全面展开 | GPU 雪花、预烘焙烟雾、旗帜波浪、海鸥精修、风车旋翼模糊可归入 P2/P4 共享视觉底座 |
| **冰川极光乐园（M14）** | 已上线并归档（第 8 个正式主题），当前仅依靠简单几何的破冰船与固定动物浮冰 | **最大受益主题**：雪花升级、破冰船涂装/烟雾/尾迹、座头鲸、冰山凹槽造型、小型风力机、木雪橇 |
| **珊瑚群岛（`0.12` 分支）** | 阶段 A–F 基本完成，处于待试玩验收阶段，已有航线生态与开船钓鱼 | 可复用航海灯浮标、划艇（Polyfork）、V 形船迹与海鸥振翅/滑翔节奏 |
| **崖岛海防（`1.17`–`1.18.4`）** | 2026-11-15 用户已搁置 | 暂不为其单独投入，仅延续其 `Polyfork资产复用指南.md` 的离线烘焙管线规范 |

**核查结论**：目前项目规划中**尚无**一份专门针对「跨主题共享自然特效与海滨/极地精修资产」的统一更新计划；现有机制作好了 `streetKit.ts`、`Polyfork/bake.mjs` 与 `summarizeSceneCost()` 守门，基础管线已经完备，非常适合以**小批次、跨主题共享件**的方式滚动更新资产库。

---

## 4. 分阶段资产库更新建议路线图（待立项审批）

建议分 **3 个独立批次**推进，每批均遵循「**现有盘点 → Polyfork 优先查选 → WebGL/预算适配重写 → 模型画廊/实机人工视觉验收 → `summarizeSceneCost()` 与单测守门**」：

### Batch 1：渲染质感与天气/动态共用件（零外部版权风险，立竿见影）
1. **GPU Instanced 双层雪花系统（升级 `SnowParticles.ts`）**：用 WebGL `ShaderMaterial` 重写，加入阵风拉伸雪丝并做好正交/透视双相机尺寸适配；覆盖冰川极光与全主题下雪天气。
2. **预烘焙三向光照体积烟雾模块**：在 `src/rendering/environment/` 或 `src/themes/shared/` 落地，先接入冰川破冰船烟囱与黑沙火山岸/蒸汽火车。
3. **WebGL 顶点风飘旗帜 + 船只四点采波摇晃/V 形尾迹共用件**：提升所有航海、港口场景的动态生命力。

### Batch 2：高复用海滨标准资产包（先查 Polyfork，缺失再低面自建）
1. **标准航海灯浮标（红/绿双色，600–1,000 面）**：先查 Polyfork；若无合适则按 Northlight 层次降细分自建并配闪烁灯效与水面泡沫环，进模型画廊验收后供给悉尼、珊瑚群岛、冰川极光、黑沙岸使用。
2. **Polyfork 木划艇（`rowboat-c42d85`，694 面）与港湾小艇导入**：沿用 `bake.mjs` 离线 JSON 管线并登记进 `Polyfork资产复用指南.md`。
3. **精修海鸥中模（300–600 面 + 关节翼滑翔/扇翅状态机）**：在保留现有远景低面实例化鸟群的前提下，为近景港湾、冰川及观赏模式补齐高辨识度海鸥。

### Batch 3：冰川/极地深度精修与 CC0 微纹理试点（结合视觉升级 P2/P4）
1. **极地科考小型风力发电机（800–1,200 面 + 旋翼扫掠模糊盘）** 与 **座头鲸 / 冰山拱门 / 木雪橇**，集中补强 `glacierAurora` 生态与生活感；其中旋翼模糊盘同时反哺直升机等现有设施。
2. **CC0 微纹理叠加试点**：从 Poly Haven / ambientCG 取 `512px` 以内压缩贴图做双尺度旋转去重复试验，在观赏模式与近景镜头验证画质增益及打包体积/显存影响后再决定是否全量推广。

---

## 5. 将 Northlight 能力沉淀为可复用 Skill vs 存入 `docs/research/` 可行性评估

### 5.1 结论：完全可行，且比单纯存放源码更适合长期复用

Antigravity 原生支持项目工作区级别的 Skill 发现机制（目录为 `.agents/skills/<skill-name>/SKILL.md`），采用**渐进披露（Progressive Disclosure）**：平时只向模型注入各 Skill 的 `name` 与 `description`，只有在执行建模、WebGL 特效或音频合成任务触发对应 Skill 时，才按需加载正文与子目录参考资料。

把 Northlight 的建模流程、Shader 公式与音效配方**抽象改写**为本项目专属 Skill，既不需要拷贝无协议原站代码，也能让后续所有主题开发直接按统一规范落地。

### 5.2 Skill 标准目录模板与子目录职责映射

对照 Antigravity Workspace Skill 规范，推荐子目录分工如下：

```text
.agents/skills/<skill-name>/
├── SKILL.md          # 必填：YAML frontmatter (name, description) + 核心步骤与验收命令
├── scripts/          # 可选：可执行辅助脚本（如面数/包围盒校验、CC0 贴图压缩、离线资源核验）
├── examples/         # 可选：适配本项目 WebGLRenderer + TypeScript + lowPolyModelContext 的最小可运行模板
├── resources/        # 可选：轻量参数表与资源清单（如 CC0 贴图源清单、面数预算表；不放数 MB 二进制）
└── references/       # 可选：深度手册（数学建模公式、TSL→WebGL 对照、正交尺度避坑、Web Audio 配方）
```

### 5.3 三种落地形态对比

| 维度 | 方案 A：纯 Skill 化（`.agents/skills/` 进 Git） | 方案 B：仅下载源文件放 `docs/research/` | **方案 C：混合方案（推荐）** |
| :--- | :--- | :--- | :--- |
| **Git 仓库体积** | 极小（仅文本模板、脚本与规约） | 大（`northlight.html` 约 4.15 MB，含 3.82 MB Base64 贴图，且为第三方整文件） | 极小（Skill 进 Git；本地参考被忽略不入库） |
| **对日常开发的帮助** | 高（触发即读流程、WebGL 模板与预算红线） | 低（每次开发都要重新阅读 4,300 行 WebGPU 代码再手动翻译成 WebGL） | **最高**（Skill 管工程执行，本地 `_refs` 管原版细节对照） |
| **正交视角与规范约束** | 可硬编码进工作流与验证步骤（如画廊验收、`summarizeSceneCost`） | 无约束，容易照搬万面模型或失效粒子参数 | **强约束**（遵循 `AGENTS.md` 资产优先级与项目预算） |
| **原站细节可追溯性** | 需重新联网抓取对照原版某处细节 | 本地完整保留 | **本地保留去掉 Base64 贴图后的 `main.js`（约 316 KB）** |

**推荐实施方案 C 的具体落法**：
1. 在 `.agents/skills/` 下创建聚焦的工作区 Skill 并提交到 Git，供所有主题复用；
2. 若希望本地长期保留一份原站代码以便随时查细节，仅把剥离 Base64 贴图后的 `main.js` 放入 `docs/research/_refs/`，并在 `.gitignore` 中忽略 `/docs/research/_refs/`（本地可查、不污染 Git 历史）。

### 5.4 推荐 Skill 拆分蓝图（避免单个巨型 Skill 造成误触发）

建议按职责拆分为 **2 个核心 Skill + 1 个可选 Skill**，每个 Skill 只服务明确的一类研发任务：

| 建议 Skill 名称 | 负责领域 | 核心内容与子目录沉淀 |
| :--- | :--- | :--- |
| `three-procedural-assets` | 程序化 3D 建模、资产复用与动效规范 | 严格嵌入 [`AGENTS.md`](../../AGENTS.md) 优先级（**现有模型 → Polyfork 离线烘焙 → 自建**）；`references/` 放放样/车削/四点采波摇晃公式与正交相机 `viewScale` 避坑；`examples/` 放关节翼海鸥状态机、低面浮标、几何合批与长轴 UV 模板；`scripts/` 放面数/包围盒与画廊验收检查清单 |
| `three-webgl-vfx` | WebGL 天气粒子与自然特效 | `examples/` 放双层 GPU Instanced 雪花（含正交尺度补偿）、预烘焙三向光照烟雾、顶点飘动旗帜、V 形船迹、旋翼扫掠模糊盘的 WebGL `ShaderMaterial` 模板；`references/` 放 TSL → WebGL GLSL 映射速查与性能守门要点 |
| `web-audio-procedural-sfx`（可选） | 零音频文件空间声景合成 | 仅在后续扩充主题音效时创建；`references/` 沉淀自制卷积混响、风啸/海浪/冰裂/海鸥/铜钟的 Web Audio API 参数配方 |

> **落地状态（2026-12-01）**：已按 **方案 C** 完成基础设施沉淀——
> - 工作区 Skill 已落地到 [`.agents/skills/`](../../.agents/skills/)：`three-procedural-assets`、`three-webgl-vfx`、`web-audio-procedural-sfx`（随 Git 追踪复用）；
> - 完整本地预览包（`northlight.html` 约 4.15 MB 含 Base64 贴图、`importmap.json`、`README.md`）已放置到 `docs/research/_refs/northlight/`，且 `/docs/research/_refs/` 已写入 [`.gitignore`](../../.gitignore) 忽略不入库；
> - 下一步待确认：从第 4 节 **Batch 1**（GPU 雪花、预烘焙烟雾、飘动旗帜/船迹）开始正式排期改造业务代码。
