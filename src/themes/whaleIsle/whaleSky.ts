import * as THREE from 'three'

import type { WhaleActing } from './whaleDirector'
import { rimDistance } from './whaleIsleTerrain'
import { planToWorld } from './whaleShape'

/**
 * 飞天时才出现的两样东西：碗沿一圈落下去的水帘，和鲸身下面的云海。
 *
 * 平时整组不可见，不占绘制。云海是两层平面合成一个网格，高低错开，航行时移动的快慢不同，
 * 看得出自己有多高。
 */
export interface WhaleSky {
  group: THREE.Group
  setGrowth(growth: number): void
  update(acting: Readonly<WhaleActing>, time: number, dusk: number, night: number): void
  dispose(): void
}

const CLOUD_LAYERS = [-128, -98] as const
const CURTAIN = 58
const SPOKES = 220,
  ROWS = 9

/** 碗沿：从岛心往外走，直到水托不住的地方。返回世界坐标的闭合折线。 */
export function rimLine(stage: number, spokes = SPOKES): [number, number][] {
  const line: [number, number][] = []
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    const ds = Math.cos(a),
      dn = Math.sin(a)
    let far = 110
    // 从外往里找第一处在碗里的点，再二分；这样凹进去的地方也不会穿帮。
    while (far > 0 && rimDistance(ds * far, 4 + dn * far, stage) < 0) far -= 1
    let near = far
    far += 1
    for (let k = 0; k < 10; k++) {
      const middle = (near + far) / 2
      if (rimDistance(ds * middle, 4 + dn * middle, stage) < 0) far = middle
      else near = middle
    }
    line.push(planToWorld(ds * near, 4 + dn * near))
  }
  return line
}

function curtainGeometry(stage: number): THREE.BufferGeometry {
  const line = rimLine(stage)
  const position: number[] = [],
    fall: number[] = [],
    index: number[] = []
  let along = 0
  for (let i = 0; i <= line.length; i++) {
    const [x, z] = line[i % line.length]!
    const [px, pz] = line[(i + line.length - 1) % line.length]!,
      [qx, qz] = line[(i + 1) % line.length]!
    if (i > 0) along += Math.hypot(x - px, z - pz)
    // 朝外的方向：切线转 90 度。
    const length = Math.hypot(qx - px, qz - pz) || 1
    const ox = (qz - pz) / length,
      oz = -(qx - px) / length
    for (let j = 0; j <= ROWS; j++) {
      const v = j / ROWS
      // 水先冲出去一点，再直直落下：抛物线。
      const out = 0.2 + 5.5 * Math.sqrt(v)
      position.push(x + ox * out, 0.1 - CURTAIN * v, z + oz * out)
      fall.push(along, v)
      if (i < line.length && j < ROWS) {
        const a = i * (ROWS + 1) + j,
          b = a + ROWS + 1
        index.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('fall', new THREE.Float32BufferAttribute(fall, 2))
  g.setIndex(index)
  return g
}

const NOISE = /* glsl */ `
// 梯度噪声：值噪声的格子在大片云上看得出方块。
vec2 skyHash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
  return fract((q.xx+q.yz)*q.zy)*2.-1.;}
float skyNoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  float n=mix(mix(dot(skyHash(i),f),dot(skyHash(i+vec2(1.,0.)),f-vec2(1.,0.)),u.x),
    mix(dot(skyHash(i+vec2(0.,1.)),f-vec2(0.,1.)),dot(skyHash(i+1.),f-1.),u.x),u.y);
  return clamp(.5+n*.9,0.,1.);}
`

export function createWhaleSky(): WhaleSky {
  const group = new THREE.Group()
  group.name = '飞天 · 水帘与云海'
  group.visible = false
  const uniforms = {
    skyTime: { value: 0 },
    skyTravel: { value: 0 },
    skyLift: { value: 0 },
    skyDusk: { value: 0 },
    skyNight: { value: 0 },
  }

  // —— 云海 ——
  const clouds = new THREE.BufferGeometry()
  const half = 1500
  clouds.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      CLOUD_LAYERS.flatMap((y) =>
        [
          [-half, half],
          [half, half],
          [-half, -half],
          [half, -half],
        ].flatMap(([x, z]) => [x!, y, z!]),
      ),
      3,
    ),
  )
  clouds.setIndex(CLOUD_LAYERS.flatMap((_, k) => [0, 1, 2, 2, 1, 3].map((i) => i + k * 4)))
  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec3 vAt; varying float vDepth;
      void main(){ vAt=position; vec4 view=modelViewMatrix*vec4(position,1.); vDepth=-view.z;
        gl_Position=projectionMatrix*view; }`,
    fragmentShader: `uniform float skyTime,skyTravel,skyLift,skyDusk,skyNight; varying vec3 vAt; varying float vDepth;
      ${NOISE}
      // 团块：几级噪声叠起来，低频决定哪里有云、哪里漏出海面。
      float puff(vec2 p){
        float broad=skyNoise(p*.0062);
        // 每一级都转个角度，方向上不重复。
        mat2 turn=mat2(.8,-.6,.6,.8);
        vec2 q=turn*p;
        float body=skyNoise(q*.0145+4.)*.6+skyNoise(turn*q*.032+9.)*.28+skyNoise(turn*turn*q*.07)*.12;
        return smoothstep(.38,.72,broad*.5+body*.55);
      }
      void main(){
        float high=step(-110.,vAt.y);
        vec2 p=vAt.xz+vec2(skyTravel*mix(1.6,2.3,high)+high*733.,skyTime*.6);
        float d=puff(p);
        // 朝光的一侧亮、背光的一侧暗，团块才鼓得起来。
        float relief=clamp((d-puff(p+vec2(7.,-9.)))*1.9+.55,0.,1.);
        vec3 lit=mix(vec3(1.,.99,.96),vec3(1.,.74,.58),skyDusk);
        vec3 shade=mix(vec3(.64,.76,.88),vec3(.55,.40,.62),skyDusk);
        lit=mix(lit,vec3(.44,.58,.86),skyNight); shade=mix(shade,vec3(.10,.17,.36),skyNight);
        vec3 colour=mix(shade,lit,relief);
        // 鲸的影子落在云上。
        float shadow=1.-smoothstep(.55,1.15,length((vAt.xz-vec2(-14.,24.))/vec2(170.,62.)));
        colour*=1.-.24*shadow*(1.-.6*skyNight);
        float far=1.-smoothstep(560.,980.,length(vAt.xz));
        float a=d*mix(.94,.72,high)*far*smoothstep(.62,.96,skyLift);
        if(a<.004)discard;
        gl_FragColor=vec4(colour,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const cloudMesh = new THREE.Mesh(clouds, cloudMaterial)
  cloudMesh.name = '云海'
  cloudMesh.renderOrder = 2.5
  cloudMesh.frustumCulled = false

  // —— 水帘 ——
  const curtainMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec2 fall; varying vec2 vFall;
      void main(){ vFall=fall; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float skyTime,skyLift,skyDusk,skyNight; varying vec2 vFall;
      ${NOISE}
      void main(){
        // 越往下落得越快：把纵坐标开方，条纹就会被拉长。
        float drop=sqrt(vFall.y)*7.-skyTime*1.7;
        float strand=skyNoise(vec2(vFall.x*.34,drop*.5))*.65+skyNoise(vec2(vFall.x*.9,drop*.8+5.))*.35;
        // 不是一堵均匀的墙：有的地方成瀑，有的地方只滴几缕。
        float flow=smoothstep(.22,.72,skyNoise(vec2(vFall.x*.045,3.))*.75+skyNoise(vec2(vFall.x*.14,8.))*.4);
        float reach=mix(.45,1.,flow);
        float v=clamp(vFall.y/reach,0.,1.);
        // 一整幅薄纱：水丝只是里面深浅不一的纹路，下沿慢慢散成雾，不切出一根根尖齿。
        float veil=1.-smoothstep(.12,1.,v);
        float a=veil*veil*mix(.5,1.,smoothstep(.25,.75,strand));
        a*=mix(.3,.88,flow)*smoothstep(0.,.05,skyLift);
        if(a<.01)discard;
        vec3 colour=mix(vec3(.74,.92,.95),vec3(1.),strand);
        colour=mix(colour,colour*vec3(1.04,.80,.76),skyDusk);
        colour=mix(colour,colour*vec3(.36,.52,.80),skyNight);
        gl_FragColor=vec4(colour,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  let stage = 0,
    built = -1
  const curtain = new THREE.Mesh(new THREE.BufferGeometry(), curtainMaterial)
  curtain.name = '碗沿水帘'
  curtain.renderOrder = 4
  curtain.frustumCulled = false
  group.add(cloudMesh, curtain)

  return {
    group,
    setGrowth(growth) {
      stage = Math.round(growth)
    },
    update(acting, time, dusk, night) {
      group.visible = acting.lift > 0
      if (!group.visible) return
      if (built !== stage) {
        built = stage
        curtain.geometry.dispose()
        curtain.geometry = curtainGeometry(stage)
      }
      cloudMesh.visible = acting.lift > 0.62
      uniforms.skyTime.value = time
      uniforms.skyTravel.value = acting.travel
      uniforms.skyLift.value = acting.lift
      uniforms.skyDusk.value = dusk
      uniforms.skyNight.value = night
    },
    dispose() {
      clouds.dispose()
      cloudMaterial.dispose()
      curtain.geometry.dispose()
      curtainMaterial.dispose()
    },
  }
}
