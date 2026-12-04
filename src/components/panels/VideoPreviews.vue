<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import dayjs from 'dayjs'
import { useReservoirStore } from '@/stores'

const store = useReservoirStore()
const now = ref(dayjs())
let timer = 0
onMounted(() => (timer = window.setInterval(() => (now.value = dayjs()), 1000)))
onBeforeUnmount(() => clearInterval(timer))

const cameras = computed(() => [
  { id: 'CAM-01', name: '坝顶全景', pos: '坝顶 0+180' },
  { id: 'CAM-02', name: '溢洪道', pos: '闸室上游' },
  { id: 'CAM-03', name: '下游河道', pos: '消力池出口' },
])
</script>

<template>
  <div v-if="store.activeTheme === 'video'" class="video-previews">
    <div v-for="(cam, i) in cameras" :key="cam.id" class="video-preview">
      <div class="video-head">
        <span class="rec">● REC</span>
        <span>{{ cam.id }} {{ cam.name }}</span>
      </div>
      <div class="video-screen" :class="`screen-${i}`">
        <div class="scanline" />
        <div class="video-grid" />
        <div class="video-scene">
          <div class="v-sky" />
          <div class="v-mountain" />
          <div class="v-dam" />
          <div class="v-water" />
        </div>
        <div class="video-ts">{{ now.format('YYYY-MM-DD HH:mm:ss') }}</div>
        <div class="video-pos">{{ cam.pos }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.video-previews {
  position: absolute; left: 52px; bottom: 52px; display: flex; gap: 8px; z-index: 6;
}
.video-preview { width: 152px; background: rgba(5, 20, 34, 0.9); border: 1px solid rgba(74, 180, 220, 0.45); }
.video-head { display: flex; justify-content: space-between; padding: 3px 6px; font-size: 9px; color: #9dc8dd; background: rgba(18, 60, 88, 0.6); }
.rec { color: #ff5f6d; animation: blink 1.4s infinite; }
.video-screen { position: relative; height: 88px; overflow: hidden; background: #0b2333; }
.video-scene { position: absolute; inset: 0; }
.v-sky { position: absolute; inset: 0; background: linear-gradient(#173b56, #2d647f); }
.v-mountain { position: absolute; bottom: 32%; width: 100%; height: 42%; background: #2d4a4a; clip-path: polygon(0 100%, 18% 38%, 35% 72%, 58% 20%, 78% 62%, 100% 30%, 100% 100%); }
.v-dam { position: absolute; bottom: 24%; left: 18%; width: 64%; height: 24%; background: repeating-linear-gradient(90deg, #9fb0b8 0 10px, #8697a0 10px 11px); transform: perspective(80px) rotateX(8deg); }
.v-water { position: absolute; bottom: 0; width: 100%; height: 26%; background: linear-gradient(#1e6e8c, #0d3b55); animation: ripple 4s linear infinite; }
.scanline { position: absolute; inset: 0; z-index: 3; background: repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 3px); pointer-events: none; }
.scanline::after { content:''; position:absolute; left:0; right:0; height:12px; background:rgba(120,220,255,0.12); animation: scan 3s linear infinite; }
.video-grid { position: absolute; inset: 0; z-index: 2; background: linear-gradient(90deg, transparent 49.7%, rgba(255,255,255,0.13) 50%, transparent 50.3%), linear-gradient(0deg, transparent 49.7%, rgba(255,255,255,0.13) 50%, transparent 50.3%); }
.video-ts { position: absolute; top: 4px; right: 5px; z-index: 4; font-size: 8px; color: #dff4ff; text-shadow: 0 1px 2px #000; }
.video-pos { position: absolute; bottom: 4px; left: 5px; z-index: 4; font-size: 8px; color: #dff4ff; text-shadow: 0 1px 2px #000; }
.screen-1 .v-dam { left: 30%; width: 40%; height: 34%; }
.screen-2 .v-dam { left: 8%; width: 84%; height: 14%; bottom: 34%; }
@keyframes blink { 50% { opacity: 0.25; } }
@keyframes scan { from { top: -12px; } to { top: 100%; } }
@keyframes ripple { 50% { filter: brightness(1.25); } }
@media (max-width: 1500px) { .video-preview { width: 120px; } .video-screen { height: 72px; } }
</style>
