import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { DecorationModelBuilder } from './decorationModelRegistry'
import { CARNIVAL_STREETSCAPE } from '../../../data/carnivalStreetscape'

export const CARNIVAL_STREETSCAPE_MODELS: Record<string, DecorationModelBuilder> =
  Object.fromEntries(
    Object.keys(CARNIVAL_STREETSCAPE).map((key) => [
      key,
      () => {
        const group = new THREE.Group()
        group.name = key
        const materials = [0xffcc5c, 0xef7c78, 0x52b9cf, 0xfff0cf].map(
          (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.65 }),
        )
        const buckets: THREE.BufferGeometry[][] = materials.map(() => [])
        const add = (
          geometry: THREE.BufferGeometry,
          color: number,
          x: number,
          y: number,
          z: number,
        ) => {
          geometry.translate(x, y, z)
          buckets[color]!.push(geometry)
        }
        const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) =>
          add(new THREE.BoxGeometry(w, h, d), c, x, y, z)
        const lights = key.endsWith('string-lights')
        const queue = key.endsWith('queue-rail')
        const height = lights ? 2.8 : queue ? 0.85 : 0.7
        for (const x of [-1.6, 1.6]) {
          add(new THREE.CylinderGeometry(0.06, 0.08, height, 6), 0, x, height / 2, -0.65)
          add(new THREE.CylinderGeometry(0.18, 0.21, 0.08, 8), 0, x, 0.04, -0.65)
        }
        if (lights || queue) {
          const points = Array.from(
            { length: 13 },
            (_, i) =>
              new THREE.Vector3(
                -1.6 + (i * 3.2) / 12,
                height - 0.07 - Math.sin((i * Math.PI) / 12) * (lights ? 0.45 : 0.16),
                -0.65,
              ),
          )
          add(
            new THREE.TubeGeometry(
              new THREE.CatmullRomCurve3(points),
              16,
              lights ? 0.02 : 0.055,
              4,
              false,
            ),
            queue ? 1 : 0,
            0,
            0,
            0,
          )
          if (lights)
            for (let i = 0; i < 12; i++) {
              const x = -1.48 + (i * 2.96) / 11,
                y = height - 0.18 - Math.sin(((x + 1.6) / 3.2) * Math.PI) * 0.45
              add(new THREE.IcosahedronGeometry(0.09, 0), 3, x, y, -0.65)
            }
        } else {
          box(3.25, 0.09, 0.08, 0, 0.48, -0.65, 0)
          box(3.25, 0.07, 0.08, 0, 0.2, -0.65, 2)
          for (let i = 0; i < 8; i++) {
            box(0.07, 0.48, 0.07, -1.4 + i * 0.4, 0.32, -0.65, 2)
            const shape = new THREE.Shape()
            shape.moveTo(-0.12, 0)
            shape.lineTo(0.12, 0)
            shape.lineTo(0, -0.25)
            shape.closePath()
            add(new THREE.ShapeGeometry(shape), i % 2 ? 1 : 2, -1.4 + i * 0.4, 0.57, -0.59)
          }
        }
        const geometries: THREE.BufferGeometry[] = []
        buckets.forEach((items, i) => {
          if (!items.length) return
          const expanded = items.map((geometry) =>
            geometry.index ? geometry.toNonIndexed() : geometry.clone(),
          )
          const geometry = mergeGeometries(expanded, false)!
          items.forEach((item) => item.dispose())
          expanded.forEach((item) => item.dispose())
          geometries.push(geometry)
          const mesh = new THREE.Mesh(geometry, materials[i])
          mesh.castShadow = false
          mesh.receiveShadow = true
          group.add(mesh)
        })
        const bulb = materials[3]!
        if (lights) bulb.emissive.setHex(0xffd77e)
        let disposed = false
        return {
          group,
          update: (_time: number, daylight: number) => {
            if (!disposed && lights) bulb.emissiveIntensity = 0.1 + (1 - daylight) * 1.7
          },
          dispose: () => {
            if (disposed) return
            disposed = true
            geometries.forEach((g) => g.dispose())
            materials.forEach((m) => m.dispose())
          },
        }
      },
    ]),
  )
