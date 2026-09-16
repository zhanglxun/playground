import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { CoveModelContext, islandHeight, COVE_ISLANDS, shorePoint, random } from './coveGeometry'
import {
  buildBoat,
  buildCottage,
  buildGarden,
  buildGardenPlants,
  buildJetty,
  buildPalms,
  buildReef,
  buildSecondaryIsland,
} from './coveAssets'
import { attachCoveNavigation, createCoveNavigation, isCoveNavigable } from './coveNavigation'
import { createCoveEcology } from './coveEcology'
import { createCoveWaterEffects } from './coveWaterEffects'
import { createCoveFloatingProps } from './coveFloatingProps'
import { coveCruisePose } from './coveCruise'
import { buildCoveLookout, LOOKOUT_LAMP } from './coveLookout'

/** Single shared clock: deterministic presentation, no accumulating per-frame particles. */
export function boatPose(t: number): { x: number; z: number; heading: number } {
  return coveCruisePose(t)
}

function createTerrain(ctx: CoveModelContext, time: { value: number }): THREE.Mesh {
  // One continuous sampled seabed covers both islands; a sparse skirt reaches the horizon.
  const vertices: number[] = [],
    indices: number[] = []
  const xs = [-1500, -100, ...Array.from({ length: 137 }, (_, i) => -65 + i * 0.7), 100, 1500]
  const zs = [-1500, -100, ...Array.from({ length: 127 }, (_, i) => -56 + i * 0.7), 100, 1500]
  for (const z of zs) for (const x of xs) vertices.push(x, 0, z)
  for (let row = 0; row < zs.length - 1; row++) {
    for (let col = 0; col < xs.length - 1; col++) {
      const a = row * xs.length + col,
        b = a + 1,
        c = a + xs.length,
        d = c + 1
      // Alternating diagonals avoid a conspicuous directional faceting pattern.
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = ctx.geometry(new THREE.BufferGeometry())
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  const positions = geometry.attributes.position!
  const colors: number[] = []
  const dry = new THREE.Color(0xf1d89d),
    wet = new THREE.Color(0xb5a477)
  const shallow = new THREE.Color(0x63cbb6),
    deep = new THREE.Color(0x056586)
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getZ(i),
      y = islandHeight(x, z)
    positions.setY(i, y)
    const color =
      y > 0
        ? wet.clone().lerp(dry, THREE.MathUtils.smoothstep(y, 0.12, 0.75))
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
  for (const island of COVE_ISLANDS) {
    const start = p.length / 3
    const across = 4
    for (let i = 0; i <= 384; i++) {
      const a = (i / 384) * Math.PI * 2
      for (let edge = 0; edge <= across; edge++) {
        const point = shorePoint(a, island, -0.9 + (edge / across) * 3.5)
        p.push(point[0], Math.max(0, islandHeight(point[0], point[1])) + 0.045, point[1])
        uv.push(i / 384, edge / across)
      }
      if (i < 384) {
        for (let edge = 0; edge < across; edge++) {
          const j = start + i * (across + 1) + edge,
            k = j + across + 1
          index.push(j, j + 1, k, j + 1, k + 1, k)
        }
      }
    }
  }
  const g = ctx.geometry(new THREE.BufferGeometry())
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const m = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xf8fcf8,
      transparent: true,
      opacity: 0.9,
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
      float shore=foamUv.x*6.2831853;
      float progress=fract(coveTime/5.5+sin(shore*3.0)*.075);
      float front=.94-progress*.96+sin(shore*21.0+coveTime*.35)*.018;
      float distanceToFront=foamUv.y-front;
      float crest=exp(-pow(distanceToFront/.034,2.0));
      float lace=exp(-pow((distanceToFront-.045)/.07,2.0));
      float grain=fract(sin(dot(floor(vec2(foamUv.x*1800.0,foamUv.y*130.0)),vec2(127.1,311.7)))*43758.5453);
      float broken=smoothstep(-.6,.5,sin(shore*19.0)+sin(shore*37.0+coveTime*.25));
      float envelope=smoothstep(0.0,.12,progress)*(1.0-smoothstep(.7,1.0,progress));
      float second=exp(-pow((foamUv.y-fract(front+.43))/.012,2.0))*.22;
      diffuseColor.a *= envelope*(crest+.7*lace*grain+second)*(.4+.6*broken);`,
    )
  }
  m.customProgramCacheKey = () => 'coral-cove-foam-v1'
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = 4
  mesh.userData.sceneElementId = 'cove-foam'
  return mesh
}

export function createCoralCoveWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const ctx = new CoveModelContext(),
    root = new THREE.Group(),
    time = { value: 0 }
  root.name = 'Coral Cove · independent scenic study'
  const updates: ((t: number) => void)[] = []
  const obstaclePoint = new THREE.Vector3()
  const navigation = createCoveNavigation({
    isNavigable(x, z) {
      if (!isCoveNavigable(x, z)) return false
      const jetty = root.children.find((o) => o.userData.sceneElementId === 'cove-jetty')
      if (!jetty) return true
      jetty.worldToLocal(obstaclePoint.set(x, 0, z))
      const margin = 1.05 / Math.max(0.01, jetty.scale.x)
      return (
        !(
          Math.abs(obstaclePoint.x) < 0.95 + margin &&
          obstaclePoint.z > -0.11 - margin &&
          obstaclePoint.z < 7.1 + margin
        ) &&
        !(
          Math.abs(obstaclePoint.x) < 1.775 + margin &&
          obstaclePoint.z > 7.04 - margin &&
          obstaclePoint.z < 9.795 + margin
        )
      )
    },
  })
  attachCoveNavigation(root, navigation)
  const effects = createCoveWaterEffects(ctx, root)
  const ecology = createCoveEcology(ctx, root)
  const floating = createCoveFloatingProps(ctx)
  root.add(floating.root)
  updates.push(floating.update)
  let lastTime = 0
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
      case 'cove-plants-board':
        buildGardenPlants(ctx, group, 'board')
        break
      case 'cove-plants-bench':
        buildGardenPlants(ctx, group, 'bench')
        break
      case 'cove-secondary':
        buildSecondaryIsland(ctx, group)
        break
      case 'cove-lookout':
        buildCoveLookout(ctx, group)
        break
      case 'cove-boat': {
        const boat = new THREE.Group()
        boat.name = 'Motorboat'
        group.add(boat)
        const updateFlag = buildBoat(ctx, boat)
        updates.push((t) => {
          const p = navigation.active ? navigation.pose : coveCruisePose(t)
          updateFlag(t, p.speed, p.heading)
          if (navigation.active)
            boat.position.copy(
              group.worldToLocal(new THREE.Vector3(p.x, 0.045 + Math.sin(t * 1.7) * 0.025, p.z)),
            )
          else boat.position.set(p.x, 0.045 + Math.sin(t * 1.7) * 0.025, p.z)
          boat.rotation.set(Math.sin(t) * 0.02, p.heading, Math.sin(t * 0.8) * 0.025)
          if (navigation.active) boat.rotation.y -= group.rotation.y
          const worldPose = boat.getWorldPosition(new THREE.Vector3())
          const state = {
            ...p,
            x: worldPose.x,
            z: worldPose.z,
            heading: p.heading + (navigation.active ? 0 : group.rotation.y),
          }
          effects.update(t, state)
          ecology.update(t, state, navigation.active)
        })
        break
      }
      default: {
        const seed = placement.id.endsWith('west') ? 12 : placement.id.endsWith('east') ? 24 : 36
        buildReef(ctx, group, seed)
      }
    }
  }
  ctx.flush()
  const lamps = [
    new THREE.PointLight(0xffc06b, 0, 7, 2),
    new THREE.PointLight(0xffc06b, 0, 7, 2),
    new THREE.PointLight(0xffc06b, 0, 8, 2),
  ]
  root.add(...lamps)
  updates.push(() => {
    const daylight = typeof root.userData.coveDaylight === 'number' ? root.userData.coveDaylight : 1
    ctx.glow.emissiveIntensity = 0.5 + (1 - daylight) * 2
    const jetty = root.children.find((o) => o.userData.sceneElementId === 'cove-jetty')!
    lamps[0]!.position.copy(jetty.localToWorld(new THREE.Vector3(0, 2.2, 8.4)))
    const garden = root.children.find((o) => o.userData.sceneElementId === 'cove-garden')!
    const position = garden.localToWorld(new THREE.Vector3(3, 0, 3.7))
    position.y = islandHeight(position.x, position.z) + 1.5
    lamps[1]!.position.copy(position)
    const lookout = root.children.find((o) => o.userData.sceneElementId === 'cove-lookout')!
    const base = lookout.getWorldPosition(new THREE.Vector3())
    const lamp = lookout.localToWorld(new THREE.Vector3(...LOOKOUT_LAMP))
    lamp.y += islandHeight(base.x, base.z)
    lamps[2]!.position.copy(lamp)
    lamps.forEach((l) => (l.intensity = (1 - daylight) * 5))
  })
  let disposed = false
  const runtime: WorldRuntime = {
    root,
    update(elapsed: number) {
      if (disposed || !Number.isFinite(elapsed)) return
      time.value = Math.max(0, elapsed)
      root.updateMatrixWorld(true)
      ctx.updateGrounding()
      navigation.update(Math.max(0, time.value - lastTime))
      lastTime = time.value
      updates.forEach((update) => update(time.value))
    },
    dispose() {
      if (disposed) return
      disposed = true
      navigation.clearInput()
      navigation.active = false
      ecology.dispose()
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
