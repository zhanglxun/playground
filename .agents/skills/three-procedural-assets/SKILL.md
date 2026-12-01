---
name: three-procedural-assets
description: >-
  Use when creating, upgrading, or auditing Three.js 3D models, coastal/Arctic/ecological
  props, and mechanical or creature animations in this repository. Enforces existing-asset
  reuse, Polyfork-first sourcing, WebGL/OrthographicCamera legibility, batching, and
  triangle/draw-call budgets.
---

# Three.js 程序化建模与资产复用规范

本 Skill 用于指导本项目在 `Three.js`（`WebGLRenderer` + 正交主玩法视角 / 透视观赏模式）下新增或精修 3D 模型与动效，确保高视觉可读性的同时严格守住面数、DrawCall 与内存生命周期基线。

## 核心工作流（按序执行）

1. **严格遵循资产来源优先级（[`AGENTS.md`](../../../AGENTS.md)）**
   - 第一优先：检查项目现有模型与共用件（如 `src/themes/shared/lowPolyModelContext.ts`、`src/themes/shared/streetKit.ts`、各主题既有工厂）。
   - 第二优先：查询 **Polyfork** 免费低面 CC BY 4.0 GLB，并沿用 [`Polyfork资产复用指南.md`](../../../docs/design/specs/Polyfork资产复用指南.md) 的「`bake.mjs` 离线烘焙 → 本地 JSON → 写入 `userData.asset` 署名」管线。
   - 第三优先：确认均无合适资产或仅需局部造型/动态升级时，再独立自建程序化网格。**严禁直接拷贝第三方无协议 JS 源码。**

2. **几何构型、合批与 UV 投影**
   - 静态重复部件优先复用 `LowPolyModelContext`（`InstancedMesh`），或按材质分桶合并 `BufferGeometry`（`mergeGeometries`）并写入局部顶点色微抖动以保留单体色差。
   - 避免单色大块积木感：木板/船体等使用长轴自动 UV 投影与分带涂装；有机体使用参数放样（`loft`）、车削（`LatheGeometry`）或样条管线（`TubeGeometry`）。
   - 详细几何与动效配方见 [modeling-patterns.md](./references/modeling-patterns.md) 与代码模板 [procedural-kit-recipes.md](./examples/procedural-kit-recipes.md)。

3. **正交视角可读性与面数/DrawCall 预算校验**
   - 核对本项目正交相机与尺度避坑规约：[budget-and-ortho-rules.md](./references/budget-and-ortho-rules.md) 及预算表 [asset-budgets.json](./resources/asset-budgets.json)。
   - 运行预算校验脚本：
     ```sh
     node .agents/skills/three-procedural-assets/scripts/check-budget.mjs --category <key> --triangles <n> --drawcalls <m>
     ```
   - 接入场景后，使用 `src/rendering/sceneCost.ts` 的 `summarizeSceneCost()` 做回归守门。

4. **材质隔离与生命周期清理**
   - 几何体可跨实例共享（推荐引用计数池），但**每个可建造实例必须拥有独立的材质引用**，防止建造预览 `softenPreview` 污染已摆放物体。
   - 所有模型工厂必须保证 `dispose()` 完整释放自身创建的几何、材质与纹理。

5. **画廊与实机人工视觉验收**
   - 新建/精修模型先挂入模型画廊（`src/tools/modelGallery.ts`）或预览页，确认白天/夜晚、正交默认镜头与观赏近景下的轮廓、底面贴地（`y = 0`）与穿插情况，**自动化测试不能替代人工视觉验收**。
