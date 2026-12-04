/**
 * 全局类型定义
 * 注意：所有数据均为本地演示数据，不代表任何真实水库的实测值
 */

/** 水库基础信息（固定数据，来自本地 JSON） */
export interface ReservoirInfo {
  name: string
  basin: string
  river: string
  scale: string
  totalCapacity: number // 万 m³
  normalLevel: number // m 高程
  designFloodLevel: number
  checkFloodLevel: number
  floodLimitLevel: number
  deadLevel: number
  crestElevation: number
  maxDamHeight: number
  damLength: number
  damType: string
  completedYear: number
  datum: number // 高程基准换算值，场景 y = 高程 - datum
}

/** 实时水情（动态模拟数据） */
export interface HydrologyState {
  timestamp: number
  waterLevel: number // 库水位（高程 m）
  storage: number // 当前库容（万 m³）
  storageRate: number // 蓄水率 0-100
  inflow: number // 入库流量 m³/s
  outflow: number // 出库流量 m³/s
  rainfall: number // 当前雨量 mm/h
  downstreamLevel: number // 下游水位（高程 m）
  evaporation: number
}

/** 闸门设备（用户操作 + 动态数据） */
export interface GateInfo {
  id: string
  name: string
  type: string
  width: number
  height: number
  opening: number // 开度 0-100 %
  maxOpening: number
  discharge: number // 当前泄流量 m³/s
  hoistStatus: '运行' | '停止' | '故障'
  powerStatus: '正常' | '异常'
  communication: '在线' | '离线'
  running: boolean
  x: number // 场景中闸门中心 X 坐标
  targetOpening: number // 调度目标开度（用户操作数据）
  speed: number // 启闭速度：%/秒（演示参数）
  moving: boolean // 是否正在启闭
}

/** 监测点类型 */
export type MonitorType =
  | 'surfaceDeformation'
  | 'horizontalDisplacement'
  | 'verticalDisplacement'
  | 'seepagePressure'
  | 'seepageFlow'
  | 'upliftPressure'
  | 'crack'
  | 'temperature'
  | 'stressStrain'
  | 'waterLevel'
  | 'inflow'
  | 'outflow'
  | 'rainfall'
  | 'downstreamLevel'

export interface MonitorPoint {
  id: string
  name: string
  type: MonitorType
  value: number
  unit: string
  limit: number
  status: 'normal' | 'warning' | 'danger'
  equipmentStatus: string
  time: number
  position: [number, number, number]
  category: 'safety' | 'hydrology' | 'gate' | 'equipment'
  description: string
}

/** 设备信息 */
export interface EquipmentInfo {
  id: string
  name: string
  type: string
  status: '运行' | '待机' | '检修' | '停止'
  load: number
  power: number
  position: [number, number, number]
  description: string
}

/** 预警信息 */
export interface AlertInfo {
  id: string
  level: 'info' | 'warning' | 'danger'
  title: string
  content: string
  time: number
  acknowledged: boolean
}

/** 专题模式 */
export type ThemeMode = 'overview' | 'hydrology' | 'safety' | 'flood' | 'equipment' | 'video'

/** 环境天气模式 */
export type WeatherMode = 'sunny' | 'cloudy' | 'rainy' | 'dusk'

/** 视角预设 */
export type ViewPreset =
  | 'panorama'
  | 'damFront'
  | 'crest'
  | 'spillway'
  | 'downstream'
  | 'powerhouse'
  | 'reservoirTop'

/** 历史数据点 */
export interface HistoryPoint {
  time: number
  value: number
}

/** 调度方案 */
export interface DispatchPlan {
  id: string
  name: string
  description: string
  gateOpenings: number[]
}

/** 图表系列数据 */
export interface ChartSeries {
  name: string
  data: [number, number][]
  color: string
  unit: string
}
