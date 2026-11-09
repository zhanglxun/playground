import type * as THREE from 'three'

/**
 * 经济单位的取用口：几何一律来自 Codex 的注册表（`UNIT_MODELS` / `BOAT_MODELS.patrolboat`，C-c 交付），
 * 渲染层只认这几个函数；几何归调用方（用完 dispose）。
 *
 * 约定同敌船：局部 +x 朝前、y 向上、原点在地面或水线，非索引，仅 position / normal / color。
 * 打捞浮标顶灯的连续顶点范围在 `geometry.userData.light`（目前整只浮标一起按实例颜色闪烁）。
 */
import { BOAT_MODELS, UNIT_MODELS } from './models'

/** 补给包：地面上的黄色绑带木箱（约 1.2 见方）。 */
export const packGeometry = (): THREE.BufferGeometry => UNIT_MODELS.pack().geometry

/** 巡逻车：长 ≈ 3 的敞篷小车，青色小旗，无武器。 */
export const carGeometry = (): THREE.BufferGeometry => UNIT_MODELS.patrolcar().geometry

/** 巡逻艇：长 6、宽 2 的尖头小艇，尾部打捞吊杆，青色小旗（区别于海盗骷髅旗）。 */
export const patrolBoatGeometry = (): THREE.BufferGeometry => BOAT_MODELS.patrolboat!().geometry

/** 战利品箱：带两个浮筒的漂浮木箱（艇上货物复用，缩小后码在前甲板）。 */
export const crateGeometry = (): THREE.BufferGeometry => UNIT_MODELS.lootcrate().geometry

/** 沉船打捞点：红白浮标、顶灯、旁边一段斜沉的断桅。 */
export const wreckMarkerGeometry = (): THREE.BufferGeometry => UNIT_MODELS.buoy().geometry
