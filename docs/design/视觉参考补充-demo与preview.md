---
适用阶段：M4 体验视角与产品打磨（灯光/天气/摄像机预设相关任务）
评审范围：`demo/demo.html`、`demo/preview.html` 中尚未被 [`悉尼小小乐园经理-实施规划与任务拆解.md`](../planning/悉尼小小乐园经理-实施规划与任务拆解.md) 第 2.1 节"demo.html 复用审计结论"覆盖的内容
---

# demo 与 preview 原型的补充视觉参考

规划文档第 2.1 节已经对 `demo/demo.html` 的场景建模、游乐设施动画、路灯与烟花系统做过复用审计，结论已经映射到 M0+、M3、M4 的任务列表，这里不重复。本篇只补充两点：`demo/demo.html` 里已实现但生产代码目前**没有迁移到位**的设施动画差异化逻辑，以及 `demo/preview.html` 提供的一套此前未被审计过的 2D UI 视觉语言。

## 1. demo.html 的设施动画类型比生产代码丰富，且这部分还没迁移完

`demo/demo.html` 的 `updateRides()`（对应 preview.html 同名函数，L330 附近）按 `animated` 数组里每一项的 `type` 分派不同运动方式：

```js
if(a.type==='spin')a.obj.rotation[a.axis]+=a.speed*dt;                              // 旋转木马、摩天轮
if(a.type==='drop'){a.t+=dt*.35;a.obj.position.y=10+Math.abs(Math.sin(a.t))*30}      // 跳楼机：吊舱沿 Y 轴升降
if(a.type==='orbit'){a.t+=dt*a.speed;a.obj.position.set(Math.cos(a.t)*a.r,1.6,Math.sin(a.t)*a.r);a.obj.rotation.y=-a.t} // 激流勇进：小船绕环形航道漂流
if(a.type==='tower'){a.t+=dt*.22;a.obj.position.y=18+Math.sin(a.t)*14}               // 观景塔：平台升降
if(a.type==='path'){...跟随 CatmullRom 曲线运动...}                                    // 过山车
```

而当前生产代码 `PlacedFacilityRenderer.update()`（`src/rendering/facilities/PlacedFacilityRenderer.ts:93-103`）对所有 `animatedRoot` 一律执行同一段 Y 轴旋转，跳楼机吊舱、激流勇进小船、观景塔平台因此都在原地"打转"，没有用上 demo 里已经设计好的 `drop`/`orbit`/`tower` 运动方式。这在 [`2026-07-21-场景建筑与建造菜单体验评审.md`](./reviews/2026-07-21-场景建筑与建造菜单体验评审.md) 的 P0 第 3 条里作为具体问题记录，这里补充明确的迁移来源：直接复用上面三段位移公式的思路即可，不需要重新设计动画曲线。

## 2. preview.html 提供了一套独立于 demo.html 的 2D UI 视觉语言，此前未纳入审计

`demo/preview.html` 的模拟核心代码（游客、设施、天气、路灯、烟花、镜头补间）和 `demo.html` 基本一致，真正不同的是它的 HTML/CSS 外壳：一套深色玻璃拟态（glassmorphism）风格的经营 HUD。

关键特征（`demo/preview.html:1-40` 附近的样式定义）：

- 配色：深蓝黑半透明面板（`rgba(9,20,33,.82)`）+ 青绿主色 `#4de0c1` + 暖黄警示色 `#ffc55c` + 珊瑚危险色 `#ff6f7d`，`backdrop-filter: blur(12px)` 做磨砂玻璃质感。
- 顶部条是 6 格数值网格（`.metrics` grid-template-columns: repeat(6, ...)），每格小标签 + 大数值的两行结构，比当前生产 HUD 的胶囊式资源条更紧凑、层级更清晰。
- 左侧常驻设施列表面板：每个设施一行，圆点表示运行/停运状态（`.dot` / `.dot.off`），点击设施行会调用 `setView()` 切换到该设施专属镜头。
- 底部是一排镜头预设按钮，直接由 `cameraViews` 字典渲染而来，包含"摩天轮座舱""过山车跟随""夜景观赏"等命名视角（`demo/preview.html` 内 `cameraViews` 定义），点击后用缓动曲线在 0.7 秒内补间过渡镜头位置和朝向——这正是规划文档 M4 里"实现游客跟随、摩天轮座舱和过山车跟随视角"任务可以直接参考的现成实现（缓动函数、命名视角字典结构都可以照搬到 `camera/` 模块）。

### 设计判断，不建议整体照搬

这套深色玻璃 HUD 视觉上确实比当前生产环境的浅色卡片 HUD更精致、信息密度控制得更好，但它的调性是"成人向数据仪表盘/经营模拟器"，和 PRD 里"面向儿童、操作结果要一眼可辨、一分钟内产生第一次正反馈"的定位并不完全一致——深色高密度数值网格对目标用户（儿童 + 陪同家长）不一定比现在的浅色卡片更友好。

建议只挑两点直接复用，而不是整体换肤：

1. **镜头预设的命名视角字典 + 缓动补间逻辑**（`cameraViews` 结构和 `setView()` 的补间实现）——这是纯功能性的，和 UI 视觉风格无关，可以直接迁移到 `camera/` 模块支撑 M4 的视角任务。
2. **设施列表行的"状态圆点 + 点击定位镜头"交互模式**——这个信息架构（列表项可点击、有明确的开/关视觉状态）值得参考，但配色和字号需要重新设计成儿童友好的版本，而不是照搬深色玻璃风格。

其余的深色玻璃美术风格本身，建议作为"确认过、暂不采用"的选项记录在这里，避免后续有人重新发现这个原型后又花时间评估一遍。
