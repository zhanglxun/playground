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

/**
 * 崖顶草地：颜色完全由世界坐标噪声给出（顶点色只留作乘数，平顶上是白色）。
 *
 * 参照概念图俯视（`concept-v03-rock-02.png`）：明亮的黄绿为底，大块浅绿与赭黄干草斑
 * 交错，低洼处偏深绿，再叠一层细颗粒。旧版把顶点色往暗褐色拉，全岛读成一块橄榄色平板。
 * 湾头缓坡的坡脚按高度过渡成被踩实的沙土。
 */
const GRASS = `
  float grassBroad = cliffNoise(cliffSurface.xz * .045) * .6 + cliffNoise(cliffSurface.xz * .11) * .4;
  float grassMid = cliffNoise(cliffSurface.xz * .27 + 13.1);
  float grassFine = cliffHash(floor(cliffSurface.xz * 2.2));
  vec3 grassBase = vec3(.40, .54, .13);
  vec3 grassLight = vec3(.54, .63, .19);
  vec3 grassDry = vec3(.63, .52, .24);
  vec3 grassDeep = vec3(.25, .40, .10);
  vec3 grass = mix(grassBase, grassLight, smoothstep(.45, .75, grassBroad));
  grass = mix(grass, grassDry, smoothstep(.58, .82, grassMid) * .75);
  grass = mix(grass, grassDeep, (1. - smoothstep(.18, .42, grassBroad)) * .7);
  grass *= .93 + .1 * grassFine;
  // 低矮灌丛：画在草色里的深绿斑点，不是实体——可建格上不能放挡路的东西，
  // 但概念图的草地到处是这种贴地的暗色小灌丛。
  float scrubCell = cliffNoise(cliffSurface.xz * .9 + 7.3) * .7 + cliffNoise(cliffSurface.xz * 2.3) * .3;
  float scrubField = smoothstep(.35, .7, cliffNoise(cliffSurface.xz * .07 + 3.1));
  grass = mix(grass, grassDeep * .82, smoothstep(.66, .74, scrubCell) * (.35 + .65 * scrubField) * .85);
  vec3 packedSand = vec3(.84, .74, .55);
  grass = mix(packedSand, grass, smoothstep(1.2, 2.6, cliffSurface.y));
  #ifdef CLIFF_GROUND_MASK
    vec2 groundUv = (cliffSurface.xz - groundMaskRect.xy) / groundMaskRect.zw;
    vec4 ground = texture2D(groundMask, groundUv);
    // 裸露地：草变稀变黄，透出土色。
    vec3 bareEarth = vec3(.72, .60, .40) * (.92 + .12 * grassFine);
    grass = mix(grass, mix(grassDry, bareEarth, .6), ground.g * .85);
    // 土路：踩实的浅土色。
    vec3 trail = vec3(.80, .67, .46) * (.95 + .08 * grassFine);
    grass = mix(grass, trail, ground.r);
    // 铺装：机坪的浅灰水泥，夹一点接缝格子。
    vec2 slab = fract(cliffSurface.xz * .5);
    float joint = step(.94, max(slab.x, slab.y));
    vec3 paved = vec3(.70, .69, .64) * (.97 - joint * .12 + .04 * grassFine);
    grass = mix(grass, paved, ground.b);
  #endif
  diffuseColor.rgb *= grass;
`

export interface GroundMask {
  texture: THREE.Texture
  /** 贴图覆盖的世界矩形。 */
  rect: { x: number; z: number; width: number; height: number }
}

/**
 * World-scale weathering without bitmap dependencies or new rendering passes.
 * 草地可以另给一张地表遮罩（土路、裸露地，见 `cliffFortressGround.ts`）。
 */
export function createCliffMaterial(
  kind: string,
  groundMask?: GroundMask,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: kind === 'glass' ? 0.32 : 0.88,
  })
  if (kind !== 'grass' && kind !== 'stone') return material
  material.onBeforeCompile = (shader) => {
    if (kind === 'grass' && groundMask) {
      shader.defines = { ...shader.defines, CLIFF_GROUND_MASK: '' }
      shader.uniforms.groundMask = { value: groundMask.texture }
      const { x, z, width, height } = groundMask.rect
      shader.uniforms.groundMaskRect = { value: new THREE.Vector4(x, z, width, height) }
      shader.fragmentShader =
        'uniform sampler2D groundMask; uniform vec4 groundMaskRect;\n' + shader.fragmentShader
    }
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
  material.customProgramCacheKey = () => `cliff-weathering-${kind}-v5${groundMask ? '-masked' : ''}`
  return material
}
