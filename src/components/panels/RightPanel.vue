<script setup lang="ts">
import { computed } from 'vue'
import { useReservoirStore, useSceneStore, MONITOR_TYPE_LABEL } from '@/stores'

const store = useReservoirStore()
const scene = useSceneStore()

const safety = computed(() => store.monitors.filter((m) => m.category === 'safety'))
const gates = computed(() => store.gates)
const equipment = computed(() => store.equipment)
const alerts = computed(() => store.alerts)
</script>

<template>
  <aside class="right-panel">
    <!-- 默认收起：仅保留一个图标占位 -->
    <el-tooltip v-if="scene.rightCollapsed" content="大坝安全监测" placement="left">
      <button class="panel-launcher" @click="scene.rightCollapsed = false">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7">
          <path d="M12 3l8 3v6c0 4.5-3.2 7.9-8 9-4.8-1.1-8-4.5-8-9V6l8-3z" stroke-linejoin="round" />
          <path d="M8.5 12l2.5 2.5 4.5-5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </el-tooltip>

    <div v-else class="glass-panel panel-box">
      <div class="panel-title">
        大坝安全监测
        <span class="extra">{{ safety.length }} 个测点</span>
        <button class="fold" title="收起面板" @click="scene.rightCollapsed = true">»</button>
      </div>

      <div class="panel-content">
        <section class="block">
          <div class="block-title">安全测点实时值 <span class="dim">（点击查看详情）</span></div>
          <div class="monitor-list">
            <div v-for="m in safety" :key="m.id" class="monitor-row" @click="store.select('monitor', m.id)">
              <span class="status-dot" :class="m.status" />
              <div class="m-main">
                <div class="m-name">{{ m.id }} {{ MONITOR_TYPE_LABEL[m.type] }}</div>
                <div class="m-limit">控制值 {{ m.limit }} {{ m.unit }}</div>
              </div>
              <div class="m-value" :class="m.status">{{ m.value }}<small>{{ m.unit }}</small></div>
            </div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">闸门运行状态 <span class="extra-inline">总泄流 {{ store.totalGateDischarge.toFixed(0) }} m³/s</span></div>
          <div class="gate-list">
            <div v-for="g in gates" :key="g.id" class="gate-row" @click="store.select('gate', g.id)">
              <div class="gate-head">
                <span class="gate-name">{{ g.name }}</span>
                <span class="tag" :class="g.opening > 0 ? 'normal' : ''">{{ g.hoistStatus }}</span>
              </div>
              <div class="gate-bar"><div :style="{ width: g.opening + '%' }" /></div>
              <div class="gate-meta">
                <span>开度 <b>{{ g.opening }}%</b></span>
                <span>泄流 <b>{{ g.discharge.toFixed(0) }}</b> m³/s</span>
                <span class="dim">{{ g.powerStatus }} / {{ g.communication }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">设备运行情况</div>
          <div class="equipment-list">
            <div v-for="e in equipment" :key="e.id" class="equip-row" @click="store.select('equipment', e.id)">
              <span class="status-dot" :class="e.status === '运行' ? '' : 'warning'" />
              <span class="e-name">{{ e.name }}</span>
              <span class="dim">{{ e.type }}</span>
              <span class="e-load">{{ e.load }}%</span>
            </div>
          </div>
        </section>

        <section class="block">
          <div class="block-title">预警信息 <span class="extra-inline">{{ store.activeAlerts.length }} 条</span></div>
          <div class="alert-list">
            <div v-for="a in alerts.slice(0, 4)" :key="a.id" class="alert-row" :class="a.level">
              <span class="tag" :class="a.level === 'info' ? 'normal' : a.level">{{ a.level === 'info' ? '正常' : a.level === 'warning' ? '预警' : '告警' }}</span>
              <div>
                <div class="a-title">{{ a.title }}</div>
                <div class="a-content">{{ a.content }}</div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* 悬浮面板：默认收起成一个图标，展开后浮在三维场景之上 */
.right-panel { position: absolute; right: 8px; top: 112px; bottom: calc(var(--bottom-h) + 8px); z-index: 30; display: flex; flex-direction: column; align-items: flex-end; }
.panel-box { display: flex; flex-direction: column; width: 320px; height: 100%; min-height: 0; overflow: hidden; }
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
.block { margin-bottom: 12px; }
.block-title { font-size: 11px; color: #7dc2e4; margin-bottom: 5px; padding-left: 6px; border-left: 2px solid #2b83b3; display: flex; justify-content: space-between; }
.extra-inline { font-size: 10px; color: #7fa4ba; font-weight: 400; }
.monitor-row, .gate-row, .equip-row { cursor: pointer; transition: background .2s; }
.monitor-row:hover, .gate-row:hover, .equip-row:hover { background: rgba(50, 140, 185, 0.14); }
.monitor-row { display: flex; align-items: center; gap: 7px; padding: 5px 4px; border-bottom: 1px solid rgba(90,150,185,0.12); }
.m-main { flex: 1; min-width: 0; }
.m-name { font-size: 11px; color: #c4dbea; }
.m-limit { font-size: 9px; color: #6d90a7; }
.m-value { font-family: var(--font-num); font-size: 15px; font-weight: 700; color: #dff4ff; }
.m-value small { font-size: 9px; color: #7fa4ba; margin-left: 2px; }
.m-value.warning, .m-value.danger { color: var(--orange); }
.gate-row { padding: 6px 4px; border-bottom: 1px solid rgba(90,150,185,0.12); }
.gate-head { display: flex; justify-content: space-between; align-items: center; }
.gate-name { font-size: 11px; color: #c4dbea; }
.gate-bar { height: 5px; background: rgba(16, 52, 76, 0.9); border-radius: 3px; margin: 5px 0 3px; overflow: hidden; }
.gate-bar div { height: 100%; background: linear-gradient(90deg, #1c7fb3, #4be0ff); box-shadow: 0 0 8px #35d0f5; transition: width .4s; }
.gate-meta { display: flex; justify-content: space-between; font-size: 9px; color: #8fb0c4; }
.gate-meta b { font-family: var(--font-num); color: #dff4ff; }
.equip-row { display: flex; align-items: center; gap: 6px; padding: 5px 4px; font-size: 11px; border-bottom: 1px solid rgba(90,150,185,0.12); }
.e-name { color: #c4dbea; }
.equip-row .dim { margin-left: auto; font-size: 9px; }
.e-load { font-family: var(--font-num); color: #6ee7ff; width: 35px; text-align: right; }
.alert-row { display: flex; gap: 7px; padding: 6px; margin-bottom: 5px; background: rgba(20, 60, 85, 0.4); border-left: 2px solid #3ddb9a; }
.alert-row.warning { border-left-color: var(--orange); }
.alert-row.danger { border-left-color: var(--red); }
.a-title { font-size: 11px; color: #dff4ff; }
.a-content { font-size: 10px; color: #8fb0c4; line-height: 1.4; }
@media (max-width: 1500px) { .panel-box { width: 272px; } }
</style>
