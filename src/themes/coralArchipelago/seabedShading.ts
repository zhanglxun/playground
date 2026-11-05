import * as THREE from 'three'

/** 海床配色：沙岸 → 亮青沙晕 → 绿松石礁坪 → 断崖 → nowsome 深青。 */
const DRY_SAND = new THREE.Color(0xf1d89d)
const WET_SAND = new THREE.Color(0xb5a477)
const HALO = new THREE.Color(0x6fd8c6)
const REEF_FLAT = new THREE.Color(0x2b9ea6)
const DROP = new THREE.Color(0x10718a)
const DEEP = new THREE.Color(0x0a5f7c)

export function seabedColor(y: number, target = new THREE.Color()): THREE.Color {
  if (y > 0) return target.copy(WET_SAND).lerp(DRY_SAND, THREE.MathUtils.smoothstep(y, 0.12, 0.75))
  const depth = -y
  return (
    target
      .copy(WET_SAND)
      .lerp(HALO, THREE.MathUtils.smoothstep(depth, 0, 1.3))
      .lerp(REEF_FLAT, THREE.MathUtils.smoothstep(depth, 1, 3.4))
      // 柔和外沿（同珊瑚秘湾 0.7～5.8 的长渐变）：三段颜色互相叠开，坡上没有一条色线。
      .lerp(DROP, THREE.MathUtils.smoothstep(depth, 2.6, 5.4))
      .lerp(DEEP, THREE.MathUtils.smoothstep(depth, 4.4, 6.9))
  )
}

/**
 * 海床的着色：焦散光纹、沙粒、湿沙带。海床和沉船礁的沙洲共用同一份，
 * 这样沙洲和群岛的浅滩是同一种光影，不会像另一种材质贴上去的。
 * `time` 是焦散的时钟（`coveTime`）。
 */
export function applySeabedShading(
  material: THREE.MeshStandardMaterial,
  time: { value: number },
  /** 焦散光纹的强度：1 = 海床原样；沉船沙洲取小一点，水下暗一档。 */
  causticStrength = 1,
) {
  // 沿用珊瑚秘湾海床（焦散 / 沙粒 / 湿沙带），焦散强一档：参考视频 8/9
  // 的浅滩是清楚的网格光纹，而不是珊瑚秘湾那种若有若无的温和焦散。
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coveTime = time
    shader.vertexShader = 'varying vec3 coveWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncoveWorld=(modelMatrix*vec4(position,1.0)).xyz;',
    )
    shader.fragmentShader =
      'uniform float coveTime; varying vec3 coveWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 q=coveWorld.xz*1.6;
      q += vec2(sin(q.y*.67+coveTime*.4),cos(q.x*.6-coveTime*.3))*.65;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.0-smoothstep(.02,.2,cells),2.0);
      float underwater=(1.0-smoothstep(-.08,.08,coveWorld.y))*(1.0-smoothstep(2.4,4.2,-coveWorld.y));
      diffuseColor.rgb += vec3(.07,.1,.085)*caustic*underwater*${causticStrength.toFixed(3)};
      float sandGrain=fract(sin(dot(coveWorld.xz,vec2(127.1,311.7)))*43758.5453);
      float sandMask=smoothstep(-.15,.15,coveWorld.y);
      diffuseColor.rgb *= 1.0+(sandGrain-.5)*.045*sandMask;
      float wetBand=smoothstep(-.06,.06,coveWorld.y)*(1.0-smoothstep(.15,.55,coveWorld.y));
      float wash=.5+.5*sin(coveTime*1.14+coveWorld.x*.15+coveWorld.z*.12);
      diffuseColor.rgb *= 1.0-wetBand*wash*.075;
    `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor=mix(.48,1.0,smoothstep(.05,.65,abs(coveWorld.y)));`,
    )
  }
  material.customProgramCacheKey = () =>
    causticStrength === 1 ? 'coral-archipelago-seabed-v1' : `coral-archipelago-seabed-v1-c${causticStrength}`
}
