---
name: three-webgl-vfx
description: >-
  Use when implementing or upgrading GPU weather particles (snow, rain),
  pre-lit volumetric smoke, vertex-animated flags, boat wakes, rotor motion blur,
  or micro-texture anti-tiling in THREE.WebGLRenderer for both orthographic and
  perspective cameras.
---

# Three.js WebGL 自然特效与 GPU 粒子指南

本 Skill 针对本项目的 **`THREE.WebGLRenderer`** 与**双相机模式（正交主玩法 + 透视观赏模式）**，提供高性能天气粒子与动态自然特效的标准化实现流程。

## 实施步骤

1. **确认相机与坐标系兼容策略**
   - 所有粒子广告牌必须避免依赖 `PointsMaterial.sizeAttenuation`（在 `OrthographicCamera` 下会退化为固定像素）。
   - 使用 `InstancedBufferGeometry` + 自定义 `ShaderMaterial`，在顶点着色器中显式处理视图空间尺寸（兼容正交与透视投影）。

2. **按目标效果选取对应 WebGL 配方**
   - 查阅 TSL/WebGPU → WebGL GLSL 对照原理：[tsl-to-webgl-guide.md](./references/tsl-to-webgl-guide.md)。
   - 复制并适配参考模板：[webgl-vfx-recipes.md](./examples/webgl-vfx-recipes.md)。
   - 对齐本项目风力/天气参数预设：[vfx-presets.json](./resources/vfx-presets.json)。

3. **保持现有对外接口与零逐帧 GC 分配**
   - 替换现有粒子系统（如 `SnowParticles.ts` 的 `setCenter`、`update`、`dispose`）时保持外部调用契约不变。
   - 禁止在 `update()` 中做逐粒子 `getMatrixAt`/`decompose`/`setMatrixAt` 或分配临时 `Vector3`/`Matrix4` 对象。

4. **资源释放与昼夜/风力视觉验收**
   - 在 `dispose()` 中销毁几何体、着色器材质及离屏烘焙纹理。
   - 在预览页或游戏中分别切换 `calm` / `breezy` / `gusty` 与白天/夜晚机位，人工确认正交俯视与透视近景均无遮挡或闪烁。
