import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { CoveModelContext, islandHeight, shoreRadius, random } from './coveGeometry'
import {
  buildBoat,
  buildCottage,
  buildGarden,
  buildJetty,
  buildPalms,
  buildReef,
} from './coveAssets'

/** Single shared clock: deterministic presentation, no accumulating per-frame particles. */
export function boatPose(t: number): { x: number; z: number; heading: number } {
  const angle = t * 0.085 + 0.95
  const x = Math.cos(angle) * 15.8,
    z = Math.sin(angle) * 13.7
  return { x, z, heading: Math.atan2(-15.8 * Math.sin(angle), 13.7 * Math.cos(angle)) }
}

function createTerrain(ctx: CoveModelContext, time: { value: number }): THREE.Mesh {
  // Concentrate samples at the shoreline, not in the featureless open ocean.
  const vertices: number[] = [0, islandHeight(0, 0), 0],
    indices: number[] = []
  const sides = 192,
    radii = [...Array.from({ length: 60 }, (_, i) => (i + 1) * 0.45), 45, 80, 150, 500, 1500]
  for (const radius of radii)
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      vertices.push(Math.cos(a) * radius, 0, Math.sin(a) * radius)
    }
  for (let j = 0; j < sides; j++) indices.push(0, 1 + ((j + 1) % sides), 1 + j)
  for (let ring = 0; ring < radii.length - 1; ring++)
    for (let j = 0; j < sides; j++) {
      const a = 1 + ring * sides + j,
        b = 1 + ring * sides + ((j + 1) % sides)
      indices.push(a, b, a + sides, b, b + sides, a + sides)
    }
  const geometry = ctx.geometry(new THREE.BufferGeometry())
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  const positions = geometry.attributes.position!
  const colors: number[] = []
  const dry = new THREE.Color(0xf1d89d),
    wet = new THREE.Color(0xd2cd96)
  const shallow = new THREE.Color(0x62c5b6),
    deep = new THREE.Color(0x075174)
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getZ(i),
      y = islandHeight(x, z)
    positions.setY(i, y)
    const color =
      y > 0
        ? wet.clone().lerp(dry, THREE.MathUtils.smoothstep(y, 0, 1.15))
        : wet
            .clone()
            .lerp(shallow, THREE.MathUtils.smoothstep(-y, 0, 1.4))
            .lerp(deep, THREE.MathUtils.smoothstep(-y, 0.7, 5.8))
    color.multiplyScalar(0.98 + random(i) * 0.04)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  )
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
      vec2 q=coveWorld.xz*2.5;
      q += vec2(sin(q.y*.67+coveTime*.4),cos(q.x*.6-coveTime*.3))*.65;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.0-smoothstep(.015,.15,cells),2.0);
      float underwater=(1.0-smoothstep(-.08,.08,coveWorld.y))*(1.0-smoothstep(2.0,4.8,-coveWorld.y));
      diffuseColor.rgb += vec3(.022,.035,.027)*caustic*underwater;
    `,
    )
  }
  material.customProgramCacheKey = () => 'coral-cove-seabed-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.userData.sceneElementId = 'cove-seabed'
  mesh.name = 'Continuous sandbank & shaded seabed'
  return mesh
}

function createWater(ctx: CoveModelContext, time: { value: number }): THREE.Mesh {
  const geometry = ctx.geometry(new THREE.PlaneGeometry(3000, 3000))
  geometry.rotateX(-Math.PI / 2)
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0x399eae,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      roughness: 0.45,
      metalness: 0.06,
    }),
  )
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
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal = normalize(normal + vec3(sin(coveWorld.x*.72+coveWorld.z*.5+coveTime*.7)*.055,
        cos(coveWorld.z*.65-coveTime*.6)*.045,0.0));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float glint=pow(max(0.0,sin(coveWorld.x*2.0+coveWorld.z*3.0+coveTime)*sin(coveWorld.z*.9-coveTime*.5)),16.0);
      diffuseColor.rgb += glint*.06;`,
    )
  }
  material.customProgramCacheKey = () => 'coral-cove-water-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = 0.02
  mesh.renderOrder = 3
  mesh.userData.sceneElementId = 'cove-water'
  mesh.name = 'Single transparent lagoon surface'
  return mesh
}

function createFoam(ctx: CoveModelContext, time: { value: number }): THREE.Mesh {
  const p: number[] = [],
    uv: number[] = [],
    index: number[] = []
  for (let i = 0; i <= 384; i++) {
    const a = (i / 384) * Math.PI * 2
    for (const edge of [0, 1]) {
      const r = shoreRadius(a) + 0.15 + edge * 0.34
      p.push(Math.cos(a) * r, 0.06, Math.sin(a) * r * 0.88)
      uv.push(i / 384, edge)
    }
    if (i < 384) {
      const j = i * 2
      index.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
    }
  }
  const g = ctx.geometry(new THREE.BufferGeometry())
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const m = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xf3f5d9,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  m.onBeforeCompile = (shader) => {
    shader.uniforms.coveTime = time
    shader.vertexShader = 'varying vec2 foamUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfoamUv=uv;',
    )
    shader.fragmentShader = 'uniform float coveTime; varying vec2 foamUv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float broken=smoothstep(-.3,.6,sin(foamUv.x*110.0+coveTime*.6)+sin(foamUv.x*47.0-coveTime*.4));
      float line=1.0-smoothstep(.08,.37,abs(foamUv.y-.42-sin(foamUv.x*130.0+coveTime)*.14));
      diffuseColor.a *= broken*line;`,
    )
  }
  m.customProgramCacheKey = () => 'coral-cove-foam-v1'
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = 4
  mesh.userData.sceneElementId = 'cove-foam'
  return mesh
}

function createWake(ctx: CoveModelContext, parent: THREE.Group): (t: number) => void {
  const count = 64,
    p = new Float32Array((count + 1) * 2 * 3),
    uv: number[] = [],
    idx: number[] = []
  for (let i = 0; i <= count; i++) {
    uv.push(i / count, 0, i / count, 1)
    if (i < count) {
      const j = i * 2
      idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
    }
  }
  const g = ctx.geometry(new THREE.BufferGeometry())
  g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  const normals = new Float32Array(p.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  const m = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xe5f7e9,
      opacity: 0.65,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 wakeUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwakeUv=uv;',
    )
    shader.fragmentShader = 'varying vec2 wakeUv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float edge=abs(wakeUv.y-.5)*2.0;
      float streak=smoothstep(.35,.8,edge)*(1.0-smoothstep(.85,1.0,edge));
      float bubbles=.55+.45*sin(wakeUv.x*213.0+wakeUv.y*39.0);
      diffuseColor.a *= (1.0-wakeUv.x)*streak*bubbles;`,
    )
  }
  m.customProgramCacheKey = () => 'coral-cove-wake-v1'
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  parent.add(mesh)
  return (t) => {
    for (let i = 0; i <= count; i++) {
      const age = i * 0.12,
        pose = boatPose(t - age)
      const width = 0.4 + (i / count) * 1.45
      for (let side = 0; side < 2; side++) {
        const sign = side ? 1 : -1,
          j = (i * 2 + side) * 3
        p[j] = pose.x - Math.sin(pose.heading) * 1.1 + Math.cos(pose.heading) * width * sign
        p[j + 1] = 0.055
        p[j + 2] = pose.z - Math.cos(pose.heading) * 1.1 - Math.sin(pose.heading) * width * sign
      }
    }
    g.attributes.position!.needsUpdate = true
  }
}

function createFish(ctx: CoveModelContext, parent: THREE.Group, seed: number): (t: number) => void {
  const count = 12
  const body = new THREE.InstancedMesh(ctx.round, ctx.solid, count)
  const tail = new THREE.InstancedMesh(ctx.sphere, ctx.solid, count)
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    rotation = new THREE.Quaternion()
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  tail.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  body.frustumCulled = false
  tail.frustumCulled = false
  for (let i = 0; i < count; i++) {
    const color = new THREE.Color([0xded781, 0x6bbac3, 0x7d96b8][i % 3]!)
    body.setColorAt(i, color)
    tail.setColorAt(i, color)
  }
  parent.add(body, tail)
  return (t) => {
    for (let i = 0; i < count; i++) {
      const phase = t * 0.23 + i * 2.4 + seed
      const x = Math.sin(phase) * 1.7 + ((i % 3) - 1) * 0.4
      const z = Math.cos(phase * 0.7) * 2.6
      const world = parent.localToWorld(new THREE.Vector3(x, 0, z))
      const y =
        Math.min(-0.28, islandHeight(world.x, world.z) + 0.7 + random(i) * 0.3) - parent.position.y
      const angle = Math.atan2(Math.cos(phase), -Math.sin(phase * 0.7))
      rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle)
      position.set(x, y, z)
      matrix.compose(position, rotation, new THREE.Vector3(0.075, 0.11, 0.22))
      body.setMatrixAt(i, matrix)
      position.x -= Math.sin(angle) * 0.22
      position.z -= Math.cos(angle) * 0.22
      matrix.compose(position, rotation, new THREE.Vector3(0.13, 0.035, 0.1))
      tail.setMatrixAt(i, matrix)
    }
    body.instanceMatrix.needsUpdate = true
    tail.instanceMatrix.needsUpdate = true
  }
}

export function createCoralCoveWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const ctx = new CoveModelContext(),
    root = new THREE.Group(),
    time = { value: 0 }
  root.name = 'Coral Cove · independent scenic study'
  const updates: ((t: number) => void)[] = []
  root.add(createTerrain(ctx, time), createWater(ctx, time), createFoam(ctx, time))
  for (const placement of definition.landmarks) {
    const group = new THREE.Group()
    group.name = placement.id
    group.userData.sceneElementId = placement.id
    group.position.set(...placement.position)
    group.rotation.y = placement.rotationY ?? 0
    group.scale.setScalar(placement.scale ?? 1)
    root.add(group)
    group.updateMatrixWorld(true)
    switch (placement.id) {
      case 'cove-cottage':
        buildCottage(ctx, group)
        break
      case 'cove-jetty':
        buildJetty(ctx, group)
        break
      case 'cove-palms':
        buildPalms(ctx, group)
        break
      case 'cove-garden':
        buildGarden(ctx, group)
        break
      case 'cove-boat': {
        const boat = new THREE.Group()
        boat.name = 'Motorboat'
        group.add(boat)
        buildBoat(ctx, boat)
        const wake = createWake(ctx, group)
        updates.push((t) => {
          const p = boatPose(t)
          boat.position.set(p.x, 0.045 + Math.sin(t * 1.7) * 0.025, p.z)
          boat.rotation.set(Math.sin(t) * 0.02, p.heading, Math.sin(t * 0.8) * 0.025)
          wake(t)
        })
        break
      }
      default: {
        const seed = placement.id.endsWith('west') ? 12 : placement.id.endsWith('east') ? 24 : 36
        buildReef(ctx, group, seed)
        updates.push(createFish(ctx, group, seed))
      }
    }
  }
  ctx.flush()
  let disposed = false
  const runtime: WorldRuntime = {
    root,
    update(elapsed: number) {
      if (disposed || !Number.isFinite(elapsed)) return
      time.value = Math.max(0, elapsed)
      root.updateMatrixWorld(true)
      updates.forEach((update) => update(time.value))
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose()
      })
      ctx.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
  runtime.update(0)
  return runtime
}
