# WebGL 自然特效 Shader 参考模板

以下模板面向本项目 `THREE.WebGLRenderer` + TypeScript `strict` 编写，可直接迁移落地。

## 1. 双层 GPU Instanced 雪花（兼容 `SnowParticles` 接口）

- **特性**：0 CPU 逐粒子矩阵计算；支持正交相机与透视相机；阵风时自动切换/混入斜向拉丝雪条纹。
- **核心思路**：

```ts
// Vertex Shader 核心（GLSL）：
// aBase: [0..1]^3 初始归一化坐标, aRand: [0..1] 粒子随机数
const snowVertexShader = /* glsl */ `
  attribute vec3 aBase;
  attribute float aRand;

  uniform vec3 uBox;
  uniform vec3 uCenter;
  uniform vec3 uOffset;
  uniform vec3 uVel;
  uniform float uTime;
  uniform float uAmount;
  uniform float uStreak;
  uniform float uIsStreak;

  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    float h1 = fract(aRand * 113.31);
    float h2 = fract(aRand * 271.73);
    float speed = 0.65 + h1 * 0.7;

    vec3 sway = vec3(
      sin(uTime * (0.5 + h2) + h1 * 40.0) * 0.4,
      0.0,
      cos(uTime * (0.4 + h1 * 0.7) + h2 * 17.0) * 0.4
    );
    vec3 drifted = aBase * uBox + uOffset * speed + sway;
    vec3 halfBox = uBox * 0.5;
    vec3 worldPos = mod(drifted - uCenter + halfBox, uBox) - halfBox + uCenter;

    vec4 mv = viewMatrix * vec4(worldPos, 1.0);
    vec2 spread;
    float alpha;

    if (uIsStreak > 0.5) {
      vec2 vDir = normalize((viewMatrix * vec4(uVel, 0.0)).xy + vec2(1e-4));
      vec2 vSide = vec2(-vDir.y, vDir.x);
      float len = (0.35 + h2 * 1.1) * (0.4 + uStreak);
      spread = vDir * (position.y * len * 1.4) + vSide * (position.x * (0.032 + h1 * 0.032));
      alpha = smoothstep(aRand, aRand + 0.06, uStreak * 1.06) * 0.55;
    } else {
      float size = 0.035 + h2 * h2 * 0.08;
      spread = position.xy * size;
      alpha = smoothstep(aRand, aRand + 0.04, uAmount * 1.04) * (0.55 + h1 * 0.45);
    }

    mv.xy += spread;
    gl_Position = projectionMatrix * mv;
    vAlpha = alpha * smoothstep(-0.1, 0.5, worldPos.y);
  }
`

const snowFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIsStreak;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    float shape = uIsStreak > 0.5
      ? (1.0 - abs(vUv.x - 0.5) * 2.0) * sin(vUv.y * 3.14159265)
      : smoothstep(0.5, 0.12, length(vUv - 0.5));
    float a = shape * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`
```

## 2. 顶点风飘旗帜（`ShaderMaterial`）

```glsl
// Vertex Shader: 旗面 PlaneGeometry 锚点在左缘 x = 0，向右延伸到 uLength
uniform float uLength;
uniform float uWind;
uniform float uWindRun;
varying vec2 vUv;

void main() {
  vUv = uv;
  float s = clamp(position.x / uLength, 0.0, 1.0);
  float calm = 1.0 - smoothstep(0.08, 0.7, uWind);
  float wave = sin(s * 9.5 - uWindRun * 3.4 + position.y * 2.6) * 0.65
             + sin(s * 19.0 - uWindRun * 6.1 - position.y * 5.0) * 0.35;
  float droop = calm * s * s;

  vec3 pos = vec3(
    position.x * (1.0 - droop * 0.62),
    position.y - droop * 0.95 + wave * s * 0.045,
    wave * s * (0.035 + uWind * 0.16) + sin(position.y * 9.0 + s * 4.0) * droop * 0.1
  );
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
```

## 3. 旋翼扫掠运动模糊盘（`CircleGeometry`）

```glsl
// Fragment Shader: 适用于直升机主旋翼与高速风力机叶片
uniform float uBlurAmount; // 0..1，由转速 smoothstep 控制
uniform float uPhase;      // 当前转角
uniform vec3 uBladeColor;
uniform vec3 uTipColor;
varying vec2 vLocalPos;    // 归一化到 [-1, 1] 半径

void main() {
  float r = length(vLocalPos);
  float a = atan(vLocalPos.y, vLocalPos.x);
  float streak = pow(max(cos((a - uPhase) * 3.0 + r * 1.4) * 0.5 + 0.5, 0.0), 2.0);
  float tipMask = smoothstep(0.84, 0.88, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float radialFade = smoothstep(0.09, 0.2, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float alpha = uBlurAmount * (0.045 + streak * 0.075 + tipMask * 0.12) * radialFade;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(uBladeColor, uTipColor, tipMask), alpha);
}
```
