import * as THREE from 'three'

import { createCoastField } from '../shared/coastSea'
import { DEEP_SEA } from './whaleBody'
import type { WhaleActing } from './whaleDirector'
import { fogFromSurface } from './waterFog'
import { MAX_STAGE, isleHeight, rimDistance } from './whaleIsleTerrain'
import { BODY_TO, HEAD_JOINT, TAIL_JOINT, bodyWidthAt, whalePoint, worldToPlan } from './whaleShape'

/**
 * 海：深色海床板 + 一片半透明水面。
 *
 * 深浅来自水面下真实的几何（沙滩、鲸身），不是给水面涂色——翡翠孤峰验证过的做法。
 * 水面自己只负责三件事：涟漪与反光、贴着水线走的白浪、航行时的尾流。
 *
 * "岛在往前走"靠的是水：波纹、泡沫都减去航程 `travel`，岛和镜头一动不动。
 */
const FIELD = { x0: -270, z0: -135, width: 540, height: 390, step: 3 } as const

/**
 * 离水线多远的三张场：R = 沉睡时，G = 抬头，B = 低头赶路（整个头背贴着水面）；
 * A = 到飞天时那"一碗水"的碗沿的有符号距离。`stage` 是已经露出来的滩地片数。
 */
const REACH = 40,
  RIM_REACH = 80
export function buildWaterlineField(stage = 0): THREE.DataTexture {
  const columns = FIELD.width / FIELD.step,
    rows = FIELD.height / FIELD.step
  const fields = [0, 1, 2].map((awake) =>
    createCoastField({
      ...FIELD,
      isLand: (x, z) => {
        const [s, n] = worldToPlan(x, z)
        if (isleHeight(s, n, stage) > 0) return true
        // 沉睡时头尾都在水下，水线只有岛自己的岸。
        if (!awake) return false
        // 头抬起多少，身体上对应的水线就低多少。
        const lift =
          awake === 1 && s > HEAD_JOINT
            ? Math.min(13, 0.0055 * (s - HEAD_JOINT) ** 2 + 0.02 * (s - HEAD_JOINT))
            : 0
        if (s > BODY_TO || s < TAIL_JOINT - 12) return false
        return Math.abs(n) < bodyWidthAt(s, -lift - 0.05)
      },
    }),
  )
  const data = new Uint8Array(columns * rows * 4)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const x = FIELD.x0 + (i + 0.5) * FIELD.step,
        z = FIELD.z0 + (j + 0.5) * FIELD.step
      const o = (j * columns + i) * 4
      for (let k = 0; k < 3; k++)
        data[o + k] = Math.round(Math.min(1, fields[k]!.distanceAt(x, z) / REACH) * 255)
      const rim = rimDistance(...worldToPlan(x, z), stage) / RIM_REACH + 0.5
      data[o + 3] = Math.round(THREE.MathUtils.clamp(rim, 0, 1) * 255)
    }
  const texture = new THREE.DataTexture(data, columns, rows)
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export interface WhaleSea {
  group: THREE.Group
  setGrowth(growth: number): void
  /** `glow`：星海航线上水面自己会发光的程度。 */
  update(
    acting: Readonly<WhaleActing>,
    time: number,
    dusk: number,
    night: number,
    glow: number,
  ): void
  dispose(): void
}

export function createWhaleSea(): WhaleSea {
  const group = new THREE.Group()
  group.name = '海'
  const plane = new THREE.PlaneGeometry(5200, 5200)
  plane.rotateX(-Math.PI / 2)
  const floorMaterial = new THREE.MeshStandardMaterial({ color: DEEP_SEA, roughness: 1 })
  floorMaterial.onBeforeCompile = (shader) => fogFromSurface(shader, '62.0 * -1.')
  floorMaterial.customProgramCacheKey = () => 'whale-deep-floor-v1'
  const floor = new THREE.Mesh(plane, floorMaterial)
  floor.position.y = -62
  floor.name = '深海'
  const fields = new Map<number, THREE.DataTexture>()
  const fieldAt = (stage: number) => {
    let found = fields.get(stage)
    if (!found) fields.set(stage, (found = buildWaterlineField(stage)))
    return found
  }
  const uniforms = {
    seaTime: { value: 0 },
    seaTravel: { value: 0 },
    seaSpeed: { value: 0 },
    seaAwake: { value: 0 },
    seaRaised: { value: 0 },
    seaField: { value: fieldAt(0) },
    seaFieldNext: { value: fieldAt(0) },
    seaBlend: { value: 0 },
    seaLift: { value: 0 },
    seaGlow: { value: 0 },
    /** xy = 吻端入水点，zw = 尾鳍处的世界 xz。 */
    seaEnds: { value: new THREE.Vector4() },
    /** x = 拍水后经过的秒数（负 = 没有），y = 苏醒震颤。 */
    seaMood: { value: new THREE.Vector2() },
    seaSlap: { value: new THREE.Vector2(-1, 0) },
  }
  const material = new THREE.MeshStandardMaterial({
    color: 0x3aa5b4,
    transparent: true,
    depthWrite: false,
    roughness: 0.3,
    metalness: 0.05,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = 'varying vec3 seaWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseaWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      `uniform float seaTime,seaTravel,seaSpeed,seaAwake,seaRaised; uniform sampler2D seaField,seaFieldNext; uniform float seaBlend,seaLift,seaGlow;
      uniform vec4 seaEnds; uniform vec2 seaSlap,seaMood; varying vec3 seaWorld;
      float seaHash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
      float seaNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(seaHash(i),seaHash(i+vec2(1.,0.)),f.x),mix(seaHash(i+vec2(0.,1.)),seaHash(i+1.),f.x),f.y);}
      float seaFbm(vec2 p){return seaNoise(p)*.55+seaNoise(p*2.1+7.)*.3+seaNoise(p*4.3+3.)*.15;}
      ` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float nearIsle=1.-smoothstep(260.,440.,length(seaWorld.xz));
        normal=normalize(normal+nearIsle*vec3(
          sin(q.x*.19+q.y*.13+seaTime*.55)*.06+sin(q.x*.48-q.y*.29+seaTime*.31)*.022,
          cos(q.y*.21-seaTime*.48)*.046,0.));`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 飞天：同一种水画两片——岛四周还托着的一碗，和正在往下沉的整片海。
        vec2 uv=(seaWorld.xz-vec2(${FIELD.x0}.,${FIELD.z0}.))/vec2(${FIELD.width}.,${FIELD.height}.);
        float inField=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
        vec4 fieldNow=mix(texture2D(seaField,uv),texture2D(seaFieldNext,uv),seaBlend);
        float rim=mix(-${(RIM_REACH / 2).toFixed(1)},(fieldNow.a-.5)*${RIM_REACH.toFixed(1)},inField);
        bool fallen=seaWorld.y<-.05;
        float open=fallen?smoothstep(0.,.1,seaLift):0.;
        if(seaLift>0. && !fallen && rim<0.) discard;
        // q：跟着海水走的坐标。岛往 +x 走，水就往 -x 流。
        vec2 q=seaWorld.xz+vec2(seaTravel,0.);
        float local=1.-smoothstep(280.,470.,length(seaWorld.xz));
        float ripple=sin(q.x*.24+q.y*.11+sin(q.y*.07)*.7+seaTime*.7)*sin(q.y*.32+sin(q.x*.09)*.45-seaTime*.43);
        diffuseColor.rgb*=1.+local*.03*ripple;
        // 大块的明暗是远处的涌，细碎的亮线是涌顶的反光；都很轻，海不能抢岛的戏。
        float swell=seaFbm(q*vec2(.017,.03)+vec2(0.,seaTime*.012))-.5;
        float ridgeA=1.-abs(seaNoise(q*vec2(.055,.3)+vec2(seaTime*.09,seaTime*.05))*2.-1.);
        float ridgeB=1.-abs(seaNoise(q*vec2(.09,.41)-vec2(seaTime*.07,seaTime*.11)+9.)*2.-1.);
        float glint=smoothstep(.84,1.,ridgeA*ridgeB)*smoothstep(.42,.7,seaNoise(q*.045+seaTime*.03))*local;
        diffuseColor.rgb+=vec3(.2,.26,.25)*glint;
        // 正交镜头：视线处处平行，菲涅尔只跟镜头俯仰有关。
        float facing=clamp(abs(viewMatrix[1][2]),0.,1.);
        float edge=1.-smoothstep(800.,1100.,max(abs(seaWorld.x),abs(seaWorld.z)));
        float alpha=(mix(.13,.5,pow(1.-facing,2.))+swell*.2*local+glint*.12)*edge;

        alpha=mix(alpha,.66*edge,seaMood.x);
        diffuseColor.rgb*=1.-.85*seaMood.x;

        // —— 白浪：贴着水线一道道推上来 ——
        vec3 dist=fieldNow.rgb*${REACH.toFixed(1)};
        float d=mix(dist.x,mix(dist.z,dist.y,seaRaised),seaAwake);
        d=mix(d,40.,open);
        float moving=seaSpeed*(1.-smoothstep(0.,.05,seaLift));
        float grain=seaFbm(seaWorld.xz*.55+vec2(seaTime*.12,-seaTime*.07));
        float along=seaNoise(seaWorld.xz*.085);
        float foam=0.;
        for(int i=0;i<2;i++){
          float ph=fract(seaTime/8.5+float(i)*.5+along*.55);
          float front=9.5*(1.-ph);
          float w=mix(.95,.5,ph);
          float life=smoothstep(0.,.22,ph)*(1.-smoothstep(.86,1.,ph));
          float crest=exp(-pow((d-front)/w,2.));
          float lace=exp(-pow((d-front-1.5)/1.7,2.))*smoothstep(.42,.72,grain);
          foam+=life*(crest*smoothstep(.22,.5,grain+along*.3)+lace*.42);
        }
        foam+=(1.-smoothstep(.25,1.25,d+grain*.7))*.62;
        foam*=inField*step(.02,d+.02);

        // —— 航行：船头浪、八字尾流、尾后翻涌 ——
        vec2 bow=seaWorld.xz-seaEnds.xy;
        float back=max(0.,6.-bow.x);
        float spread=back*.36;
        // 八字浪不是两条实线：是一道道错开的羽状浪脊，越往后越淡越散。
        float side=abs(bow.y)-spread+(seaNoise(q*.06)-.5)*back*.05;
        float feather=.45+.55*pow(.5+.5*sin(back*.34+side*.55),2.);
        float vee=exp(-pow(side/(1.6+back*.03),2.))*feather*smoothstep(4.,26.,back)*exp(-back*.0085);
        float churnNoise=seaFbm(q*vec2(.2,.5));
        float froth=seaFbm(q*vec2(.55,1.15)+3.);
        vec2 stern=seaWorld.xz-seaEnds.zw;
        float astern=max(0.,8.-stern.x);
        float trail=exp(-pow(stern.y/(8.+astern*.07+(churnNoise-.5)*9.),2.))*smoothstep(0.,10.,astern)*exp(-astern*.012);
        float wake=vee*smoothstep(.3,.62,froth)*1.25+trail*smoothstep(.3,.8,churnNoise*.5+froth*.5)*1.1;
        foam+=wake*moving;
        // 头两侧被拱开的水。
        foam+=moving*exp(-d*.42)*smoothstep(60.,130.,seaWorld.x)*smoothstep(.3,.62,churnNoise)*.9*inField;

        // —— 拍尾：一圈一圈扩出去的白环 ——
        if(seaSlap.x>=0.){
          vec2 hit=(seaWorld.xz-seaEnds.zw)*vec2(.72,.5);
          float ang=atan(hit.y,hit.x);
          float r=length(hit)+(seaNoise(vec2(ang*2.4+20.,2.))-.5)*7.+(grain-.5)*5.;
          float age=seaSlap.x;
          float ring=exp(-pow((r-6.-age*15.)/(2.2+age*1.3),2.))+.6*exp(-pow((r-2.-age*8.)/(2.+age),2.));
          float boil=(1.-smoothstep(8.,24.,r))*smoothstep(.35,.65,seaFbm(seaWorld.xz*.4+age*.6));
          foam+=(ring*smoothstep(.2,.75,froth)*.8+boil*.9)*exp(-age*.62);
        }
        // —— 苏醒：整片海面先细细地抖起来 ——
        float tremble=sin(d*2.1-seaTime*9.)*exp(-d*.09)*seaSlap.y*inField;
        diffuseColor.rgb+=vec3(.16,.2,.2)*max(0.,tremble);
        foam+=max(0.,tremble-.45)*.5;

        // 碗沿：水正往外溢，翻成一圈白边。
        if(seaLift>0. && !fallen) foam+=smoothstep(0.,.04,seaLift)*(1.-smoothstep(0.,3.4,rim+(froth-.5)*3.))*.95;
        foam=clamp(foam,0.,1.);
        // 沉下去的海离得远，看不透了。
        alpha=mix(alpha,.9*edge,open);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.985,.97),foam);
        diffuseColor.a=max(alpha,foam*.93*edge);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // 天光映在水面上：傍晚一层蜜桃色的长波、一条碎金的光路；夜里是透亮的靛蓝，不是一片黑。
        // 用"亮度 ÷ 透明度"加进去，水下的沙坡与鲸身就罩着同一层光，不必各自再配一遍色。
        float sheen=smoothstep(.3,.72,swell+.5);
        float gold=smoothstep(.7,.97,ridgeA*ridgeB)*smoothstep(.35,.65,seaNoise(q*.045+seaTime*.03))*local;
        vec3 veil=seaMood.y*(vec3(.012,.04,.085)*(.8+.5*sheen)+vec3(.12,.2,.3)*gold*.4);
        totalEmissiveRadiance+=veil*edge*(1.-foam)/max(diffuseColor.a,.05);
        // 傍晚换成"天空的倒影"：远处蜜桃、近处葡萄紫。是盖上去而不是加上去——橙加青只会发灰。
        float west=smoothstep(-210.,260.,dot(seaWorld.xz,vec2(.35,-.94))+swell*150.);
        vec3 sunset=mix(vec3(.075,.06,.19),vec3(.56,.14,.21),smoothstep(0.,.62,west));
        sunset=mix(sunset,vec3(1.35,.42,.10),smoothstep(.5,1.,west));
        totalEmissiveRadiance+=seaMood.x*(1.-foam)*(sunset*(.85+.3*sheen)+vec3(1.,.55,.22)*gold*(.06+.75*west*west));
        // 星海：浪碎开的地方亮起来，像把星星搅进了水里。
        float spark=step(.93,seaHash(floor(q*.8)))*(.5+.5*sin(seaTime*2.1+seaHash(floor(q*.8)+3.)*40.));
        totalEmissiveRadiance+=seaGlow*(vec3(.05,.62,.8)*foam*1.5+vec3(.12,.75,.85)*spark*.55*local
          +vec3(.02,.24,.32)*smoothstep(.35,.8,seaFbm(q*vec2(.03,.05)+seaTime*.02)))/max(diffuseColor.a,.3);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.,foam);',
      )
  }
  material.customProgramCacheKey = () => 'whale-sea-v3'
  const surface = new THREE.Mesh(plane, material)
  surface.position.y = -0.02
  surface.renderOrder = 3
  surface.name = '半透明海面'
  surface.receiveShadow = true
  // 飞天时往下沉的那一片：同一张网格、同一个材质，着色器按高度分辨。
  const fallen = new THREE.Mesh(plane, material)
  fallen.renderOrder = 2
  fallen.name = '沉下去的海'
  fallen.visible = false
  group.add(floor, surface, fallen)

  let shown = 0
  return {
    group,
    setGrowth(growth) {
      const low = Math.min(MAX_STAGE - 1, Math.max(0, Math.floor(growth)))
      const blend = Math.min(1, Math.max(0, growth - low))
      if (blend === uniforms.seaBlend.value && low === shown) return
      shown = low
      uniforms.seaBlend.value = blend
      uniforms.seaField.value = fieldAt(low)
      uniforms.seaFieldNext.value = blend > 0 ? fieldAt(low + 1) : fieldAt(low)
    },
    update(acting, time, dusk, night, glow) {
      uniforms.seaLift.value = acting.lift
      uniforms.seaGlow.value = glow
      floor.position.y = -62 + acting.level
      fallen.position.y = acting.level - 0.02
      fallen.visible = acting.level < -0.05
      uniforms.seaMood.value.set(dusk, night)
      uniforms.seaTime.value = time
      uniforms.seaTravel.value = acting.travel
      uniforms.seaSpeed.value = acting.speed
      uniforms.seaAwake.value = acting.awake
      uniforms.seaRaised.value = acting.raised
      const bow = whalePoint(118, -2, 0, acting)
      const stern = whalePoint(-118, SPLASH_Y, 0, { ...acting, tail: 0, fluke: 0 })
      uniforms.seaEnds.value.set(bow[0], bow[2], stern[0], stern[2])
      const rumble =
        acting.awake > 0 && acting.awake < 1 ? Math.sin(Math.PI * Math.sqrt(acting.awake)) : 0
      uniforms.seaSlap.value.set(
        acting.slapAge >= 0 && acting.slapAge < 9 ? acting.slapAge : -1,
        rumble,
      )
    },
    dispose() {
      plane.dispose()
      floorMaterial.dispose()
      material.dispose()
      for (const field of fields.values()) field.dispose()
    },
  }
}

const SPLASH_Y = -7
