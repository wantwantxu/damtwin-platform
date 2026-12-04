<script setup lang="ts">
import { computed } from 'vue'
import dayjs from 'dayjs'
import { useReservoirStore, MONITOR_TYPE_LABEL } from '@/stores'
import { getGateControl } from '@/services/gateControl'
import TrendChart from '@/components/charts/TrendChart.vue'
import type { ChartSeries } from '@/types'

const store = useReservoirStore()
const gateControl = getGateControl()
const visible = computed(() => store.selectedId !== null)

const gate = computed(() => store.gates.find((g) => g.id === store.selectedId))
const monitor = computed(() => store.monitors.find((m) => m.id === store.selectedId))
const equipment = computed(() => store.equipment.find((e) => e.id === store.selectedId))

const buildingInfo: Record<string, { name: string; desc: string; type: string }> = {
  'building-office': { name: '管理办公楼', type: '管理设施', desc: '坝区运行管理中心，承担调度指挥、水文情报处理与日常办公功能。' },
  'building-powerhouse': { name: '发电厂房', type: '发电建筑物', desc: '地面式发电厂房，安装 3 台混流式水轮发电机组，总装机容量 90MW。' },
  'building-intake': { name: '进水口', type: '引水建筑物', desc: '岸边式进水口，设有拦污栅与事故闸门，连接发电引水隧洞。' },
  'building-tunnel': { name: '引水隧洞入口', type: '引水建筑物', desc: '发电引水隧洞进口段，洞径 8m，设计引水流量 120m³/s。' },
  'building-gallery': { name: '排水廊道出口', type: '坝体附属结构', desc: '坝基排水廊道出口，用于汇集并排出坝体与坝基渗水。' },
  'building-observatory': { name: '观测站', type: '监测设施', desc: '大坝安全监测站，汇聚变形、渗流、应力应变等自动化监测数据。' },
  'building-bridge': { name: '下游交通桥', type: '交通设施', desc: '跨越下游泄洪河道，连接左右岸坝区道路。' },
}
const building = computed(() => buildingInfo[store.selectedId ?? ''])
const powerUnits = computed(() => store.equipment.filter((e) => e.type === '发电机组'))

const monitorSeries = computed<ChartSeries[]>(() => {
  if (!monitor.value) return []
  const m = monitor.value
  const useSeepage = m.type.includes('seepage') || m.type === 'upliftPressure'
  const useDeform = m.type.includes('Displacement') || m.type === 'surfaceDeformation' || m.type === 'stressStrain'
  const base = useSeepage ? store.history.seepage : useDeform ? store.history.deformation : store.history.level
  const scale = m.value / Math.max(1, base[base.length - 1]?.value ?? 1)
  return [{
    name: MONITOR_TYPE_LABEL[m.type],
    color: m.status === 'danger' ? '#ff5f6d' : '#4bd6ff',
    unit: m.unit,
    data: base.map((p) => [p.time, Number((p.value * scale).toFixed(2))]),
  }]
})

const dialogTitle = computed(() => {
  if (gate.value) return gate.value.name
  if (monitor.value) return `${monitor.value.id} ${monitor.value.name}`
  if (equipment.value) return equipment.value.name
  if (building.value) return building.value.name
  return '大坝主体信息'
})

function close() {
  store.clearSelection()
}
</script>

<template>
  <el-dialog
    :model-value="visible"
    :title="dialogTitle"
    width="560px"
    align-center
    @close="close"
  >
    <!-- 闸门 -->
    <template v-if="gate">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="闸门编号">{{ gate.id }}</el-descriptions-item>
        <el-descriptions-item label="闸门类型">{{ gate.type }}</el-descriptions-item>
        <el-descriptions-item label="孔口尺寸">{{ gate.width }} × {{ gate.height }} m</el-descriptions-item>
        <el-descriptions-item label="最大开度">{{ gate.maxOpening }}%</el-descriptions-item>
        <el-descriptions-item label="当前泄流量">{{ gate.discharge.toFixed(1) }} m³/s</el-descriptions-item>
        <el-descriptions-item label="启闭机状态"><span class="status-dot" :class="gate.running ? '' : 'warning'" />{{ gate.hoistStatus }}</el-descriptions-item>
        <el-descriptions-item label="电源状态">{{ gate.powerStatus }}</el-descriptions-item>
        <el-descriptions-item label="通信状态">{{ gate.communication }}</el-descriptions-item>
      </el-descriptions>
      <div class="slider-block">
        <div class="slider-head">
          <span>目标开度（GSAP 平滑启闭）</span>
          <b>{{ gate.opening.toFixed(0) }}<small> / {{ gate.targetOpening }}%</small></b>
        </div>
        <el-slider
          :model-value="gate.targetOpening"
          :min="0" :max="100"
          @change="gateControl.setTarget(gate.id, $event as number)"
        />
        <div class="quick">
          <el-button v-for="v in [0, 25, 50, 75, 100]" :key="v" size="small" @click="gateControl.setTarget(gate.id, v)">{{ v }}%</el-button>
        </div>
        <div class="speed-row">
          <span>启闭速度 <b>{{ gate.speed }}%</b>/s</span>
          <el-slider :model-value="gate.speed" :min="2" :max="40" :show-tooltip="false" @change="gateControl.setSpeed(gate.id, $event as number)" />
        </div>
        <div class="notice">当前状态：{{ gate.moving ? '启闭中' : gate.hoistStatus }} · 调节后三维门叶、钢丝绳、泄洪水舌、飞溅粒子与出库流量同步变化</div>
      </div>
    </template>

    <!-- 监测点 -->
    <template v-else-if="monitor">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="测点编号">{{ monitor.id }}</el-descriptions-item>
        <el-descriptions-item label="监测类型">{{ MONITOR_TYPE_LABEL[monitor.type] }}</el-descriptions-item>
        <el-descriptions-item label="当前监测值"><b class="hl">{{ monitor.value }} {{ monitor.unit }}</b></el-descriptions-item>
        <el-descriptions-item label="设计控制值">{{ monitor.limit }} {{ monitor.unit }}</el-descriptions-item>
        <el-descriptions-item label="设备状态">{{ monitor.equipmentStatus }}</el-descriptions-item>
        <el-descriptions-item label="预警状态">
          <span class="tag" :class="monitor.status">{{ monitor.status === 'normal' ? '正常' : monitor.status === 'warning' ? '预警' : '告警' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="监测时间">{{ dayjs(monitor.time).format('YYYY-MM-DD HH:mm:ss') }}</el-descriptions-item>
        <el-descriptions-item label="测点说明">{{ monitor.description }}</el-descriptions-item>
      </el-descriptions>
      <div class="chart-block">
        <div class="chart-label">历史变化趋势（近24小时 · 演示生成）</div>
        <TrendChart :title="''" :series="monitorSeries" :height="140" :range="24" :unit="monitor.unit" :show-legend="false" />
      </div>
    </template>

    <!-- 设备 -->
    <template v-else-if="equipment">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="设备编号">{{ equipment.id }}</el-descriptions-item>
        <el-descriptions-item label="设备类型">{{ equipment.type }}</el-descriptions-item>
        <el-descriptions-item label="运行状态">{{ equipment.status }}</el-descriptions-item>
        <el-descriptions-item label="负荷率">{{ equipment.load }}%</el-descriptions-item>
        <el-descriptions-item label="出力/功率">{{ equipment.power }} MW</el-descriptions-item>
        <el-descriptions-item label="设备说明">{{ equipment.description }}</el-descriptions-item>
      </el-descriptions>
    </template>

    <!-- 建筑物 -->
    <template v-else-if="building">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="设施名称">{{ building.name }}</el-descriptions-item>
        <el-descriptions-item label="设施类型">{{ building.type }}</el-descriptions-item>
        <el-descriptions-item label="功能描述" :span="2">{{ building.desc }}</el-descriptions-item>
      </el-descriptions>
      <div v-if="store.selectedId === 'building-powerhouse'" class="unit-list">
        <div class="unit-head">机组运行信息</div>
        <div v-for="u in powerUnits" :key="u.id" class="unit-row">
          <span class="status-dot" :class="u.status === '运行' ? '' : 'warning'" />
          <b>{{ u.name }}</b>
          <span>{{ u.status }}</span>
          <span>负荷 {{ u.load }}%</span>
          <span>出力 {{ u.power }} MW</span>
        </div>
      </div>
    </template>

    <!-- 大坝 -->
    <template v-else-if="store.selectedKind === 'dam'">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="坝型">{{ store.reservoirInfo.damType }}</el-descriptions-item>
        <el-descriptions-item label="最大坝高">{{ store.reservoirInfo.maxDamHeight }} m</el-descriptions-item>
        <el-descriptions-item label="坝顶长度">{{ store.reservoirInfo.damLength }} m</el-descriptions-item>
        <el-descriptions-item label="坝顶高程">{{ store.reservoirInfo.crestElevation }} m</el-descriptions-item>
        <el-descriptions-item label="溢流坝段">5 孔 · 孔宽 14m</el-descriptions-item>
        <el-descriptions-item label="建成年代">{{ store.reservoirInfo.completedYear }} 年</el-descriptions-item>
        <el-descriptions-item label="结构组成" :span="2">非溢流坝段、溢流坝段、坝顶防浪墙、检修平台、排水廊道、消力池、闸墩与启闭机桥</el-descriptions-item>
      </el-descriptions>
    </template>

    <div class="dialog-foot">
      <span class="demo-badge">{{ store.demoNotice }}</span>
      <el-button size="small" @click="close">关闭</el-button>
    </div>
  </el-dialog>
</template>

<style scoped>
.slider-block { margin-top: 16px; padding: 10px 12px; background: rgba(16, 52, 78, 0.5); border: 1px solid rgba(80,150,190,0.2); }
.slider-head { display: flex; justify-content: space-between; font-size: 12px; color: #b7d2e3; margin-bottom: 6px; }
.slider-head b { font-family: var(--font-num); font-size: 18px; color: #6ee7ff; }
.slider-head small { font-size: 11px; color: #8fb6cc; }
.speed-row { display: flex; align-items: center; gap: 10px; font-size: 10px; color: #9fc4d9; }
.speed-row .el-slider { flex: 1; }
.quick { display: flex; gap: 6px; margin: 6px 0; }
.notice, .chart-label { font-size: 10px; color: #7fa4ba; }
.unit-list { margin-top: 12px; padding: 8px 10px; background: rgba(16, 52, 78, 0.5); border: 1px solid rgba(80,150,190,0.2); }
.unit-head { font-size: 11px; color: #7dc2e4; margin-bottom: 5px; }
.unit-row { display: flex; align-items: center; gap: 10px; font-size: 11px; color: #a8c7da; padding: 3px 0; }
.unit-row b { color: #dff4ff; min-width: 120px; }
.chart-block { margin-top: 14px; }
.chart-label { margin-bottom: 4px; }
.dialog-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; }
.hl { color: #6ee7ff; }
</style>
