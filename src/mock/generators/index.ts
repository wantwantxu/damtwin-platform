/**
 * 演示数据生成器
 * 所有数据均由本地算法生成，不访问任何后端或在线服务
 */
import type {
  AlertInfo,
  HistoryPoint,
  HydrologyState,
  MonitorPoint,
  ReservoirInfo,
} from '@/types'

export const SPILLWAY_CREST_ELEV = 178 // 溢流堰顶高程（演示参数）

/** 确定性伪随机（保证每次刷新历史曲线形态一致） */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** 库容曲线：由水位高程推算库容（万 m³） */
export function levelToStorage(level: number, info: ReservoirInfo): number {
  const usable = Math.max(0, level - info.deadLevel)
  const span = info.normalLevel - info.deadLevel
  const ratio = usable / span
  const storage = info.totalCapacity * Math.pow(ratio, 1.55)
  return Math.max(0, Math.min(info.totalCapacity * 1.15, storage))
}

/** 库容反算水位 */
export function storageToLevel(storage: number, info: ReservoirInfo): number {
  const ratio = Math.pow(Math.max(0, storage) / info.totalCapacity, 1 / 1.55)
  return info.deadLevel + ratio * (info.normalLevel - info.deadLevel)
}

/** 单孔闸门泄流量（简化堰流公式，m³/s） */
export function gateDischarge(opening: number, level: number, width: number): number {
  const head = Math.max(0, level - SPILLWAY_CREST_ELEV)
  if (head <= 0 || opening <= 0) return 0
  return 1.7 * width * Math.pow(head, 1.5) * Math.pow(opening / 100, 1.15)
}

/** 生成近 24 小时历史数据（10 分钟间隔，144 点） */
export function generateHistory(info: ReservoirInfo, now = Date.now()) {
  const rnd = seededRandom(20260815)
  const level: HistoryPoint[] = []
  const inflow: HistoryPoint[] = []
  const outflow: HistoryPoint[] = []
  const storage: HistoryPoint[] = []
  const rainfall: HistoryPoint[] = []
  const deformation: HistoryPoint[] = []
  const seepage: HistoryPoint[] = []

  const step = 10 * 60 * 1000
  const count = 144
  let baseLevel = info.normalLevel - 2.4
  let baseInflow = 780

  for (let i = 0; i < count; i++) {
    const t = now - (count - 1 - i) * step
    // 入库流量：缓慢变化 + 一次洪峰过程
    const floodPulse = 1450 * Math.exp(-Math.pow((i - 104) / 13, 2))
    baseInflow = 760 + 220 * Math.sin(i / 17) + 90 * Math.sin(i / 5.3) + floodPulse + (rnd() - 0.5) * 60
    baseInflow = Math.max(120, baseInflow)

    // 水位：入库减出库的累积效应（简化积分）
    const release = 240 + 130 * Math.sin(i / 20 + 0.8)
    baseLevel += (baseInflow - release) / 19000
    baseLevel = Math.max(info.floodLimitLevel - 4, Math.min(info.designFloodLevel - 2, baseLevel))

    const rain = i > 96 && i < 118 ? Math.max(0, 22 * Math.sin((i - 96) / 22 * Math.PI) + (rnd() - 0.5) * 4) : rnd() * 1.2

    level.push({ time: t, value: baseLevel })
    inflow.push({ time: t, value: baseInflow })
    outflow.push({ time: t, value: release })
    storage.push({ time: t, value: levelToStorage(baseLevel, info) })
    rainfall.push({ time: t, value: rain })
    deformation.push({ time: t, value: 2.1 + 3.2 * Math.sin(i / 26) + baseLevel * 0.012 })
    seepage.push({ time: t, value: 62 + 28 * Math.sin(i / 21 + 0.5) + (baseLevel - info.normalLevel) * 3.6 })
  }

  // 将最后一个点校准到正常蓄水位附近，保证历史与实时衔接
  const offset = info.normalLevel - 0.6 - level[level.length - 1].value
  level.forEach((p, i) => (p.value += offset * Math.pow(i / (count - 1), 6)))
  storage.forEach((p, i) => (p.value = levelToStorage(level[i].value, info)))

  return { level, inflow, outflow, storage, rainfall, deformation, seepage }
}

/** 依据实时水情计算各监测点数值（计算生成数据） */
export function computeMonitorValues(points: MonitorPoint[], state: HydrologyState, info: ReservoirInfo): MonitorPoint[] {
  const levelFactor = state.waterLevel - info.normalLevel
  const t = state.timestamp / 1000
  return points.map((p) => {
    let value = p.value
    switch (p.type) {
      case 'surfaceDeformation':
        value = 3.2 + levelFactor * 0.18 + Math.sin(t / 30) * 0.6
        break
      case 'horizontalDisplacement':
        value = 5.6 + levelFactor * 0.22 + Math.sin(t / 42) * 0.8
        break
      case 'verticalDisplacement':
        value = -2.4 - levelFactor * 0.12 + Math.cos(t / 38) * 0.4
        break
      case 'seepagePressure':
        value = 118 + levelFactor * 3.1 + Math.sin(t / 25) * 2.5
        break
      case 'seepageFlow':
        value = 21 + levelFactor * 1.4 + Math.sin(t / 33) * 1.2
        break
      case 'upliftPressure':
        value = 142 + levelFactor * 2.6 + Math.cos(t / 29) * 2
        break
      case 'crack':
        value = 0.32 + Math.abs(Math.sin(t / 55)) * 0.15
        break
      case 'temperature':
        value = 22.5 + Math.sin(t / 600) * 4.5 + levelFactor * 0.1
        break
      case 'stressStrain':
        value = 4.2 + levelFactor * 0.16 + Math.sin(t / 47) * 0.3
        break
      case 'waterLevel':
        value = state.waterLevel
        break
      case 'inflow':
        value = state.inflow
        break
      case 'outflow':
        value = state.outflow
        break
      case 'rainfall':
        value = state.rainfall
        break
      case 'downstreamLevel':
        value = state.downstreamLevel
        break
    }
    const ratio = Math.abs(value) / Math.max(1, p.limit)
    const status = ratio > 0.95 ? 'danger' : ratio > 0.78 ? 'warning' : 'normal'
    return { ...p, value: Number(value.toFixed(2)), status, time: state.timestamp }
  })
}

/** 根据阈值自动计算预警（计算生成数据） */
export function computeAlerts(state: HydrologyState, info: ReservoirInfo): AlertInfo[] {
  const alerts: AlertInfo[] = []
  const push = (id: string, level: AlertInfo['level'], title: string, content: string) => {
    alerts.push({ id, level, title, content, time: state.timestamp, acknowledged: false })
  }
  if (state.waterLevel > info.checkFloodLevel - 1) {
    push('A-CHECK', 'danger', '超校核洪水位预警', `库水位 ${state.waterLevel.toFixed(2)}m 接近校核洪水位 ${info.checkFloodLevel}m`)
  } else if (state.waterLevel > info.designFloodLevel) {
    push('A-DESIGN', 'danger', '超设计洪水位预警', `库水位 ${state.waterLevel.toFixed(2)}m 已超设计洪水位 ${info.designFloodLevel}m`)
  } else if (state.waterLevel > info.floodLimitLevel) {
    push('A-FLOODLIMIT', 'warning', '超汛限水位预警', `库水位 ${state.waterLevel.toFixed(2)}m 超汛限水位 ${(state.waterLevel - info.floodLimitLevel).toFixed(2)}m`)
  }
  if (state.inflow > 3000) {
    push('A-INFLOW', 'warning', '入库流量异常', `入库流量 ${state.inflow.toFixed(0)}m³/s，超过 3000m³/s 关注阈值`)
  }
  if (state.downstreamLevel > 118) {
    push('A-DOWN', 'warning', '下游水位超警戒', `下游水位 ${state.downstreamLevel.toFixed(2)}m 超警戒水位 118.00m`)
  }
  if (alerts.length === 0) {
    push('A-NORMAL', 'info', '运行状态正常', '各项水情与安全指标均在控制范围内')
  }
  return alerts
}

/** 创建实时水情初值 */
export function createInitialHydrology(info: ReservoirInfo, level = info.normalLevel - 0.6): HydrologyState {
  return {
    timestamp: Date.now(),
    waterLevel: level,
    storage: levelToStorage(level, info),
    storageRate: (levelToStorage(level, info) / info.totalCapacity) * 100,
    inflow: 980,
    outflow: 260,
    rainfall: 0,
    downstreamLevel: 108.5,
    evaporation: 2.1,
  }
}
