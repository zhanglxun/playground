import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { buildJadeFlora } from './jadePeakFlora'
import { buildJadeReef } from './jadePeakReef'
import { buildJadeOverwater } from './jadePeakOverwater'
import { buildJadeRocks } from './jadePeakRocks'
import {
  GROUND_Y,
  JADE_RADII,
  jadePeakHeight,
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
  for (let v = -180; v <= 180; v += 2.1) fine.push(v)
  return [-860, -380, ...fine, 380, 860]
}

const COLOURS = {
  rock: new THREE.Color(0x7d7361),
  grassHigh: new THREE.Color(0x4f7a3c),
  grassLow: new THREE.Color(0x6d9b47),
  /** 可建海岸带的干沙：偏灰的暖色，设施摆上去才干净。 */
  dune: new THREE.Color(0xd8caa2),
  /** 滩坡的亮沙。 */
  sand: new THREE.Color(0xece0ba),
  /** 水线一带的湿沙，压暗一档，岸线才有层次。 */
  wetSand: new THREE.Color(0xc2b083),
  shallow: new THREE.Color(0x63d9c8),
  mid: new THREE.Color(0x1f9fc4),
  deep: new THREE.Color(0x0b3f6b),
}

const mountainTone = new THREE.Color()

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

function terrainColour(target: THREE.Color, height: number, r: number, angle: number): THREE.Color {
  if (height > 0.05) {
    // 山体：低处草、高处露岩。岩色阈值给早了会让半山腰就转灰、整座山读成秃顶。
    const alpine = THREE.MathUtils.smoothstep(height, GROUND_Y + 27, GROUND_Y + 37)
    mountainTone
      .copy(COLOURS.grassLow)
      .lerp(COLOURS.grassHigh, THREE.MathUtils.smoothstep(height, GROUND_Y, GROUND_Y + 10))
      .lerp(COLOURS.rock, alpine)
    // 山脚往外过渡到沙：跨 9 个单位，硬边会在山脚切出一圈假等高线；再叠一层犬牙。
    const edge = JADE_RADII.peakFoot + forestEdge(angle)
    const coastal = THREE.MathUtils.smoothstep(r, edge - 6, edge + 3)
    // 干沙 → 亮沙 → 湿沙，沿滩坡往下走。沙嘴方位上亮沙要跟着外推。
    const wet = 1 - THREE.MathUtils.smoothstep(height, 0.15, 1.1)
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
      .lerp(COLOURS.wetSand, wet)
    return beachTone.lerp(mountainTone, 1 - coastal)
  }
  // 水下：礁环顶也要浅色，所以按深度而不是按半径定色。
  void r
  return target
    .copy(COLOURS.wetSand)
    .lerp(COLOURS.shallow, THREE.MathUtils.smoothstep(-height, 0, 1.2))
    .lerp(COLOURS.mid, THREE.MathUtils.smoothstep(-height, 1.0, 4.5))
    .lerp(COLOURS.deep, THREE.MathUtils.smoothstep(-height, 4, 16))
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
      terrainColour(colour, h, shapedRadius(x, z), Math.atan2(z, x))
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
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // 外圈是几块巨型裙边四边形，插值法线会在远海拉出斜向亮带；那片海是平的，法线统一朝上。
  const normals = geometry.attributes.normal!
  for (let i = 0; i < normals.count; i++) {
    const x = positions[i * 3]!,
      z = positions[i * 3 + 2]!
    if (Math.abs(x) > 185 || Math.abs(z) > 185) normals.setXYZ(i, 0, 1, 0)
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
      vec2 q=jadeWorld.xz*3.6;
      q+=vec2(sin(q.y*.63+jadeTime*.38),cos(q.x*.57-jadeTime*.29))*.7;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.-smoothstep(.02,.2,cells),2.);
      float shallow=(1.-smoothstep(.6,4.2,-jadeWorld.y))*(1.-smoothstep(-.1,.25,jadeWorld.y));
      diffuseColor.rgb+=vec3(.05,.075,.062)*caustic*shallow;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-terrain-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '孤峰 · 海岸带 · 潟湖与礁环'
  mesh.userData.sceneElementId = 'jade-terrain'
  return { mesh, geometry, material }
}

/** 海面只有 2 个三角：带反光扰动的薄片，颜色全交给下面的地形。 */
function createSurface(clock: { value: number }) {
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x3fa3bd,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    roughness: 0.3,
    metalness: 0.18,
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
      normal=normalize(normal+vec3(
        sin(seaWorld.x*.42+seaWorld.z*.3+jadeTime*.6)*.07
          +sin(seaWorld.x*1.8-seaWorld.z*1.05+jadeTime*.3)*.026,
        cos(seaWorld.z*.4-jadeTime*.52)*.05,0.));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float ripple=sin(seaWorld.x*1.3+seaWorld.z*.34+jadeTime)*sin(seaWorld.z*1.6-jadeTime*.6);
      diffuseColor.rgb*=.94+.1*ripple;
      float glint=pow(max(0.,sin(seaWorld.x*1.7+seaWorld.z*2.3+jadeTime)*sin(seaWorld.z*.82-jadeTime*.5)),16.);
      diffuseColor.rgb+=glint*.12;`,
    )
  }
  material.customProgramCacheKey = () => 'jade-sea-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面 · 单片'
  return { mesh, geometry, material }
}

/**
 * 浪花带：岸线一圈，礁环一圈。
 *
 * 礁环那圈是这个构图的关键——参考图里外海的浪正是在礁缘破掉，才把"潟湖"和"外海"分开。
 */
function createFoam(
  clock: { value: number },
  /** 逐方位给出浪花中心半径——岸线和礁缘都按噪声漂移，用常数的话浪就贴不住边了。 */
  radiusAt: (angle: number) => number,
  width: number,
  strength: number,
) {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  const segments = 220
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    for (const offset of [-width / 2, width / 2]) {
      // `shapedRadius` 是把真实半径除以方位因子，这里反过来乘回去，浪花才贴着不规则岸线。
      const shaped = radiusAt(angle) + offset
      const factorProbe = shapedRadius(Math.cos(angle) * 100, Math.sin(angle) * 100)
      const lobeFactor = 100 / factorProbe
      positions.push(
        Math.cos(angle) * shaped * lobeFactor,
        0.07,
        Math.sin(angle) * shaped * lobeFactor,
      )
      uvs.push(i / segments, offset < 0 ? 0 : 1)
    }
    if (i < segments) {
      const n = i * 2
      indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: clock, strength: { value: strength } },
    vertexShader:
      'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float time;uniform float strength;varying vec2 v;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float pulse=.5+.5*sin(time*1.1-v.x*38.);
        float band=exp(-pow((v.y-(.3+.4*pulse))/.26,2.));
        float broken=smoothstep(.3,.75,noise(vec2(v.x*90.,v.y*6.-time*.25)));
        // 礁缘的浪沿环**强弱不一**：礁脊高处破得凶、水道处几乎没有。
      // 一圈等强度的白线是初版最像人工物的地方。
      float patchy=.35+.65*(.5+.5*sin(v.x*12.6+1.1)*sin(v.x*27.3-0.4));
      float alpha=band*broken*strength*patchy*(.6+.4*pulse);
        alpha*=smoothstep(0.,.12,v.y)*(1.-smoothstep(.82,1.,v.y));
        if(alpha<.02)discard;
        gl_FragColor=vec4(vec3(.93,.99,.97),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 4
  return { mesh, geometry, material }
}

export function createJadePeakWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '翡翠孤峰 · 灰模'
  const clock = { value: 0 }
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []

  for (const part of [
    createTerrain(clock),
    createSurface(clock),
    // 内圈（岸线）的浪要明显：那是画面的主体边界。
    createFoam(clock, (a) => JADE_RADII.shore + shoreDrift(a), 5.5, 1.45),
    // 外圈（礁缘）的浪要弱：它是远景，压过岸线就抢戏，也显得人工。
    createFoam(clock, (a) => reefEdgeAt(a) - 3, 8, 0.42),
  ]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }

  // 植被：用珊瑚秘湾同一套装配上下文（共享原语 + 实例化批次 + 接地 + 统一释放）。
  // 接地采样直接给高度场函数——地形是程序化的，不需要对网格投射。
  const flora = new LowPolyModelContext(jadePeakHeight)
  const floraRoot = new THREE.Group()
  floraRoot.name = '椰林 · 山林 · 地被'
  root.add(floraRoot)
  buildJadeFlora(flora, floraRoot)
  // 珊瑚和植被共用同一个上下文：同几何同材质的小件会跨资产聚批，绘制次数不涨。
  const reefRoot = new THREE.Group()
  reefRoot.name = '潟湖珊瑚群'
  root.add(reefRoot)
  buildJadeReef(flora, reefRoot)
  const overwaterRoot = new THREE.Group()
  overwaterRoot.name = '水上栈桥与水屋'
  root.add(overwaterRoot)
  buildJadeOverwater(flora, overwaterRoot)
  const rockRoot = new THREE.Group()
  rockRoot.name = '山脊露岩 · 沟谷碎石 · 岸外礁石'
  root.add(rockRoot)
  buildJadeRocks(flora, rockRoot)
  flora.flush()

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
      if (!disposed && Number.isFinite(time)) clock.value = time
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      flora.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
