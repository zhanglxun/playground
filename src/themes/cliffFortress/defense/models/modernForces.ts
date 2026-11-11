import * as THREE from 'three'
import { createHeliKits } from '../../../coralArchipelago/rigHeli/heliModel'
import { buildBalloonEnvelopeProfile } from '../../../../rendering/facilities/facilityModels/hotAirBalloonModel'
import { box, paint } from './legacy'
import { merge } from './towers'
import { beam, complete, drum } from './tiersCbGeometry'
import { cleanHull } from './shipGeometry'
import type { AirUnitModel, BoatModel, Point, TierModel } from './contract'
const cyan=0x36a9b2, white=0xe3e5d9, dark=0x303335, red=0x80342f, olive=0x617568, wood=0x7b5b39
function air(body:THREE.BufferGeometry,rotor:THREE.BufferGeometry,pivot:Point,axis:'x'|'y',hardpoint:Point):AirUnitModel {
  body.computeBoundingBox();rotor.computeBoundingBox();const bounds=body.boundingBox!.clone().union(rotor.boundingBox!.clone().translate(new THREE.Vector3(...pivot)))
  // Rotors rotate through a circle, so the declared envelope includes all angles.
  const r=rotor.getAttribute('position');let radius=0
  for(let i=0;i<r.count;i++) radius=Math.max(radius,axis==='y'?Math.hypot(r.getX(i),r.getZ(i)):Math.hypot(r.getY(i),r.getZ(i)))
  if(axis==='y'){bounds.min.x=Math.min(bounds.min.x,pivot[0]-radius);bounds.max.x=Math.max(bounds.max.x,pivot[0]+radius);bounds.min.z=Math.min(bounds.min.z,pivot[2]-radius);bounds.max.z=Math.max(bounds.max.z,pivot[2]+radius)}
  else {bounds.min.y=Math.min(bounds.min.y,pivot[1]-radius);bounds.max.y=Math.max(bounds.max.y,pivot[1]+radius);bounds.min.z=Math.min(bounds.min.z,pivot[2]-radius);bounds.max.z=Math.max(bounds.max.z,pivot[2]+radius)}
  const size=bounds.getSize(new THREE.Vector3());return {body,rotor,rotorPivot:pivot,rotorAxis:axis,hardpoint,length:size.x,width:size.z,height:size.y}
}
function kitGeometry(positions:number[],colour:number):THREE.BufferGeometry {const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.rotateY(Math.PI/2);return paint(g,colour)}
function helicopter(pirate:boolean):AirUnitModel {
  const kit=createHeliKits(), c=pirate?dark:white
  const frame=kitGeometry(kit.body.positions,c),tail=kitGeometry(kit.tail.kit.positions,pirate?red:cyan)
  const tp=new THREE.Vector3(...kit.tail.pivot).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2);tail.translate(tp.x,tp.y,tp.z)
  frame.computeBoundingBox();const lift=-frame.boundingBox!.min.y;frame.translate(0,lift,0);tail.translate(0,lift,0)
  const parts=[frame,tail]
  if(pirate){
    for(const z of [-0.8,0.8]) parts.push(box(0.9,0.25,0.3,0,0.8,z,red),box(0.08,0.18,0.19,0.5,0.8,z,0x1b1d1d))
    parts.push(box(.35,.3,.04,-.65,1.3,.57,white),box(.08,.08,.05,-.73,1.34,.6,dark),box(.08,.08,.05,-.57,1.34,.6,dark))
  } else parts.push(box(0.5,0.2,0.06,-0.65,1.1,0.52,cyan))
  const body=merge(parts);body.computeBoundingBox()
  const rotor=kitGeometry(kit.main.kit.positions,pirate?dark:cyan)
  const p=new THREE.Vector3(...kit.main.pivot).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2);p.y+=lift
  return air(body,rotor,[p.x,p.y,p.z],'y',[body.boundingBox!.max.x,0.9,0])
}
export const ourheli=()=>helicopter(false);export const gunheli=()=>helicopter(true)
function plane(sea:boolean):AirUnitModel {
  // Rebuild the source facility's tapered fuselage, wings and separate propeller at reduced detail.
  const c=sea?dark:white, accent=sea?red:cyan
  const p=[box(2.2,0.7,0.8,0,0.9,0,c),box(1.5,0.55,0.68,-1.6,0.95,0,c),box(0.8,0.55,0.65,1.45,0.9,0,c),box(0.65,0.35,0.5,0.15,1.4,0,0x719493),box(1,0.12,4.6,0,0.8,0,c),box(0.5,0.08,1.6,-2.05,1.1,0,accent),box(0.55,0.65,0.1,-2.1,1.35,0,accent)]
  if(sea){for(const z of [-0.8,0.8])p.push(box(2.4,0.3,0.4,0,0.15,z,c),beam([0,0.3,z],[0,0.75,z],0.05,accent));p.push(box(0.55,0.3,0.35,0.1,0.38,0,red))}
  else {p.push(box(1,0.12,4.6,0,1.75,0,c));for(const z of [-1.5,1.5])p.push(beam([0,0.85,z],[0,1.7,z],0.05,accent))}
  const rotor=merge([box(0.08,1.6,0.12,0,0,0,accent),box(0.08,0.12,1.6,0,0,0,accent)])
  return air(merge(p),rotor,[1.9,0.9,0],'x',sea?[0.1,0.2,0]:[1.85,0.9,0])
}
export const ourbiplane=()=>plane(false);export const seabomber=()=>plane(true)

type Station='horn'|'commandpost'|'opscenter'|'jammer'|'obsballoon'|'airstrip'|'helipad'
function station(id:Station):TierModel {
  if(id==='obsballoon'){
    const base=merge([box(1.8,0.25,1.5,0,0.125,0,0x8f8d7c),box(0.8,0.5,0.7,0,0.5,0,wood),beam([0,.75,0],[0,3.75,0],.035,0xc6b69b)])
    const profile=buildBalloonEnvelopeProfile(1,2).filter((_,i,a)=>i%3===0||i===a.length-1)
    const head=merge([paint(new THREE.LatheGeometry(profile,10).translate(0,-.8,0),white),box(.05,.2,.8,.9,.35,0,cyan),box(.5,.4,.5,0,-1.35,0,0x9a8057),...[-1,1].flatMap(x=>[-1,1].map(z=>beam([x*.18,-1.15,z*.18],[x*.3,-.75,z*.3],.025,0xc6b69b)))])
    return {base,head,headY:5.3,muzzle:null,footprint:1.2}
  }
  const p=[box(2.5,.2,2.3,0,.1,0,id==='airstrip'?0x82936c:0x8e9180)]
  if(id==='horn'){p.push(box(1.2,.6,1,0,.5,0,wood),paint(new THREE.ConeGeometry(.45,1.2,8).rotateZ(-Math.PI/2).translate(.6,1.2,0),0xb79856),drum(.3,.4,.4,red))}
  if(id==='commandpost'||id==='opscenter'){p.push(box(1.7,1.1,1.5,0,.75,0,id==='commandpost'?0x9e8b79:0x77867a),box(1.9,.15,1.7,0,1.35,0,olive));for(const z of [-.55,.55])p.push(beam([-.6,1.4,z],[-.6,2.2,z],.035,dark));p.push(box(.7,.35,.04,-.2,1.9,-.55,cyan));if(id==='opscenter')p.push(beam([.45,1.4,.25],[.45,1.9,.25],.06,dark),paint(new THREE.CylinderGeometry(.22,.22,.35,8).rotateZ(-Math.PI/2).translate(.6,1.95,.25),0xd1cd9c))}
  if(id==='jammer'){p.push(box(1.1,.6,1.1,0,.4,0,olive));const grid=[beam([0,0,0],[0,1.3,0],.08,dark)];for(const z of [-.7,-.35,0,.35,.7])grid.push(box(.06,.8,.04,0,1.35,z,0x90a096));for(const y of [.97,1.35,1.73])grid.push(box(.06,.04,1.45,0,y,0,0x90a096));const head=merge(grid);return {...complete(merge(p),head,.7),spin:{pivot:[0,0,0],axis:'y',speed:1}}}
  if(id==='airstrip'){p.push(box(2.2,.04,.7,0,.22,0,0xb4b69c),box(.9,.9,.7,-.65,.66,-.65,olive),beam([.9,.2,.7],[.9,1.6,.7],.035,dark),box(.55,.2,.2,.65,1.5,.7,red))}
  if(id==='helipad'){p.push(drum(1,.07,.235,0x596b61),box(.12,.03,1.1,-.38,.28,0,white),box(.12,.03,1.1,.38,.28,0,white),box(.8,.03,.12,0,.28,0,white),box(.5,.7,.5,-.9,.55,-.7,olive));for(const z of [-.7,.7])p.push(box(.12,.12,.12,.9,.3,z,0xe8c76e))}
  return complete(merge(p))
}
export const horn=()=>station('horn');export const commandpost=()=>station('commandpost');export const opscenter=()=>station('opscenter');export const jammer=()=>station('jammer');export const obsballoon=()=>station('obsballoon');export const airstrip=()=>station('airstrip');export const helipad=()=>station('helipad')

type Ship='lander'|'rocketboat'|'jamship'|'submarine'
function ship(id:Ship):BoatModel {
  const len=id==='submarine'?7:id==='rocketboat'?5:6,w=id==='submarine'?1.5:2
  const p=[cleanHull(len,w,id==='jamship'?'freighter':'galleon')];let guns:readonly Point[]|undefined,emitter:Point|undefined
  if(id==='lander'){p.push(box(.15,.6,1.7,2.85,.6,0,olive),box(2,.45,.12,.6,.55,-.95,olive),box(2,.45,.12,.6,.55,.95,olive),beam([-2,.8,0],[-1,1.05,0],.09,dark));guns=[[-1,1.05,0]]}
  if(id==='rocketboat'){p.push(box(1.3,.6,1.1,1,.65,0,olive));for(const z of [-.45,0,.45])p.push(beam([-1.7,.65,z],[-.2,1.3,z],.12,dark));guns=[[-.2,1.3,0]];emitter=[-1.7,.65,0]}
  if(id==='jamship'){p.push(box(1.4,.8,1.3,-1.3,.75,0,olive),beam([0,.5,0],[0,3,0],.08,dark),box(.1,1.1,1.6,0,2.7,0,0x869288))}
  if(id==='submarine'){p.push(box(5,.55,1.3,0,.1,0,0x42544e),box(1,.75,.8,-.35,.7,0,0x53645c),beam([-.35,1.05,0],[-.35,1.55,0],.05,dark))}
  const geometry=merge(p);geometry.computeBoundingBox();const b=geometry.boundingBox!
  return {geometry,length:2*Math.max(Math.abs(b.min.x),Math.abs(b.max.x)),width:2*Math.max(Math.abs(b.min.z),Math.abs(b.max.z)),mast:[0,b.max.y+.1,0],wakeAnchor:[b.min.x,0,0],guns,emitter}
}
export const lander=()=>ship('lander');export const rocketboat=()=>ship('rocketboat');export const jamship=()=>ship('jamship');export const submarine=()=>ship('submarine')
