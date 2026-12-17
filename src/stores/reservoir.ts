import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import reservoirJson from '@/mock/data/reservoir.json'
import monitoringJson from '@/mock/data/monitoring.json'
import gatesJson from '@/mock/data/gates.json'
import equipmentJson from '@/mock/data/equipment.json'
import {
  computeAlerts,
  computeMonitorValues,
  createInitialHydrology,
  gateDischarge,
  generateHistory,
  levelToStorage,
  storageToLevel,
} from '@/mock/generators'
import type {
  AlertInfo,
  DispatchPlan,
  EquipmentInfo,
  GateInfo,
  HistoryPoint,
  HydrologyState,
  MonitorPoint,
  MonitorType,
  ReservoirInfo,
  ThemeMode,
  ViewPreset,
} from '@/types'

/** 监测类型中文名映射（供弹窗与标签复用） */
export const MONITOR_TYPE_LABEL: Record<MonitorType, string> = {
  surfaceDeformation: '表面变形',
  horizontalDisplacement: '水平位移',
  verticalDisplacement: '垂直位移',
  seepagePressure: '渗流压力',
  seepageFlow: '渗流量',
  upliftPressure: '扬压力',
  crack: '裂缝',
  temperature: '温度',
  stressStrain: '应力应变',
  waterLevel: '库水位',
  inflow: '入库流量',
  outflow: '出库流量',
  rainfall: '降雨量',
  downstreamLevel: '下游水位',
}

export const VIEW_LABEL: Record<ViewPreset, string> = {
  panorama: '全景视角',
  damFront: '大坝正面',
  crest: '坝顶视角',
  spillway: '溢洪道',
  downstream: '下游视角',
  powerhouse: '厂房视角',
  reservoirTop: '库区俯视',
}

export const THEME_LABEL: Record<ThemeMode, string> = {
  overview: '综合态势',
  hydrology: '水库水情',
  safety: '大坝安全',
  flood: '泄洪调度',
  equipment: '工程设备',
  video: '视频监控',
}

const info = reservoirJson as ReservoirInfo

function toMonitorPoints(): MonitorPoint[] {
  const all = [...monitoringJson.safety, ...monitoringJson.hydrology]
  return all.map((p) => ({
    ...p,
    type: p.type as MonitorType,
    category: p.category as MonitorPoint['category'],
    position: p.position as [number, number, number],
    value: 0,
    status: 'normal' as const,
    equipmentStatus: '在线',
    time: Date.now(),
  }))
}

function toGates(): GateInfo[] {
  return gatesJson.gates.map((g) => ({
    ...g,
    opening: 0,
    discharge: 0,
    hoistStatus: '停止' as const,
    powerStatus: '正常' as const,
    communication: '在线' as const,
    running: false,
    targetOpening: 0,
    speed: 12,
    moving: false,
  }))
}

export const useReservoirStore = defineStore('reservoir', () => {
  /** 固定基础数据 */
  const reservoirInfo = ref<ReservoirInfo>(info)
  const dispatchPlans = ref<DispatchPlan[]>(gatesJson.plans as DispatchPlan[])
  const demoNotice = ref('演示数据 · 非真实监测值')

  /** 动态模拟数据 */
  const hydrology = ref<HydrologyState>(createInitialHydrology(info))
  const gates = ref<GateInfo[]>(toGates())
  const monitors = ref<MonitorPoint[]>([])
  const equipment = ref<EquipmentInfo[]>(equipmentJson.equipment as unknown as EquipmentInfo[])
  const alerts = ref<AlertInfo[]>([])

  /** 计算生成的历史数据 */
  const history = ref<ReturnType<typeof generateHistory>>({
    level: [], inflow: [], outflow: [], storage: [], rainfall: [], deformation: [], seepage: [],
  })
  const gateHistory = ref<HistoryPoint[]>([])

  /** 用户操作数据 */
  const activeTheme = ref<ThemeMode>('overview')
  const activeView = ref<ViewPreset>('panorama')
  const selectedId = ref<string | null>(null)
  const selectedKind = ref<'gate' | 'monitor' | 'building' | 'equipment' | 'dam' | null>(null)
  const running = ref(true)
  const floodScenario = ref(false)
  const simulationSpeed = ref(1)
  let tickCount = 0

  /** 派生指标 */
  const totalGateDischarge = computed(() => gates.value.reduce((sum, g) => sum + g.discharge, 0))
  const totalOutflow = computed(() => hydrology.value.outflow)
  const avgOpening = computed(() => gates.value.reduce((s, g) => s + g.opening, 0) / gates.value.length)
  const levelPercent = computed(() => {
    const h = hydrology.value
    return ((h.waterLevel - info.deadLevel) / (info.checkFloodLevel - info.deadLevel)) * 100
  })
  const dangerCount = computed(() => monitors.value.filter((m) => m.status === 'danger').length)
  const activeAlerts = computed(() => alerts.value.filter((a) => a.level !== 'info'))

  /** 初始化：生成历史曲线并同步监测值 */
  function init() {
    history.value = generateHistory(info)
    monitors.value = computeMonitorValues(toMonitorPoints(), hydrology.value, info)
    alerts.value = computeAlerts(hydrology.value, info)
    gateHistory.value = history.value.level.map((p, i) => ({
      time: p.time,
      value: Math.round(18 + 10 * Math.sin(i / 11)),
    }))
    refreshGates()
  }

  /** 下游水位：随出库流量抬升（104.2 + Q/260），并带轻微波动 */
  function downstreamLevelFor(outflow: number, t: number) {
    return Number((104.2 + outflow / 260 + Math.sin(t / 16) * 0.25).toFixed(2))
  }

  /** 依据水位与开度刷新闸门泄流量与状态 */
  function refreshGates() {
    gates.value.forEach((g) => {
      g.discharge = Number(gateDischarge(g.opening, hydrology.value.waterLevel, g.width).toFixed(1))
      g.running = g.opening > 0.5
      g.hoistStatus = g.running ? '运行' : '停止'
    })
    // 闸门调整后下游水位即时响应（三维水面再做平滑过渡）
    const turbine = gates.value.every((g) => g.opening < 1) ? 260 : 180
    hydrology.value.downstreamLevel = downstreamLevelFor(totalGateDischarge.value + turbine, tickCount)
  }

  /** 模拟步进：每 2 秒代表 3 分钟（演示加速） */
  function tick() {
    if (!running.value) return
    tickCount++
    const h = hydrology.value
    const dt = 180 * simulationSpeed.value
    const t = tickCount

    // 入库流量：基线 + 正弦波动 + 随机扰动 + 洪水过程
    const flood = floodScenario.value
      ? 2400 + 700 * Math.sin(t / 9)
      : 980 + 240 * Math.sin(t / 13) + 110 * Math.sin(t / 4.7)
    h.inflow = Math.max(80, flood + (Math.random() - 0.5) * 90)

    // 出库流量：闸门泄流 + 发电引水
    refreshGates()
    const turbineFlow = gates.value.every((g) => g.opening < 1) ? 260 : 180
    h.outflow = Number((totalGateDischarge.value + turbineFlow + (Math.random() - 0.5) * 12).toFixed(1))

    // 水量平衡 → 库容 → 水位
    const deltaStorage = ((h.inflow - h.outflow) * dt) / 10000 // 万 m³
    h.storage = Math.max(0, Math.min(info.totalCapacity * 1.12, h.storage + deltaStorage))
    h.waterLevel = Number(storageToLevel(h.storage, info).toFixed(3))
    h.storageRate = Number(((h.storage / info.totalCapacity) * 100).toFixed(2))
    h.rainfall = Number(Math.max(0, (flood ? 18 : 1.5) + Math.sin(t / 8) * (flood ? 9 : 1.2) + (Math.random() - 0.5) * 0.6).toFixed(1))
    h.downstreamLevel = downstreamLevelFor(h.outflow, t)
    h.evaporation = Number((2.0 + Math.sin(t / 30) * 0.5).toFixed(2))
    h.timestamp = Date.now()

    // 历史序列滚动
    const push = (arr: HistoryPoint[], value: number) => {
      arr.push({ time: h.timestamp, value })
      if (arr.length > 144) arr.shift()
    }
    push(history.value.level, h.waterLevel)
    push(history.value.inflow, h.inflow)
    push(history.value.outflow, h.outflow)
    push(history.value.storage, h.storage)
    push(history.value.rainfall, h.rainfall)
    push(history.value.deformation, monitors.value[0]?.value ?? 0)
    push(history.value.seepage, monitors.value.find((m) => m.type === 'seepagePressure')?.value ?? 0)
    push(gateHistory.value, avgOpening.value)

    monitors.value = computeMonitorValues(monitors.value, h, info)
    alerts.value = computeAlerts(h, info)
  }

  /** 单闸门开度控制（用户操作） */
  function setGateOpening(id: string, opening: number) {
    const gate = gates.value.find((g) => g.id === id)
    if (!gate) return
    gate.opening = Math.max(0, Math.min(gate.maxOpening, Math.round(opening)))
    gate.targetOpening = gate.opening
    gate.moving = false
    refreshGates()
  }

  /** 多闸门联合调度 */
  function setAllGates(openings: number[]) {
    gates.value.forEach((g, i) => {
      g.opening = Math.max(0, Math.min(g.maxOpening, Math.round(openings[i] ?? 0)))
      g.targetOpening = g.opening
      g.moving = false
    })
    refreshGates()
  }

  function applyPlan(id: string) {
    const plan = dispatchPlans.value.find((p) => p.id === id)
    if (plan) setAllGates(plan.gateOpenings)
  }

  function setTheme(theme: ThemeMode) {
    activeTheme.value = theme
  }

  function setView(view: ViewPreset) {
    activeView.value = view
  }

  function select(kind: typeof selectedKind.value, id: string | null) {
    selectedKind.value = kind
    selectedId.value = id
  }

  function clearSelection() {
    selectedKind.value = null
    selectedId.value = null
  }

  function toggleRunning() {
    running.value = !running.value
  }

  function toggleFlood() {
    floodScenario.value = !floodScenario.value
  }

  function reset() {
    hydrology.value = createInitialHydrology(info)
    tickCount = 0
    floodScenario.value = false
    init()
  }

  return {
    reservoirInfo, dispatchPlans, demoNotice,
    hydrology, gates, monitors, equipment, alerts,
    history, gateHistory,
    activeTheme, activeView, selectedId, selectedKind, running, floodScenario, simulationSpeed,
    totalGateDischarge, totalOutflow, avgOpening, levelPercent, dangerCount, activeAlerts,
    init, tick, refreshGates, setGateOpening, setAllGates, applyPlan,
    setTheme, setView, select, clearSelection, toggleRunning, toggleFlood, reset,
    levelToStorage: (v: number) => levelToStorage(v, info),
  }
})
