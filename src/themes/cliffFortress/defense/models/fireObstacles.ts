import * as THREE from 'three'
import { box, paint } from './legacy'
import { merge } from './towers'
import { beam, complete, drum, emplacement, gunTube } from './tiersCbGeometry'
import type { BoatModel, Point, SeaObstacleModel, TierModel } from './contract'

const WOOD=0x735034, IRON=0x363d39, BRASS=0xa98a4b
const cyl=(r:number,h:number,x:number,y:number,z:number,c:number)=>paint(new THREE.CylinderGeometry(r,r,h,6).translate(x,y,z),c)
function tier(stage:number, parts:THREE.BufferGeometry[], muzzle:Point):TierModel {
  const {base,headY}=emplacement(stage)
  return complete(base,merge([drum(0.7,0.2,0.1,IRON),...parts]),headY,muzzle)
}
export function firearrow():TierModel {
  const p=[box(1.4,0.4,1.3,0,0.48,0,WOOD),box(0.6,0.4,0.6,-0.7,0.45,0.8,0x482c22),box(0.4,0.2,0.4,-0.7,0.75,0.8,0xe95b1a)]
  for(const z of [-0.45,-0.15,0.15,0.45]) p.push(beam([-0.55,0.8,z],[1.1,1.35,z],0.08,BRASS))
  return tier(0,p,[1.1,1.35,0.45])
}
export function naphtha():TierModel {
  const tube=gunTube(1.8,0.13,0.18,[0.55,0.85,0],0.12,BRASS)
  return tier(1,[box(1.15,0.8,1,0,0.62,0,0x8d713d),tube.geometry,beam([-0.55,0.75,0.6],[-0.9,1.5,0.6],0.07,IRON)],tube.muzzle)
}
export function hotshot():TierModel {
  const {base:foundation,headY}=emplacement(1)
  const base=merge([foundation,box(0.8,0.8,0.8,-0.65,headY+0.15,0.65,0x825047),box(0.03,0.42,0.42,-0.23,headY+0.2,0.65,0xec4f17)])
  const tube=gunTube(1.6,0.26,0.36,[0.3,0.65,0],0.1,IRON)
  return complete(base,merge([drum(0.65,0.2,0.1,IRON),tube.geometry,box(1,0.3,0.65,-0.3,0.36,0,WOOD)]),headY,tube.muzzle)
}
export function incendiary():TierModel {
  const p=[box(1.2,0.45,1.4,0,0.45,0,0x566555)]
  for(const z of [-0.45,-0.15,0.15,0.45]) { p.push(beam([-0.65,0.65,z],[1.1,1.2,z],0.12,0x617160)); p.push(paint(new THREE.ConeGeometry(0.12,0.25,5).rotateZ(-Math.PI/2+0.3).translate(1.2,1.23,z),0xd55c2e)) }
  return tier(2,p,[1.3,1.26,0.45])
}
function obstacle(parts:THREE.BufferGeometry[], brokenParts:THREE.BufferGeometry[]|null):SeaObstacleModel {
  const geometry=merge(parts), broken=brokenParts?merge(brokenParts):null
  geometry.computeBoundingBox(); if(broken) broken.computeBoundingBox()
  const bounds=geometry.boundingBox!.clone(); if(broken) bounds.union(broken.boundingBox!)
  return {geometry,broken,length:6,width:bounds.max.z-bounds.min.z,height:Math.max(0,bounds.max.y)}
}
export function stakes():SeaObstacleModel {
  const p:THREE.BufferGeometry[]=[], b:THREE.BufferGeometry[]=[]
  for(let i=0;i<7;i++){const x=-2.65+i*0.88;p.push(beam([x,-1,0],[x+0.25,0.8,0.1],0.11,WOOD));b.push(beam([x,-0.7,0],[x+0.1,0.15,0.1],0.11,WOOD))}
  return obstacle(p,b)
}
export function chain():SeaObstacleModel {
  const p:THREE.BufferGeometry[]=[],b:THREE.BufferGeometry[]=[]
  for(const x of [-2.7,2.7]) for(const a of [p,b]) a.push(box(0.5,0.7,0.6,x,0.1,0,0x8c8678))
  for(let i=0;i<8;i++){const x=-2.4+i*0.6;const y=-0.25-0.22*(1-(x/2.4)**2);p.push(beam([x,y,0],[x+0.6,y+0.02,0],0.1,IRON));if(i<2||i>5)b.push(beam([x,y-0.4,0],[x+0.6,y-0.4,0],0.1,IRON))}
  return obstacle(p,b)
}
export function mine():SeaObstacleModel {
  const p:THREE.BufferGeometry[]=[]
  for(const x of [-2,0,2]) {p.push(paint(new THREE.IcosahedronGeometry(0.45,0).translate(x,-0.16,0),IRON));for(const z of [-1,1])p.push(beam([x,-0.1,0],[x,0.35,z*0.35],0.05,0x857c5c))}
  return obstacle(p,null)
}
export function smartmine():SeaObstacleModel {
  const p:THREE.BufferGeometry[]=[]
  for(const x of [-2,0,2]) {p.push(cyl(0.36,0.8,x,-0.35,0,0x495c55),beam([x,0,0],[x,0.7,0],0.035,IRON),cyl(0.12,0.15,x,0.65,0,0xe49c46))}
  p.push(beam([-2.9,0,0],[2.9,0,0],0.04,0x9a9e85));return obstacle(p,null)
}
function boat(parts:THREE.BufferGeometry[],length:number,width:number,mast:Point,extra:Partial<BoatModel>={}):BoatModel {
  const geometry=merge(parts);geometry.computeBoundingBox()
  return {geometry,length,width,mast,wakeAnchor:[geometry.boundingBox!.min.x,0,0],...extra}
}
export function ram():BoatModel {
  const p=[box(4.4,0.6,1.5,0,0,0,WOOD),box(0.6,0.25,0.45,2.5,0,0,BRASS)]
  for(const x of [-1.5,-0.75,0,0.75,1.5])for(const z of [-1,1])p.push(beam([x,0.2,z*0.6],[x-0.35,-0.15,z*1.15],0.06,WOOD))
  return boat(p,5.6,2.4,[0,0.6,0])
}
export function sapper():BoatModel {
  const p=[box(3,0.55,1.2,0,0,0,WOOD),box(0.6,0.5,0.6,-0.6,0.5,0,0x937044)]
  for(const s of [-1,1])p.push(beam([1,0.25,s*0.3],[1.7,0.65,s*0.65],0.1,IRON))
  return boat(p,3.6,1.5,[0,0.9,0])
}
export function smokeboat():BoatModel {
  const p=[box(3.8,0.55,1.3,0,0,0,WOOD),box(0.1,2.1,0.1,-0.6,1.3,0,WOOD),box(1,1.1,0.07,-0.95,1.65,0,0xa8956d)]
  for(const z of [-0.35,0.35])p.push(cyl(0.23,0.6,0.65,0.55,z,0x7d5140),cyl(0.1,0.3,0.65,1,z,IRON))
  return boat(p,4,1.3,[-0.6,2.5,0],{emitter:[0.65,1.15,0]})
}
