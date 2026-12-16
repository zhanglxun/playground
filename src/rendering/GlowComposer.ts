import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

import type { WorldGlow } from '../themes/types'

/**
 * HDR 泛光通路：场景渲染进半精度浮点缓冲（4× 多重采样，保住原来的抗锯齿），亮度超过阈值的
 * 像素逐级降采样模糊、叠回，最后由 OutputPass 做色调映射与 sRGB 输出。
 *
 * 为什么要浮点缓冲：熔岩写到 3～8 倍的亮度，直接渲染到屏幕会在 1 处截断，泛光就无从分辨"多亮"。
 * 渲染到非屏幕目标时 three 会自动对所有材质关掉色调映射，曝光（`toneMappingExposure`）
 * 统一在 OutputPass 里乘——和直接渲染的观感一致。
 *
 * 只有声明了 `WorldRuntime.glow` 的主题才建它（参照 volcano-run 的 optics.js 思路，自写）。
 */
export class GlowComposer {
  private readonly composer: EffectComposer
  private readonly bloom: UnrealBloomPass

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2())
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
    })
    this.composer = new EffectComposer(renderer, target)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0, 0.5, 1)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
  }

  render(camera: THREE.Camera, glow: Readonly<WorldGlow>): void {
    const renderPass = this.composer.passes[0] as RenderPass
    renderPass.camera = camera
    this.bloom.enabled = glow.strength > 0.001
    this.bloom.strength = glow.strength
    this.bloom.threshold = glow.threshold
    this.bloom.radius = glow.radius
    this.composer.render()
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio)
    this.composer.setSize(width, height)
  }

  dispose(): void {
    this.bloom.dispose()
    this.composer.dispose()
  }
}
