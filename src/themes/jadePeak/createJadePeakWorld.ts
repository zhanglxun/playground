import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import {
  buildJadeFlora,
  buildJadeLeaningPalms,
  buildJadeMotuPalms,
  installJadePalmDetail,
} from './jadePeakFlora'
import { buildJadeCottage } from './jadePeakCottage'
import { buildJadeReef } from './jadePeakReef'
import { buildJadeOverwater } from './jadePeakOverwater'
import { buildJadeRocks } from './jadePeakRocks'
import { buildJadeDriftwood } from './jadePeakDriftwood'
import { buildJadeStrand } from './jadePeakStrand'
import { jadeStreamTone } from './jadePeakStream'
import { buildJadeShorePath } from './jadePeakShorePath'
import { buildJadeFishers } from './jadePeakFishers'
import {
  buildJadeBuoyString,
  buildJadeCanoe,
  buildJadeFishingCamp,
  buildJadeMidden,
} from './jadePeakFishingCamp'
import { buildJadeFloatingLife } from './jadePeakFloatingLife'
import { buildJadeFlotsam } from './jadePeakFlotsam'
import { buildJadeMist } from './jadePeakMist'
import { buildJadeEcology } from './jadePeakEcology'
import {
  GROUND_Y,
  JADE_RADII,
  jadePeakHeight,
  jadeMountainSurface,
  reefEdgeAt,
  shapedRadius,
  shoreDrift,
} from './jadePeakTerrain'

/**
 * 翡翠孤峰的世界：一份采样地形 + 一片 2 个三角的半透明海面 + 岸线与礁环的浪花带。
 *
 * 分工照搬崖岛 T2-1 的结论：**深浅感来自地形几何透过半透明水面**，不是给水面涂色。
 * 崖岛改造前用一块 160×160 的不透明平面假装深浅，花了 51,200 面还是平的。
 *
 * 和崖岛不同的是这里地形本身就是连续高度场（山、海岸带、沙滩、潟湖、礁环、外海是同一个
 * 函数），所以不需要崖岛那种"岛体网格 + 另做海床"的两套东西——一份网格全包了。
 */

/**
 * 采样轴：岛与礁环一带加密，外围两跳收口。
 *
 * 裙边不能铺得太远——±3000 会超出相机远裁剪面被切掉，画面上端出现一条假地平线。
 * 收到 ±860 并让雾在那之前收口，边界就藏在雾里。
 */
function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 1.95) fine.push(v)
  const outer: number[] = []
  for (let v = 186; v <= 270; v += 6) outer.push(v)
  return [-860, -380, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 380, 860]
}

const COLOURS = {
  rock: new THREE.Color(0x85867b),
  /** 溪水本体：略深于潟湖浅水，读得出是淡水。 */
  streamWater: new THREE.Color(0x4fb5a6),
  /** 山里溪岸的湿土。 */
  streamBankSoil: new THREE.Color(0x4a4438),
  /** 沟脊露岩：比主岩色更暖更亮，读成受光的岩脊。 */
  crestRock: new THREE.Color(0x968f80),
  /** 沟底积土长苔：比林地更深的绿，沟在暗处读成一道竖向暗纹。 */
  valleyMoss: new THREE.Color(0x2f523c),
  /** 峰顶火山玄武岩，与海岸黑岩（`jadePeakRocks` 的 BASALT）同源。 */
  summitBasalt: new THREE.Color(0x5a5d60),
  moss: new THREE.Color(0x4b735b),
  grassHigh: new THREE.Color(0x3f6950),
  grassLow: new THREE.Color(0x65894d),
  /** 可建海岸带的干沙：偏灰的暖色，设施摆上去才干净。 */
  dune: new THREE.Color(0xe4d1a6),
  /** 滩坡的亮沙。 */
  sand: new THREE.Color(0xf1dca8),
  /** 干湿之间的过渡档。缺了它，湿沙带的上缘是一条能看出来的硬色阶。 */
  dampSand: new THREE.Color(0xd8c396),
  /**
   * 水线一带的湿沙。
   *
   * 要压得比直觉更狠：滩坡加宽到 30+ 单位之后，整片沙在全景下是一大块亮奶油色，
   * 原来的 0xc2b083 和干沙差得太近，湿沙带糊在里面读不出来。真实湿沙本来也明显
   * 更暗、更偏褐。
   */
  wetSand: new THREE.Color(0xb5a477),
  shallow: new THREE.Color(0x63cbb6),
  mid: new THREE.Color(0x32afa9),
  deep: new THREE.Color(0x056586),
}

const mountainTone = new THREE.Color()
const rockTone = new THREE.Color()

/**
 * 陆地配色**按半径分带**，不能只看高度。
 *
 * 初版只按高度取色，而可建海岸带整圈都平在 `GROUND_Y`，于是那 16 个单位宽的环永远被判成
 * 亮绿——实测绿:沙面积比到了 **27:1**，珊瑚秘湾是 1.75:1。看珊瑚秘湾的画面就明白了：
 * 它的**地面本身是沙色（暖）**，绿只作为棕榈冠的剪影压在沙上；我们是绿地上长绿树，
 * 既没有暖色锚点，树也没有剪影。
 *
 * 所以：山体是绿的（火山岛本该如此），山脚往外的平地和滩坡是沙的。
 */
/**
 * 林缘的犬牙。
 *
 * 绿沙交界原本是 `smoothstep(r, peakFoot-6, peakFoot+3)`——一条正圆，远看就是"一块圆绿斑"。
 * 真实林线沿山脊外突、沿沟谷内凹，所以用几个高频谐波把这条界线揉出锯齿。
 */
function forestEdge(angle: number): number {
  return (
    Math.sin(angle * 7 + 0.9) * 3.4 +
    Math.sin(angle * 11 - 2.1) * 2.1 +
    Math.sin(angle * 17 + 1.3) * 1.2
  )
}

function terrainColour(
  target: THREE.Color,
  height: number,
  r: number,
  angle: number,
  x: number,
  z: number,
): THREE.Color {
  if (height > 0.05) {
    // 山体：低处草、高处露岩。岩色阈值给早了会让半山腰就转灰、整座山读成秃顶。
    const surface = r < JADE_RADII.peakFoot ? jadeMountainSurface(x, z) : null
    const alpine = surface?.rock ?? 0
    // 苔只贴在靠林线的下段露岩，沿斜裂隙断续出现；峰顶保留暖灰岩的受光面。
    const fissure = Math.sin(x * 0.32 + z * 0.23 + height * 0.38)
    const moss =
      THREE.MathUtils.smoothstep(alpine, 0.38, 0.9) *
      (1 - THREE.MathUtils.smoothstep(height, 25, 42)) *
      THREE.MathUtils.smoothstep(fissure, -0.25, 0.7) *
      0.53
    mountainTone
      .copy(COLOURS.grassLow)
      .lerp(COLOURS.grassHigh, THREE.MathUtils.smoothstep(height, GROUND_Y, GROUND_Y + 10))
      .lerp(rockTone.copy(COLOURS.rock).lerp(COLOURS.moss, moss), alpine)
    // 岩层明暗：层距**不等**（内层再叠一个慢频），否则读成整齐的条纹蛋糕；只在露岩处。
    if (alpine > 0) {
      const bedding = Math.sin(
        height * 0.85 + 1.6 * Math.sin(height * 0.21 + x * 0.06) + x * 0.05 - z * 0.03,
      )
      mountainTone.multiplyScalar(1 + bedding * 0.09 * alpine)
    }
    if (surface) {
      // 侵蚀沟：沟底压暗成深绿、沟脊提亮露暖岩——明暗节奏顺坡而下，而不是等高线方向。
      mountainTone.lerp(COLOURS.valleyMoss, surface.valley * 0.6)
      mountainTone.lerp(
        COLOURS.crestRock,
        surface.crest * 0.5 * THREE.MathUtils.smoothstep(height, GROUND_Y + 8, GROUND_Y + 22),
      )
      // 峰顶一小截压向玄武岩色，和海岸黑岩呼应。
      mountainTone.lerp(COLOURS.summitBasalt, THREE.MathUtils.smoothstep(height, 40, 47) * 0.4)
    }
    // 山脚往外过渡到沙：跨 9 个单位，硬边会在山脚切出一圈假等高线；再叠一层犬牙。
    const edge = JADE_RADII.peakFoot + forestEdge(angle)
    const coastal = THREE.MathUtils.smoothstep(r, edge - 6, edge + 3)
    // 干沙 → 亮沙 → 潮湿沙 → 湿沙，沿滩坡往下走。沙嘴方位上亮沙要跟着外推。
    //
    // **阈值要卡在"整段饱和"而不是"一路渐变"。** 滩坡剖面是 smoothstep，越靠水线越平，
    // 所以按高度取色时低处会被拉成一条很长的软渐变：上一版 0.1～1.55 虽然横跨 9.6 个
    // 世界单位，却只有最后 1 个单位是满湿色，全景下整片沙滩糊成一块亮奶油。改成
    // 高度 1.0 以下**全饱和**、1.0～1.75 快速过渡，湿沙带才真的读成一条带。
    const damp = 1 - THREE.MathUtils.smoothstep(height, 2.05, 2.75)
    const wet = 1 - THREE.MathUtils.smoothstep(height, 1.25, 2.05)
    const beachTone = target
      .copy(COLOURS.dune)
      .lerp(
        COLOURS.sand,
        THREE.MathUtils.smoothstep(
          r,
          JADE_RADII.coastEdge - 4,
          JADE_RADII.shore + shoreDrift(angle),
        ),
      )
      .lerp(COLOURS.dampSand, damp)
      .lerp(COLOURS.wetSand, wet)
    const landTone = beachTone.lerp(mountainTone, 1 - coastal)
    // 溪：先压一圈湿岸（山里是深褐湿土，沙上是湿沙），再铺溪水本体的浅青。
    const stream = jadeStreamTone(x, z)
    if (stream.bank > 0 || stream.water > 0) {
      landTone.lerp(
        r < JADE_RADII.peakFoot ? COLOURS.streamBankSoil : COLOURS.wetSand,
        stream.bank * 0.75,
      )
      landTone.lerp(COLOURS.streamWater, stream.water * (0.7 + 0.25 * stream.t))
    }
    return landTone
  }
  // 水下：礁环顶也要浅色，所以按深度而不是按半径定色。
  void r
  return target
    .copy(COLOURS.wetSand)
    .lerp(COLOURS.shallow, THREE.MathUtils.smoothstep(-height, 0, 1.8))
    .lerp(COLOURS.mid, THREE.MathUtils.smoothstep(-height, 2.5, 9))
    .lerp(COLOURS.deep, THREE.MathUtils.smoothstep(-height, 8, 20))
}

function createTerrain(clock: { value: number }) {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      const h = jadePeakHeight(x, z)
      positions.push(x, h, z)
      terrainColour(colour, h, shapedRadius(x, z), Math.atan2(z, x), x, z)
      colors.push(colour.r, colour.g, colour.b)
    }
  for (let row = 0; row < axis.length - 1; row++)
    for (let col = 0; col < axis.length - 1; col++) {
      const a = row * axis.length + col,
        b = a + 1,
        c = a + axis.length,
        d = c + 1
      // 交替对角线，免得出现一条明显的方向性折面纹。
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  let geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 只在陡峭露岩面使用面法线，沙坡与林地继续平滑。
  const indexed = geometry
  geometry = indexed.toNonIndexed()
  indexed.dispose()
  const gp = geometry.attributes.position!,
    gn = geometry.attributes.normal!
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3()
  for (let i = 0; i < gp.count; i += 3) {
    a.fromBufferAttribute(gp, i)
    b.fromBufferAttribute(gp, i + 1)
    c.fromBufferAttribute(gp, i + 2)
    const height = (a.y + b.y + c.y) / 3
    b.sub(a)
    c.sub(a)
    b.cross(c).normalize()
    if (height > 12 && b.y < 0.7) {
      for (let j = 0; j < 3; j++) gn.setXYZ(i + j, b.x, b.y, b.z)
    }
  }
  // 外圈是几块巨型裙边四边形，插值法线会在远海拉出斜向亮带；那片海是平的，法线统一朝上。
  const normals = geometry.attributes.normal!
  for (let i = 0; i < normals.count; i++) {
    const x = gp.getX(i),
      z = gp.getZ(i)
    if (Math.abs(x) > 280 || Math.abs(z) > 280) normals.setXYZ(i, 0, 1, 0)
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.jadeTime = clock
    shader.vertexShader = 'varying vec3 jadeWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\njadeWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float jadeTime; varying vec3 jadeWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // 焦散：只在浅水看得见，深了衰减掉，否则整片远海都在闪。
      // 这张地图约为秘湾的数倍：焦散纹理按世界尺度放大，远景才不会碎成细网格。
      vec2 q=jadeWorld.xz*.98;
      q+=vec2(sin(q.y*.63+jadeTime*.38),cos(q.x*.57-jadeTime*.29))*.62;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.-smoothstep(.035,.3,cells),1.6);
      float shallow=(1.-smoothstep(.6,4.2,-jadeWorld.y))*(1.-smoothstep(-.1,.25,jadeWorld.y));
      diffuseColor.rgb+=vec3(.032,.048,.041)*caustic*shallow;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-terrain-v2'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '孤峰 · 海岸带 · 潟湖与礁环'
  mesh.userData.sceneElementId = 'jade-terrain'
  return { mesh, geometry, material }
}

/** 海面只有 2 个三角：俯视透出海床，低视角以菲涅尔反射交代清楚水位。 */
function createSurface(clock: { value: number }) {
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x399eae,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    roughness: 0.34,
    metalness: 0.06,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.jadeTime = clock
    shader.vertexShader = 'varying vec3 seaWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseaWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float jadeTime; varying vec3 seaWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      float localWave=1.-smoothstep(140.,220.,length(seaWorld.xz));
      normal=normalize(normal+localWave*vec3(
        sin(seaWorld.x*.19+seaWorld.z*.13+jadeTime*.55)*.065
          +sin(seaWorld.x*.48-seaWorld.z*.29+jadeTime*.31)*.022,
        cos(seaWorld.z*.21-jadeTime*.48)*.048,0.));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float localGlint=1.-smoothstep(140.,220.,length(seaWorld.xz));
      float ripple=sin(seaWorld.x*.24+seaWorld.z*.11+sin(seaWorld.z*.07)*.7+jadeTime*.7)
        *sin(seaWorld.z*.32+sin(seaWorld.x*.09)*.45-jadeTime*.43);
      diffuseColor.rgb*=1.+localGlint*(-.01+.025*ripple);
      float glint=pow(max(0.,sin(seaWorld.x*.33+seaWorld.z*.42+jadeTime*.62)
        *sin(seaWorld.z*.17-jadeTime*.34)),8.);
      diffuseColor.rgb+=vec3(.07,.11,.1)*glint*localGlint;
      float facing=clamp(abs(normalize(cameraPosition-seaWorld).y),0.,1.);
      float grazing=pow(1.-facing,2.);
      float edge=1.-smoothstep(560.,780.,max(abs(seaWorld.x),abs(seaWorld.z)));
      diffuseColor.a=mix(.13,.43,grazing)*edge;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-sea-v3'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面 · 单片'
  return { mesh, geometry, material }
}

/** 贴海床的行进浪：海岸轻拍，外礁只在浅礁迎浪面间歇破碎。 */
function createFoam(
  clock: { value: number },
  radiusAt: (angle: number) => number,
  width: number,
  strength: number,
  outer = false,
) {
  const positions: number[] = [],
    uvs: number[] = [],
    masks: number[] = [],
    indices: number[] = []
  const segments = 384,
    // 浪带加宽之后 8 行不够：每行要跨近 2 个世界单位，浪面跟不住滩坡会切进沙里。
    rows = 12
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const factor = 100 / shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
    const patch = THREE.MathUtils.smoothstep(
      Math.sin(angle * 5 + 0.8) + Math.sin(angle * 9 - 0.6) * 0.55,
      0.05,
      0.8,
    )
    for (let j = 0; j <= rows; j++) {
      const r = (radiusAt(angle) + (j / rows - 0.5) * width) * factor
      const x = Math.cos(angle) * r,
        z = Math.sin(angle) * r
      const h = jadePeakHeight(x, z)
      positions.push(x, Math.max(0, h) + 0.055, z)
      uvs.push(i / segments, j / rows)
      const depth =
        THREE.MathUtils.smoothstep(-h, 0.03, 0.4) * (1 - THREE.MathUtils.smoothstep(-h, 2, 4.3))
      masks.push(outer ? patch * depth : 1)
      if (i < segments && j < rows) {
        const n = i * (rows + 1) + j
        indices.push(n, n + 1, n + rows + 1, n + 1, n + rows + 2, n + rows + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('foamMask', new THREE.Float32BufferAttribute(masks, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    color: 0xf1faf0,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.jadeTime = clock
    shader.uniforms.foamStrength = { value: strength }
    shader.vertexShader = 'attribute float foamMask; varying vec3 foamUV;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfoamUV=vec3(uv,foamMask);',
    )
    shader.fragmentShader =
      'uniform float jadeTime; uniform float foamStrength; varying vec3 foamUV;\n' +
      shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float theta=foamUV.x*6.2831853;
      float progress=fract(jadeTime/8.5+sin(theta*3.)*.12);
      float front=.94-progress*.9+sin(theta*21.+jadeTime*.35)*.018;
      float distanceToFront=foamUV.y-front;
      float crest=exp(-pow(distanceToFront/.065,2.));
      float lace=exp(-pow((distanceToFront-.09)/.11,2.))*.38;
      float backwash=exp(-pow((distanceToFront-.27)/.15,2.))*.2;
      float grain=.55+.45*sin(theta*73.+sin(theta*23.)*2.+foamUV.y*32.);
      float broken=.2+.8*smoothstep(-.6,.7,sin(theta*19.)+sin(theta*37.+jadeTime*.4)*.45);
      float shoreline=exp(-pow((foamUV.y-.73+sin(theta*17.)*.008)/.024,2.))*.17;
      float envelope=smoothstep(0.,.13,progress)*(1.-smoothstep(.68,1.,progress));
      diffuseColor.a*=foamStrength*foamUV.z*((crest+lace*grain+backwash*grain)*envelope+shoreline)*broken;
      if(diffuseColor.a<.008)discard;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-moving-foam-v5'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = outer ? '浅礁分段破浪' : '沙滩行进薄浪'
  mesh.renderOrder = 4
  return { mesh, geometry, material }
}

export function createJadePeakWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '翡翠孤峰 · 山脊与冠层精修'
  const clock = { value: 0 }
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []

  for (const part of [
    createTerrain(clock),
    createSurface(clock),
    // 内圈（岸线）的浪要明显：那是画面的主体边界。
    //
    // 浪带**整体往陆地挪**并加宽到 15.5：原来以水线为中心、宽 8.5，只能在水线附近
    // 拍一下；湿沙带现在有 9 个单位宽，浪推不上去，那条带就永远是"颜色画上去的"。
    // 现在覆盖水线内 11.25 到水线外 4.25，浪头能真的铺满湿沙再退回去。
    createFoam(clock, (a) => JADE_RADII.shore + shoreDrift(a) - 3.5, 15.5, 1),
    // 外圈（礁缘）的浪要弱：它是远景，压过岸线就抢戏，也显得人工。
    createFoam(clock, (a) => reefEdgeAt(a) - 13, 29, 0.82, true),
  ]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }

  // 植被：用珊瑚秘湾同一套装配上下文（共享原语 + 实例化批次 + 接地 + 统一释放）。
  // 接地采样直接给高度场函数——地形是程序化的，不需要对网格投射。
  const flora = new LowPolyModelContext(jadePeakHeight)
  // 夜灯要比默认亮得多。`glow` 是 `LowPolyModelContext` 的**实例字段**，每个主题各有
  // 一份材质，所以这里只改翡翠孤峰，珊瑚秘湾那份不受影响。默认的 0.75 是给画幅 60 的
  // 近景主题定的；本主题画幅 300，同样的灯在屏幕上小得多，亮度不提就只剩几个暗橙点。
  flora.glow.color.setHex(0xfff3da)
  flora.glow.emissive.setHex(0xffc878)
  flora.glow.emissiveIntensity = 2.6
  const floraRoot = new THREE.Group()
  floraRoot.name = '椰林 · 山林 · 地被'
  root.add(floraRoot)
  buildJadeFlora(flora, floraRoot, definition)
  buildJadeMotuPalms(flora, floraRoot)
  buildJadeLeaningPalms(flora, floraRoot, definition)
  // 珊瑚和植被共用同一个上下文：同几何同材质的小件会跨资产聚批，绘制次数不涨。
  const reefRoot = new THREE.Group()
  reefRoot.name = '潟湖珊瑚群'
  root.add(reefRoot)
  buildJadeReef(flora, reefRoot)
  const overwaterRoot = new THREE.Group()
  overwaterRoot.name = '水上栈桥与水屋'
  root.add(overwaterRoot)
  const updateOverwater = buildJadeOverwater(flora, overwaterRoot, definition)
  const cottage = new THREE.Group()
  cottage.name = '山岚小舍与花园'
  placeLandmark(cottage, definition, 'jade-mountain-cottage')
  root.add(cottage)
  buildJadeCottage(flora, cottage)
  // 登岸木栈道挂在浮桥组下：同原语同材质，和浮桥的木板、立柱并成同一批次，不多出绘制次数。
  const updateShorePath = buildJadeShorePath(flora, overwaterRoot, cottage, definition)
  const rockRoot = new THREE.Group()
  rockRoot.name = '山脊露岩 · 沟谷碎石 · 岸外礁石'
  root.add(rockRoot)
  buildJadeRocks(flora, rockRoot, definition.landmarks)
  const strandRoot = new THREE.Group()
  strandRoot.name = '潮线'
  root.add(strandRoot)
  buildJadeStrand(flora, strandRoot)
  const driftwoodRoot = new THREE.Group()
  driftwoodRoot.name = '海滩漂流木'
  root.add(driftwoodRoot)
  buildJadeDriftwood(flora, driftwoodRoot, definition)
  const updateEcology = buildJadeEcology(flora, root)
  const updateFishers = buildJadeFishers(flora, root, overwaterRoot)
  const camp = new THREE.Group()
  camp.name = '渔家晒场 · 晒鱼架、晾网、鱼笼'
  placeLandmark(camp, definition, 'jade-fishing-camp')
  root.add(camp)
  buildJadeFishingCamp(flora, camp)
  const canoe = new THREE.Group()
  canoe.name = '拖上岸的独木舟'
  placeLandmark(canoe, definition, 'jade-canoe')
  root.add(canoe)
  buildJadeCanoe(flora, canoe)
  buildJadeMidden(flora, cottage)
  buildJadeBuoyString(flora, overwaterRoot)
  const updateFloatingLife = buildJadeFloatingLife(flora, root)
  const updateFlotsam = buildJadeFlotsam(flora, root)
  const updateMist = buildJadeMist(flora, root)
  flora.flush()
  const disposePalmDetail = installJadePalmDetail(flora, root)
  // 发光件交给 `StreetlightGlowController`（`SceneManager` 在正式 Game 里构造）：
  // 它按 daylight 推 `emissiveIntensity` 并给每个实例补一圈广告牌光晕。
  // 批次是 `flush()` 才建出来的，所以只能在这里按材质回头标记——凡是用 `glow`
  // 材质的件，按定义就是灯，不需要再逐个传标志。
  root.traverse((node) => {
    const mesh = node as THREE.InstancedMesh
    if (mesh.isInstancedMesh && mesh.material === flora.glow) mesh.userData.isLampBulb = true
  })
  updateOverwater()
  updateShorePath()
  updateFishers(0)
  updateFloatingLife(0)
  updateFlotsam(0)
  updateMist(0)

  // 峰顶本身是地形网格的一部分，这里只挂一个空组作为相机聚焦与引导的锚点，
  // 让 `sceneLandmarkAlignment` 的"数据说的位置 == 运行时位置"闸门有东西可校验。
  const summit = new THREE.Group()
  summit.name = '孤峰顶'
  placeLandmark(summit, definition, 'jade-summit')
  root.add(summit)

  let disposed = false
  return {
    root,
    update(time) {
      if (!disposed && Number.isFinite(time)) {
        clock.value = time
        flora.updateGrounding()
        updateOverwater()
        updateShorePath()
        updateEcology(time)
        updateFishers(time)
        updateFloatingLife(time)
        updateFlotsam(time)
        updateMist(time)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      disposePalmDetail()
      flora.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
