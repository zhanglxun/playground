# 金峰镜湖 R4：双山控制曲面改造实机交付

2026-10-12 · 基于 `9a6bcda2b0cef60f18d6fcccd19df76b119966ef` 工作区实现。用户要求“改一轮看效果”后执行。视觉状态 **pending**，本轮不将美术目标标记为最终通过。

## 实机与对照

[打开当前运行预览](http://127.0.0.1:5173/theme-scene-preview.html?theme=golden-peak-lake&preset=1&hour=15&time=12) · [全部截图和机位](../../../../art/golden-peak-lake/previews/r4-final/metadata.json) · [12 秒运行录屏](../../../../art/golden-peak-lake/previews/r4-final/runtime-motion.webm)

![本轮默认机位实机](../../../../art/golden-peak-lake/previews/r4-final/default.png)

![同机位前后对照：32°和60°](../../../../art/golden-peak-lake/previews/r4-final/before-after.jpg)

对照图左列是 Claude R3，右列是本轮代码运行结果；上排 32°、下排 60°。两版均为正交相机，1536×1024、DPR 1、hour=15、elapsed=3、target=[-5,30,-100]、zoom=1.6。没有生成或重绘实机图。新版本同时修正了预览阴影中心，所以这组对照不是单独几何变量的消融实验。

另存 [45°](../../../../art/golden-peak-lake/previews/r4-final/front-45.png)、[东侧](../../../../art/golden-peak-lake/previews/r4-final/east-45.png)、[背面](../../../../art/golden-peak-lake/previews/r4-final/back-45.png)、[顶视](../../../../art/golden-peak-lake/previews/r4-final/top.png)、[左山近景](../../../../art/golden-peak-lake/previews/r4-final/massif.png)、[右山近景](../../../../art/golden-peak-lake/previews/r4-final/horn.png)、[黄昏](../../../../art/golden-peak-lake/previews/r4-final/dusk.png)与列车第 15 秒截图。它们来自同一个模型版本。

## 已实现的改动

- **左山**：用独立方向的轮廓控制点替换旧五级退台公式。瀑布一侧保留跨越中段高度的大岩壁；台地在西侧和顶部局部终止；北面使用连续后坡高度，不再沿用前面的整圈等高台阶。林簇按可承载坡度和土壤斑块布置，不再给每一级完整描边。
- **右山**：由一个相连控制网格定义主峰、岩肩、鞍部、副峰和不规则山脚，移除旧的多个尖锥高度取最大值及圆形绿裙。峰尖相对谷底高 100，主副峰之间鞍部高 62；积雪使用连续沟槽区域，保留露岩脊。
- **地表一致性**：新增 `goldenPeakMountainShape.ts` 与 `goldenPeakMountainMesh.ts`。三角曲面既是渲染网格也是地表查询依据；细分后的微小岩面变化同样参与采样。普通地形在被双山覆盖处退回底层，避免旧地形从新岩面穿出。当前仍属于单值高度曲面，不声称支持真正悬挑或完整洞穴重建。
- **接地**：扩大两座山站的平整岩肩；右站缆点升至 82.5、左站升至 83.9，跨谷索垂度由 6 改为 3.5，保留谷底站和线路平面位置。瀑布路径从新岩壁查询生成，并收窄水带。
- **整体合成**：降低包围双山的远山与北坡，弱化湖面周期波纹。新默认相机 position=[19,218,224]、target=[-5,30,-75]、zoom=1.45，原默认为 [19,218,199] / [-5,30,-100] / 2；主要为收全山顶与前景，不以它替代同机位对照。
- **预览阴影**：`themeScenePreview.ts` 将日光 target 加入场景，并随观察目标平移阴影范围，与正式渲染器的处理方向一致。原先阴影仍围绕原点，北部山体不能稳定落在有效范围。

沿用现有 Three.js 程序化管线；没有调用图生 3D 或用 Compute Shader 把图片自动重建为山体。保留湖、桥线、九栋木屋、教堂、两段索道与单向列车。主题仍使用现有开发预览入口；正式经营接入与存档迁移不属于这轮实现。

## 验证结果与成本

- 三个相关测试文件 **105 项通过**，覆盖曲面顶点/面内采样一致、法线、山体关系、瀑布与隧道、轨面、站基、交通动画及资源释放。新增索道净空检查：每段 101 个位置，两条缆线，各取吊厢底面九点，地形净空均大于 0.1。它是离散几何检查，不是完整物理碰撞认证。
- `npm run build` 通过（含 TypeScript）；定向 ESLint 通过。Vite 保留既有的大包体警告。
- 11 个静态机位采集和运行录屏没有 pageerror / console error。录屏为实际预览动画，不用录屏帧率作硬件性能结论。
- 场景子树静态估算：**59 次绘制、464,516 三角面、9 材质、16 几何体、13,448 实例**。其中左山 1,283 面，右山 957 面。口径不含正式游戏完整设施/游客与阴影、反射附加通道。
- 可建陆地占比 **38.49%（11,161 / 28,998）**，高于 30% 约定。
- 原概念任务单暂定 40 万面预算，本次全量子树仍超出 **64,516 面**，没有擅自抬高上限，也没有认证 60 FPS。因此任务单的综合自动验收状态保留 failed（预算未达标）；上面的功能测试通过状态单独记录。

复现命令：

```sh
npx vitest run src/themes/goldenPeakLake/goldenPeakLake.test.ts src/themes/sceneLandmarkAlignment.test.ts src/rendering/environment/EnvironmentRenderer.test.ts
npm run build
npx eslint src/themes/goldenPeakLake/ src/themes/themeScenePreview.ts src/data/alpineTransit.ts scripts/capture-golden-peak-form-review.mjs
node scripts/capture-golden-peak-form-review.mjs r4-final
python3 scripts/validate-island-brief.py docs/design/reviews/golden-peak-3d-form-review/r4-implementation.brief.json
```

## 距离概念图仍有哪些差距

这轮交付可以检查双山的实际体积改变，不能称为概念图完全还原。左山背面与部分侧肩仍偏圆整，右山上段仍有尖锥感，主雪沟还比较规则；岩石断裂、山脚碎石与林地交界的细腻度不足。房屋和山站沿用已有模块，仍明显比概念图简单。湖泊的纵深和前景路径层次也与概念图不一致。

下一次视觉取舍应直接在这套三维控制曲面上改，优先右山上段不对称轮廓与中段岩肩，再精修岩面和雪坡；不再回到增加随机噪声或用树遮盖结构的方法。默认镜头、32°/45°/60°及背面均应继续保留。尚未进行正式游戏交互、保存恢复及目标设备持续帧率验收。

图片和视频已落在项目 `art/golden-peak-lake/previews/r4-final/`。项目现有 Git 忽略规则会忽略部分图像/媒体，跨机器交接应携带该目录；代码和文档尚未提交。
