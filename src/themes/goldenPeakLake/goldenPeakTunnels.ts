import { RAIL_Y, TUNNELS } from '../../data/alpineTransit'

/**
 * 两个隧道口的开孔：地形、巨墙、尖峰三张网格在洞口处各自 `discard`，露出后面的深色衬砌。
 * 一份尺寸三处共用，洞口才对得齐。拱形：两侧直墙高 2.75，上面半圆。
 */
export const TUNNEL_HALF_WIDTH = 1.65
export const TUNNEL_BOTTOM = RAIL_Y - 0.25
export const TUNNEL_WALL_HEIGHT = 2.75

export type TunnelId = (typeof TUNNELS)[number]['id']

export function tunnelById(id: TunnelId) {
  return TUNNELS.find((t) => t.id === id)!
}

/**
 * 片元着色器片段：`p` 是世界坐标表达式，落在所列隧道的洞腔里就丢弃。`reach` 是洞腔从
 * 洞口往外延伸多少——站在山面外面的网格（岩块带）要往外多切一点，才露得出洞口。
 */
export function tunnelCutGlsl(p: string, ids: readonly TunnelId[], reach = 0.6): string {
  const f = (n: number) => n.toFixed(4)
  return ids
    .map((id) => {
      const t = tunnelById(id)
      const [ix, iz] = t.inward
      return /* glsl */ `{
        vec2 rel = ${p}.xz - vec2(${f(t.portal[0])}, ${f(t.portal[1])});
        float along = dot(rel, vec2(${f(ix)}, ${f(iz)}));
        float across = dot(rel, vec2(${f(-iz)}, ${f(ix)}));
        float roof = ${f(TUNNEL_BOTTOM + TUNNEL_WALL_HEIGHT)} + sqrt(max(0.0, ${f(TUNNEL_HALF_WIDTH ** 2)} - across * across));
        if (along > ${f(-reach)} && along < ${f(t.depth)} && abs(across) < ${f(TUNNEL_HALF_WIDTH)} && ${p}.y > ${f(TUNNEL_BOTTOM)} && ${p}.y < roof) discard;
      }`
    })
    .join('\n')
}
