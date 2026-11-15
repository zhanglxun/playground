import * as THREE from 'three'
import { box, paint } from './legacy'
import { merge } from './towers'
import { beam, complete, drum } from './tiersCbGeometry'
import { cleanHull } from './shipGeometry'
import type { BoatModel, CrewModel, Point, TierModel } from './contract'

const cyan=0x3aafb5, ivory=0xe1ddc8, wood=0x755139, iron=0x3d4944
function vessel(kind:'guardboat'|'gunsloop'|'torpedoboat'):BoatModel {
  const length=kind==='guardboat'?4:6, width=kind==='guardboat'?1.5:2
  const parts=[cleanHull(length,width,kind==='torpedoboat'?'freighter':kind==='gunsloop'?'galleon':'junk')]
  let guns:readonly Point[]|undefined
  if(kind==='guardboat') {
    parts.push(box(0.12,2.3,0.12,-0.5,1.4,0,wood),box(1,1.2,0.06,-0.9,1.6,0,ivory),box(0.08,0.65,1.15,1.4,0.7,0,wood))
    for(const z of [-1,1])parts.push(beam([-0.8,0.25,z*0.6],[-1.2,-0.15,z*1.05],0.045,wood))
  } else if(kind==='gunsloop') {
    parts.push(box(0.13,3,0.13,-0.9,1.8,0,wood),box(1.5,1.8,0.08,-1.2,2,0,ivory))
    const gun=beam([1,0.7,0],[2.1,0.7,0],0.12,iron);parts.push(gun);guns=[[2.1,0.7,0]]
  } else {
    parts.push(box(1.35,0.65,1.25,-0.65,0.68,0,0xb9c7bd),box(1.45,0.12,1.4,-0.65,1.07,0,0x6d837a))
    for(const z of [-0.72,0.72])parts.push(beam([-1.2,0.55,z],[1.3,0.55,z],0.15,iron))
    guns=[[1.3,0.55,-0.72],[1.3,0.55,0.72]]
  }
  parts.push(box(0.06,0.95,0.06,-1.6,1.05,0,wood),box(0.55,0.32,0.04,-1.32,1.42,0,cyan))
  const geometry=merge(parts);geometry.computeBoundingBox();const b=geometry.boundingBox!
  return {geometry,length:2*Math.max(Math.abs(b.min.x),Math.abs(b.max.x)),width:2*Math.max(Math.abs(b.min.z),Math.abs(b.max.z)),mast:[-1.6,b.max.y+0.1,0],wakeAnchor:[b.min.x,0,0],guns}
}
export const guardboat=()=>vessel('guardboat')
export const gunsloop=()=>vessel('gunsloop')
export const torpedoboat=()=>vessel('torpedoboat')

type CampKind='militia'|'musketeers'|'mgsquad'|'workshop'|'engineers'|'sappercamp'
function camp(id:CampKind):TierModel {
  const combat=['militia','musketeers','mgsquad'].includes(id), stage=['militia','workshop'].includes(id)?0:['musketeers','engineers'].includes(id)?1:2
  const mat=stage===0?wood:stage===1?0x9b8673:0x687a70
  const parts=[box(2.5,0.2,2.3,0,0.1,0,0x8d8978),box(1.35,1.05,1.2,-0.35,0.72,0,mat),box(1.55,0.15,1.4,-0.35,1.3,0,stage===0?0xb6a077:stage===1?0x775c4b:iron)]
  if(combat){
    parts.push(beam([0.9,0.15,-0.9],[0.9,2.2,-0.9],0.045,wood),box(0.65,0.35,0.04,1.2,1.95,-0.9,cyan))
    if(stage===0){
      for(const z of [-0.8,0.8]) parts.push(box(2.3,0.35,0.1,0,0.4,z,wood))
      parts.push(paint(new THREE.ConeGeometry(.85,.65,4).rotateY(Math.PI/4).translate(-.35,1.65,0),0xc4ae80))
      for(const z of [-.5,-.2,.1])parts.push(beam([.75,.25,z],[.95,1.1,z],.035,0xc4b28b))
    }
    else if(stage===1)for(const z of [-0.6,-0.3,0])parts.push(beam([0.8,0.2,z],[1.0,1.15,z],0.04,iron))
    else {for(const z of [-0.55,0,0.55])parts.push(box(0.55,0.34,0.45,0.85,0.37,z,0xb1a17c));parts.push(beam([-0.8,1.3,0],[-0.8,2.2,0],0.035,iron))}
  }else {
    parts.push(box(0.65,0.48,0.55,0.75,0.4,0.55,stage===0?iron:wood))
    if(stage>0)parts.push(beam([0.8,0.25,-0.65],[0.8,1.9,-0.65],0.09,mat),beam([0.8,1.9,-0.65],[0.0,2.05,-0.65],0.07,mat),beam([0,2.05,-0.65],[0,1.1,-0.65],0.025,iron))
    else {
      parts.push(drum(0.22,0.45,0.425,0x8d7556), box(.5,.16,.36,.75,.72,.55,0x4c5350), box(.2,.18,.25,.75,.55,.55,0x4c5350))
    }
    if(id==='sappercamp'){
      parts.push(box(.48,.36,.42,.75,.38,-.1,0x927b59),box(.42,.32,.4,.8,.36,.65,0x57685b))
    }
    if(id==='engineers'){
      parts.push(box(.75,.18,.5,.65,.36,0,wood))
      for(const z of [-.28,.28])parts.push(paint(new THREE.CylinderGeometry(.18,.18,.08,6).rotateX(Math.PI/2).translate(.6,.22,z),iron))
    }
  }
  return complete(merge(parts))
}
export const militia=()=>camp('militia');export const musketeers=()=>camp('musketeers');export const mgsquad=()=>camp('mgsquad')
export const workshop=()=>camp('workshop');export const engineers=()=>camp('engineers');export const sappercamp=()=>camp('sappercamp')

type Soldier='guard1'|'guard2'|'guard3'|'shieldman'|'engineer'|'heavy'
function soldierFigure(id:Soldier,pose:0|1|2):THREE.BufferGeometry {
  const friendly=id.startsWith('guard'), uniform=friendly?cyan:id==='heavy'?0x4b5150:0x7e3b30, skin=0xc89170
  const parts=[box(0.3,0.34,0.2,pose===1?0.09:0,0.17,-0.15,iron),box(0.3,0.34,0.2,pose===1?-0.09:0,0.17,0.15,iron),box(0.4,0.55,0.52,0,0.73,0,uniform),box(0.34,0.4,0.36,0,1.22,0,skin),box(0.42,0.13,0.46,0,1.555,0,friendly?ivory:iron)]
  for(const z of [-0.34,0.34])parts.push(box(0.16,0.45,0.16,0,0,0,uniform).rotateZ(pose===2?-0.4:0).translate(pose===2?0.2:0,0.93,z))
  if(id==='shieldman')parts.push(box(0.12,0.8,0.65,0.35,0.75,-0.35,0x8e7952))
  else if(id==='engineer')parts.push(paint(new THREE.CylinderGeometry(0.24,0.24,0.7,6).translate(-0.35,0.85,0),0x845d3c))
  else if(id==='heavy')parts.push(box(0.54,0.58,0.66,0,0.79,0,0x68716d))
  else if(id==='guard1') {
    const tip:Point=pose===2?[1.35,0.98,0.35]:[1.15,1.43,0.35]
    parts.push(beam([0.25,0.55,0.35],tip,0.04,ivory))
  }
  else parts.push(box(id==='guard3'?0.95:0.8,0.1,0.12,0.55,pose===2?0.95:0.7,0.35,iron))
  return merge(parts)
}
export function soldier(id:Soldier):CrewModel {return {figures:[soldierFigure(id,0),soldierFigure(id,1),soldierFigure(id,2)],height:1.62}}
export const SOLDIERS = Object.fromEntries((['guard1','guard2','guard3','shieldman','engineer','heavy'] as const).map(id=>[id,()=>soldier(id)]))
