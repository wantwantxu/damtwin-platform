/**
 * 坝体与溢洪道统一剖面参数（场景坐标：x 沿坝轴，y 向上，z 向下游）
 * 所有模块（Dam / Spillway / WaterFlow）共享同一套几何定义，保证水舌、闸门与坝面严格贴合。
 */
export const DAM = {
  /** 建基面 y */
  baseY: -25,
  /** 非溢流坝段坝顶 y（高程 210m） */
  crestY: 110,
  /** 溢流堰顶 y（高程 178m） */
  overflowY: 78,
  /** 上游坝踵 / 上游坝顶 z */
  upstreamBaseZ: -35,
  upstreamTopZ: -25,
  /** 非溢流段下游坝顶 z */
  crestBackZ: -13,
  /** 下游坝趾 z */
  toeZ: 55,
  /** 坝体半长（x ∈ [-180, 180]） */
  halfLength: 180,
  /** 溢流段半长（x ∈ [-52, 52]） */
  overflowHalf: 52,
  /** 闸门门叶下游面 z */
  gateFaceZ: -20.4,
  /** 闸门中心线 z */
  gateZ: -21,
  /** 闸孔净宽 / 闸墩中心间距 */
  bayWidth: 16,
  bayPitch: 20,
  /** 消力池底板顶面 y */
  basinFloorY: 2,
  /** 消力池底板范围 z */
  basinStartZ: 24,
  basinEndZ: 198,
  /** 下游导墙内侧 x */
  basinHalfWidth: 64,
} as const

/** 溢洪道 WES 型堰面：上游平段 → 抛物线堰顶 → 1:0.66 泄槽直线段 */
export const OGEE = {
  startZ: -17,
  k: 0.101,
  endZ: -9.5,
  endY: 72.3,
  /** 泄槽直线段坡度 dy/dz（负值） */
  slope: -1.508,
} as const

/** 泄槽末端 z（泄槽与消力池底板相交处） */
export const CHUTE_END_Z = OGEE.endZ + (OGEE.endY - DAM.basinFloorY) / -OGEE.slope

/** 溢洪道过流面高程：堰顶平段 / 抛物线堰面 / 泄槽直线段 */
export function chuteY(z: number): number {
  if (z <= OGEE.startZ) return DAM.overflowY
  if (z <= OGEE.endZ) {
    const d = z - OGEE.startZ
    return DAM.overflowY - OGEE.k * d * d
  }
  return OGEE.endY + OGEE.slope * (z - OGEE.endZ)
}

/** 过流面外法线（y, z 分量，指向水体一侧） */
export function chuteNormal(z: number): [number, number] {
  let dy = 0
  if (z > OGEE.startZ && z <= OGEE.endZ) dy = -2 * OGEE.k * (z - OGEE.startZ)
  else if (z > OGEE.endZ) dy = OGEE.slope
  const len = Math.hypot(1, dy)
  return [1 / len, -dy / len]
}

/** 下游河道水位 y 对应的水舌入池点 z（泄槽与水面的交点） */
export function plungeZ(waterY: number): number {
  const z = OGEE.endZ + (OGEE.endY - waterY) / -OGEE.slope
  return Math.max(OGEE.endZ + 1, Math.min(CHUTE_END_Z, z))
}

/** 非溢流坝段横剖面（z, y） */
export const NON_OVERFLOW_PROFILE: [number, number][] = [
  [DAM.upstreamBaseZ, DAM.baseY],
  [DAM.upstreamTopZ, DAM.crestY],
  [DAM.crestBackZ, DAM.crestY],
  [DAM.toeZ, DAM.baseY],
]

/** 溢流坝段横剖面（z, y）：含 WES 堰面与泄槽 */
export function buildOverflowProfile(): [number, number][] {
  const pts: [number, number][] = [
    [DAM.upstreamBaseZ, DAM.baseY],
    [DAM.upstreamTopZ, DAM.overflowY],
  ]
  const seg = 10
  for (let i = 0; i <= seg; i++) {
    const z = OGEE.startZ + ((OGEE.endZ - OGEE.startZ) * i) / seg
    pts.push([z, chuteY(z)])
  }
  pts.push([DAM.toeZ, DAM.baseY])
  return pts
}
