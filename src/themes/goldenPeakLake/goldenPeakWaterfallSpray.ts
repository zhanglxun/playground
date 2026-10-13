import * as THREE from 'three'
import { createMistTexture } from '../shared/softMist'
import { seedUnit } from '../shared/proceduralMath'

/**
 * 瀑布落水处的水花：三种粒子，全部在顶点着色器里按时间算位置，CPU 每帧只写一个 uTime。
 *
 * - **水雾**：落水点一圈软圆团，往上翻、往外散、越来越大越来越淡——瀑布脚下那团白雾。
 * - **水珠**：细小的白点从落水点向四周抛出，走抛物线落回湖面。
 * - **水沫环**：贴着湖面从落水点往外扩散的一圈圈白沫。
 *
 * 每种一个 InstancedMesh、一次绘制；每个实例一个随机种子决定方向、速度与相位。
 */
export function createWaterfallSpray(
  root: THREE.Object3D,
  foot: THREE.Vector3,
  waterY: number,
  /** 水柱底部的半宽：水雾与水珠从这么宽的一圈里出来。 */
  width: number,
) {
  const texture = createMistTexture()
  const uniforms = { uTime: { value: 0 }, uDay: { value: 1 } }
  const disposables: { dispose(): void }[] = [texture]

  /** 一批朝向相机的软圆片（水雾、水珠）。 */
  function billboards(
    count: number,
    name: string,
    params: { life: number; radial: [number, number]; up: [number, number]; gravity: number; size: [number, number]; alpha: number; tint: number; startY?: [number, number] },
  ) {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry)
    const seeds = new Float32Array(count * 4)
    for (let i = 0; i < count; i++)
      seeds.set([seedUnit(i * 4 + 1), seedUnit(i * 4 + 2), seedUnit(i * 4 + 3), seedUnit(i * 4 + 4)], i * 4)
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
    geometry.instanceCount = count
    const material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, map: { value: texture }, uTint: { value: new THREE.Color(params.tint) } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          float t = fract(uTime / ${params.life.toFixed(2)} + aSeed.x);
          float ang = aSeed.y * 6.2832;
          vec2 dir = vec2(cos(ang), sin(ang));
          float radial = mix(${params.radial[0].toFixed(2)}, ${params.radial[1].toFixed(2)}, aSeed.z);
          float up = mix(${params.up[0].toFixed(2)}, ${params.up[1].toFixed(2)}, aSeed.w);
          float life = ${params.life.toFixed(2)};
          float s = t * life;
          vec3 p = vec3(${foot.x.toFixed(2)}, ${waterY.toFixed(2)}, ${foot.z.toFixed(2)});
          p.xz += dir * (${(width * 0.6).toFixed(2)} * aSeed.z + radial * s);
          p.y += mix(${(params.startY?.[0] ?? 0).toFixed(2)}, ${(params.startY?.[1] ?? 0).toFixed(2)}, fract(aSeed.y * 7.31)) + up * s - 0.5 * ${params.gravity.toFixed(2)} * s * s;
          p.y = max(p.y, ${waterY.toFixed(2)} + 0.1);
          float size = mix(${params.size[0].toFixed(2)}, ${params.size[1].toFixed(2)}, t) * (0.7 + 0.6 * aSeed.w);
          vAlpha = ${params.alpha.toFixed(2)} * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          mv.xy += position.xy * size;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 uTint;
        uniform float uDay;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          float a = texture2D(map, vUv).a * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uTint * (0.25 + 0.75 * uDay), a);
          #include <colorspace_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.renderOrder = 6
    mesh.userData.skipShadow = true
    root.add(mesh)
    disposables.push(geometry, material)
  }

  billboards(48, '瀑布水雾', {
    life: 3.4,
    radial: [1.5, 3.6],
    up: [2.5, 5],
    gravity: 0.6,
    size: [5, 15],
    alpha: 0.8,
    tint: 0xf6fbfc,
  })
  // 水柱下段翻滚的白雾：从落水点往上 0～14 单位处生出，贴着水柱慢慢散开。
  billboards(30, '瀑布水帘雾', {
    life: 2.6,
    radial: [0.4, 1.2],
    up: [0.5, 1.5],
    gravity: 0,
    size: [3, 7],
    alpha: 0.55,
    tint: 0xf4fafb,
    startY: [0, 14],
  })
  billboards(110, '瀑布水珠', {
    life: 1.3,
    radial: [3, 9],
    up: [5, 11],
    gravity: 14,
    size: [0.8, 0.4],
    alpha: 1,
    tint: 0xffffff,
  })

  // 水沫环：贴湖面的一圈圈白环，从落水点往外扩、越扩越淡。
  {
    const count = 5
    const ring = new THREE.RingGeometry(0.82, 1, 40, 1)
    ring.rotateX(-Math.PI / 2)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.copy(ring as unknown as THREE.InstancedBufferGeometry)
    ring.dispose()
    const phase = new Float32Array(count)
    for (let i = 0; i < count; i++) phase[i] = i / count
    geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1))
    geometry.instanceCount = count
    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float t = fract(uTime / 3.6 + aPhase);
          float r = mix(${(width * 1.2).toFixed(2)}, ${(width * 6).toFixed(2)}, t);
          vec3 p = vec3(position.x * r, 0.06, position.z * r * 0.85);
          p += vec3(${foot.x.toFixed(2)}, ${waterY.toFixed(2)}, ${foot.z.toFixed(2)});
          vAlpha = 0.7 * (1.0 - t) * smoothstep(0.0, 0.1, t);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uDay;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vec3(0.93, 0.97, 0.98) * (0.25 + 0.75 * uDay), vAlpha);
          #include <colorspace_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = '瀑布水沫环'
    mesh.frustumCulled = false
    mesh.renderOrder = 5
    mesh.userData.skipShadow = true
    root.add(mesh)
    disposables.push(geometry, material)
  }

  return {
    update(elapsed: number, daylight: number) {
      uniforms.uTime.value = elapsed
      uniforms.uDay.value = daylight
    },
    dispose() {
      disposables.forEach((d) => d.dispose())
    },
  }
}
