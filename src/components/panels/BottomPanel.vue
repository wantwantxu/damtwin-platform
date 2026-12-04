<script setup lang="ts">
import { computed } from 'vue'
import dayjs from 'dayjs'
import { useReservoirStore, useSceneStore } from '@/stores'
import TrendChart from '@/components/charts/TrendChart.vue'
import type { ChartSeries } from '@/types'

const store = useReservoirStore()
const scene = useSceneStore()

const tabs = [
  { id: 'level', label: '水位过程' },
  { id: 'flow', label: '流量过程' },
  { id: 'storage', label: '库容变化' },
  { id: 'safety', label: '安全趋势' },
] as const

const toPairs = (arr: { time: number; value: number }[]): [number, number][] => arr.map((p) => [p.time, p.value])

const series = computed<ChartSeries[]>(() => {
  switch (scene.bottomTab) {
    case 'level':
      return [{ name: '库水位', color: '#4bd6ff', unit: 'm', data: toPairs(store.history.level) }]
    case 'flow':
      return [
        { name: '入库流量', color: '#3ddb9a', unit: 'm³/s', data: toPairs(store.history.inflow) },
        { name: '出库流量', color: '#ffb547', unit: 'm³/s', data: toPairs(store.history.outflow) },
        { name: '闸门开度', color: '#9f7bff', unit: '%', data: toPairs(store.gateHistory) },
      ]
    case 'storage':
      return [{ name: '库容', color: '#6ee7ff', unit: '万m³', data: toPairs(store.history.storage) }]
    case 'safety':
      return [
        { name: '变形(mm)', color: '#ffb547', unit: 'mm', data: toPairs(store.history.deformation) },
        { name: '渗压(kPa)', color: '#3ddb9a', unit: 'kPa', data: toPairs(store.history.seepage) },
        { name: '雨量(mm/h)', color: '#8ecfff', unit: 'mm/h', data: toPairs(store.history.rainfall) },
      ]
  }
})

const unit = computed(() => {
  if (scene.bottomTab === 'level') return 'm'
  if (scene.bottomTab === 'storage') return '万m³'
  return ''
})

const rangeOptions = [
  { label: '1小时', value: 1 }, { label: '6小时', value: 6 }, { label: '24小时', value: 24 },
] as const

const now = computed(() => dayjs(store.hydrology.timestamp))
</script>

<template>
  <footer class="bottom-panel">
    <!-- 默认收起：仅保留一个图标占位 -->
    <el-tooltip v-if="scene.bottomCollapsed" content="时序数据监测" placement="top">
      <button class="panel-launcher" @click="scene.bottomCollapsed = false">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7">
          <path d="M3 4v16h18" stroke-linecap="round" />
          <path d="M6 15l4-5 4 3 5-7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </el-tooltip>

    <div v-else class="glass-panel panel-box">
      <div class="bottom-head">
        <div class="head-left">
          <span class="head-title">时序数据监测</span>
          <el-radio-group v-model="scene.bottomTab" size="small">
            <el-radio-button v-for="t in tabs" :key="t.id" :value="t.id">{{ t.label }}</el-radio-button>
          </el-radio-group>
        </div>
        <div class="head-right">
          <div class="timeline">
            <span class="dim">演示时刻</span>
            <b>{{ now.format('YYYY-MM-DD HH:mm:ss') }}</b>
            <span class="timeline-bar"><i /></span>
          </div>
          <el-radio-group v-model="scene.timeRange" size="small">
            <el-radio-button v-for="o in rangeOptions" :key="o.value" :value="o.value">{{ o.label }}</el-radio-button>
          </el-radio-group>
          <el-button size="small" :type="store.floodScenario ? 'danger' : 'default'" @click="store.toggleFlood()">
            {{ store.floodScenario ? '洪水过程模拟中' : '模拟洪水过程' }}
          </el-button>
          <el-button size="small" @click="store.toggleRunning()">{{ store.running ? '暂停模拟' : '继续模拟' }}</el-button>
          <el-button size="small" @click="store.reset()">重置数据</el-button>
          <button class="fold" title="收起面板" @click="scene.bottomCollapsed = true">▼</button>
        </div>
      </div>
      <div class="bottom-body">
        <TrendChart :title="tabs.find(t => t.id === scene.bottomTab)?.label ?? ''" :series="series" :height="118" :range="scene.timeRange" :unit="unit" :bar="scene.bottomTab === 'safety'" />
        <div class="side-stats">
          <div class="stat"><span>24h最高水位</span><b>{{ Math.max(...store.history.level.map(p => p.value)).toFixed(2) }} m</b></div>
          <div class="stat"><span>24h最大入库</span><b>{{ Math.max(...store.history.inflow.map(p => p.value)).toFixed(0) }} m³/s</b></div>
          <div class="stat"><span>累计降雨</span><b>{{ store.history.rainfall.reduce((s, p) => s + p.value, 0).toFixed(1) }} mm</b></div>
          <div class="stat"><span>平均开度</span><b>{{ store.avgOpening.toFixed(1) }} %</b></div>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
/* 悬浮面板：默认收起成一个图标，展开后浮在三维场景之上 */
.bottom-panel { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 30; display: flex; justify-content: center; pointer-events: none; }
.panel-box { display: flex; flex-direction: column; width: 100%; overflow: hidden; pointer-events: auto; }
.panel-launcher {
  width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;
  color: #9fd8f2; cursor: pointer; border-radius: 4px; pointer-events: auto;
  background: rgba(9, 32, 52, 0.82); border: 1px solid rgba(86, 168, 214, 0.45);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}
.panel-launcher:hover { color: #fff; border-color: #35d0f5; background: #12618c; }
.bottom-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 5px 12px; border-bottom: 1px solid rgba(80,160,205,0.18); min-height: 40px; }
.head-left, .head-right { display: flex; align-items: center; gap: 10px; }
.head-title { font-size: 13px; font-weight: 600; color: #e4f4ff; white-space: nowrap; }
.head-title::before { content: ''; display: inline-block; width: 3px; height: 13px; background: #35d0f5; margin-right: 7px; vertical-align: -2px; box-shadow: 0 0 8px #35d0f5; }
.timeline { display: flex; align-items: center; gap: 7px; font-size: 11px; white-space: nowrap; }
.timeline b { font-family: var(--font-num); color: #6ee7ff; }
.timeline-bar { width: 90px; height: 4px; background: rgba(30,80,110,0.8); border-radius: 2px; overflow: hidden; }
.timeline-bar i { display: block; width: 72%; height: 100%; background: linear-gradient(90deg, #1c7fb3, #4be0ff); }
.fold { background: none; border: none; color: #7fb8d4; cursor: pointer; font-size: 13px; }
.fold:hover { color: #fff; }
.bottom-body { display: flex; gap: 14px; padding: 8px 14px 10px; min-height: 0; }
.bottom-body > :first-child { flex: 1; min-width: 0; }
.side-stats { width: 180px; display: flex; flex-direction: column; justify-content: center; gap: 6px; }
.stat { display: flex; justify-content: space-between; font-size: 11px; color: #8fb0c4; border-bottom: 1px dashed rgba(95,155,190,0.18); padding-bottom: 4px; }
.stat b { font-family: var(--font-num); color: #dff4ff; }
@media (max-width: 1500px) { .head-title, .timeline .dim { display: none; } .side-stats { width: 140px; } }
</style>
