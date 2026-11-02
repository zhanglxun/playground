# 项目图鉴渲染迁移评估

## 当前技术事实与兼容路径

### Takeaway
现有图鉴是独立的 Three.js 预览画布，且项目尚未接入任何 glTF/Draco/KTX2 加载器。因此可在不改变钓鱼掉落、存档和水下群鱼实例化机制的前提下，给图鉴新增一条 GLB/PBR 资产路径；GLB 是 Three.js 推荐的运行时资产格式。

### Cited Findings
- Three.js 推荐 glTF/GLB 作为导入/导出的优先工作流，理由是其面向运行时交付、紧凑且加载快，并承载网格、材质、纹理、骨骼、形态键和动画。[Three.js Loading 3D Models](https://threejs.org/manual/en/loading-3d-models.html)
- `GLTFLoader` 支持 glTF 2.0、Draco、Meshopt 与 KTX2 等扩展；Draco、KTX2 和 Meshopt 解码器需按资产实际扩展显式注册。[GLTFLoader](https://threejs.org/docs/pages/GLTFLoader)
- Draco 可显著缩小几何传输量，但增加客户端解码时间；官方建议复用一个 `DRACOLoader` 实例。[DRACOLoader](https://threejs.org/docs/pages/DRACOLoader.html)
- 纹理通常是 Three.js 应用最主要的内存成本；原始图像尺寸而非 JPG/PNG 文件体积决定大部分 GPU 内存，纹理尺寸应只保留到满足展示需求。[Three.js Textures manual](https://threejs.org/manual/en/textures.html)
- 仓库当前 `package.json` 仅依赖 `three@^0.185.1`；`FishPreview.tsx` 单独创建透明 `WebGLRenderer`、三盏灯和一个 `createCatchFish` 结果，图鉴关闭时会释放上下文。`fishModels.ts` 是程序化、实例化的鱼模型；项目内尚无 GLTFLoader/DRACOLoader/KTX2Loader 引用（本地代码审计，2026-11-02）。
- 项目已有 `renderer.info` 的真实 draw-call、三角面、几何体、纹理及 program 统计口径，可作为浏览器实测验收依据（本地 `src/rendering/SceneManager.ts`）。

### Inferences
- 应将写实模型限定为“图鉴预览专用”。水下鱼群、上钩跃出和角色手持继续用当前程序化低成本版本，避免把 12 个高纹理模型带入主游戏循环。
- 首次加载的感知风险主要是纹理上传和 shader 编译；图鉴打开时异步加载、显示现有 2D `FishIcon` 作为占位、按物种缓存已解析的 `Object3D`/纹理，会比预加载所有鱼更合适。
- 新增资产注册表应以 `speciesId -> { glbUrl, scale, rotation, framing, animation? }` 建模。加载成功则交给图鉴预览，失败保留现有程序化预览回退，因而不影响已完成内容。

### Gaps
- 当前未测得目标移动设备、网络条件及每条资产的三角面/贴图大小；任何具体预算须用选定的代表性 GLB 在真实图鉴入口测量后确定。

## 三档实施方案、成本与验收

### Takeaway
低档只能把“抽象”改善到更好的低多边形；中档以经过 Blender 整理的授权 GLB/PBR 资产替换图鉴模型，是效果/风险的平衡点；高档以 AI/外包生成后人工修型的定制资产达到最接近百科插图的效果，但内容生产与验收成本最高。

### Cited Findings
- 官方 GLTFLoader 能加载 PBR 材质与纹理，以及可选动画；若采用 KTX2，必须注册 KTX2Loader。[GLTFLoader](https://threejs.org/docs/pages/GLTFLoader)
- Three.js 文档明确指出：纹理未被引用后需要正确处理，且图像位图不会自动 GC；资源生命周期必须纳入卸载设计。[GLTFLoader](https://threejs.org/docs/pages/GLTFLoader)
- 官方纹理指南给出未压缩纹理的近似显存公式 `width × height × 4 × 1.33`，并强调 JPG 的下载文件变小不等于 GPU 显存更小。[Three.js Textures manual](https://threejs.org/manual/en/textures.html)

### Inferences
- **低档（程序化精修，低成本/低风险/低上限）**：继续 `fishModels.ts`，每条鱼改为 16–32 边的连续躯干、UV/顶点色或小型程序化图案、接触阴影与更好的图鉴灯光。技术改动最小，但无法自然提供真实鳞片、半透明鳍膜、复杂口腔及物种特有花纹；不适合解决小朋友对“像百科实拍”的核心投诉。工作量估计：建立一个样板鱼后，每种 0.5–1.5 人日，12 种共约 2–4 周；风险低，收益中低。
- **中档（授权 GLB + Blender 收口，推荐；中成本/高收益/中风险）**：为图鉴专用新增 GLB/PBR 加载与 `speciesId` 注册表；从有明确商业授权的来源选基础模型，统一在 Blender 完成比例、UV、法线、贴图尺寸、命名、骨骼/单段摆动和 LOD，然后导出 GLB。图鉴只加载当前物种，水下/手持仍走程序化模型。工程首批约 5–8 人日（加载、缓存/卸载、回退、测试与工具链）；资产整理约每种 0.5–2 人日，12 种约 2–5 周。风险是授权、不同来源风格不一、资产原始贴图过大；收益最高且可控。
- **高档（AI/外包/Blender 定制，最高成本/最高上限/高风险）**：用 Tripo/Hyper3D 等生成或外包美术先产出每种物种的多角度基模，再由 3D 美术完成解剖比例、拓扑/UV、烘焙 PBR、眼睛/口腔/鳍膜、贴图与动画。技术接入与中档相同，差别在资产生产和审稿。首批工程仍约 5–8 人日；每种人工收口常为 1–4 人日，12 种约 4–10 周。AI 产物不能直接上线：对称错误、鳍/牙/触腕粘连、无用高面数与不可靠 UV 是必检风险。高收益适用于图鉴核心内容和后续可扩展的“百科级”品牌标准。
- **建议验收门槛（先用一条沙丁鱼和一条安康鱼样板确定）**：360°旋转下眼、鳃、鳍根、牙/触腕不悬空；物种可在正侧、45°、正面辨认；色彩空间正确、无 UV 拉伸/接缝、PBR 材质有可读的体积高光；图鉴打开失败有低模回退；关闭后 renderer 的 textures/geometries 回落；真实目标移动端测首开、二次打开、draw calls、triangles、纹理内存。具体 MB/面数阈值不要在未测真机前虚构。

### Gaps
- “人日”是当前代码结构与常见资产整理步骤的工程估计，不是供应商报价或性能保证；需要以一条有许可证的沙丁鱼/安康鱼 PBR 试点测量后校准。
