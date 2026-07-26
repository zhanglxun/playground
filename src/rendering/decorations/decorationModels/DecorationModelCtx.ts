import * as THREE from 'three'

/**
 * Shared material/texture/geometry cache threaded through decoration model
 * builders, mirroring the img2threejs methodology established by
 * `src/themes/sydney/opera/createOperaHouseModel.ts`: every resource a
 * builder creates is registered here so it can be released deterministically
 * on dispose.
 */
export interface DecorationModelCtx {
  readonly geometries: THREE.BufferGeometry[]
  readonly materials: THREE.Material[]
  readonly textures: THREE.Texture[]
}

export function createDecorationModelCtx(): DecorationModelCtx {
  return { geometries: [], materials: [], textures: [] }
}

export function disposeDecorationModelCtx(ctx: DecorationModelCtx): void {
  ctx.geometries.forEach((geometry) => geometry.dispose())
  ctx.materials.forEach((material) => material.dispose())
  ctx.textures.forEach((texture) => texture.dispose())
}

/** SSR/test-safe 2D canvas — returns null outside a DOM environment. */
export function createDecorationCanvas(
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')
}

/** Registers a geometry with the ctx and returns it, for terse builder code. */
export function trackGeometry<T extends THREE.BufferGeometry>(
  ctx: DecorationModelCtx,
  geometry: T,
): T {
  ctx.geometries.push(geometry)
  return geometry
}

/** Registers a material with the ctx and returns it, for terse builder code. */
export function trackMaterial<T extends THREE.Material>(ctx: DecorationModelCtx, material: T): T {
  ctx.materials.push(material)
  return material
}
