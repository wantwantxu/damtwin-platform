<script setup lang="ts">
import { computed } from 'vue'
import { useReservoirStore, useSceneStore } from '@/stores'
import TrendChart from '@/components/charts/TrendChart.vue'
import type { ChartSeries } from '@/types'

const store = useReservoirStore()
const scene = useSceneStore()
const info = computed(() => store.reservoirInfo)
const h = computed(() => store.hydrology)

const levelSeries = computed<ChartSeries[]>(() => [{
  name: '库水位', color: '#4bd6ff', unit: 'm', data: store.history.level.map((p) => [p.time, p.value]),
}])

const flowSeries = computed<ChartSeries[]>(() => [
  { name: '入库', color: '#3ddb9a', unit: 'm³/s', data: store.history.inflow.map((p) => [p.time, p.value]) },
  { name: '出库', color: '#ffb547', unit: 'm³/s', data: store.history.outflow.map((p) => [p.time, p.value]) },
])

const levelBar = computed(() => {
  const lo = info.value.deadLevel
  const hi = info.value.checkFloodLevel
  return Math.max(0, Math.min(100, ((h.value.waterLevel - lo) / (hi - lo)) * 100))
})
</script>

<template>
  <aside class="left-panel">
    <!-- 默认收起：仅保留一个图标占位 -->
    <el-tooltip v-if="scene.leftCollapsed" content="水库基础信息" placement="right">
      <button class="panel-launcher" @click="scene.leftCollapsed = false">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7">
          <path d="M3 20h18M5 20V10l7-5 7 5v10M9 20v-5h6v5" stroke-linejoin="round" />
        </svg>
      </button>
    </el-tooltip>

    <div v-else class="glass-panel panel-box">
      <div class="panel-title">
        水库基础信息
        <span class="extra">{{ info.damType }}</span>
        <button class="fold" title="收起面板" @click="scene.leftCollapsed = true">«</button>
      </div>

      <div class="panel-content">
        <div class="flow-marker"><span class="status-dot" /> 演示数据 · 非真实监测值</div>

        <section class="block">
          <div class="block-title">工程概况</div>
          <div class="kv-list">
            <div class="kv-row"><span class="k">所在流域</span><span class="v">{{ info.basin }}</span></div>
            <div class="kv-row"><span class="k">所在河流</span><span class="v">{{ info.river }}</span></div>
            <div class="kv-row"><span class="k">工程规模</span><span class="v">{{ info.scale }}</span></div>
            <div class="kv-row"><span class="k">总库容</span><span class="v">{{ info.totalCapacity.toLocaleString() }} 万m³</span></div>
            <div class="kv-row"><span class="k">坝型 / 建成</span><span class="v">{{ info.damType }} · {{ info.completedYear }}</span></div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">特征水位 <span class="dim">（m）</span></div>
          <div class="feature-levels">
            <div v-for="item in [
              { n: '校核洪水位', v: info.checkFloodLevel, c: '#ff5f6d' },
              { n: '设计洪水位', v: info.designFloodLevel, c: '#ffb547' },
              { n: '正常蓄水位', v: info.normalLevel, c: '#4bd6ff' },
              { n: '汛限水位', v: info.floodLimitLevel, c: '#3ddb9a' },
              { n: '死水位', v: info.deadLevel, c: '#7fa4ba' },
            ]" :key="item.n" class="feature-row">
              <span class="dot" :style="{ background: item.c, boxShadow: `0 0 8px ${item.c}` }" />
              <span>{{ item.n }}</span><b :style="{ color: item.c }">{{ item.v.toFixed(2) }}</b>
            </div>
          </div>
          <div class="level-gauge">
            <div class="gauge-track">
              <div class="gauge-fill" :style="{ width: levelBar + '%' }" />
              <div class="gauge-marker" :style="{ left: levelBar + '%' }" />
              <div v-for="p in [25, 50, 75]" :key="p" class="gauge-tick" :style="{ left: p + '%' }" />
            </div>
            <div class="gauge-labels"><span>{{ info.deadLevel }}m</span><span>当前 {{ h.waterLevel.toFixed(2) }}m</span><span>{{ info.checkFloodLevel }}m</span></div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">实时水情</div>
          <div class="metric-grid">
            <div class="metric accent"><div class="label">当前库水位</div><div class="value">{{ h.waterLevel.toFixed(2) }}<span class="unit">m</span></div></div>
            <div class="metric"><div class="label">当前库容</div><div class="value">{{ h.storage.toFixed(0) }}<span class="unit">万m³</span></div></div>
            <div class="metric green"><div class="label">蓄水率</div><div class="value">{{ h.storageRate.toFixed(1) }}<span class="unit">%</span></div></div>
            <div class="metric"><div class="label">下游水位</div><div class="value">{{ h.downstreamLevel.toFixed(2) }}<span class="unit">m</span></div></div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">入库 / 出库流量 <span class="dim">（m³/s）</span></div>
          <div class="flow-numbers">
            <div><span class="arrow up">↑</span> 入库 <b class="green">{{ h.inflow.toFixed(0) }}</b></div>
            <div><span class="arrow down">↓</span> 出库 <b class="orange">{{ h.outflow.toFixed(0) }}</b></div>
            <div>净流量 <b :class="h.inflow >= h.outflow ? 'green' : 'orange'">{{ (h.inflow - h.outflow).toFixed(0) }}</b></div>
          </div>
          <TrendChart title="近24小时流量过程" :series="flowSeries" :height="104" :range="scene.timeRange" unit="m³/s" />
        </section>

        <section class="block">
          <TrendChart title="近24小时水位变化" :series="levelSeries" :height="104" :range="scene.timeRange" unit="m" :show-legend="false" />
        </section>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* 悬浮面板：默认收起成一个图标，展开后浮在三维场景之上 */
.left-panel { position: absolute; left: 8px; top: 112px; bottom: calc(var(--bottom-h) + 8px); z-index: 30; display: flex; flex-direction: column; }
.panel-box { display: flex; flex-direction: column; width: 302px; height: 100%; min-height: 0; overflow: hidden; }
.panel-launcher {
  width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;
  color: #9fd8f2; cursor: pointer; border-radius: 4px;
  background: rgba(9, 32, 52, 0.82); border: 1px solid rgba(86, 168, 214, 0.45);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}
.panel-launcher:hover { color: #fff; border-color: #35d0f5; background: #12618c; }
.panel-content { flex: 1; overflow-y: auto; overflow-x: hidden; padding: 8px 11px 14px; }
.fold { margin-left: auto; background: none; border: none; color: #7fb8d4; cursor: pointer; font-size: 15px; }
.fold:hover { color: #fff; }
.flow-marker { font-size: 10px; color: #7fa4ba; margin-bottom: 7px; }
.block { margin-bottom: 10px; }
.block-title { font-size: 11px; color: #7dc2e4; margin-bottom: 5px; padding-left: 6px; border-left: 2px solid #2b83b3; }
.feature-levels { display: flex; flex-direction: column; gap: 3px; }
.feature-row { display: flex; align-items: center; gap: 7px; font-size: 11px; color: #b4cee0; }
.feature-row b { margin-left: auto; font-family: var(--font-num); }
.dot { width: 6px; height: 6px; border-radius: 50%; }
.level-gauge { margin-top: 9px; }
.gauge-track { position: relative; height: 9px; background: rgba(20, 55, 80, 0.9); border-radius: 5px; overflow: visible; }
.gauge-fill { height: 100%; border-radius: 5px; background: linear-gradient(90deg, #1f6a9c, #3ddb9a 60%, #4bd6ff); box-shadow: 0 0 12px rgba(60, 200, 240, 0.5); }
.gauge-marker { position: absolute; top: -3px; width: 2px; height: 15px; background: #fff; box-shadow: 0 0 8px #fff; }
.gauge-tick { position: absolute; top: 0; width: 1px; height: 9px; background: rgba(255,255,255,0.22); }
.gauge-labels { display: flex; justify-content: space-between; font-size: 9px; color: #7fa4ba; margin-top: 4px; }
.gauge-labels span:nth-child(2) { color: #6ee7ff; font-weight: 700; }
.flow-numbers { display: flex; justify-content: space-between; gap: 5px; font-size: 11px; color: #a8c7da; margin-bottom: 4px; }
.flow-numbers b { font-family: var(--font-num); font-size: 14px; }
.green { color: var(--green); }
.orange { color: var(--orange); }
.arrow { font-weight: bold; }
.arrow.up { color: var(--green); }
.arrow.down { color: var(--orange); }
@media (max-width: 1500px) { .panel-box { width: 264px; } }
</style>
