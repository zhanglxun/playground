import { CARNIVAL_FACILITY_DEFINITIONS } from '../../src/data/carnivalFacilities'
import { FACILITY_MODEL_REGISTRY } from '../../src/rendering/facilities/facilityModels/facilityModelRegistry'
import { disposeFacilityModelParts } from '../../src/rendering/facilities/facilityModels/facilityModelCtx'
import { tickFacilityModel } from '../../src/rendering/facilities/facilityModels/facilityModelRuntime'
import * as THREE from 'three'
import { CARNIVAL_MODELS, buildCarnivalModel } from '../../src/tools/carnival/carnivalModels'
import { CARNIVAL_MODEL_BUDGETS } from '../../src/tools/carnival/carnivalModelBudgets'
import { summarizeSceneCost } from '../../src/rendering/sceneCost'

/** Imported through Vite so renderer and assets use one Three.js module instance. */
export function auditCarnivalBrowserResources(formal = false) {
  const renderer = new THREE.WebGLRenderer()
  renderer.setSize(480, 480)
  renderer.shadowMap.enabled = true
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100)
  camera.position.set(8, 8, 10)
  camera.lookAt(0, 2, 0)
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.position.set(8, 12, 8)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 })
  scene.add(sun, new THREE.AmbientLight(0xffffff, 1))
  const memory = () => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  })
  // Warm the renderer's shadow-sampling resources with an untextured receiver.
  // An empty scene allocates the shadow target but not all sampling state.
  const warmGeometry = new THREE.BoxGeometry(1, 1, 1)
  const warmMaterial = new THREE.MeshStandardMaterial()
  const warmMesh = new THREE.Mesh(warmGeometry, warmMaterial)
  warmMesh.receiveShadow = true
  scene.add(warmMesh)
  renderer.render(scene, camera)
  scene.remove(warmMesh)
  warmGeometry.dispose()
  warmMaterial.dispose()
  renderer.render(scene, camera)
  const baseline = memory()
  const failures: string[] = []
  let textureUploads = 0
  let mainCalls = 0
  let triangles = 0
  try {
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const model of CARNIVAL_MODELS) {
        const definition = CARNIVAL_FACILITY_DEFINITIONS[`carnival-${model.key}`]
        if (formal && !definition) continue
        const parts = formal
          ? FACILITY_MODEL_REGISTRY[definition!.modelKey]!({
              definition: definition!,
              worldWidth: definition!.footprint.width * 2,
              worldDepth: definition!.footprint.height * 2,
              facilityId: `audit-${model.key}`,
              flightRange: 0,
            })
          : null
        const instance = parts
          ? {
              group: parts.group,
              update: (delta: number, daylight: number, running: boolean) =>
                tickFacilityModel(parts, delta, running, 1 - daylight, 1),
              dispose: () => disposeFacilityModelParts(parts),
            }
          : buildCarnivalModel(model.key)
        scene.add(instance.group)
        const resources = new Map<object, number>()
        const watch = (resource: {
          addEventListener(type: 'dispose', listener: () => void): void
        }) => {
          if (resources.has(resource)) return
          resources.set(resource, 0)
          resource.addEventListener('dispose', () =>
            resources.set(resource, resources.get(resource)! + 1),
          )
        }
        let signs = 0
        instance.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          watch(object.geometry)
          if (object instanceof THREE.InstancedMesh) watch(object)
          for (const material of Array.isArray(object.material)
            ? object.material
            : [object.material]) {
            watch(material)
            if (material instanceof THREE.MeshStandardMaterial && material.map) {
              signs++
              watch(material.map)
              material.map.onUpdate = () => {
                textureUploads++
              }
            }
          }
        })
        if (model.key !== 'parade-lane' && model.key !== 'star-moon-float' && signs === 0)
          failures.push(`${model.key}: Canvas sign path was skipped`)
        const cost = summarizeSceneCost(instance.group)
        const budget = CARNIVAL_MODEL_BUDGETS[model.key]
        if (
          cost.drawCalls > budget.drawCalls ||
          cost.triangles > budget.triangles ||
          cost.geometries > budget.geometries ||
          cost.materials > budget.materials
        )
          failures.push(`${model.key}: exceeded browser budget ${JSON.stringify(cost)}`)
        if (cycle === 0) {
          mainCalls += cost.drawCalls
          triangles += cost.triangles
        }
        for (const daylight of [1, 0]) {
          instance.update?.(cycle, daylight, true)
          renderer.render(scene, camera)
          // Includes one shadow pass, unlike the static color-pass budget.
          if (renderer.info.render.calls > budget.drawCalls * 2)
            failures.push(`${model.key}: unexpected extra rendering passes`)
        }
        const beforeDispose = memory()
        scene.remove(instance.group)
        instance.dispose()
        instance.dispose()
        if ([...resources.values()].some((count) => count !== 1))
          failures.push(`${model.key}: missing or double disposal`)
        const afterDispose = memory()
        renderer.render(scene, camera)
        if (JSON.stringify(memory()) !== JSON.stringify(baseline))
          failures.push(
            `${model.key}: baseline ${JSON.stringify(baseline)} uploaded ${JSON.stringify(beforeDispose)} disposed ${JSON.stringify(afterDispose)} empty ${JSON.stringify(memory())}`,
          )
      }
    }
    return { failures, textureUploads, mainCalls, triangles }
  } finally {
    sun.shadow.map?.dispose()
    renderer.dispose()
  }
}
