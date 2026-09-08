import * as THREE from 'three'

import type { FormedZone } from '../../domain/world/ZoneDetector'
import { MapGrid } from '../../domain/world/MapGrid'
import type { ZonePack } from '../../themes/types'

/**
 * groundPavingKey -> overlay tint. Unknown keys fall back to the original
 * beige (`DEFAULT_PAVING_COLOR`), which is also `light-gravel`'s color —
 * kept as a named entry so it isn't just an implicit fallback.
 */
const DEFAULT_PAVING_COLOR = 0xd8c9a9
const GROUND_PAVING_COLORS: Readonly<Record<string, number>> = {
  cobblestone: 0xaaa79e,
  'light-gravel': DEFAULT_PAVING_COLOR,
  'wood-boardwalk': 0xc9a876,
  'red-dirt': 0xa8613c,
  'grey-brick': 0x8d8880,
  'red-gold-tile': 0xb23a34,
  sand: 0xe0c17e,
  'woven-rug': 0xc26a3f,
  // 田园牧场区 `pasture-green`：草原花丛铺装，浅绿点缀野花.
  'wildflower-meadow': 0x8fbf5e,
  // 精灵森林区 `forest-glow`：苔藓石阶铺装，深绿带荧光青紫暗调.
  'moss-steps': 0x3f6b4a,
  // 珊瑚探秘区 `coral-reef`：浅沙掺珊瑚碎石，比主岛沙滩(0xe8d5a8)更粉一档.
  'coral-shingle': 0xe8c3ae,
  // 海湾度假区 `bay-resort`：暖白沙滩 + 木板步道，比珊瑚碎石更黄更亮.
  'boardwalk-sand': 0xdfc188,
  // 冰川极光：压雪营地与露出的蓝冰碎屑，避免把木板或沙漠色铺到冰面上。
  'packed-snow': 0xd7eaf0,
  'blue-ice-chips': 0x92c7d6,
}

export class ZoneGroundOverlayRenderer {
  private readonly root = new THREE.Group()
  private readonly meshes: THREE.Mesh[] = []
  constructor(
    scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundY: number,
  ) {
    this.root.name = 'Derived Theme Zone Paving'
    scene.add(this.root)
  }
  sync(zones: readonly FormedZone[], definitions: readonly ZonePack[]): void {
    this.clear()
    const zoneById = new Map(definitions.map((zone) => [zone.id, zone]))
    for (const formed of zones) {
      const zone = zoneById.get(formed.zonePackId)
      if (!zone) continue
      const material = new THREE.MeshStandardMaterial({
        color: GROUND_PAVING_COLORS[zone.groundPavingKey] ?? DEFAULT_PAVING_COLOR,
        roughness: 0.95,
        transparent: true,
        opacity: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
      for (const cell of formed.cells) {
        const world = this.grid.gridToWorld(cell)
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(this.grid.cellSize * 0.94, this.grid.cellSize * 0.94),
          material,
        )
        mesh.rotation.x = -Math.PI / 2
        mesh.position.set(world.x, this.groundY + 0.045, world.z)
        mesh.receiveShadow = true
        this.root.add(mesh)
        this.meshes.push(mesh)
      }
    }
  }
  dispose(): void {
    this.clear()
    this.root.removeFromParent()
  }
  private clear(): void {
    const materials = new Set<THREE.Material>()
    for (const mesh of this.meshes) {
      mesh.geometry.dispose()
      ;(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) =>
        materials.add(material),
      )
      mesh.removeFromParent()
    }
    materials.forEach((material) => material.dispose())
    this.meshes.length = 0
  }
}
