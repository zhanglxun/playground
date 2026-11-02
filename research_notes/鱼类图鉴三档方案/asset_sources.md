# 现成资产与授权接入

## 哪些来源适合中档方案

### Takeaway

中档方案应以“逐个物种取得可核验许可的 GLB/PBR 原型，Blender 统一比例、贴图和网格后导出”为交付单位；不能把聚合平台的搜索结果或模型预览，直接视作整个素材库都可商用。对网页儿童产品，CC0 是最低法务摩擦的首选，CC BY 可用但必须在产品内保留可访问的署名，付费商店只选明确标示 Royalty Free、排除 Editorial 的单个商品。

### Cited Findings

- Poly Haven 明确把其 3D 模型、纹理和 HDRI 以 CC0 发布：可商用、可再分发，且不要求署名；但其网站内容和 logo 本身不随资产授权。 [Source](https://polyhaven.com/license)
- Kenney 表示其资产页的游戏素材均为 CC0，可用于商业项目，署名不是要求。它是低风险的通用游戏资产来源，但应逐个确认是否确有符合目标鱼种与写实质量的模型。 [Source](https://kenney.nl/support)
- Sketchfab 的官方说明称下载模型中有大量 Creative Commons 资产；使用 CC 资产时，应用需清晰展示模型许可、作者署名及 Sketchfab 来源。 [Source](https://sketchfab.com/developers/download-api/guidelines)
- Sketchfab 对 CC0 的说明是可无条件分发、改编和商用；CC BY 则要求署名，叠加 NC、ND、SA 条款会进一步限制用途，因此面向可能商业化的游戏应排除任何含 NC 或 ND 的模型。 [Source](https://www.sketchfab.com/blogs/community/refine-downloadable-model-searches-with-new-license-filters/)
- CGTrader 官方将 Royalty Free 描述为可用于包括游戏、影片、VR/AR 在内的商业最终作品；Editorial 仅可用于非商业场景，且下载的原始资产不能转售、赠与或按原样转让。 [Source](https://help.cgtrader.com/hc/en-us/articles/360015193418-What-is-the-difference-between-Royalty-Free-and-Editorial-licenses)
- BlenderKit/Blendkit 的检索结果没有给出足够稳定的官方许可页可作本报告依据；因此如果使用它，采购/制作记录应保存具体资产页面在下载当天的许可证文本，不应凭“BlenderKit 来源”笼统认定可商用。

### Inferences

- 12 个新增鱼种中，蓝鳍金枪鱼、鲨鱼、海马、章鱼等常见物种更可能从市场或 CC 库获得合适的起点；深海黑叉齿鱼、尖牙鱼、火焰乌贼等应预留 Blender 改型或定制制作成本，不能把“存在一个相近鱼类模型”当成百科图鉴可交付。
- 资产登记表至少记录：物种 ID、来源 URL、作者、许可证、下载日期、是否含贴图、是否已修改、署名文案、审核人。这比在代码注释里写来源更可审计。

### Gaps

- 没有对任一特定市场模型做逐项采购或授权核验；价格、库存和许可证均会变动，立项时须由负责人复核单个条目。
- 未发现足以覆盖所有 12 种、写实风格、统一授权的单一免费海洋生物库；将它作为前提风险很高。

## GLB PBR 的接入、优化与运行成本

### Takeaway

现有项目使用 Three.js 0.185 与 Vite，但尚未接入 GLTFLoader 或压缩资产流水线；导入真实资产是可行的，但必须新增“图鉴专用 GLB 资产 + 装载/释放 + LOD/贴图预算”这一层，不能把高面模型直接塞进当前 `fishModels.ts` 的实例化程序几何系统。

### Cited Findings

- Blender 的 glTF 导出支持网格、纹理、相机、灯光与动画；核心材质是 Metal/Rough PBR，可包含 base color、metallic、roughness、烘焙 AO、normal 和 emissive。导出时四边面和 n-gon 会转三角面，UV 接缝和硬边会增加导出的顶点数。 [Source](https://docs.blender.org/manual/en/3.2/addons/import_export/scene_gltf2.html)
- Three.js 的 `GLTFLoader` 支持 glTF 2.0、`KHR_draco_mesh_compression`、`KHR_texture_basisu`、meshopt 等扩展；KTX2、Draco、Meshopt 分别须在加载前注册对应加载器/解码器。 [Source](https://threejs.org/docs/pages/GLTFLoader)
- Three.js 说明 Draco 可显著缩小几何传输体积，但会增加客户端解码成本，并建议复用一个 `DRACOLoader` 实例。 [Source](https://threejs.org/docs/pages/DRACOLoader.html)
- `GLTFLoader` 文档提示位图不会因对象引用消失而自动由 GC 回收，纹理需要明确释放；这对频繁打开、关闭图鉴预览尤其重要。 [Source](https://threejs.org/docs/pages/GLTFLoader)

### Inferences

- 推荐资产格式是每种鱼一个审定后的 `.glb`：UV、贴图和法线在 Blender 定稿，图鉴使用 PBR 材质；水下群游继续使用现有低面实例模型，避免用 28 个写实 GLB 替换大量实时鱼群。
- 图鉴模型可设两档：预览使用约 5k–20k 三角形/物种、1k–2k 贴图；近距离观察加载高档，卡片缩略图用渲染图或低档 LOD。上述数值是工程起点而非已测性能承诺，须在目标移动设备实测。
- 用 KTX2/BasisU 压缩贴图并在加载前配置 `KTX2Loader`；网格优先做 meshopt 或 Draco 的 A/B 包体、首屏和解码测试，而不是默认两种压缩叠加。关闭图鉴时缓存可复用资产，但主题卸载时必须 dispose 几何、材质和纹理。

### Gaps

- 当前仓库未找到 GLTFLoader、DRACOLoader、KTX2Loader 或既有 `.glb` 资产，故没有可直接套用的加载器、资源缓存或目标机性能数据。
- 未指定最低设备、网络条件、包体上限和可接受的首次打开延迟；这些会决定是图鉴全部预载还是按需加载。
