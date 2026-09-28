import * as THREE from 'three'

/** Preview models own their resources; never mutate materials of a placed object. */
export function softenPreview(group: THREE.Object3D): void {
  const materials = new Set<THREE.Material>()
  const meshes: THREE.Mesh[] = []
  group.traverse((object) => {
    if (object instanceof THREE.Light) object.visible = false
    if (!(object instanceof THREE.Mesh)) return
    if (!(object instanceof THREE.InstancedMesh)) meshes.push(object)
    object.castShadow = false
    object.receiveShadow = false
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (materials.has(material)) continue
      materials.add(material)
      if (material.userData.buildPreview) continue
      material.userData.buildPreview = true
      material.transparent = true
      material.opacity *= 0.78
      material.depthWrite = false
    }
  })
  // Bound outline draw calls: emphasize the major structures, not every bolt.
  let count = 0
  for (const mesh of meshes) {
    if (mesh.getObjectByName('Preview soft outline')) {
      count++
      continue
    }
    if (count >= 64) break
    mesh.geometry.computeBoundingBox()
    const size = mesh.geometry.boundingBox?.getSize(new THREE.Vector3())
    if (!size || Math.max(size.x, size.y, size.z) < 0.65) continue
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 40),
      new THREE.LineBasicMaterial({
        color: 0xfff5d9,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    )
    outline.name = 'Preview soft outline'
    mesh.add(outline)
    count++
  }
}

export function disposePreviewAppearance(group: THREE.Object3D): void {
  const outlines: THREE.LineSegments[] = []
  group.traverse((object) => {
    if (object instanceof THREE.LineSegments && object.name === 'Preview soft outline')
      outlines.push(object)
  })
  for (const outline of outlines) {
    outline.geometry.dispose()
    ;(outline.material as THREE.Material).dispose()
    outline.removeFromParent()
  }
}
