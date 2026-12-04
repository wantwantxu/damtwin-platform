<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import dayjs from 'dayjs'
import { useReservoirStore, useSceneStore } from '@/stores'

const store = useReservoirStore()
const scene = useSceneStore()
const now = ref(dayjs())
let timer = 0

onMounted(() => {
  timer = window.setInterval(() => (now.value = dayjs()), 1000)
})
onBeforeUnmount(() => clearInterval(timer))

defineEmits<{ fullscreen: []; help: [] }>()
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark">
        <svg viewBox="0 0 32 32" width="30" height="30">
          <path d="M3 25h26M6 20l6-8 5 5 6-11 4 7" fill="none" stroke="#49dcff" stroke-width="2" stroke-linejoin="round" />
          <path d="M3 25c4-2 8-2 12 0 4 2 9 2 14 0" fill="none" stroke="#2b91c4" stroke-width="2" />
        </svg>
      </div>
      <div>
        <div class="title">水库大坝数字孪生可视化平台</div>
        <div class="subtitle">RESERVOIR DIGITAL TWIN PLATFORM</div>
      </div>
    </div>

    <div class="center-info">
      <span class="reservoir-name">{{ store.reservoirInfo.name }}</span>
      <span class="divider" />
      <span class="dim">{{ store.reservoirInfo.basin }}</span>
      <span class="divider" />
      <el-tag size="small" type="success" effect="dark" round>{{ store.reservoirInfo.scale }}</el-tag>
    </div>

    <div class="right-info">
      <div class="weather">
        <span class="weather-icon">☁</span>
        <span>多云 26℃</span>
        <span class="dim">· 东南风 2级</span>
      </div>
      <div class="clock">
        <div class="time">{{ now.format('HH:mm:ss') }}</div>
        <div class="date">{{ now.format('YYYY-MM-DD dddd') }}</div>
      </div>
      <div class="run-state" :class="{ paused: !store.running }">
        <span class="status-dot" :class="store.running ? '' : 'warning'" />
        {{ store.running ? '系统运行中' : '模拟已暂停' }}
      </div>
      <span class="demo-badge">{{ store.demoNotice }}</span>
      <el-tooltip content="全屏显示" placement="bottom">
        <button class="icon-btn" @click="$emit('fullscreen')">⛶</button>
      </el-tooltip>
      <el-tooltip content="操作说明" placement="bottom">
        <button class="icon-btn" @click="$emit('help')">?</button>
      </el-tooltip>
      <el-tooltip content="性能信息" placement="bottom">
        <button class="icon-btn" :class="{ active: scene.showPerf }" @click="scene.showPerf = !scene.showPerf">ƒ</button>
      </el-tooltip>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  height: 62px;
  flex: 0 0 62px;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 18px;
  background: linear-gradient(90deg, rgba(7, 28, 48, 0.98), rgba(11, 43, 70, 0.94) 45%, rgba(7, 28, 48, 0.98));
  border-bottom: 1px solid rgba(66, 156, 205, 0.35);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  position: relative;
  z-index: 10;
}
.topbar::after {
  content: ''; position: absolute; bottom: -1px; left: 30%; width: 40%; height: 2px;
  background: linear-gradient(90deg, transparent, #35d0f5, transparent); box-shadow: 0 0 14px #35d0f5;
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 330px; }
.brand-mark { filter: drop-shadow(0 0 8px rgba(73, 220, 255, 0.5)); }
.title { font-size: 20px; font-weight: 700; letter-spacing: 1.5px; color: #eaf8ff; text-shadow: 0 0 18px rgba(64, 190, 240, 0.4); }
.subtitle { font-size: 9px; letter-spacing: 2.4px; color: #5e93b3; margin-top: 1px; }
.center-info { display: flex; align-items: center; gap: 10px; font-size: 12px; }
.reservoir-name { font-size: 15px; font-weight: 700; color: #6ee7ff; }
.divider { width: 1px; height: 14px; background: rgba(110, 170, 205, 0.35); }
.right-info { margin-left: auto; display: flex; align-items: center; gap: 14px; font-size: 12px; }
.weather { display: flex; align-items: center; gap: 5px; }
.weather-icon { font-size: 18px; color: #b9d9ea; }
.clock { text-align: right; }
.time { font-family: var(--font-num); font-size: 19px; font-weight: 700; color: #e6f7ff; letter-spacing: 1px; }
.date { font-size: 10px; color: #7fa4ba; }
.run-state { padding: 4px 9px; border: 1px solid rgba(61, 219, 154, 0.35); border-radius: 2px; color: #6fe6b5; background: rgba(30, 110, 85, 0.16); }
.run-state.paused { color: var(--orange); border-color: rgba(255,181,71,0.4); background: rgba(120,80,20,0.16); }
.icon-btn {
  width: 26px; height: 26px; border: 1px solid rgba(90, 160, 200, 0.35); border-radius: 3px;
  background: rgba(14, 48, 74, 0.7); color: #9dc9df; cursor: pointer; font-size: 14px;
}
.icon-btn:hover, .icon-btn.active { background: #12618c; color: #eaffff; border-color: #35d0f5; }
@media (max-width: 1500px) {
  .title { font-size: 17px; }
  .brand { min-width: 280px; }
  .weather, .demo-badge { display: none; }
  .right-info { gap: 9px; }
}
</style>
