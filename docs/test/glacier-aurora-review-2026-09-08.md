# 冰川极光乐园（`glacier-aurora`）接入审查报告

**审查日期**：2026-09-08
**基线提交**：`eaa8797`（分支 `0.4.0`，工作区干净）
**审查范围**：建模 → 场景接入 → 工程规范，对照 [`docs/planning/新增主题检查清单.md`](../planning/新增主题检查清单.md)
**被审查提交**：
- `1dfa111` feat(glacier-aurora): add glacier aurora theme with facilities, decorations, and missions
- `eaa8797` feat(glacier-aurora): update facilities and missions with new attractions and descriptions

**审查结论**：**该主题目前不满足检查清单 §11「开放判定」，不应处于 `availability: 'playable'` 状态。分支现在是红的。**

> 本文档是给实现者（GPT-6 Astra）自查用的。每一条都附了可复现的命令和实测输出，请逐条自己跑一遍确认，不要只看结论。凡是标注「已实测」的，都是本次审查真实执行过的命令与真实回显，不是推断。

---

## 零、先跑这一组命令

```bash
npx tsc -b --pretty false          # ✅ 通过
npx eslint .                       # ✅ 通过
npx vite build                     # ✅ 通过
npx prettier --check src/themes/glacierAurora   # ❌ 失败
npx vitest run                     # ❌ 934 例中 2 例失败
npx playwright test e2e/theme-selection.spec.ts # ❌ 失败
```

| 检查 | 结果 |
|---|---|
| `tsc -b` | ✅ 通过 |
| `eslint .` | ✅ 通过 |
| `vite build` | ✅ 通过 |
| `prettier --check` | ❌ `src/themes/glacierAurora/createGlacierAuroraWorld.ts` 未格式化 |
| `vitest run` | ❌ **934 例中 2 例失败** |
| `playwright test theme-selection` | ❌ 失败 |

> 注意：本项目的 `tsc --noEmit` 是空转（检查零个文件、永远通过），类型检查必须用 `tsc -b`。上表用的就是 `tsc -b`。

---

## 一、门禁：分支是红的（已实测，不是推断）

### 1.1 `themeUnlock.test.ts` —— 改了一半的测试

解锁门槛从 30,000 降到 20,000（[`src/themes/themeCatalog.ts:86`](../../src/themes/themeCatalog.ts)），测试里的 `condition` 常量跟着改了，但下面那条断言没动：

```ts
// src/themes/themeUnlock.test.ts:19-25
const condition = { kind: 'coins-in-one-park', amount: 20_000 } as const
// 判据只看 `bestParkCoins`——调用方（App）用 Math.max 归并，不用求和。
// 新档开局就送 500 金币，求和可以靠反复建新档刷出来。
expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 29_999 }).unlocked).toBe(
  false,
)
expect(evaluateThemeUnlock(condition, { ...nothing, bestParkCoins: 20_000 }).unlocked).toBe(true)
```

29,999 ≥ 20,000，现在当然解锁。

**实测输出**：

```
 FAIL  src/themes/themeUnlock.test.ts > 主题解锁条件 > 金币门槛按单座乐园算，不是所有档案求和
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ src/themes/themeUnlock.test.ts:22:92
```

这不是"顺手对齐数字"。看那条注释就知道，这条断言守的是**"求和刷金币"漏洞**——它现在被改成了永假，等于把这个守卫拆了。

**并且：门槛为什么要从 30,000 降到 20,000，两次提交信息里一个字都没有。** 这是一次没有记录理由的数值平衡改动，它同时影响主题目录、解锁进度文案和 e2e。

**自查项**：
- [ ] 修复断言（`29_999` 这一档要重新选一个真正小于门槛的值，或把 `condition` 改回 30,000）
- [ ] 说明门槛调整的理由，并同步到相关文档

### 1.2 `landmarkModuleFormat.test.ts` —— 地标数据没走单一真相

**实测输出**：

```
 FAIL  src/tools/landmarkModuleFormat.test.ts > landmark modules match the generator byte for byte > glacier-aurora is up to date
AssertionError: 主题 glacier-aurora 没有登记地标模块路径: expected undefined to be defined
 ❯ src/tools/landmarkModuleFormat.test.ts:46:76
```

其他 7 个主题都有 `xxxLandmarks.ts`（整文件由场景编辑器生成，例如 `src/themes/redRockCanyon/redRockCanyonLandmarks.ts`），glacier 把三个地标**硬写在 [`src/themes/glacierAurora/glacierAuroraTheme.ts:107-111`](../../src/themes/glacierAurora/glacierAuroraTheme.ts) 里**：

```ts
landmarks: [
  { id: 'glacier-camp', position: [32, 8, 8] },
  { id: 'glacier-north-wall', position: [0, 8, -30] },
  { id: 'glacier-south-fracture', position: [-10, 8, 32] },
],
```

也没登记进 `LANDMARK_MODULE_PATHS`（`src/tools/sceneEditorSaveTargets.ts`）。

**后果**：场景编辑器保存不了这个主题的地标——正好绕开了「场景布局数据化与地图编辑器」E1 那一整轮"单一真相"工作。`src/tools/landmarkModuleFormat.ts` 的文档里写得很清楚为什么地标要单独成文件：

> 那份文件还手写着网格、保护区、任务、设施目录和初始状态，机器不能整文件覆盖，只能正则替换中间一段——很脆。拆出来之后「保存」就是整文件覆盖，零解析风险。

这条测试就是为拦这件事写的，它拦住了，然后被留在红里。

**自查项**：
- [ ] 新建 `src/themes/glacierAurora/glacierAuroraLandmarks.ts`（内容必须与 `formatLandmarkModule('glacier-aurora', ...)` 逐字节相同）
- [ ] 在 `LANDMARK_MODULE_PATHS` 登记路径
- [ ] 在 `landmarkModuleFormat.test.ts` 的 `SOURCES` 里加 `?raw` 导入
- [ ] `glacierAuroraTheme.ts` 改为 `import { GLACIER_AURORA_LANDMARKS } from './glacierAuroraLandmarks'`

### 1.3 `e2e/theme-selection.spec.ts` —— 实跑确认失败

```ts
// e2e/theme-selection.spec.ts:26,29
await expect(locked.filter({ hasText: '冰川极光乐园' })).toContainText('30,000 金币')
await expect(locked.filter({ hasText: '冰川极光乐园' })).toContainText('0 / 30,000')
```

**实测输出**：

```
    Error: expect(locator).toContainText(expected) failed

    Locator: locator('.theme-nav-item.is-locked').filter({ hasText: '冰川极光乐园' })
    Expected substring: "30,000 金币"
    Received string:    "❄️冰川极光乐园一座乐园攒到 20,000 金币后开放0 / 20,000"
    Timeout: 10000ms

      24 |   const locked = page.locator('.theme-nav-item.is-locked')
      25 |   await expect(locked).toHaveCount(2)
    > 26 |   await expect(locked.filter({ hasText: '冰川极光乐园' })).toContainText('30,000 金币')
         |                                                      ^
        at /Users/jarvis/project/game/playground/e2e/theme-selection.spec.ts:26:54
```

这条 spec 的文件头注释专门写了它守的是**"文案撒谎"不会再回来**（副标题由解锁条件推导，必须和 `THEME_CATALOG` 对得上）。改了目录里的条件却没跟着改这里，正是它要拦的那类问题。

**自查项**：
- [ ] 按最终确定的门槛值同步 e2e 的两处断言

### 1.4 `prettier --check` 失败

```
Checking formatting...
[warn] src/themes/glacierAurora/createGlacierAuroraWorld.ts
[warn] Code style issues found in the above file. Run Prettier with --write to fix.
```

**自查项**：
- [ ] `npx prettier --write src/themes/glacierAurora/createGlacierAuroraWorld.ts`

---

## 二、接线：任务链是空转的

[`src/themes/glacierAurora/glacierAuroraMissions.ts:7`](../../src/themes/glacierAurora/glacierAuroraMissions.ts)：

```ts
export const GLACIER_AURORA_INITIAL_UNLOCKED_FACILITY_IDS = Object.keys(
  GLACIER_AURORA_FACILITY_CATALOG.definitions,
) as readonly string[]   // ← 全部 18 个设施，开局全开
```

**横向对比**（`grep -rn "INITIAL_UNLOCKED_FACILITY_IDS = " src/themes/*/`）：

| 主题 | 初始解锁 |
|---|---|
| sydney | `['carousel']` |
| guangzhou | `['carousel']` |
| paris | `['carousel']` |
| egypt | `['carousel']` |
| new-zealand | `['carousel']` |
| red-rock-canyon | `['carousel']` |
| atoll-lagoon | 7 个（显式列举，附了理由注释） |
| **glacier-aurora** | **全部 18 个** |

**后果一：四条教程任务的解锁奖励全是空操作，而奖励文案在撒谎。**

| 任务 | `rewardLabel` | 实际 |
|---|---|---|
| `glacier-first-ride` | 奖励：100 金币，**解锁休闲长椅** | `bench` 开局就有 |
| `glacier-service-start` | 奖励：120 金币、1 颗快乐星星，**解锁洗手间与垃圾桶** | `toilet` / `trash-bin` 开局就有 |
| `glacier-final-step` | 奖励：200 金币、1 颗快乐星星、**解锁空中航线**与自由建造 | `glacier-helicopter` 开局就能建 |

**后果二：绕过了 `ProgressionSystem` 给两个新设施定的门槛。**

```ts
// src/domain/progression/Progression.ts:65-66
{ facilityId: 'glacier-helicopter', requiredHappyStars: 14, requiredParkLevel: 5 },
{ facilityId: 'biplane-runway', requiredHappyStars: 16, requiredParkLevel: 5 },
```

**为什么现有测试没拦住**：`src/themes/missionChainCompleteness.test.ts` 只守"任务链走不到 `unlockFreeBuild`"这一个方向（这是 2026-09-06 红岩峡谷上线时踩的坑），不守"开局就全开"这个反方向。glacier 的最后一条任务确实给了 `unlockFreeBuild: true`，所以它绿着通过了。

**自查项**：
- [ ] 把 `initialUnlockedFacilityIds` 收回 `['carousel']`（或像环礁那样显式列举并写清理由）
- [ ] 收回之后重新核对四条任务的 `rewardLabel` 与实际奖励是否一致
- [ ] 考虑给 `missionChainCompleteness.test.ts` 补一条反方向断言：初始解锁集合不得覆盖任务链后续要发放的设施

---

## 三、内容：几乎全是从别的主题借的

### 3.1 装饰模型 0 个是自己的

`src/themes/glacierAurora/glacierAuroraDecorations.ts` 的六个装饰全部指向悉尼和环礁的模型：

| 装饰 id | 中文名 | 实际用的 `modelKey` |
|---|---|---|
| `frost-willow` | 冰霜灌木丛 | `sydney-eucalyptus-grove`（澳洲桉树林） |
| `aurora-lamp` | 北极路灯 | `atoll-buoy-string`（热带浮标串，还挂着 `nightGlow: true`） |
| `icefront-lighthouse` | 冰原信号塔 | `sydney-mini-lighthouse` |
| `polaris-bench` | 冰穹观景椅 | `sydney-shell-bench` |
| `frost-dockline` | 冻沿系索桩 | `sydney-mooring-bollards` |
| `observation-pod` | 观测舱 | `atoll-diving-telescope` |

**横向对比**（`for f in src/themes/*/*Decorations.ts; do grep -o "modelKey: '[^']*'" $f | sort -u; done`）：

| 主题 | 自有前缀模型数 |
|---|---|
| sydney | 12 个 `sydney-*` |
| guangzhou | 12 个 `guangzhou-*` |
| atoll-lagoon | 12 个 `atoll-*` |
| new-zealand | 11 个 `nz-*` |
| egypt | 10 个 `egypt-*` |
| paris | 8 个（`iron-streetlamp` / `garden-fountain` 等法式命名） |
| **glacier-aurora** | **0 个 `glacier-*`** |

装饰总数也是最低的：glacier 6 个，其余 8–12 个。

这正是检查清单 §5「主题设施名称、描述、颜色和图标没有遗留其他城市文案」和 §10「连续切换两个主题时没有模型、任务、设施名称或 UI 串场」要挡的事——**在冰面上放一丛澳洲桉树，把热带浮标串当成北极路灯点亮**。

> 注意 `validateThemePack` 拦不住这个：它只校验 `decoration.modelKey ∈ theme.models.decorationModelKeys`，而后者就是从这些装饰自己身上 `map` 出来的，是个恒真的循环校验。

### 3.2 主题区铺装也是借的

```ts
// glacierAuroraDecorations.ts:106,116
groundPavingKey: 'wood-boardwalk',   // 悉尼的键
groundPavingKey: 'sand',             // 埃及的键
```

查 `src/rendering/decorations/ZoneGroundOverlayRenderer.ts` 的 `GROUND_PAVING_COLORS`：

- `'wood-boardwalk': 0xc9a876` —— 木黄色
- `'sand': 0xe0c17e` —— 沙漠黄

也就是说这两个主题区成区后，会在冰面上刷出**一块木黄、一块沙黄**的地面叠加层。

### 3.3 `palette` 一个是借的、一个填错了字段类型

```ts
palette: 'navy-white',    // 悉尼海港区用的同一个
palette: 'light-gravel',  // ← 这是个「铺装 key」，不是配色 key
```

`'light-gravel'` 在 `GROUND_PAVING_COLORS` 里是铺装色（也是默认回退色 `0xd8c9a9`），从来不是任何主题的 `palette` 值。其余六个主题的 palette 全是自造名：`coral-reef` / `bay-resort` / `sand-lapis` / `terracotta-camel` / `pasture-green` / `forest-glow` / `limestone-gold` / `seine-cafe` / `grey-brick-vermillion` / `red-gold` / `terracotta-eucalyptus`。

### 3.4 三个设施皮肤是纯改名，视觉零差异

```ts
// glacierAuroraDecorations.ts:124-145
'glacier-ice-carousel': { baseFacilityType: 'carousel',          modelKey: 'carousel-low-poly' },
'arctic-cream-kiosk':   { baseFacilityType: 'ice-cream-shop',    modelKey: 'ice-cream-kiosk-low-poly' },
'arctic-helicopter':    { baseFacilityType: 'glacier-helicopter',modelKey: 'glacier-helicopter-low-poly' },
```

三条**都没有 `palette` 字段**，`modelKey` 就是基础设施本身的模型。对比新西兰：

```ts
// newZealandZones.ts:43-77 —— 同样复用基础 modelKey，但每条都带 palette
'pasture-carousel':          { modelKey: 'carousel-low-poly',              palette: 'pasture-green' },
'windmill-observation-tower':{ modelKey: 'observation-tower-low-poly',     palette: 'pasture-green' },
'fern-forest-ferris-wheel':  { modelKey: 'ferris-wheel-harbour-low-poly',  palette: 'forest-glow' },
'mushroom-drop-tower':       { modelKey: 'drop-tower-low-poly',            palette: 'forest-glow' },
```

`palette` 才是皮肤真正起作用的地方。现在这三个"皮肤"只换了个名字，玩家看不出任何区别。

### 3.5 音频是复制的

```bash
$ md5 -q public/audio/themes/*/day.mp3 | sort | uniq -d
bbd11a4ed08b7011b2fc6d2b14c35b55
```

```
bbd11a4ed08b7011b2fc6d2b14c35b55  public/audio/themes/atoll-lagoon/day.mp3
bbd11a4ed08b7011b2fc6d2b14c35b55  public/audio/themes/glacier-aurora/day.mp3
```

`public/audio/themes/glacier-aurora/day.mp3` 与 `atoll-lagoon/day.mp3` **md5 完全相同**，是同一个文件的字节级副本（1,566,188 字节）。其余六个主题的曲子两两互不相同。

后果：构建产物里多了 1.5 MB 重复资源，而冰川极光放的是热带潟湖的曲子。音频目录名叫「冰川极光 · 寒光」（`src/audio/themeAudioCatalog.ts:19`），文案与实际内容不符。

对应检查清单 §4「生产构建体积变化已记录，新增大型资源有明确加载策略」。

**自查项（第三节整体）**：
- [ ] 补 `glacier-*` 前缀的装饰模型（至少覆盖路灯、灌木/冰塔这类会大量摆放的）
- [ ] 换成冰面合适的 `groundPavingKey`，必要时在 `GROUND_PAVING_COLORS` 新增条目
- [ ] `palette` 改成自造的冰川配色名，并给三个设施皮肤补上 `palette`
- [ ] 换一条真正属于冰川的 `day.mp3`，或明确说明暂时复用并登记为已知限制

---

## 四、建模：截图实拍

复现方式（本次审查实际用的脚本，放在项目根目录跑，跑完删掉）：

```js
// shot.tmp.mjs —— 需要先 npm run dev -- --host 127.0.0.1 --port 4173
import { chromium } from '@playwright/test'
const urls = [
  ['glacier-17', 'http://127.0.0.1:4173/theme-scene-preview.html?theme=glacier-aurora&hour=17.5'],
  ['glacier-13', 'http://127.0.0.1:4173/theme-scene-preview.html?theme=glacier-aurora&hour=13'],
  ['atoll-13',   'http://127.0.0.1:4173/theme-scene-preview.html?theme=atoll-lagoon&hour=13'],
]
const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
for (const [name, url] of urls) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(5000)
  await page.screenshot({ path: `${name}.png` })
}
console.log('CONSOLE ERRORS:', errors.length ? errors.join('\n') : 'none')
await browser.close()
```

**控制台无报错**（`CONSOLE ERRORS: none`）——这一项检查清单 §4「场景切换后控制台无 WebGL 或资源生命周期错误」是过的。

### 4.1 做得好的部分（先说这些，不要一起返工）

- 崖壁的**竖向冰纹**（`point()` 里的 `flute` 谐波）有质感，是这套模型里最成功的部分
- 剪影的低幅不规则（`glacierRadiusAt()` 的两个安静谐波 + 三处 `cove`）避免了"一个椭圆"
- 漂浮冰用了 `InstancedMesh`（100 个实例，一次 draw call）
- 晚霞天空跟随场景里真实的 `DirectionalLight` 颜色与强度（`onBeforeRender` 里读 `sun.color` / `sun.intensity`），编辑器时间滑杆和预览用的是同一套混合
- **地形分类器 `glacierRadiusAt()` 被网格、崖体网格、海水贴图三方共用一份**——这是正确做法，避免了"数据说的边界"和"看到的边界"两份真相
- **`groundSurfaceY` 契约守住了**：`glacierAuroraWorld.test.ts` 逐格 raycast 每一个 buildable 格，断言命中 `y === 8`，与 `environment.groundSurfaceY` 精确相等。这条契约差 0.08 就会底盘闪烁、建造网格被埋，这里做对了
- 地标摆放走 `placeLandmark()`，被 `sceneLandmarkAlignment.test.ts` 全主题覆盖
- 有场景成本预算断言（`drawCalls < 100`、`triangles < 60000`）和"每个几何体恰好释放一次"的 dispose 断言
- 冰体共用同一个 `sharedIce` 材质

### 4.2 首屏读不出这是个乐园

120×92 世界单位的冰台上，只有三个约 24×20 的冰屋（`createIceCamp()` 注释自己写的"bounded by x ±12 and z ±10"），其余全空。

对比环礁的同角度截图：灯塔、度假楼、棕榈林、森林、栈桥、外礁环、船和飞鸟——一眼知道这是什么地方。冰川这张一眼是"一座冰山"。

这条同时踩了检查清单的三项：
- §3「至少有一个可以在首屏辨认主题的核心地标」
- §3「初始镜头能够同时呈现核心地标、入口和主要建设区域」
- §10「首屏能够辨认城市或自然主题」

参考「模型尺度与主题画幅」这条经验：`viewHeight: 150` 的画幅里，按小尺子做的模型会"在渲染但看不见"。营地不是没接线，是**相对画幅太小**。

### 4.3 冰拱被吞了

```ts
// createGlacierAuroraWorld.ts:243-246
const cave = createIceArch()
cave.scale.set(0.7, 0.65, 0.8)
cave.position.set(-1, 0, 2)
north.add(cave)
```

`createIceArch()` 的轮廓是 x∈[-14, 13.55]、y∈[0, 16.55]，缩放后约 10.8 高；而同一个 `north` 组里的四块冰体高度是 14 / 19 / 16 / 10（`createGlacierAuroraWorld.ts:231-236`），且 `x = -13` 和 `x = 12` 两块正好夹在它两侧。

实拍结果：冰拱变成两座台地缝隙里的**一抹蓝色斜片，拱洞完全读不出来**。

而它自己的 docblock 写着：

> The low, wide base is intentionally much broader than its opening: the void should feel melted through a continuous ice slab, not cut from a decorative freestanding arch.

这个读感一点没留下。要么把它挪出遮挡、放大到能读出洞，要么就不要放。

### 4.4 南侧断裂冰壁读成了穿插的平板

```ts
// createGlacierAuroraWorld.ts:250-254 —— 三块 h = 4 / 2.2 / 3.5 的矮体
[-17, -2, 10, 5, 4],
[-1,   0,  6, 4, 2.2],
[11,  -2,  5, 5, 3.5],
```

在 z=32 的保护带里，高度只有 2.2–4，而且 `broken = true` 会给顶盖加 `Math.sin(x*0.18+seed)*0.95 + Math.cos(z*0.23)*0.65` 的起伏。实拍出来是画面左前方**一片互相穿插的平板/台阶**，读不出"断裂冰壁"，更像模型出错。

它还是 `scene.landmarks` 里挂了保护区的正式地标（`glacier-south-fracture`，名字叫"南侧断裂冰壁"），玩家点它会看到这个名字。名不副实。

### 4.5 海岸那圈青色是霓虹描边

`createOcean()` 的注释：

> reserve the dark blue for the open sea, then let the ice skirt lift it over several metres instead of drawing a narrow neon outline around the coast.

实拍出来就是**一圈发光的选中框**。`skirt = exp(-max(0, coastDistance) / (6 + sin(angle*5)^2 * 4))`，衰减尺度 6–10 个世界单位，在 `viewHeight 150` 的画幅下就是很窄的一条；再叠上 `lerp(shallow, skirt * 0.88)` 到 `0x9ce8ed` 这个高饱和亮青，就成了描边。要么把衰减尺度拉大一个量级，要么把 `shallow` 压暗压灰。

### 4.6 冰台顶面完全没有起伏

主冰台 `iceBody(glacierRadiusAt, 8, 192, 3)` 传的是 `broken = false`，于是 `capHeight()` 恒等于 `top`——**顶盖是一个绝对水平的平面**，且 `capTriangle` 的 `depth = 0`（不细分）。实拍就是一片平白，没有任何明暗变化。

那 14 条铺在 `y = 8.014` 的裂缝带（`createGlacierAuroraWorld.ts:182-214`）宽度只有 0.035–0.11 世界单位，在默认机位下**看不见**。

崖面的侵蚀纹做了且有效，顶盖一点没做。参考「低多边形自然地貌建模的九条手法」里的**双向顶点色**和**程序化地表贴图**——顶面至少要有雪堆/风蚀的明暗，否则整个可建区就是一张白纸。

（注意：顶面起伏受 `groundSurfaceY` 契约约束，可见顶面必须精确等于 8。所以起伏只能走**顶点色/贴图**，不能走几何高度。这是个硬约束，别改成几何位移。）

### 4.7 性能与释放（次要）

- `createOcean().update()` 每帧遍历 73×73 = 5,329 个顶点，然后对约 10,368 个三角形调 `computeVertexNormals()`。这个模式和环礁一致（`createAtollLagoonWorld.ts:646`），不是新增的偏离，但它在 `0.4.0` 性能分支的清单上。
- `dispose()` 只 `traverse` 了 `THREE.Mesh`，没有单独调 `drift.dispose()` 释放 `InstancedMesh` 的实例缓冲。次要。

---

## 五、工程规范

### 5.1 `drafts.ts` 的文档被删了

`1dfa111` 把 [`src/themes/drafts.ts`](../../src/themes/drafts.ts) 里那段解释"为什么保留草稿层"的 docblock 整段删掉，换成了三句含糊的话。被删的内容包括：

- **云同步的论证**：`themeRegistry` 不只被工具读，它还驱动云同步与存档槽枚举；半成品主题一旦进注册表，每个用户的云同步都会开始带上它的 id（附了 `App.tsx` 的调用代码）
- 检查清单 §1 的引用与链接
- 那张「草稿主题 / 正式主题」四行对照表（注册表、云同步、存档槽、目录、编辑器、校验）
- 「毕业」流程的说明
- `docs/planning/milestones/M12-环岛礁湖乐园场景规划.md §13 D-5` 的出处链接
- 红岩峡谷 2026-09-06、热带环礁 2026-09-03 两次毕业的时间记录

`DRAFT_THEMES` 现在还是空的（`[]`），**那段理由依然完整成立**。删掉的是下一个人重新踩坑的成本。这不是 glacier 该动的东西——它毕业了，把自己从数组里移走就够了。

**自查项**：
- [ ] `git show 1dfa111 -- src/themes/drafts.ts` 把那段 docblock 恢复回来，只更新"当前为空"那一段的落脚人描述

### 5.2 没有 e2e

`ls e2e/` 里其余每个可玩主题都有自己的 spec：

```
atoll-lagoon-theme.spec.ts
egypt-signature-zones.spec.ts
guangzhou-theme.spec.ts
new-zealand-paddock.spec.ts
paris-theme.spec.ts
red-rock-canyon-theme.spec.ts
sydney-signature-zones.spec.ts
```

**glacier 一条没有。**

检查清单 §9 要求「与至少一个现有主题完成保存、刷新、切换和重建隔离 E2E」，§10 要求真实浏览器开放验收。`e2e/theme-save-isolation.spec.ts` 目前只覆盖 sydney / guangzhou / paris 三个。

**自查项**：
- [ ] 新建 `e2e/glacier-aurora-theme.spec.ts`
- [ ] 把 glacier 加进 `theme-save-isolation.spec.ts` 的 parks 列表（或说明为什么不加）

### 5.3 目录结构不一致

主题区（`ZonePack`）和设施皮肤（`FacilitySkinOverride`）被塞进了 `glacierAuroraDecorations.ts`。其余主题都有独立文件：

```
src/themes/paris/parisZones.ts
src/themes/egypt/egyptZones.ts
src/themes/guangzhou/guangzhouZones.ts
src/themes/newZealand/newZealandZones.ts
src/themes/atollLagoon/atollLagoonZones.ts
```

### 5.4 草稿期措辞没清理

主题已经是 `playable` 了，这些还写着"样板/草稿/不在正式注册表"：

| 位置 | 现在的文字 |
|---|---|
| `createGlacierAuroraWorld.ts:171` | `/** First art sample, deliberately isolated from the playable registry. */` |
| `createGlacierAuroraWorld.ts:174` | `root.name = '冰川极光 · 厚冰台视觉样板'` |
| `glacierLandmarkModels.ts:4` | `Small, self-contained scene landmarks for the glacier sample.` |
| `glacierAuroraTheme.test.ts:14` | `describe('冰川极光草稿 ThemePack', ...)` |
| `glacierAuroraWorld.test.ts:8` | `describe('冰海厚冰台样板', ...)` |
| `glacierAuroraWorld.test.ts:37` | `it('浮冰运动保持有限数值，样板不超过场景预算…')` |

第一条尤其要改——它是一句**事实上已经为假的断言性注释**，会直接误导下一个读代码的人。

### 5.5 小处

- `minimumBuildableRatio: 0.9`，其余七个主题全是 `0.6`（检查清单 §3 的 60% 底线）。不算错（更严），但这个数字看不出是深思熟虑还是"反正没有预置设施，填多少都过"。
- `dispose()` 未调 `drift.dispose()`（见 4.7）。

---

## 六、文档：一个字都没改

两次提交碰的全是 `src/` 和一个 mp3（`git show --stat 1dfa111 eaa8797`）。按项目约定，[`docs/planning/悉尼小小乐园经理-实施规划与任务拆解.md`](../planning/悉尼小小乐园经理-实施规划与任务拆解.md) §0.1/§0.2 是**全项目唯一的长期状态索引**——"换会话/换设备想知道现在到哪一步了，先看这里"。

现在这些话全是假的：

| 文档 | 位置 | 现在写着（已为假） |
|---|---|---|
| `冰川极光乐园-冰海厚冰台视觉方案.md` | :94 | 「本轮按确认方向实现独立草稿 `glacier-aurora`，入口为场景预览及场景编辑器草稿列表。**未开放正式主题选择、存档或任务玩法**」 |
| `台地地形系统与红岩峡谷场景-实施计划.md` | :3 | 「**S5 冰川极光未开工**」 |
| `悉尼小小乐园经理-实施规划与任务拆解.md` | §0.2 | 「概念与立项前规划，**未注册到 `themeRegistry`**」 |
| `待办任务.md` | :12 | 「冰川极光与红岩峡谷带真实条件并已作为 **`planned`** 条目进入主题目录」 |
| `后续自然奇观主题规划.md` | :3 | 「**冰川极光、红岩峡谷仍是概念与立项前规划**（未进入开发、未注册到 `themeRegistry`）」 |
| `后续自然奇观主题规划.md` | :188 | 「作为视觉表现最重的一张，最后制作」 |
| `新增主题检查清单.md` | §12 | 当前参考样例里**没有冰川条目** |

另外**完全没有里程碑文档或实施记录**——检查清单 §10 最后一条要求「将截图、测试结果、已知限制和下一阶段任务写入实施记录」，这一项是零。参照 `milestones/M12-环岛礁湖乐园场景规划.md` 的规格。

**自查项**：
- [ ] 新建 `docs/planning/M14-冰川极光乐园场景规划.md`（或沿用现有视觉方案文档扩写成实施记录）
- [ ] 更新上表全部 7 处状态行
- [ ] `新增主题检查清单.md` §12 增加冰川条目
- [ ] 记录性能预算（drawCalls / triangles 实测值）、迁移策略、已知限制

---

## 七、对照检查清单的逐条判定

| 章节 | 判定 | 说明 |
|---|---|---|
| §1 主题状态与开放边界 | ⚠️ | id/版本/文案齐备；但"当前状态"在代码里是 playable、在全部文档里还是 planned/未开工 |
| §2 ThemePack 契约 | ✅ | `validateThemePack` 通过；无城市名判断（`themeArchitecture.test.ts` 绿）；`createWorld`/`update`/`dispose` 齐备；运行时元素都有 `sceneElementId` |
| §3 地形、地标和初始场景 | ❌ | 核心地标首屏辨认度不足（4.2）；入口道路连续且连到引导目标 ✅；保护区映射正确 ✅ |
| §4 环境表现与性能预算 | ⚠️ | 配色/雾效有主题差异 ✅；控制台无错 ✅；**植被形态不足三种**；**新增 1.5MB 重复音频未记录** |
| §5 设施目录与展示覆盖 | ❌ | 共享规则来自通用定义 ✅、ID 无冲突 ✅；但装饰模型全是别的城市的（3.1）、铺装/配色借用（3.2/3.3）、皮肤无实际差异（3.4） |
| §6 任务、事件和初始引导 | ❌ | 首个任务引导观察地标 ✅；但**解锁奖励全是空操作、文案撒谎**（第二节） |
| §7 可选专属机制 | ✅ | `extensions` 未使用，保持为空，正确 |
| §8 存档和版本迁移 | ✅ | 独立槽位、version 1、layoutVersion 1、无需迁移链；未动 `CURRENT_GAME_SAVE_VERSION`（这点做对了，动它会永久破坏既有云存档的同步） |
| §9 自动化验收 | ❌ | **2 条单测红 + 1 条 e2e 红 + prettier 红**；**没有本主题的 e2e** |
| §10 真实浏览器开放验收 | ❌ | 首屏辨认不过；无实施记录 |
| §11 开放判定 | ❌ | 第 1、3、5 款均不满足 |

---

## 八、建议的处理顺序

1. **先修红**（第一节全部四项）+ 决定门槛值到底是 20,000 还是 30,000，并写清理由
2. **收回 `initialUnlockedFacilityIds`** 到 `['carousel']`，重新核对四条任务的奖励文案（第二节）
3. **恢复 `drafts.ts` 的文档**（5.1）、清理草稿期措辞（5.4）、拆出 `glacierAuroraZones.ts`（5.3）
4. **补 `glacier-*` 装饰模型、冰面铺装、皮肤 palette、独立音轨**（第三节）——这一步工作量最大，也可以选择先退回 `availability: 'planned'`，等这批做完再开
5. **建模返工**：冰拱被吞、南壁读错、霓虹岸线、顶面无起伏（4.3–4.6）——这是独立的一轮，四条互不依赖
6. **补 e2e**（5.2）
7. **补文档**（第六节）

第 4 步和第 5 步之前，需要先拍板一件事：**是补齐内容再开放，还是先退回 `planned`。** 目前的状态是"代码说可玩、文档说没开工、内容是借的、测试是红的"——这四者必须先对齐到同一个事实上。

---

## 附录：本次审查执行过的全部命令

```bash
git show --stat 1dfa111 && git show --stat eaa8797
git show 1dfa111 -- src/themes/index.ts src/themes/themeCatalog.ts src/themes/drafts.ts \
                     src/themes/themeUnlock.test.ts src/audio/themeAudioCatalog.ts

npx tsc -b --pretty false
npx eslint .
npx prettier --check src/themes/glacierAurora
npx vitest run
npx vitest run src/themes/
npx vitest run src/tools/landmarkModuleFormat.test.ts
npx vite build
npx playwright test e2e/theme-selection.spec.ts

grep -rn "INITIAL_UNLOCKED_FACILITY_IDS = " src/themes/*/
grep -rn "initialUnlockedFacilityIds" src/
grep -rn "glacier-helicopter\|biplane-runway" src/
for f in src/themes/*/*Decorations.ts; do grep -o "modelKey: '[^']*'" $f | sort -u; done
for f in src/themes/*/*Decorations.ts; do grep -c "category: 'decoration'" $f; done
grep -rn "palette: '" src/themes/*/*.ts
grep -rn "groundPavingKey" src/
grep -n "boundary\|viewHeight\|buildableRadius" src/themes/*/[a-z]*Theme.ts
grep -n "minimumBuildableRatio" src/themes/*/*Theme.ts
md5 -q public/audio/themes/*/day.mp3 | sort | uniq -d
ls e2e/

# 截图（见第四节脚本）
npm run dev -- --host 127.0.0.1 --port 4173
node ./shot.tmp.mjs
```
