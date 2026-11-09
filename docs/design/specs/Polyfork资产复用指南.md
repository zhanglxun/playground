# Polyfork 资产复用指南与使用登记

更新：2026-11-09。首个使用场景：1.18.0 崖岛海防。管线：免费 GLB → 离线适配 → 本地网格数据 → 现有模型契约。

## 1. 使用范围与许可

本轮用户在 Polyfork 评估后明确授权：先逐个调整第二幕母船、第三幕护卫舰，并记录资产使用。该授权补充 B0.1 原任务单对第三方模型的限制，仅覆盖本轮两项试用及本文。实现仍限于 `src/themes/cliffFortress/defense/models/**`；本文为用户新授权的文档。未改游戏接线、规则、UI、海面、其他主题、共享库或依赖。

依据 [Polyfork 官方许可](https://polyfork.dev/licensing)（本轮核对），免费低多边形网格可选择 CC BY 4.0；本项目这两份网格选择 **CC BY 4.0**，保留作者、来源链接、许可及修改说明。该选择适用于网格及其修改结果，不把资产的 `.mjs` 程序、HD 版本、宣传图或元数据一并视为 CC BY。

- 作者：Polyfork。
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)；[随资产保留的完整许可文本](../../../src/themes/cliffFortress/defense/models/polyfork/LICENSE-CC-BY-4.0.txt)。
- JSON 数据与最终合并几何的 `userData.asset` 均保留署名。后续复制/改造网格时须一起保留来源、许可和修改说明；正式发行须让这些署名随发行包提供，并在项目的署名入口展示，接线方负责最终入口。
- `polyfork/bake.mjs` 是本项目编写的离线转换工具，并非复制的 Polyfork 源模块。
- 本轮资产获取费用为 0；未订阅、未购买 HD、未调用付费生成。人工适配仍有成本。

## 2. 已使用资产

| 原资产与作者署名 | 原始三角形 | 本项目模型 | 完整模型三角形 / 预算 | 完整模型包围盒 min → max |
| --- | ---: | --- | ---: | --- |
| [Pirate Galleon by Polyfork](https://polyfork.dev/asset/pirate-galleon-2e9aea)，CC BY 4.0；modified for Playground | 4,461 | 第二幕西式海盗母船 | 4,593 / 6,000 | `[-18, -1.35, -4] → [18, 14.45, 4]` |
| [Hanga Roa Fishing Boat by Polyfork](https://polyfork.dev/asset/hanga-roa-fishing-boat-f09534)，CC BY 4.0；modified for Playground | 2,130 | 第三幕武装渔船护卫舰 | 1,426 / 1,500 | `[-5.75032, -0.30, -1.70] → [5.74968, 4.50, 1.70]` |

数值来自最终工厂返回的几何。母船计入船体、帆索、已平移的旗；护卫舰计入新增武器、雷达与旗。不含实例船员、携带艇及游戏特效。护卫舰实际长度占用 `11.50064`、宽度占用 `3.40`；水线原点取近似中心，保守包围尺寸覆盖原资产约 0.00032 的前后不对称。

### 2.1 第二幕母船改造

- 烘焙源节点的世界矩阵；绕 Y 转 `+π/2`，由 +Z 船首改为 +X；长度缩放到 36、宽度到 8；纵向不等比缩放保持帆装高度适中。
- 平移 Y `-1.35`，使源主甲板 3.75 对应项目主甲板 2.40；源船底进入水下。保留连续船壳、三桅帆装、暖木色、旧帆布色、栏杆、阶梯、舵轮与船尾灯。
- 原资产的帆是多层收束帆，不是全展开大帆；本轮保留这一造型。只新增一面本项目的骷髅旗。
- 用简单竖直舵板替换源舵上的水下阶梯铰接帽面；新增吊艇支臂及上层炮窗标识。
- 携带艇位置共 12 个，按船尾楼、主甲板、船首甲板分别给出实际高度；船员站位共 12 个，避开携带艇和吊艇锚点。Boss 位在船尾楼。
- 帆装分组并入 `rig`，旗保持局部坐标和 `flagPivot`；返回现有 `MothershipModel`，不带材质或动画。`addons` 仍为三个 null。
- 旧入口 `MOTHERSHIP_MODEL()` 继续返回第二幕；`MOTHERSHIP_MODELS[2]()` 使用本模型。第一、三幕母船不变。

### 2.2 第三幕护卫舰改造

- 源完整渔船 2,130 面由船体 1,712、渔网 184、舷外机 194、螺旋桨 40 组成。
- 原型试验发现，对整艘直接自动塌边会破坏船名牌、船舷与配色边界，最终未采用该结果。
- 保留原始船壳、油漆分带、驾驶棚、座位、船首及舷外机。删除整个渔网、渔网箱、四块空白船名牌、原密集扶手和八根中间栏杆柱；重建每侧三段简洁扶手。只删完整附件，不塌边船壳。整理后船体 1,092 面、舷外机 194 面。
- 船首转向 +X，纵长到约 11.5、宽到 3.4，Y 缩放 1.2、平移 -0.3，驾驶舱底板位于水面之上。
- 新增船首枪炮座、雷达横杆与骷髅旗，共 140 面；总计 1,426 面。保留约 74 面余量。
- 输出现有 `BoatModel`，`mast` 与 `wakeAnchor` 根据最终包围盒生成。第一、二幕护卫舰不变。

## 3. 本地文件与复用入口

路径均相对仓库根目录：

| 文件 | 用途 |
| --- | --- |
| `src/themes/cliffFortress/defense/models/polyfork/galleon.json` | 母船源网格的坐标适配、量化压缩数据及来源记录；包含源各分组，源 rudder 分组暂不用于最终模型 |
| `src/themes/cliffFortress/defense/models/polyfork/fishing.json` | 已按完整部件删减后的船体和舷外机数据及来源记录 |
| `src/themes/cliffFortress/defense/models/polyfork/geometry.ts` | 通用本地数据解码：恢复非索引 position/normal/color，创建新的、归调用者所有的几何 |
| `src/themes/cliffFortress/defense/models/polyfork/bake.mjs` | 固定源哈希、源节点世界矩阵烘焙、坐标转换、渔船部件筛选、退化/重复面过滤与数据输出 |
| `src/themes/cliffFortress/defense/models/polyforkMothership.ts` | `createPolyforkMothership()`，补充项目部件和锚点 |
| `src/themes/cliffFortress/defense/models/polyforkEscort.ts` | `createPolyforkEscort()`，补充武器、雷达、旗和占用尺寸 |
| `src/themes/cliffFortress/defense/models/polyfork.test.ts` | 离线、署名、所有权、船员/携带艇互斥与船壳连续性验证 |

运行时只读本地 JSON，没有 GLTFLoader、网络请求、纹理或新增依赖；源 GLB 无需随游戏加载。GLTFLoader 只在离线脚本中使用项目已有 Three.js 的附带模块。

保留的原版工厂为 `motherships.ts` 的 `createProceduralEraMothership(2)`（1,332 面）和 `escorts.ts` 的 `createProceduralEscort(3)`（316 面）。它们是后续远景模型候选，本轮没有接入自动 LOD。

其他场景需要时，可先调用模型工厂取完整船，或使用 `bakedGeometry` 取某个部件；调用者负责 dispose。重新缩放/旋转时，必须同步转换锚点、占用尺寸与水线，不可只改网格。合并几何后须重新附上 `userData.asset`，因为通用合并不会自动复制来源记录。

当前文件仍归崖岛 models 所有，尚未提取到 shared。不要为复用而整套复制海防控制器或渲染器；第二个正式场景确有需要时，再按它的文件所有权安排共用目录抽取。

## 4. 可复现的离线重建

本轮源文件 SHA-256：

```text
pirate-galleon-2e9aea.glb
6e2ca98345d3cac578852989dd0348f52a2cf973bb40a3966c359dc05ad78997

hanga-roa-fishing-boat-f09534.glb
492b2f7ce9d60552f563a0071707dfef80015c4f9d4aef3f509783178ad0dfeb
```

在项目根目录执行；仅下载用到的两份免费网格，不整库抓取：

```sh
curl -fSL -A 'Playground-asset-authoring' https://polyfork.dev/cdn/pirate-galleon-2e9aea.glb -o /tmp/polyfork-galleon.glb
curl -fSL -A 'Playground-asset-authoring' https://polyfork.dev/cdn/hanga-roa-fishing-boat-f09534.glb -o /tmp/polyfork-fishing.glb
node src/themes/cliffFortress/defense/models/polyfork/bake.mjs /tmp/polyfork-galleon.glb /tmp/polyfork-fishing.glb
npx prettier --write src/themes/cliffFortress/defense/models/polyfork/galleon.json src/themes/cliffFortress/defense/models/polyfork/fishing.json
```

源站文件更新时脚本会因哈希不匹配而停止。不要直接更新哈希绕过检查：先复核授权、节点、三角形数、坐标和渔船附件筛选结果，再更新配方。JSON 位置量化精度为 0.00001 项目单位，颜色按 sRGB 十六进制调色板保存，解码时转回线性色；法线按最终三角形重新计算。

本轮没有安装永久 MCP 配置。目录查询可使用公开 MCP `https://polyfork.dev/mcp` 或 [官方 HTTP 接口](https://polyfork.dev/prompt.txt)，获取后仍进入同一离线流程，运行时不依赖 MCP。

## 5. 后续资产选择与经济性

| 候选 | 建议用途 | 判断 |
| --- | --- | --- |
| [Rowboat](https://polyfork.dev/asset/rowboat-c42d85)，694 面 | 普通划艇或携带艇候选 | 先核对小艇自身预算与同屏数量，再适配；本轮未导入 |
| [Deck Cannon](https://polyfork.dev/asset/deck-cannon-17849e)，692 面 | 第二幕重点炮台或船炮 | 可以拆炮管/炮座复用；密集布置时先简化；本轮未导入 |
| [Lookout Watchtower](https://polyfork.dev/asset/lookout-watchtower-f1a5ce)，962 面 | 古代箭塔结构参考或改造基础 | 还需补射击平台、武器和项目锚点；本轮未导入 |
| [Pirate Captain](https://polyfork.dev/asset/pirate-captain-91f545)，4,205 面 | 单个船长/Boss 近景候选 | 不替换 ≤160 面的普通甲板船员；本轮未导入 |

第一幕中国福船未找到准确对应资产，继续自建。现代海上货轮也不应仅按 “Cargo Freighter” 名字选：目录中的同名资产可能是飞机或宇宙飞船。

收益重点是复用复杂舰船的轮廓、甲板建筑、帆索和附件，减少从零建模；简单箱桶和大量重复船员继续程序化更合适。两份本地网格 JSON 合计约 180 KB 文本，实际压缩传输增量需由最终构建分析确认。

按一艘第二幕母船、三艘第三幕护卫舰和 40 个 160 面船员上限估算，模型共 15,271 面；对应旧简模为 8,680 面，增加 6,591 面。该数值只是模型几何成本，不含携带艇、岛屿、塔防、特效或阴影重绘，不代表实际帧率。整个海防子树 220,000 面预算仍须由接线后的正式游戏统计。

## 6. 验证与交接

自动检查命令：

```sh
npx tsc -b
npx vitest run src/themes/cliffFortress/defense/models
npx eslint src/themes/cliffFortress/defense/models
npm test
```

本轮状态：模型实现完成；类型检查、models ESLint 与正式构建均通过；模型测试 5 文件 / 35 项通过，全量测试 285 文件 / 2,278 项通过；两份 JSON 离线重建后 SHA-256 完全一致。用户游戏内视觉验收 pending，实际 GPU 帧耗 pending。已检查离线软件投影预览，未开浏览器；软件预览不替代正式游戏画面或 GPU 性能证据。

旧母船测试中的“所有携带艇都必须靠近主甲板高度”已改为验证每个锚点距它正下方的实际甲板 0–0.3；十二个槽位、底面绕序、尺寸和预算检查均保留。新模型有真实船首/船尾高甲板，因此不能强迫所有槽位使用同一 Y。

新增验证覆盖：没有网络也可创建、来源信息保留、不同调用返回独立几何、携带艇按当前 0.8 倍尺寸不重叠、船员包围盒不穿携带艇、护卫舰两侧船壳可被外侧射线连续命中。所有检查都不修改渲染器。

交给 Claude 的接线点仍是 `MOTHERSHIP_MODELS`、`PIRATE_CREW`、`ESCORT_MODELS`。按幕切换、船员动画、正式护卫舰显示和署名入口由 Claude 处理。本轮没有改变这部分逻辑。用户重点看第二幕的船体层次和旧帆布、三层甲板上艇与人的间隔，以及第三幕武装渔船的辨识度、浮水深度和运动中的侧面。
