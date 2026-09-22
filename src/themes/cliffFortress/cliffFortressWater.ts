import * as THREE from 'three'
import { CLIFF_LAYOUT, containsPoint, shoreDistance } from './cliffFortressTerrain'

/**
 * 深浅感来自**海床几何**透过半透明水面，而不是给水面顶点涂色。
 *
 * 改造前是一块 160×160 的不透明平面（51,200 三角面，占全场近一半），用顶点色假装深浅；
 * 珊瑚秘湾的做法是水面只占 2 个三角，颜色和通透感由下方采样海床提供。这里照搬那套分工。
 *
 * 一个崖岛特有的约束：地形网格是**开口壳体**，崖壁最低只到 y = -1.36。水面一旦透明，
 * 掠角就会看穿岛体空心，所以海床在岛footprint 下方必须抬到 -1.2 把壳底封住，
 * 离岸之后才下潜。见 {@link seabedDepth}。
 */

/** 岛体壳底在 -1.36；近岸海床抬到它上面把开口封住，之后随离岸距离下潜。 */
function seabedDepth(x: number, z: number): number {
  const inland =
    containsPoint(x, z, CLIFF_LAYOUT.main) ||
    containsPoint(x, z, CLIFF_LAYOUT.outer) ||
    containsPoint(x, z, CLIFF_LAYOUT.fort)
  if (inland) return -1.2
  const distance = shoreDistance(x, z)
  // 浅台跨度取 10 个单位，好让 3.5 的采样间距也能吃到 2～3 个点，不至于出现硬折边。
  const shelf = THREE.MathUtils.smoothstep(distance, 0, 14)
  const plunge = THREE.MathUtils.smoothstep(distance, 12, 60)
  return -1.2 - shelf * 1.7 - plunge * 6.4
}

/** 离岸距离直接决定水色；网格再粗，颜色也是按真实距离算的，不会被格子量化。 */
function seabedColor(target: THREE.Color, x: number, z: number): THREE.Color {
  const distance = shoreDistance(x, z)
  const rock = new THREE.Color(0x8a9484),
    shallow = new THREE.Color(0x6fdcc8),
    mid = new THREE.Color(0x2b9cbe),
    deep = new THREE.Color(0x0e5482)
  // 跨度按岛的实际尺度给（主岛长约 214 单位）：原来 0~5 的浅色带在这个画幅里等于没有。
  return target
    .copy(rock)
    .lerp(shallow, THREE.MathUtils.smoothstep(distance, 0, 7))
    .lerp(mid, THREE.MathUtils.smoothstep(distance, 6, 26))
    .lerp(deep, THREE.MathUtils.smoothstep(distance, 22, 72))
}

/** 采样海床：岛周围细分，外围几跳就到天际，避免为一片看不清的远海付三角面。 */
function createSeabed(clock: { value: number }) {
  const fine: number[] = []
  for (let v = -140; v <= 124; v += 3.5) fine.push(v)
  const axis = [-1600, -320, ...fine, 320, 1600]
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const color = new THREE.Color()
  for (const z of axis)
    for (const x of axis) {
      positions.push(x, seabedDepth(x, z), z)
      seabedColor(color, x, z)
      colors.push(color.r, color.g, color.b)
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
  // 细网之外是几块巨型裙边四边形，插值法线会在远海拉出一条斜向亮带。那片海本来就是平的，
  // 法线统一朝上，远场才会均匀受光。
  const normals = geometry.attributes.normal!
  for (let i = 0; i < normals.count; i++) {
    const x = positions[i * 3]!,
      z = positions[i * 3 + 2]!
    if (Math.abs(x) > 140 || Math.abs(z) > 140) normals.setXYZ(i, 0, 1, 0)
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.cliffTime = clock
    shader.vertexShader = 'varying vec3 seabedWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseabedWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float cliffTime; varying vec3 seabedWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // 焦散：浅水才看得见，深了就衰减掉，否则整片远海会闪。
      // 频率按场景尺度给——1.6 那档在这个画幅里单元太大，看着像大理石纹不像水。
      vec2 q=seabedWorld.xz*4.2;
      q+=vec2(sin(q.y*.63+cliffTime*.38),cos(q.x*.57-cliffTime*.29))*.7;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.-smoothstep(.02,.2,cells),2.);
      // 第二层更细的网，破掉单一频率那种规则感。
      vec2 q2=seabedWorld.xz*9.1+vec2(cliffTime*.21,-cliffTime*.17);
      float cells2=abs(sin(q2.x+sin(q2.y*.8))+sin(q2.y+cos(q2.x*.7)));
      caustic=caustic*.72+pow(1.-smoothstep(.03,.26,cells2),2.)*.38;
      float shallow=1.-smoothstep(1.4,5.2,-seabedWorld.y);
      diffuseColor.rgb+=vec3(.05,.075,.062)*caustic*shallow;
      float grain=fract(sin(dot(seabedWorld.xz,vec2(127.1,311.7)))*43758.5453);
      diffuseColor.rgb*=1.+(grain-.5)*.05*shallow;`,
    )
  }
  material.customProgramCacheKey = () => 'cliff-seabed-v2'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.name = '采样海床 · 浅台与深水'
  return { mesh, geometry, material }
}

/** 水面本体只有 2 个三角：一层带反光扰动的半透明薄片，颜色全交给下面的海床。 */
function createSurface(clock: { value: number }) {
  const geometry = new THREE.PlaneGeometry(3400, 3400)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x3f9ab4,
    transparent: true,
    // 必须透得出下面的浅台，否则海床白做、整片海压成一块平色。
    opacity: 0.26,
    depthWrite: false,
    roughness: 0.34,
    metalness: 0.16,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.cliffTime = clock
    shader.vertexShader = 'varying vec3 seaWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseaWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float cliffTime; varying vec3 seaWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal=normalize(normal+vec3(
        sin(seaWorld.x*.47+seaWorld.z*.33+cliffTime*.62)*.07
          +sin(seaWorld.x*1.9-seaWorld.z*1.1+cliffTime*.31)*.028,
        cos(seaWorld.z*.44-cliffTime*.55)*.055,0.));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // 细密波纹：旧的不透明水面靠顶点色和这条纹理撑起整片海的质感，换成薄片后要补回来。
      float ripple=sin(seaWorld.x*1.35+seaWorld.z*.36+cliffTime)*sin(seaWorld.z*1.7-cliffTime*.6);
      diffuseColor.rgb*=.94+.1*ripple;
      float glint=pow(max(0.,sin(seaWorld.x*1.7+seaWorld.z*2.4+cliffTime)*sin(seaWorld.z*.85-cliffTime*.5)),16.);
      diffuseColor.rgb+=glint*.12;`,
    )
  }
  material.customProgramCacheKey = () => 'cliff-sea-surface-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -0.02
  mesh.renderOrder = 3
  mesh.name = '半透明海面 · 单片'
  return { mesh, geometry, material }
}

/** Fixed-size ocean, irregular shoreline ribbons and localized exposed-coast swell. */
export function createCliffWater() {
  const root = new THREE.Group()
  root.userData.sceneElementId = 'cliff-water'
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const clock = { value: 0 }

  const seabed = createSeabed(clock)
  root.add(seabed.mesh)
  geometries.push(seabed.geometry)
  materials.push(seabed.material)

  const surface = createSurface(clock)
  root.add(surface.mesh)
  geometries.push(surface.geometry)
  materials.push(surface.material)

  const foamPositions: number[] = [],
    foamUvs: number[] = [],
    foamIndices: number[] = []
  for (const polygon of [CLIFF_LAYOUT.waterMain, CLIFF_LAYOUT.outer, CLIFF_LAYOUT.fort]) {
    // Polygon has positive signed XZ area; outward normal is (dz, -dx).
    let along = 0
    for (let j = 0; j < polygon.length; j++) {
      const a = polygon[j]!,
        b = polygon[(j + 1) % polygon.length]!
      const dx = b[0]! - a[0]!,
        dz = b[1]! - a[1]!,
        length = Math.hypot(dx, dz)
      const before = polygon[(j + polygon.length - 1) % polygon.length]!
      const after = polygon[(j + 2) % polygon.length]!
      const edgeNormal = new THREE.Vector2(dz, -dx).normalize()
      const startNormal = new THREE.Vector2(a[1]! - before[1]!, before[0]! - a[0]!)
        .normalize()
        .add(edgeNormal)
        .normalize()
      const endNormal = new THREE.Vector2(after[1]! - b[1]!, b[0]! - after[0]!)
        .normalize()
        .add(edgeNormal)
        .normalize()
      startNormal.multiplyScalar(1 / Math.max(0.65, startNormal.dot(edgeNormal)))
      endNormal.multiplyScalar(1 / Math.max(0.65, endNormal.dot(edgeNormal)))
      const segments = Math.ceil(length / 1.2)
      for (let k = 0; k < segments; k++) {
        const index = foamPositions.length / 3
        for (const t of [k / segments, (k + 1) / segments])
          for (const offset of [0.35, 5.2]) {
            foamPositions.push(
              a[0]! + t * dx + ((1 - t) * startNormal.x + t * endNormal.x) * offset,
              0.06,
              a[1]! + t * dz + ((1 - t) * startNormal.y + t * endNormal.y) * offset,
            )
            foamUvs.push((along + length * t) * 0.3, (offset - 0.35) / 4.85)
          }
        foamIndices.push(index, index + 1, index + 2, index + 2, index + 1, index + 3)
      }
      along += length
    }
  }
  const foamGeometry = new THREE.BufferGeometry()
  foamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(foamPositions, 3))
  foamGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(foamUvs, 2))
  foamGeometry.setIndex(foamIndices)
  const foamMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: clock,
      tint: { value: new THREE.Color(0xe1f5e9) },
      bayCenter: {
        value: new THREE.Vector2(...(CLIFF_LAYOUT.bay.boatWaterCenter as [number, number])),
      },
    },
    vertexShader:
      'varying vec2 v; varying vec2 foamXZ; void main(){v=uv;foamXZ=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float time;uniform vec3 tint;uniform vec2 bayCenter;varying vec2 v;varying vec2 foamXZ;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){float pulse=.5+.5*sin(time*1.15-v.x*.6);float line=exp(-pow((v.y-(.12+.65*pulse))/.24,2.));
      float n=noise(vec2(v.x*2.8,v.y*7.-time*.2));float broken=smoothstep(.28,.72,n)*(.4+.6*noise(vec2(v.x*.7,v.y*3.)));
      float field=noise(vec2(v.x*7.8+noise(vec2(v.x,v.y))*2.,v.y*16.-time*.3));
      float lace=1.-smoothstep(.045,.16,abs(field-.48));
      float wash=(1.-smoothstep(.2,.62,v.y))*(.25+.75*noise(vec2(v.x*1.8,v.y*4.+time*.15)));
      float alpha=max(line*broken*.82,lace*wash*.4)*(.65+.35*sin(pulse*3.14159));alpha*=smoothstep(0.,.08,v.y)*(1.-smoothstep(.72,1.,v.y));vec2 bayDelta=(foamXZ-bayCenter)/vec2(15.,13.);alpha*=1.-.82*exp(-dot(bayDelta,bayDelta));if(alpha<.015)discard;gl_FragColor=vec4(tint,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
  const foam = new THREE.Mesh(foamGeometry, foamMaterial)
  foam.renderOrder = 4
  root.add(foam)
  geometries.push(foamGeometry)
  materials.push(foamMaterial)

  const swellGeometry = new THREE.BufferGeometry(),
    swellPositions = new Float32Array(3 * 3 * 81 * 2),
    swellUvs: number[] = [],
    swellIndices: number[] = []
  for (let band = 0; band < 3; band++)
    for (let i = 0; i <= 80; i++) {
      for (let side = 0; side < 2; side++) swellUvs.push(i / 80, side)
      if (i < 80) {
        const n = (band * 81 + i) * 2
        swellIndices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
      }
    }
  swellGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(swellPositions, 3).setUsage(THREE.DynamicDrawUsage),
  )
  swellGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(swellUvs, 2))
  swellGeometry.setIndex(swellIndices)
  const swellMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: clock, tint: { value: new THREE.Color(0xbde5e5) } },
    vertexShader:
      'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float time;uniform vec3 tint;varying vec2 v;
    void main(){float broken=.55+.45*sin(v.x*110.+sin(v.x*39.)+time);float ends=smoothstep(0.,.12,v.x)*(1.-smoothstep(.85,1.,v.x));
    float crest=exp(-pow((v.y-.65)/.24,2.));vec3 col=mix(vec3(.12,.55,.62),tint,crest);gl_FragColor=vec4(col,ends*(.16+crest*broken*.68));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
  })
  const swell = new THREE.Mesh(swellGeometry, swellMaterial)
  swell.frustumCulled = false
  swell.renderOrder = 4
  root.add(swell)
  geometries.push(swellGeometry)
  materials.push(swellMaterial)

  const sprayGeometry = new THREE.IcosahedronGeometry(0.1, 0)
  const sprayMaterial = new THREE.MeshBasicMaterial({
    color: 0xd9efed,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  })
  const spray = new THREE.InstancedMesh(sprayGeometry, sprayMaterial, 72)
  spray.frustumCulled = false
  spray.renderOrder = 5
  root.add(spray)
  geometries.push(sprayGeometry)
  materials.push(sprayMaterial)

  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    scale = new THREE.Vector3(),
    rotation = new THREE.Quaternion()
  let disposed = false
  return {
    root,
    update(time: number) {
      if (disposed || !Number.isFinite(time)) return
      clock.value = time
      for (let i = 0; i < 72; i++) {
        const age = (((time * 0.38 + i * 0.137) % 1) + 1) % 1,
          site = i % 3
        const x = [17, -27, 16][site]!,
          z = [-81, 37, -90][site]!
        position.set(
          x + (site === 1 ? -1 : 1) * age * 1.5,
          0.15 + Math.sin(age * Math.PI) * 2.1,
          z + Math.sin(i * 4.71) * 1.4,
        )
        scale.setScalar(Math.sin(age * Math.PI) * (0.35 + (i % 5) * 0.18))
        matrix.compose(position, rotation, scale)
        spray.setMatrixAt(i, matrix)
      }
      spray.instanceMatrix.needsUpdate = true
      for (let band = 0; band < 3; band++)
        for (let i = 0; i <= 80; i++)
          for (let side = 0; side < 2; side++) {
            const u = i / 80,
              offset = band * 8 + ((time * 0.65) % 8)
            const index = ((band * 81 + i) * 2 + side) * 3
            swellPositions[index] = 23 + offset + Math.sin(u * Math.PI) * 5 + side * 1.8
            swellPositions[index + 1] = 0.14 + Math.sin(u * Math.PI) * (0.25 + side * 0.16)
            swellPositions[index + 2] = -96 + u * 57
          }
      swellGeometry.attributes.position!.needsUpdate = true
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      root.removeFromParent()
      root.clear()
    },
  }
}
