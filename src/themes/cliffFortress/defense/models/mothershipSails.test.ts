import {describe,expect,it} from 'vitest'
import type { BufferGeometry } from 'three'
import { createPolyforkMothership } from './polyforkMothership'
import { bakedGeometry } from './polyfork/geometry'
import source from './polyfork/galleon.json'

function triangles(g:BufferGeometry):string[] {
  const attrs=['position','normal','color'].map(k=>g.getAttribute(k));const result:string[]=[]
  for(let i=0;i<attrs[0]!.count;i+=3){const values:number[]=[];for(const a of attrs)for(let j=i;j<i+3;j++)values.push(a.getX(j),a.getY(j),a.getZ(j));result.push(JSON.stringify(values))}return result
}
describe('第二幕母船帆桅拆分',()=>{
 it('分离全部帆布，原始全部三角形、法线与顶点色无损保留',()=>{
  const m=createPolyforkMothership(), originals=[source.meshes['mast-fore-mesh'],source.meshes['mast-main-mesh'],source.meshes['mast-mizzen-mesh']].map(mesh=>bakedGeometry(mesh,source))
  expect(m.sails).toBeDefined();expect(m.sails!.index).toBeNull()
  expect(triangles(m.sails!).length).toBe(372)
  expect([...triangles(m.rig),...triangles(m.sails!)].sort()).toEqual(originals.flatMap(triangles).sort())
  console.info('DEFENSE_SAIL_SPLIT',m.rig.getAttribute('position').count/3,m.sails!.getAttribute('position').count/3)
  originals.forEach(g=>g.dispose());m.hull.dispose();m.rig.dispose();m.sails!.dispose();m.flag.dispose()
 })
})
