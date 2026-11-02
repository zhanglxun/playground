# AI 生成鱼类资产

## 生成能力与可接入性

### Takeaway

Tripo 和 Hyper3D Rodin 都能以图像或文字生成可导入 Three.js 的 GLB，并能给出 PBR 材质；但对于需要在图鉴中从任何角度观看、且具有特定鳍、须、诱饵杆或触腕的鱼类，生成结果应当视为“高质量底稿”，不能不经修型直接上线。

### Cited Findings

- Rodin 是从图像或文本创建 3D 资产的 HTTP API；生成是异步任务，包含提交、轮询和下载流程。— [Hyper3D API introduction](https://docs.hyper3d.ai/en)
- Rodin 可导出 GLB、USDZ、FBX、OBJ 或 STL；其官方说明列出完整 PBR 贴图集（Base Color、Normal、Metallic、Roughness、AO、Opacity、Emissive、Height）。— [Hyper3D character workflow](https://hyper3d.ai/use-cases/character-design)
- Rodin 的纹理接口能为已有模型与参考图片生成 PBR/Shaded/All 输出；接受 GLB/glTF、FBX、OBJ、STL、USDZ 输入，Basic 输出为 2K、High 为 4K。— [Hyper3D Generate Texture API](https://docs.hyper3d.ai/en/api-specification/generate-texture)
- Tripo 的 Smart Mesh 面向游戏/网页，可选 Quad 或 Triangle，P2.0 可设 500–50K triangles 或 500–25K quads；多视图最多四张，官方明确提示各视图的比例必须一致，否则形体会漂移。— [Tripo game-scene workflow](https://www.tripo3d.ai/blog/workflow-game-scene)
- Tripo 的高细节模型最高可到约 200 万面；其 Smart UV、纹理、重拓扑、分件、骨骼和 DCC Bridge 覆盖了生成后的常用工序。— [Tripo feature overview](https://www.tripo3d.ai/help/getting-started/what-features-does-tripo-have)
- Tripo OpenAPI 的原生结果是 GLB，也可转换为 GLTF、USDZ、FBX、OBJ、STL、3MF，并可指定贴图尺寸、格式、UV 合并与烘焙。— [Tripo conversion API](https://docs.tripo3d.ai/export/conversion.html)

### Inferences

- 本项目为 Three.js/Vite，GLB 是两家平台与 Web 运行时之间最短的交换格式；需要新增 GLTFLoader、资产预加载/释放、贴图色彩空间和压缩管线，而不是继续把高细节网格塞进现有实例化 `BufferGeometry`。
- 对 12 条百科鱼，优先用授权清晰的正侧背多角度参考图进行 image-to-3D；仅用文字会令鱼鳍、口部、触腕、棘刺在不可见一侧失真。
- 图鉴模型可保留 1 个高质量 GLB；水下鱼群、抛竿/举鱼仍保留现有低成本程序化模型或另制 LOD，避免把图鉴成本扩散到实时场景。

### Gaps

- 两个平台均未对“每一种真实鱼类从单张百科图生成后可直接投入游戏”的成功率作出保证；必须以本项目的安康鱼、海马、乌贼等代表样本试制验证。

## 成本、授权与数据边界

### Takeaway

商业发布应使用付费账户、由团队拥有或已获衍生授权的参考图，并保存生成记录；免费层输出的商业权利或数据使用边界不能作为上线依据。

### Cited Findings

- Tripo 官方说明：付费用户对其生成模型拥有使用、修改、分发和商业利用权；免费用户的输入和输出权利由 Tripo 保留。该说明同时强调，生成工具的许可不会替用户取得输入图片本身的权利。— [Tripo commercial-use guidance](https://www.tripo3d.ai/help/privacy-policy/how-to-use-tripo-models-commercially)
- Tripo 对付费用户承诺不将输入/输出用于训练；公开资产会授予其展示许可，且公开内容可能在账户删除后仍被保留。— [Tripo privacy and training guidance](https://www.tripo3d.ai/help/privacy-policy/how-to-understand-data-privacy-and-ai-training-at-tripo)
- Hyper3D 的条款称：Rodin 输出的使用不受其限制，但仍受条款、适用法律和第三方条款约束；其产品页也明确说商业使用取决于订阅计划和输入图像权利。— [Hyper3D terms](https://hyper3d.ai/legal/terms?lang=ja); [Hyper3D commercial FAQ](https://hyper3d.ai/use-cases/character-design)
- Hyper3D API 对请求和生成输出在活跃系统中保留 7 天，称不用于训练、不会发布到公开资产库或提供给其他用户。— [Hyper3D API data-retention policy](https://docs.hyper3d.ai/en/legal/data-retention-policy)
- Hyper3D 公开价格页显示 Creator 为每月 30 美元（年付折合 24 美元/月），估算约 60 个模型；直接购买信用点为 1.5 美元/credit。实际生成收费会随模型、质量和纹理附加项变化。— [Hyper3D pricing](https://hyper3d.ai/pricing?lang=de); [credit-cost guidance](https://hyper3d.ai/de/help/articles/how-many-credits-does-each-hyper3d-generation-cost)
- Hyper3D 文档显示纹理生成基础价为 0.5 credits，extreme-high 纹理模式另加 2.0 credits；价格页称模型生成从 0.5 credits 起。— [Hyper3D Generate Texture API](https://docs.hyper3d.ai/en/api-specification/generate-texture); [Hyper3D API pricing](https://hyper3d.ai/features/api)

### Inferences

- 12 个正式资产不应按“12 次生成”预算：至少为每种鱼预留多候选、一次重生/局部修正和人工验收；先做 3 条代表鱼（大青鲨、安康鱼、火焰乌贼）可以测出实际淘汰率，再决定全量制作预算。
- 百科图片本身通常受版权保护；可把它作为“解剖核对资料”，但输入平台和纹理参考最好使用自制多角度概念稿、可商用图源或明确允许衍生利用的素材。
- 对含儿童画像、未公开美术或合作方素材的工作流，Hyper3D 的 API 数据保留承诺更明确；无论选择哪家，都应在导入前建立“物种、输入来源、许可证、平台、提示词、版本、人工修改”台账。

### Gaps

- Tripo 官方搜索结果未给出稳定的当前订阅价格表，且两家价格均会改动；立项/付费前需在团队实际账户结算页确认。
- “不受限制使用”不等于全球范围内获得生成内容的可版权性或第三方侵权免责；法务结论需要另行确认。

## 鱼类生产流程、风险与人力判断

### Takeaway

最高收益不是把 AI 模型直接换进游戏，而是用 AI 加速网格和首版纹理，再由 Blender 完成轮廓、拓扑、UV、贴图与动画收口；这种混合流程能实质提升图鉴真实感，也能避免当前“抽象、悬空、不可旋转验收”的问题。

### Cited Findings

- Tripo 的官方游戏工作流把 High Detail 与 Smart Mesh 明确分开：前者优先表面细节，后者面向实时游戏；官方建议对实时资产先设多边形预算、必要时重拓扑，再重新检查轮廓。— [Tripo game-scene workflow](https://www.tripo3d.ai/blog/workflow-game-scene)
- Tripo 自己的生产流程将 AI 生成定位为开始而不是成品，并列出常见问题：细长三角形、平坦区过密、关节环线差、分离壳体、开边、内部面、法线不一致和不均匀的面分布。— [Tripo AI asset-pipeline guidance](https://www.tripo3d.ai/blog/ai-3d-asset-pipeline-for-game-studios)
- Tripo 的重拓扑指南建议：形变关键区域人工处理、宽大表面可自动处理、两者并用；完成后仍需检查变形、着色与引擎导出。— [Tripo retopology guide](https://www.tripo3d.ai/blog/retopology-workflow-a-step-by-step-guide-for-3d-artists)
- Tripo 的文字转 3D 文档将高细节模型定位为约 200 万面、数分钟的源模型，而 Clean Topology 模式为 500–50K 面、约 10–40 秒的生产网格；两者都还可进入纹理、重拓扑和骨骼环节。— [Tripo text-to-3D documentation](https://www.tripo3d.ai/product-doc/model-generation/text-to-3d)
- Hyper3D Rodin Agentic 目前标为 Beta，并称结果可能有不确定性；支持 1–5 张参考图、GLB/ USDZ/FBX/STL 输出。— [Rodin Agentic API](https://docs.hyper3d.ai/en/api-specification/rodin-agentic)

### Inferences

- 建议的高质量单鱼流程：授权参考与物种特征清单 → 多视图 image-to-3D 生成 3–5 个候选 → 选中后 Blender 修轮廓（眼、口、鳃、鳍根、棘刺/触腕）、删除内面并统一法线 → Quad/Decimate 到图鉴预算 → UV/烘焙法线 → 2K PBR 贴图人工补绘 → GLB 导出 → Three.js 图鉴旋转、移动端内存和加载验收。水下/钓获用途另做低模 LOD。
- 大青鲨、金枪鱼可最先试点：轮廓明确、左右近似对称，易看出 PBR 和曲面质量收益。安康鱼、海马、火焰乌贼、蓝环章鱼必须列为“高风险样本”，因为不对称附肢和特征器官会暴露 AI 生成错误，需更多 Blender 时间。
- 工作量的主要成本会转移到美术验收和 Blender 修型，而不在一次生成费用；因此适合先做 3 鱼试点并拿给孩子盲测，再按通过标准批量化，而不是一次性生成 12 个。

### Gaps

- 未对本项目目标设备的 GPU、移动浏览器范围、单页允许加载的纹理总量做基准测试，因此不能承诺具体 FPS、下载大小或每条鱼的最终三角形预算。
