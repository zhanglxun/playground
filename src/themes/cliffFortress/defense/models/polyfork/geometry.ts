import * as THREE from 'three'

interface BakedMesh {
  vertices: string
  colors: string
  indices: string
  palette: readonly number[]
}
interface Provenance {
  source: string
  sourceUrl: string
  sha256: string
  credit: string
  license: string
}

/** Offline baked CC BY mesh; no loaders, materials or network access at runtime. */
export function bakedGeometry(data: BakedMesh, source: Provenance): THREE.BufferGeometry {
  const vertices = data.vertices.split(' ').map(Number)
  const colors = data.colors.split(' ').map(Number)
  const indices = data.indices.split(' ').map(Number)
  const palette = data.palette.map((hex) => new THREE.Color(hex))
  const position = new Float32Array(indices.length * 3)
  const color = new Float32Array(indices.length * 3)
  for (const [i, index] of indices.entries()) {
    for (let k = 0; k < 3; k++) position[i * 3 + k] = vertices[index * 3 + k]! / 100000
    palette[colors[index]!]!.toArray(color, i * 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.computeVertexNormals()
  g.userData.asset = {
    id: source.source,
    url: source.sourceUrl,
    sha256: source.sha256,
    credit: source.credit,
    license: source.license,
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  }
  return g
}
