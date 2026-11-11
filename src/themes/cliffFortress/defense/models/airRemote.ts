import * as THREE from 'three'
import airship from './polyfork/optimized/lighter-than-air-tender-0c7361.json'
import { bakedGeometry } from './polyfork/geometry'
import { buildBalloonEnvelopeProfile } from '../../../../rendering/facilities/facilityModels/hotAirBalloonModel'
import { box, paint } from './legacy'
import { merge } from './towers'
import { beam, drum, emplacement, gunTube } from './tiersCbGeometry'
import type { AirUnitModel, BoatModel, TierModel } from './contract'

function air(parts: THREE.BufferGeometry[], hardpoint: readonly [number, number, number]): AirUnitModel {
  const body = merge(parts)
  body.computeBoundingBox()
  const size = body.boundingBox!.getSize(new THREE.Vector3())
  return { body, rotor: null, rotorPivot: null, rotorAxis: 'y', hardpoint, length: size.x, width: size.z, height: size.y }
}
/** The existing low-altitude attacker now uses the Polyfork airship silhouette. */
export function kite(): AirUnitModel {
  const parts = Object.values(airship.meshes).map(mesh => bakedGeometry(mesh, airship).rotateY(Math.PI / 2).scale(.75, .75, .75))
  const body = merge(parts)
  body.computeBoundingBox()
  const center = body.boundingBox!.getCenter(new THREE.Vector3())
  body.translate(-center.x, -body.boundingBox!.min.y, -center.z)
  body.userData.asset = {credit: airship.credit, license: airship.license, sourceUrl: airship.sourceUrl, sha256: airship.sha256}
  body.computeBoundingBox()
  const size = body.boundingBox!.getSize(new THREE.Vector3())
  return {body, rotor: null, rotorPivot: null, rotorAxis:'y', hardpoint:[0,0,0], length:size.x, width:size.z, height:size.y}
}
export function bomballoon(): AirUnitModel {
  // The original facility's envelope profile is retained, sampled for the defense budget.
  const profile = buildBalloonEnvelopeProfile(2,3.6).filter((_,i,a)=>i%3===0 || i===a.length-1)
  const envelope = paint(new THREE.LatheGeometry(profile,12).translate(0,2.1,0),0x91463d)
  // Alternate canvas panels, coloring whole triangles to keep crisp seams at low polygon count.
  const palette = [0xb75a48, 0xe5b55f, 0x569b9a, 0xe3ce9d].map(c => new THREE.Color(c))
  const positions = envelope.getAttribute('position'), normals = envelope.getAttribute('normal'), colors = envelope.getAttribute('color')
  const color = new THREE.Color()
  for (let i = 0; i < positions.count; i += 3) {
    const x = positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)
    const z = positions.getZ(i) + positions.getZ(i + 1) + positions.getZ(i + 2)
    const panel = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 12) % 12
    for (let j = i; j < i + 3; j++) {
      const ny = normals.getY(j)
      color.copy(palette[panel % palette.length]!).multiplyScalar(ny > 0.6 ? 1.1 : ny < -0.6 ? 0.65 : 0.95)
      colors.setXYZ(j, color.r, color.g, color.b)
    }
  }
  const parts = [envelope,
    paint(new THREE.CylinderGeometry(0.46,0.38,0.6,8).translate(0,0.9,0),0x8b704b),
    paint(new THREE.SphereGeometry(0.24,6,4).translate(0,0.25,0),0xc28a43)]
  for(const x of [-0.32,0.32]) for(const z of [-0.32,0.32]) parts.push(beam([x,1.2,z],[x*1.4,2.25,z*1.4],0.035,0xb9a47c))
  parts.push(box(0.06,0.45,0.65,1.87,4.05,0,0xd9d0ad), box(0.06,0.1,0.4,1.91,3.75,0,0xd9d0ad), box(0.07,0.1,0.1,1.92,4.1,-0.16,0x242426), box(0.07,0.1,0.1,1.92,4.1,0.16,0x242426))
  return air(parts,[0,0.6,0])
}
export function bombketch(): BoatModel {
  const parts = [box(5.4,0.65,2.2,-0.2,0,0,0x453027),box(0.8,0.45,1.5,2.7,0.05,0,0x453027),box(4.8,0.12,1.9,-0.2,0.38,0,0x8b6a44)]
  for(const x of [-1.6,1.3]) {
    parts.push(box(0.12,3.3,0.12,x,2,0,0x4b3829),box(1.15,1.7,0.07,x-0.35,2.45,0,0xb4a277))
  }
  const tube = gunTube(1.3,0.35,0.42,[0,0.85,0],Math.PI/3,0x38383a)
  parts.push(tube.geometry,box(1,0.4,0.9,-0.2,0.56,0,0x59402d))
  const geometry=merge(parts)
  return {geometry,length:6.2,width:2.2,mast:[-1.6,3.7,0],wakeAnchor:[Math.fround(-2.9),0,0],guns:[tube.muzzle]}
}
export function volley(): TierModel {
  const {base,headY}=emplacement(1)
  const parts=[drum(0.7,0.2,0.1,0x51473d),box(1,0.5,1.3,0,0.4,0,0x6d5036)]
  let muzzle: readonly [number,number,number]=[0,0,0]
  for(const z of [-0.45,-0.15,0.15,0.45]) {const tube=gunTube(1.7,0.11,0.13,[0.2,0.8,z],Math.PI/4,0x393a3b); parts.push(tube.geometry); muzzle=tube.muzzle}
  return {base,head:merge(parts),headY,muzzle,footprint:2}
}
export function barrage(): TierModel {
  const base=merge([box(1.8,0.25,1.5,0,0.125,0,0x777064),box(0.9,0.6,0.7,0,0.55,0,0x755438),beam([0,0.7,0],[0,7,0],0.035,0xbba981)])
  const head=merge([paint(new THREE.SphereGeometry(0.9,10,6).scale(1,1.35,1),0xe2d6ae),box(0.06,0.1,0.9,0.88,0,0,0x45aeb3)])
  return {base,head,headY:7,muzzle:null,footprint:1.2}
}
