import * as THREE from 'three'

/**
 * 水下物体的雾按它正上方那点**海面**的深度算。
 *
 * 正交镜头的雾跟视线深度走，拉近后跨度很小：海床板比沙坡深几十个单位，就会单独泛白，
 * 把鲸身和沙坡的边缘像剪纸一样衬出来。水下的远近由水的吸收色表达，不该再叠一层雾。
 */
export function fogFromSurface(shader: { vertexShader: string }, worldY: string): void {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <fog_vertex>',
    `#include <fog_vertex>
    #ifdef USE_FOG
      vFogDepth -= max(0., -(${worldY})) / max(.2, abs(viewMatrix[1][2]));
    #endif`,
  )
}

/**
 * 只有出水的部分才投影。水下的沙坡和鲸身本该被海水的散射抹平，
 * 留着影子会在鲸腹上切出一块块带锯齿的黑斑。
 */
export function surfaceOnlyDepth(
  deform: (shader: { vertexShader: string }) => void,
  uniforms: Record<string, THREE.IUniform>,
  key: string,
): THREE.MeshDepthMaterial {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    deform(shader)
    shader.vertexShader = ('varying float vCastY;\n' + shader.vertexShader).replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvCastY=(modelMatrix*vec4(transformed,1.)).y;',
    )
    shader.fragmentShader = ('varying float vCastY;\n' + shader.fragmentShader).replace(
      '#include <map_fragment>',
      'if(vCastY<-.4)discard;\n#include <map_fragment>',
    )
  }
  depth.customProgramCacheKey = () => key
  return depth
}
