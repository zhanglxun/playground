import * as THREE from 'three'
import type { VisitorMoodIcon } from '../../domain/visitors/VisitorMood'

/**
 * 心情气泡的贴图/材质是模块级单例，四种图标各画一次、终身复用，被场上所有游客
 * 的气泡精灵共享——和 `facilityModelCtx.ts` 的 `getFacilityGlowTexture()` 是
 * 同一个惯例：**故意永不 dispose**，`VisitorRenderer.dispose()` 不需要、也不应该
 * 释放它们。node 环境（Vitest，没有 `document`）下返回 null，`SpriteMaterial`
 * 的 `map: null` 是合法配置。
 */
const MOOD_GLYPHS: Record<VisitorMoodIcon, string> = {
  lost: '😵',
  hungry: '🍔',
  tired: '😴',
  delighted: '😊',
}

/**
 * 每种心情一个饱和底色，而不是四种图标共用一个白底圆。
 *
 * 默认镜头缩放下，游客本人只有几个像素高——2026-09-15 实测确认气泡在这个尺度下
 * 连轮廓都分不清，emoji 细节更是不可能看清。真正传递信息的不是画面细节，是**颜色
 * 能不能在这个尺寸下先被认出来**：饿了用暖橙、累了用冷蓝、迷路用警示红、开心用
 * 明黄，玩家离得远时先认色块，凑近了再看清具体表情。
 */
const MOOD_COLORS: Record<VisitorMoodIcon, string> = {
  lost: '#e6584d',
  hungry: '#f0a23c',
  tired: '#4a90c4',
  delighted: '#f2cf4a',
}

const materialCache = new Map<VisitorMoodIcon, THREE.SpriteMaterial>()

function buildMoodTexture(icon: VisitorMoodIcon): THREE.Texture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const center = size / 2
  const radius = size * 0.42
  ctx.fillStyle = MOOD_COLORS[icon]
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.lineWidth = size * 0.07
  ctx.beginPath()
  ctx.arc(center, center, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.font = `${Math.round(size * 0.5)}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(MOOD_GLYPHS[icon], center, center + size * 0.02)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** 拿到某个心情图标共享的 `SpriteMaterial`；每种图标全场只建一份。 */
export function getMoodIconMaterial(icon: VisitorMoodIcon): THREE.SpriteMaterial {
  const cached = materialCache.get(icon)
  if (cached) return cached
  const material = new THREE.SpriteMaterial({
    map: buildMoodTexture(icon),
    transparent: true,
    depthWrite: false,
  })
  materialCache.set(icon, material)
  return material
}
