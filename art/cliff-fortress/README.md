# 崖岛要塞：场景资源说明

> **2026-10-01 起，崖岛要塞整座岛由代码生成**（`src/themes/cliffFortress/`，见 [0.9.0 实施计划](../../docs/planning/0.9.0-崖岛要塞重构-实施计划.md) §8「按概念图重做」）。
> 运行时不再读取任何 Blender 产物：`public/models/cliff-fortress.glb`、加载器与 `scripts/build-cliff-fortress-glb.mjs` 已撤，旧实现归档在 git tag `archive/cliff-fortress-blender-terrain`。
> 本目录现在只是**参考资料**：概念图（`previews/concept-v03-*`，尤其 `concept-v03-rock-02.png` 俯视与 `concept-v03-rock-03.png` 三联是最终目标）、构图基线 `outline-01-reference-*`、用户提供的参考照片（`references/`）与外岛设计稿。2026-10-01 用户确认后，`blender/`、`source-mesh/`、`exports/` 与旧实机截图已删除；下文保留为历史记录，其中指向它们的路径已失效。

# 崖岛要塞：场景资源说明

状态：**建模草稿**，仅在 `DRAFT_THEMES`，不注册为可玩主题、不产生存档。

2026-09-22 起转向「Blender 出形 / 代码出质」，不再在 Blender 里做整岛形体微修。任务拆解见 [场景建设方案](../../docs/planning/崖岛要塞-场景建设方案.md)，方式评估见 [迭代方式评估](../../docs/design/reviews/cliff-fortress/2026-09-22-迭代方式评估.md)。

## 当前入口

- 预览：`/theme-scene-preview.html?theme=cliff-fortress&hour=16&zoom=1.08`
- Blender 工作文件：`blender/cliff-fortress-refinement.blend`（形体已定稿，**不再作为构建输入**）
- 运行时网格：`public/models/cliff-fortress.glb`（1.36 MB），由 `node scripts/build-cliff-fortress-glb.mjs` 从 `source-mesh/cliffFortressMesh.json` 生成
- Blender 导出脚本已删除——形体定稿后不再重新导出，`source-mesh/` 即事实来源；真要回 Blender 改形体，得按 .blend 重写导出脚本
- 截图：`node scripts/capture-cliff-fortress.mjs <轮次>`（开发服务器 5173 运行时）
- 运行时网格与代码：`src/themes/cliffFortress/`

## 保留资产

| 路径 | 说明 |
| --- | --- |
| `blender/cliff-fortress-refinement.blend` | 八轮精修的最终形体；只作溯源，不再是构建输入 |
| `blender/cliff-fortress-v03.blend` | 原始建模文件，仅供溯源，**不可覆盖工作文件** |
| `blender/checkpoints/20260920-153924-grounding-02.blend` | 唯一保留的回退点 |
| `previews/outline-01-reference-*.png` | V03 概念基线（俯视 / 海湾 / 反面），构图真值 |
| `previews/concept-v03-*` | 岩盘与灯塔概念研究 + 生成 prompt |
| `previews/runtime-refinement-08-*` | 阶段 1 改造前的状态，对比用 before 图 |
| `previews/stage1-glb-*` | 阶段 1 改造后的同机位实拍 |
| `source-mesh/cliffFortressMesh.json` | 八轮精修的完整导出（18.9 MB），glb 的构建输入 |
| `exports/restoration-report.json` | 被 `cliffFortress.test.ts` import，勿删 |
| `exports/grounding-02-report.json` | 接地基线记录 |
| `local-assets/r01-generation-record.json` | 付费生成记录（模型本体已删），仅作花费溯源 |
| `references/` | 用户提供的真实海岛照片与参考图 |

## 2026-09-22 清理

按用户确认删除八轮实验的中间产物，共约 302 MB（366 MB → 64 MB）。**这些文件不在 Git 里，已不可恢复**：

- 全部 14 个 Blender Python 脚本（含会覆盖精修成果的 `build_cliff_fortress.py` 与导出脚本 `export_refinement.py`）。形体定稿后管线不再经过 Blender，网格产物即事实来源。
- 截图脚本按项目约定移到 `scripts/capture-cliff-fortress.mjs`（与 `capture-atoll-*.mjs` 同级）。
- 6 个中间轮次 checkpoint（157 MB），保留 grounding-02。**回退能力仅限 grounding-02 与当前工作文件**，中间六轮形体状态已永久丢失。
- Blender 自动备份 `.blend1`（9.6 MB）。
- `runtime-refinement-02~07`、`baseline-restored-*` 等过期截图、全部对照 HTML/SVG 与 `coast-overlay-03.json`（31.6 MB）。
- 15 份过期轮次报告。
- 废弃路线原件 `island-fortress-original.glb`（67 MB）与 `r01-original-v30.glb`（42 MB）——Tripo 整岛与 R01 岩岸两条路线均已废弃。
- 全部 PNG 参考图与截图转 JPEG q92（23 MB→，视觉参考用途无可察觉损失）。

## 约定

- Blender 只负责岛体轮廓、地形高度场、地标摆位；岩壁分层、植被、房屋变体、水体归代码。
- 布局坐标用 Three.js X/Y/Z，Blender 构建时转 X/-Z/Y。
- 地形布局移动必须同步网格，不把装饰移动当作地形编辑。
- Blender 源文件、checkpoint、参考图、截图均被 `.gitignore` 排除。**忽略不等于备份，本地源文件仍需正常备份。**

## 外岛浅礁体验区概念设计（2026-09-23）

`previews/outer-island-design-review.html` 展示新的 Three.js 风格场景概念图与外岛房屋候选布局。`docs/design/reviews/cliff-fortress/outer-island-scene-brief.md` 记录风格、资产模块、候选坐标、性能预算与验收镜头。此阶段仅设计，外岛水屋和新浅礁尚未进入 Blender 或正式场景。
