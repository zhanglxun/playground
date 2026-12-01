# WebGPU / TSL 视觉技巧转 WebGL GLSL 对照手册

| 源技巧（TSL / WebGPU） | 本项目 WebGL 等价方案 | 关键数学与避坑要点 |
| :--- | :--- | :--- |
| **GPU `gmod` 包围盒循环雪花** | `InstancedBufferGeometry` + `ShaderMaterial` 顶点 `mod()` | 粒子局部位置 `p = mod(raw - center + halfBox, box) - halfBox + center`，CPU 每帧仅更新 `uOffset`/`uCenter` Uniform |
| **正交/透视统一粒子大小** | 在 View Space 叠加 `corner * worldSize` | 视图空间 `mv = modelViewMatrix * vec4(worldPos, 1.0)`；直接偏移 `mv.xy += spread`，由 `projectionMatrix` 统一投影，正交与透视均可控 |
| **预烘焙三向光照体积烟雾** | 启动时离屏烘焙 2×2 烟团图集（Canvas 或 `WebGLRenderTarget`） | `R` 存左侧光照穿透、`G` 存右侧、`B` 存顶部、`A` 存总不透明度；运行时只需 16～40 个 Billboard 按光源方向混合 `RGB` 权重 |
| **顶点波浪飘动旗帜** | `MeshStandardMaterial.onBeforeCompile` 或 `ShaderMaterial` | 沿旗长归一化 `s = clamp(position.x / length, 0.0, 1.0)`，风浪振幅按 `s` 递增，无风时加 `droop = calm * s * s` 下垂 |
| **V 形船尾迹与泡沫** | 动态更新条带顶点 + 片元双频噪声扩散 | 沿航迹历史采样左/右边界点（随船龄展宽），片元利用 `abs(uv.y)` 与 `uv.x` 做 V 形双臂 + 中心白沫渐隐 |
| **旋翼扫掠运动模糊盘** | `CircleGeometry` + 透明 `ShaderMaterial` | 转速低于阈值隐藏，高于阈值随角速度渐显径向拖影扇区与翼尖色带（如红白警戒尖） |
| **双尺度旋转去重复贴图** | 片元采样同一张纹理两次（不同缩放 + 37° 旋转） | 彻底消除大面积雪地/沙地/草皮在拉近镜头后的网格重复感 |
| **防 Bloom 爆亮保护** | 后处理前限制单像素最大亮度或过滤 `NaN/Inf` | 防止个别高光反射或除零像素在辉光通道扩散成全屏白块 |
