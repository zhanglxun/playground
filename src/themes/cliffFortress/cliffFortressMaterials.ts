import * as THREE from 'three'

const NOISE = `
  varying vec3 cliffSurface;
  float cliffHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float cliffNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(cliffHash(i),cliffHash(i+vec2(1,0)),f.x),mix(cliffHash(i+vec2(0,1)),cliffHash(i+vec2(1,1)),f.x),f.y);}
`

/**
 * 崖壁层理。
 *
 * 改造前是 `sin(y*5.)` ——单一频率、1.26 单位一条的等间距水平带，正是低多边形自然地貌
 * 手法里明令要避开的那种。这里换成：
 *
 * - **不等间距分层**：先把高度过一条缓变噪声做的暖化曲线再取整，层厚就各不相同；
 *   层界还随 xz 缓慢起伏，地层不是一条水平死线。
 * - **层的上唇受光**：每层上缘提亮、下沿压暗，层理靠明暗关系立住，不靠加面数。
 * - **竖向侵蚀纹**：xz 高频、y 低频的噪声拉成竖向水痕，并且只作用在接近竖直的面上——
 *   平顶不该有雨水冲刷的纹。
 * - **逐层色差**：每层单独取一点色相/明度偏移，砂岩的沉积感来自这个。
 *
 * 面法线用世界坐标的屏幕导数现算，不用 `vNormal`：这批几何是平直着色的低多边形，
 * 要的就是每个面自己的朝向。
 */
const STONE = `
  // 世界空间面法线：平直着色的低多边形要的是逐面朝向。
  vec3 cliffFaceNormal = normalize(cross(dFdx(cliffSurface), dFdy(cliffSurface)));
  float cliffVertical = 1. - abs(cliffFaceNormal.y);

  // 不等间距分层：缓变噪声把高度轴拉伸压缩，取整之后每层厚度就不一样了。
  float cliffDrift = cliffNoise(cliffSurface.xz * .045);
  float cliffAxis = cliffSurface.y * .44 + cliffDrift * 1.1;
  cliffAxis += cliffNoise(vec2(cliffAxis * .8, cliffDrift * 3.)) * .85;
  float cliffBand = floor(cliffAxis);
  float cliffLip = fract(cliffAxis);

  // 层的上唇受光、下沿压暗——层理靠明暗立住。
  float cliffTop = 1. - smoothstep(0., .16, cliffLip);
  float cliffUnder = smoothstep(.78, 1., cliffLip);

  // 竖向侵蚀纹：横向高频、纵向低频，只作用在接近竖直的面上。
  float cliffGroove = cliffNoise(vec2(
    (cliffSurface.x + cliffSurface.z) * 1.9 + cliffBand * .7,
    cliffSurface.y * .16));
  cliffGroove = smoothstep(.34, .78, cliffGroove);

  float cliffGrain = cliffNoise(cliffSurface.xz * 3. + cliffSurface.y);
  float cliffMottle = cliffNoise(cliffSurface.xz * .4 + cliffSurface.y * .6);

  // 逐层色差：砂岩的沉积感来自这里，不是来自整体调色。
  float cliffBedding = cliffHash(vec2(cliffBand, 7.3));
  diffuseColor.rgb *= .88 + .17 * cliffBedding + .1 * cliffGrain;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.17, .99, .79),
    smoothstep(.40, .74, cliffMottle) * .55);

  diffuseColor.rgb *= 1. + cliffTop * .16 * cliffVertical;
  diffuseColor.rgb *= 1. - cliffUnder * .2 * cliffVertical;
  diffuseColor.rgb *= 1. - cliffGroove * .13 * cliffVertical;

  // 浪线以下常年湿，压暗偏冷。
  float cliffWet = 1. - smoothstep(.15, 1.9, cliffSurface.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.59, .68, .71), cliffWet * .72);
`

const GRASS = `
  float patches = cliffNoise(cliffSurface.xz * .19) * .7 + cliffNoise(cliffSurface.xz * .8) * .3;
  diffuseColor.rgb *= .87 + .26 * patches;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.39, .34, .16), smoothstep(.61, .82, patches) * .42);
`

/** World-scale weathering without bitmap dependencies or new rendering passes. */
export function createCliffMaterial(kind: string): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: kind === 'glass' ? 0.32 : 0.88,
  })
  if (kind !== 'grass' && kind !== 'stone') return material
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 cliffSurface;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncliffSurface=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader = NOISE + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' + (kind === 'grass' ? GRASS : STONE),
    )
  }
  material.customProgramCacheKey = () => `cliff-weathering-${kind}-v3`
  return material
}
