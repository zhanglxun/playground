import * as THREE from 'three'

export interface BakedMaterialSpec {
  readonly roughness: number
  readonly transparent: boolean
  readonly opacity: number
  readonly emissive?: number
  readonly emissiveIntensity?: number
}

export interface BakedMeshData {
  readonly vertices: string
  readonly colors: string
  readonly indices: string
  readonly palette: readonly number[]
  readonly triangles: number
  readonly removed: number
  readonly material: BakedMaterialSpec
}

export interface BakedAssetProvenance {
  readonly source: string
  readonly author: string
  readonly sourcePage: string
  readonly sourceUrl: string
  readonly sha256: string
  readonly license: string
  readonly licenseUrl: string
  readonly credit: string
  readonly modifications: string
}

export interface BakedAssetFile extends BakedAssetProvenance {
  readonly originalTriangles: number
  readonly finalTriangles: number
  readonly scale: number
  readonly meshes: Readonly<Record<string, BakedMeshData>>
}

export interface AssetUserData {
  readonly id: string
  readonly author: string
  readonly sourcePage: string
  readonly url: string
  readonly sha256: string
  readonly license: string
  readonly licenseUrl: string
  readonly credit: string
  readonly modifications: string
}

export function createAssetUserData(source: BakedAssetProvenance): AssetUserData {
  return {
    id: source.source,
    author: source.author,
    sourcePage: source.sourcePage,
    url: source.sourceUrl,
    sha256: source.sha256,
    license: source.license,
    licenseUrl: source.licenseUrl,
    credit: source.credit,
    modifications: source.modifications,
  }
}

/** 解码离线烘焙的 CC BY 网格为独立 BufferGeometry；运行时零加载器、零网络访问。 */
export function decodeBakedGeometry(
  data: BakedMeshData,
  source: BakedAssetProvenance,
): THREE.BufferGeometry {
  const vertices = data.vertices.split(' ').map(Number)
  const colors = data.colors.split(' ').map(Number)
  const indices = data.indices.split(' ').map(Number)
  const palette = data.palette.map((hex) => new THREE.Color(hex))
  const position = new Float32Array(indices.length * 3)
  const color = new Float32Array(indices.length * 3)

  for (const [i, index] of indices.entries()) {
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = vertices[index * 3 + k]! / 100000
    }
    palette[colors[index]!]!.toArray(color, i * 3)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  geometry.userData.asset = createAssetUserData(source)
  return geometry
}
