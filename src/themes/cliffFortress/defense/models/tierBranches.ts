import { box } from './legacy'
import { merge } from './towers'
import { beam, drum, gunTube } from './tiersCbGeometry'
import { createTierModel } from './tiers'
import type { TierModel, Point } from './contract'
const iron=0x384641, steel=0x6e8174, olive=0x697963
function foundation(id:'machinegun'|'cannon'|'coastal') {
  const m=createTierModel(id)
  m.head?.dispose()
  return m
}
export function autocannon():TierModel {
  const m=foundation('machinegun'),parts=[drum(.75,.2,.1,iron),box(1.2,.5,1,0,.45,0,olive)]
  let muzzle:Point=[0,0,0]
  for(const z of [-.33,.33]){const tube=gunTube(1.8,.13,.17,[.55,.85,z],Math.PI/4,iron);parts.push(tube.geometry);muzzle=tube.muzzle}
  const head=merge(parts);head.userData.barrelAxis=[Math.SQRT1_2,Math.SQRT1_2,0]
  return {...m,head,muzzle}
}
export function howitzer():TierModel {
  const m=foundation('cannon'),tube=gunTube(1.7,.34,.44,[.45,.8,0],.35,iron)
  const head=merge([drum(.8,.2,.1,iron),box(1.35,.45,.9,-.2,.45,0,olive),tube.geometry,beam([-.7,.45,-.6],[-1.4,.12,-.75],.12,steel),beam([-.7,.45,.6],[-1.4,.12,.75],.12,steel)])
  head.userData.barrelAxis=tube.axis
  return {...m,head,muzzle:tube.muzzle}
}
export function torpedo():TierModel {
  const m=foundation('coastal'),angle=-.3,tube=gunTube(2.4,.24,.28,[.25,1.2,0],angle,steel)
  const head=merge([drum(.85,.2,.1,iron),box(1.4,.4,1.3,-.2,.4,0,olive),tube.geometry,beam([-.7,.4,-.55],[.7,.95,-.55],.09,iron),beam([-.7,.4,.55],[.7,.95,.55],.09,iron),beam([-.9,1.55,-.32],[1.4,.84,-.32],.07,iron),beam([-.9,1.55,.32],[1.4,.84,.32],.07,iron)])
  head.userData.barrelAxis=tube.axis
  return {...m,head,muzzle:tube.muzzle}
}
