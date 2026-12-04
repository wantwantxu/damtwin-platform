<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useReservoirStore, useSceneStore } from '@/stores'
import { getGateControl } from '@/services/gateControl'

const store = useReservoirStore()
const scene = useSceneStore()
const control = getGateControl()
const planId = ref('P-0')
const globalSpeed = ref(12)
const paused = ref(false)

const levelClass = computed(() => (opening: number) => {
  if (opening === 0) return 'idle'
  if (opening <= 20) return 'l1'
  if (opening <= 50) return 'l2'
  if (opening <= 80) return 'l3'
  return 'l4'
})

const levelText = (opening: number) => {
  if (opening === 0) return '关闭'
  if (opening <= 20) return '小流量'
  if (opening <= 50) return '中等流量'
  if (opening <= 80) return '大流量'
  return '全开泄洪'
}

function openAll() { control.openAll(globalSpeed.value) }
function closeAll() { control.closeAll(globalSpeed.value) }
function togglePause() {
  if (paused.value) control.resumeAll()
  else control.pauseAll()
  paused.value = control.isPaused
}
function applyPlan() { control.applyPlan(planId.value, globalSpeed.value) }
function setTarget(id: string, value: number) { control.setTarget(id, value) }
function setSpeed(id: string, value: number) { control.setSpeed(id, Number(value)) }

onBeforeUnmount(() => { /* 服务实例由场景总装统一释放 */ })
</script>

<template>
  <div v-if="scene.gatePanelOpen" class="gate-panel glass-panel">
    <div class="panel-title">
      闸门调度控制台
      <span class="extra">5 孔联合调度</span>
      <button class="close" @click="scene.gatePanelOpen = false">✕</button>
    </div>

    <div class="panel-content">
      <div class="global-row">
        <button @click="openAll">全部开启</button>
        <button @click="closeAll">全部关闭</button>
        <button :class="{ active: paused }" @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
      </div>
      <div class="global-row second">
        <label>启闭速度 <b>{{ globalSpeed }}%</b>/s</label>
        <el-slider v-model="globalSpeed" :min="2" :max="40" :show-tooltip="false" />
      </div>
      <div class="global-row plan">
        <el-select v-model="planId" size="small" placeholder="调度方案">
          <el-option v-for="p in store.dispatchPlans" :key="p.id" :label="p.name" :value="p.id" />
        </el-select>
        <button @click="applyPlan">应用方案</button>
      </div>

      <div v-for="g in store.gates" :key="g.id" class="gate-control" :class="levelClass(g.opening)">
        <div class="gate-title">
          <span class="status-dot" :class="g.moving ? 'info' : g.opening > 0 ? '' : 'warning'" />
          <b>{{ g.id }}</b>
          <span class="level-tag">{{ levelText(g.opening) }}</span>
          <span class="discharge">{{ g.discharge.toFixed(0) }} m³/s</span>
        </div>
        <div class="gate-numbers">
          <span>当前 <b>{{ g.opening.toFixed(0) }}%</b></span>
          <span>目标 <b>{{ g.targetOpening }}%</b></span>
          <span>速度 <input type="number" min="1" max="40" :value="g.speed" @change="setSpeed(g.id, Number(($event.target as HTMLInputElement).value))" /> %/s</span>
        </div>
        <el-slider :model-value="g.targetOpening" :min="0" :max="100" :show-tooltip="false" @change="setTarget(g.id, $event as number)" />
        <div class="gate-actions">
          <button @click="control.openOne(g.id, g.speed)">开启</button>
          <button @click="control.closeOne(g.id, g.speed)">关闭</button>
          <button @click="control.setExact(g.id, 50)">50%</button>
          <span class="state">{{ g.moving ? '启闭中' : g.hoistStatus }}</span>
        </div>
      </div>
      <div class="notice">演示分级：0% 关闭 · 1–20% 小流量 · 20–50% 中等 · 50–80% 大流量 · 80–100% 全开</div>
    </div>
  </div>
</template>

<style scoped>
.gate-panel { position: absolute; right: 10px; top: 112px; width: 318px; max-height: calc(100% - 132px); z-index: 32; display: flex; flex-direction: column; }
.close { margin-left: auto; background: none; border: none; color: #9dc4d9; cursor: pointer; }
.panel-content { overflow-y: auto; padding: 8px 10px; }
.global-row { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
.global-row button, .gate-actions button {
  flex: 1; padding: 4px 6px; font-size: 11px; cursor: pointer;
  color: #cfe8f6; border: 1px solid rgba(86, 165, 210, 0.4);
  background: rgba(18, 60, 88, 0.7); border-radius: 2px; white-space: nowrap;
}
.global-row button:hover, .gate-actions button:hover, .global-row button.active { background: #12618c; border-color: #35d0f5; color: #fff; }
.global-row.second label { font-size: 10px; color: #9fc4d9; white-space: nowrap; }
.global-row.second .el-slider { flex: 1; }
.global-row.plan .el-select { flex: 1; }
.gate-control { padding: 7px 8px; margin-bottom: 7px; background: rgba(12, 42, 64, 0.65); border: 1px solid rgba(80, 155, 195, 0.2); border-left: 2px solid #35d0f5; }
.gate-control.idle { border-left-color: #6f8ea1; }
.gate-control.l1 { border-left-color: #3ddb9a; }
.gate-control.l2 { border-left-color: #ffd166; }
.gate-control.l3 { border-left-color: #ff9f45; }
.gate-control.l4 { border-left-color: #ff5f6d; }
.gate-title { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #dff4ff; }
.gate-title .level-tag { font-size: 10px; color: #8fb6cc; }
.discharge { margin-left: auto; font-family: var(--font-num); color: #6ee7ff; }
.gate-numbers { display: flex; justify-content: space-between; gap: 6px; font-size: 10px; color: #8fb6cc; margin: 4px 0; }
.gate-numbers b { color: #dff4ff; font-family: var(--font-num); }
.gate-numbers input { width: 34px; background: rgba(8, 30, 48, 0.9); border: 1px solid rgba(90,160,200,0.35); color: #dff4ff; font-size: 10px; }
.gate-actions { display: flex; align-items: center; gap: 5px; margin-top: 4px; }
.gate-actions .state { margin-left: auto; font-size: 10px; color: #7fa4ba; }
.notice { font-size: 9px; color: #7fa4ba; line-height: 1.5; }
</style>
