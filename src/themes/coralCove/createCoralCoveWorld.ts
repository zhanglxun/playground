import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { CoveModelContext, islandHeight, COVE_ISLANDS, shorePoint, random } from './coveGeometry'
import {
  buildBoat,
  buildCottage,
  buildGarden,
  buildJetty,
  buildPalms,
  buildReef,
  buildSecondaryIsland,
} from './coveAssets'
import { attachCoveNavigation, createCoveNavigation, isCoveNavigable } from './coveNavigation'
import { createCoveEcology } from './coveEcology'
import { createCoveWaterEffects } from './coveWaterEffects'
import { createCoveFloatingProps } from './coveFloatingProps'

/** Single shared clock: deterministic presentation, no accumulating per-frame particles. */
export function boatPose(t: number): { x: number; z: number; heading: number } {
  const angle = t * 0.085 + 0.95
  const x = 3 + Math.cos(angle) * 19.5,
    z = 2 + Math.sin(angle) * 17
  return { x, z, heading: Math.atan2(-19.5 * Math.sin(angle), 17 * Math.cos(angle)) }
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
    wet = new THREE.Color(0xd2cd96)
  const shallow = new THREE.Color(0x63cbb6),
    deep = new THREE.Color(0x056586)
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
  for (const island of COVE_ISLANDS) {
    const start = p.length / 3
    for (let i = 0; i <= 384; i++) {
      const a = (i / 384) * Math.PI * 2
      for (const edge of [0, 1]) {
        const point = shorePoint(a, island, 0.15 + edge * 0.34)
        p.push(point[0], 0.06, point[1])
        uv.push(i / 384, edge)
      }
      if (i < 384) {
        const j = start + i * 2
        index.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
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
      case 'cove-secondary':
        buildSecondaryIsland(ctx, group)
        break
      case 'cove-boat': {
        const boat = new THREE.Group()
        boat.name = 'Motorboat'
        group.add(boat)
        buildBoat(ctx, boat)
        updates.push((t) => {
          const p = navigation.active ? navigation.pose : { ...boatPose(t), speed: 1.3 }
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
