<script setup lang="ts">
import { computed, ref } from 'vue'
import { useReservoirStore, useSceneStore, THEME_LABEL, VIEW_LABEL } from '@/stores'
import type { ThemeMode, ViewPreset, WeatherMode } from '@/types'

const emit = defineEmits<{
  view: [view: ViewPreset]
  reset: []
  firstPerson: []
}>()

const store = useReservoirStore()
const scene = useSceneStore()
const themes = Object.keys(THEME_LABEL) as ThemeMode[]
const views = Object.keys(VIEW_LABEL) as ViewPreset[]

type LayerKey = keyof typeof scene.layers
const layerNames: Record<LayerKey, string> = {
  terrain: '山体地形', water: '动态水面', dam: '大坝主体', gates: '闸门与溢洪道',
  buildings: '水工建筑物', vegetation: '植被环境', monitors: '监测设备', labels: '空间标签',
  flow: '泄洪水舌', sky: '天空云层',
}
const layerKeys = Object.keys(layerNames) as LayerKey[]

const weatherOptions: { label: string; value: WeatherMode }[] = [
  { label: '晴天', value: 'sunny' }, { label: '阴天', value: 'cloudy' },
  { label: '雨天', value: 'rainy' }, { label: '傍晚', value: 'dusk' },
]
const fpsColor = computed(() => scene.performance.fps >= 45 ? '#3ddb9a' : scene.performance.fps >= 25 ? '#ffb547' : '#ff5f6d')
const showLayers = ref(false)
</script>

<template>
  <div class="toolbar">
    <div class="toolbar-row">
      <!-- 专题模式 -->
      <div class="theme-bar glass-panel">
        <span class="bar-label">专题模式</span>
        <button
          v-for="t in themes" :key="t"
          :class="{ active: store.activeTheme === t }"
          @click="store.setTheme(t)"
        >{{ THEME_LABEL[t] }}</button>
      </div>

      <!-- 视角快捷 -->
      <div class="view-bar glass-panel">
        <span class="bar-label">快捷视角</span>
        <el-dropdown trigger="click" @command="emit('view', $event)">
          <button class="dropdown-btn">{{ VIEW_LABEL[store.activeView] }} <span>▾</span></button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="v in views" :key="v" :command="v">{{ VIEW_LABEL[v] }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <button class="small-btn" title="恢复默认视角" @click="emit('reset')">⟲</button>
        <button class="small-btn" :class="{ active: scene.firstPerson }" title="第一人称漫游 (WASD)" @click="emit('firstPerson')">👁</button>
        <button class="small-btn" :class="{ active: showLayers }" title="图层控制" @click="showLayers = !showLayers">☰</button>
        <button class="small-btn" :class="{ active: scene.gatePanelOpen }" title="闸门调度控制台" @click="scene.gatePanelOpen = !scene.gatePanelOpen">闸</button>

        <!-- 图层控制 -->
        <div v-if="showLayers" class="layer-panel glass-panel">
          <div class="layer-head">场景对象显示控制</div>
          <label v-for="key in layerKeys" :key="key">
            <el-checkbox v-model="scene.layers[key]" size="small" />
            <span>{{ layerNames[key] }}</span>
          </label>
        </div>
      </div>

      <!-- 环境模式 -->
      <div class="weather-bar glass-panel">
        <span class="bar-label">环境</span>
        <button v-for="w in weatherOptions" :key="w.value" :class="{ active: scene.weather === w.value }" @click="scene.weather = w.value">{{ w.label }}</button>
      </div>
    </div>

    <!-- 操作提示 -->
    <div class="hint-bar">
      <span>左键旋转</span><span>滚轮缩放</span><span>右键平移</span><span>双击聚焦</span><span>点击设备查看信息</span>
    </div>

    <!-- 性能面板 -->
    <div v-if="scene.showPerf" class="perf glass-panel">
      <div class="perf-title">渲染性能</div>
      <div><span>FPS</span><b :style="{ color: fpsColor }">{{ scene.performance.fps }}</b></div>
      <div><span>Draw Calls</span><b>{{ scene.performance.drawCalls }}</b></div>
      <div><span>Triangles</span><b>{{ scene.performance.triangles.toLocaleString() }}</b></div>
      <div><span>Geometries</span><b>{{ scene.performance.geometries }}</b></div>
      <div><span>Textures</span><b>{{ scene.performance.textures }}</b></div>
    </div>

    <div v-if="scene.firstPerson" class="fp-hint">漫游模式：WASD 移动 · Q/E 升降 · Shift 加速 · 鼠标转向 · ESC 退出</div>
  </div>
</template>

<style scoped>
.toolbar { position: absolute; inset: 0; pointer-events: none; z-index: 5; }
.toolbar > * { pointer-events: auto; }
/* 工具条整体居中悬浮在顶栏下方，避免与左右悬浮面板互相遮挡 */
.toolbar-row {
  position: absolute; top: 70px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: flex-start; justify-content: center; flex-wrap: wrap; gap: 8px;
  max-width: calc(100% - 24px); pointer-events: none;
}
.toolbar-row > * { pointer-events: auto; }
.theme-bar, .view-bar, .weather-bar { position: relative; display: flex; align-items: center; gap: 3px; padding: 5px 7px; }
.weather-bar button { border: 1px solid transparent; background: transparent; color: #9fc2d7; font-size: 10px; padding: 3px 8px; cursor: pointer; border-radius: 2px; }
.weather-bar button:hover { color: #eaffff; background: rgba(40, 120, 165, 0.3); }
.weather-bar button.active { color: #eaffff; border-color: #35d0f5; background: rgba(24, 120, 170, 0.7); }
.bar-label { font-size: 10px; color: #77a6c1; margin-right: 5px; white-space: nowrap; }
.theme-bar button {
  border: 1px solid transparent; background: transparent; color: #9fc2d7;
  font-size: 11px; padding: 4px 9px; cursor: pointer; border-radius: 2px; white-space: nowrap;
}
.theme-bar button:hover { color: #eaffff; background: rgba(40, 120, 165, 0.3); }
.theme-bar button.active {
  color: #eaffff; border-color: #35d0f5; background: linear-gradient(180deg, rgba(24, 120, 170, 0.85), rgba(12, 70, 110, 0.75));
  box-shadow: 0 0 12px rgba(53, 208, 245, 0.3);
}
.dropdown-btn {
  background: rgba(16, 54, 82, 0.7); border: 1px solid rgba(86, 165, 210, 0.35);
  color: #d2e9f7; font-size: 11px; padding: 4px 9px; cursor: pointer; border-radius: 2px; white-space: nowrap;
}
.dropdown-btn span { color: #5dc8ee; margin-left: 4px; }
.small-btn {
  width: 25px; height: 25px; border: 1px solid rgba(86, 165, 210, 0.3);
  background: rgba(16, 54, 82, 0.7); color: #a8cde2; cursor: pointer; border-radius: 2px; font-size: 13px;
}
.small-btn:hover, .small-btn.active { background: #12618c; color: #fff; border-color: #35d0f5; }
.layer-panel { position: absolute; right: 0; top: calc(100% + 6px); width: 156px; padding: 8px 10px; z-index: 6; }
.layer-head { font-size: 11px; color: #7dc2e4; margin-bottom: 6px; padding-bottom: 5px; border-bottom: 1px solid rgba(90,160,200,0.2); }
.layer-panel label { display: flex; align-items: center; gap: 7px; font-size: 11px; color: #b7d2e3; padding: 3px 0; cursor: pointer; }
.hint-bar {
  position: absolute; bottom: 52px; left: 50%; transform: translateX(-50%);
  display: flex; gap: 14px; font-size: 10px; color: #8fb6cc; white-space: nowrap;
  background: rgba(6, 22, 38, 0.6); border: 1px solid rgba(80, 150, 190, 0.2);
  padding: 5px 12px; border-radius: 2px;
}
.hint-bar span::before { content: '· '; color: #35d0f5; }
.perf { position: absolute; right: 12px; bottom: 52px; width: 150px; padding: 8px 10px; font-size: 10px; }
.perf-title { color: #7dc2e4; margin-bottom: 6px; font-size: 11px; }
.perf div:not(.perf-title) { display: flex; justify-content: space-between; padding: 2px 0; color: #8fb0c4; }
.perf b { font-family: var(--font-num); color: #dff4ff; }
.fp-hint {
  position: absolute; bottom: 90px; left: 50%; transform: translateX(-50%);
  background: rgba(6, 22, 38, 0.85); border: 1px solid #35d0f5; color: #9fe8ff;
  padding: 6px 14px; font-size: 11px; border-radius: 2px;
}
@media (max-width: 1500px) {
  .theme-bar button { padding: 4px 6px; font-size: 10px; }
  .hint-bar { gap: 8px; font-size: 9px; }
}
</style>
