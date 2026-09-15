# Stylized Web3D 交互场景技术架构与还原设计文档

---

## 1. 视频逐帧特征拆解与技术映射

视频所呈现的高质感核心在于**非真实感手绘渲染（Stylized / Cel Shading）**与**轻量级程序化物理**的有机结合，并非依赖原生重度物理引擎。

### 水体深度与焦散（00:00 - 00:05）

* **视觉特征**：水体沿岛屿外沿呈现明亮透彻的薄荷绿，向远海自然过渡为深墨蓝；水面交织着手绘线框风格的浅色网格光斑，随时间缓慢形变波动。
* **底层实现**：基于自研着色器采样水体深度差值进行颜色插值，并使用片元着色器叠加双层错位 2D 噪波（Simplex/Perlin Noise）生成动态程序化焦散层（Caustics），避免依赖高开销的真实光线折射模拟。

### 船体航行动力学与航迹（00:05 - 00:11）

* **视觉特征**：小船加速与转向具有明显的惯性滑行感和横向侧倾（Roll）；船尾螺旋桨高速喷射出离散的白色小泡沫团，呈倒“V”字形向两侧扩散、膨胀并逐渐透明消散。
* **底层实现**：小船运动由线加速度、角加速度及阻尼函数联合驱动；航迹采用**对象池机制管理的实例化 Billboard 粒子系统**，受航速门限触发，在船尾局部坐标系发射并沿世界坐标线性淡出。

### 鱼群扰动与智能避障（00:11 - 00:17）

* **视觉特征**：鱼群在浅海自然游弋，当小船驶入特定半径时，接触面边缘的鱼群立即向外侧加速散开，待船只驶离后又平滑减速并归拢。
* **底层实现**：采用 **Boids（群鸟集群）简化算法中的径向斥力场（Radial Repulsion Field）**。鱼的形体摆动直接在 GPU 顶点着色器通过正弦时间函数计算，CPU 端仅在平面对速度矢量进行低频更新。

---

## 2. Web 端模型精细度与工业级渲染保真机制

Three.js 能够承载媲美三维 DCC（数码内容创作）软件的精细画质，依托于现代 Web 3D 的资产标准与烘焙工艺：

* **glTF 2.0 传输管线（Zero-Copy Transmit）**：
* 使用 `.glb` 二进制封装格式，几何体顶点数据、法线向量、UV 映射及骨骼权重以对齐的 Buffer 格式存储，浏览器下载后可绕过繁重解析，由 WebGL 直接映射至 GPU 显存缓冲区（VBO/IBO）。


* **标准 PBR 材质映射（Physical-Based Rendering）**：
* WebGL 的 `MeshStandardMaterial` / `MeshPhysicalMaterial` 与 Blender 中的 Principled BSDF（原理化材质）遵循相同的微表面双向反射分布函数（Cook-Torrance BRDF）。Blender 配置的粗糙度（Roughness）、金属度（Metalness）、法线（Normal Map）与自发光（Emissive）贴图可在 Web 端实现 1:1 无损还原。


* **离线全局光照与遮蔽烘焙（Lightmap & AO Baking）**：
* Web 端避免高算力实时软阴影与反弹光照的方案，是利用 Blender Cycles 渲染器对场景进行离线环境光遮蔽（AO）和多跳全局光照烘焙，将静态光影信息固化在第二套 UV 贴图（UV2）上，从而以单次无光照计算的贴图开销达成顶级柔和阴影质感。


* **网格实例化批处理（Mesh Instancing）**：
* 场景中大量珊瑚、水草、海星及椰子树等重复元素，统一采用 `InstancedMesh` 技术合并绘制，将原本数百个 Draw Call（CPU-GPU 绘图调用）压缩至个位数，保证渲染帧率稳定维持在 60 FPS。



---

## 3. 核心子系统算法与数学原理

### 鱼群与船只避障系统（Repulsion Boids）

* **数学模型**：
设小船世界坐标为 $\mathbf{P}_{\text{boat}}$，第 $i$ 条鱼的坐标为 $\mathbf{P}_i$，船体惊扰感知半径为 $R$。
两者的平面欧几里得距离为：

$$d = \Vert{}\mathbf{P}_i - \mathbf{P}_{\text{boat}}\Vert{}_{xz}$$



当 $d < R$ 时，小船对鱼施加沿连线方向背向船体的斥力加速度 $\mathbf{a}_{\text{repel}}$：

$$\mathbf{a}_{\text{repel}} = \frac{\mathbf{P}_i - \mathbf{P}_{\text{boat}}}{d} \cdot (R - d) \cdot k_{\text{force}}$$



其中 $k_{\text{force}}$ 为斥力增益系数。
* **运动阻尼与姿态对齐**：
每帧更新鱼的速度与位移：

$$\mathbf{V}_{t+1} = \text{clamp}(\mathbf{V}_t + \mathbf{a}_{\text{repel}} + \mathbf{a}_{\text{anchor}}, \, v_{\min}, \, v_{\max}) \cdot \mu_{\text{drag}}$$


$$\mathbf{P}_{t+1} = \mathbf{P}_t + \mathbf{V}_{t+1}$$



朝向角依据当前速度矢量的反正切值确定：

$$\theta = \text{atan2}(V_{x}, V_{z})$$


* **GPU 顶点微摆动**：
为避免 CPU 骨骼驱动开销，鱼身摆动在顶点着色器执行：

$$\Delta x = \sin(\text{time} \cdot \omega + z_{\text{local}} \cdot \kappa) \cdot A$$



### 水面与卡通岸边泡沫着色器（Custom Water & Foam Shader）

* **深度交界检测机制**：
通过深度纹理（`DepthTexture`）获取海底和岛屿等水下物件的场景深度 $Z_{\text{scene}}$，并在片元着色器中比对当前水面自身的片元深度 $Z_{\text{water}}$：

$$\Delta Z = \frac{2 \cdot z_{\text{near}} \cdot z_{\text{far}}}{z_{\text{far}} + z_{\text{near}} - (Z_{\text{scene}} - Z_{\text{water}}) \cdot (z_{\text{far}} - z_{\text{near}})}$$


* **着色管线输出**：
1. **深度插值**：计算插值因数 $t_{\text{depth}} = \text{clamp}(\Delta Z / H_{\text{shallow}}, 0.0, 1.0)$，得到基础混合水色 $\mathbf{C}_{\text{base}} = \text{mix}(\mathbf{C}_{\text{shallow}}, \mathbf{C}_{\text{deep}}, t_{\text{depth}})$。
2. **程序化焦散**：利用采样点坐标对双向滚动的程序化噪波纹理采样并叠加阈值截断，叠加至基底：

$$\mathbf{C}_{\text{water}} = \mathbf{C}_{\text{base}} + \text{smoothstep}(l_1, l_2, \text{Noise}(uv_1) + \text{Noise}(uv_2)) \cdot k_{\text{caustics}}$$


3. **边缘阶跃泡沫**：利用截断函数在 $\Delta Z$ 逼近 0 时强行混合白色，生成环绕岛屿边界的硬边卡通泡沫：

$$\text{Foam} = \text{step}(\Delta Z, \epsilon_{\text{foam}})$$


$$\mathbf{C}_{\text{final}} = \text{mix}(\mathbf{C}_{\text{water}}, \mathbf{C}_{\text{white}}, \text{Foam})$$





### 船只航迹水花与尾迹波纹（Wake & Ripple System）

* **粒子生命周期状态机**：
粒子池存储 $N$ 个预分配的平面广告牌模型（Quad），当船体线速度 $v > v_{\text{threshold}}$ 时，以时间步进从池中提取可用粒子，绑定于船尾后方两舷。
* **衰减计算**：
粒子生命周期 $L \in [0, 1]$ 递减，半径随时间做二次贝塞尔展开，透明度 Alpha 随生命周期线性衰减至 0：

$$S(t) = S_{\text{init}} + (S_{\text{max}} - S_{\text{init}}) \cdot (1 - L^2)$$


$$\text{Alpha}(t) = \alpha_{\text{base}} \cdot L$$


* **水面环状波纹（Ripples）**：
在小船停滞或低速行驶时，按固定周期在水面创建同心圆 Plane 网格，利用片元着色器以环状正弦函数随时间扩大半径并淡出。

---

## 4. 整体系统工程架构与落地路线

```
                          ┌───────────────────────────┐
                          │    Browser Main Thread    │
                          └─────────────┬─────────────┘
                                        │
                 ┌──────────────────────┴──────────────────────┐
                 ▼                                             ▼
      ┌──────────────────────┐                      ┌──────────────────────┐
      │  Asset Pipeline      │                      │  Simulation Loop     │
      ├──────────────────────┤                      ├──────────────────────┤
      │ • Blender glTF/GLB   │                      │ • User Input (WASD)  │
      │ • Baked Lightmaps/AO │                      │ • Boat Kinematics    │
      │ • KTX2 Texture Comp. │                      │ • Repulsion Boids    │
      └──────────┬───────────┘                      │ • Wake Emitter Pool  │
                 │                                  └──────────┬───────────┘
                 │ (Direct GPU Upload)                         │
                 ▼                                             ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                             GPU Render Pipeline                          │
├───────────────────────────────┬──────────────────────────────────────────┤
│ Custom Shaders                │ Batch / Instancing Layer                 │
├───────────────────────────────┼──────────────────────────────────────────┤
│ • Water Gradient & Caustics   │ • Instanced Fish (Vertex Wave Deform)    │
│ • Shoreline Depth-Foam Pass   │ • Instanced Coral & Vegetation Props     │
│ • Shadow Map Projection       │ • Instanced Particle Wake System         │
└───────────────────────────────┴──────────────────────────────────────────┘

```

### 生产环境落地核心建议

* **相机方案选择**：
采用正交相机（`OrthographicCamera`）或极窄视场角透视相机（FOV 在 15° - 25° 之间搭配远距离），以压制透视形变，确立沙盘微缩风格。
* **渲染管线优化（Draw Call Budget）**：
整个场景严格控制在 30 个 Draw Call 以内。静态海岛与植被通过 Blender 的 Join 操作合并为单套网格，动态生态完全依赖 `InstancedMesh` 承载。
* **纹理压缩配置**：
全场景贴图必须转码为 Basis Universal（KTX2 格式），利用 GPU 硬件级块压缩直接解码，杜绝 Web 端高内存占用导致的页面崩溃与卡顿。