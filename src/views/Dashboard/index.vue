<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { ElMessage } from 'element-plus'
import { useReservoirStore, useSceneStore } from '@/stores'
import { DigitalTwinScene } from '@/three/DigitalTwinScene'
import type { ViewPreset } from '@/types'
import TopBar from '@/components/panels/TopBar.vue'
import LeftPanel from '@/components/panels/LeftPanel.vue'
import RightPanel from '@/components/panels/RightPanel.vue'
import BottomPanel from '@/components/panels/BottomPanel.vue'
import SceneToolbar from '@/components/panels/SceneToolbar.vue'
import VideoPreviews from '@/components/panels/VideoPreviews.vue'
import GateControlPanel from '@/components/panels/GateControlPanel.vue'
import EntityDialog from '@/components/dialogs/EntityDialog.vue'

const store = useReservoirStore()
const sceneStore = useSceneStore()
const container = ref<HTMLDivElement>()
const helpVisible = ref(false)
let twin: DigitalTwinScene | null = null
let timer = 0

onMounted(() => {
  store.init()
  if (!container.value) return
  try {
    twin = new DigitalTwinScene(container.value)
    if (import.meta.env.DEV) {
      // 开发环境保留场景引用，便于浏览器内检查三维状态；生产构建不暴露内部对象
      ;(window as unknown as { __twin?: DigitalTwinScene; __THREE?: typeof THREE }).__twin = twin
      ;(window as unknown as { __THREE?: typeof THREE }).__THREE = THREE
    }
  } catch (error) {
    console.error('三维场景初始化失败', error)
    ElMessage.error('三维场景初始化失败，请检查浏览器 WebGL 支持')
  }
  timer = window.setInterval(() => store.tick(), 2000)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})

onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  twin?.dispose()
  twin = null
})

function onFullscreenChange() {
  sceneStore.isFullscreen = !!document.fullscreenElement
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => ElMessage.warning('浏览器不支持全屏'))
}

function goToView(view: ViewPreset) {
  twin?.goToView(view)
}
</script>

<template>
  <div class="dashboard" :class="{ 'bottom-open': !sceneStore.bottomCollapsed }">
    <!-- 三维数字孪生场景铺满整个视口，其余面板全部悬浮其上 -->
    <section class="scene-area">
      <div ref="container" class="scene-container" />
      <SceneToolbar
        @view="goToView"
        @reset="twin?.resetView()"
        @first-person="twin?.toggleFirstPerson()"
      />
      <VideoPreviews />
      <GateControlPanel />
      <div class="scene-caption">
        <span class="status-dot" /> 三维数字孪生场景 · 程序化建模 · 实时数据联动
      </div>
    </section>

    <div class="topbar-float">
      <TopBar @fullscreen="toggleFullscreen" @help="helpVisible = true" />
    </div>
    <LeftPanel />
    <RightPanel />
    <BottomPanel />
    <EntityDialog />

    <el-dialog v-model="helpVisible" title="操作说明" width="520px" align-center>
      <div class="help">
        <h4>三维场景操作</h4>
        <ul>
          <li>鼠标左键拖拽：旋转场景；滚轮：缩放；右键拖拽：平移</li>
          <li>单击大坝 / 闸门 / 监测点 / 建筑物：弹出详情窗口</li>
          <li>双击场景对象：镜头平滑聚焦到该对象</li>
          <li>顶部「快捷视角」可切换全景、坝顶、溢洪道、下游、厂房、库区俯视等视角</li>
          <li>「👁」进入第一人称漫游：WASD 移动，Q/E 升降，Shift 加速，鼠标转向，ESC 退出</li>
          <li>「☰」可显示 / 隐藏地形、水面、坝体、闸门、植被、标签等场景对象</li>
          <li>「闸」打开闸门调度控制台，可设置目标开度、启闭速度与调度方案，观察泄洪全过程</li>
          <li>「环境」可切换晴天、阴天、雨天、傍晚，光照、天空、雾与水面同步变化</li>
        </ul>
        <h4>业务功能</h4>
        <ul>
          <li>点击闸门可调节开度，三维闸门、泄洪水舌与出库流量同步变化</li>
          <li>底部可切换 1/6/24 小时时间范围，并模拟洪水过程</li>
          <li>左侧指标、右侧监测与预警均由本地演示数据定时驱动</li>
        </ul>
        <p class="warning">本系统所有数据均为本地算法生成的演示数据，不代表任何真实水库的实测值，不得用于工程决策。</p>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 三维场景全屏铺满，面板全部悬浮 */
.dashboard { position: relative; width: 100%; height: 100%; overflow: hidden; background: #061422; --bottom-h: 0px; }
.dashboard.bottom-open { --bottom-h: 196px; }
.scene-area { position: absolute; inset: 0; overflow: hidden; background: #0a1b30; }
.scene-container { position: absolute; inset: 0; }
.topbar-float { position: absolute; top: 0; left: 0; right: 0; z-index: 20; }
.scene-caption {
  position: absolute; left: 12px; bottom: 10px; z-index: 5;
  font-size: 10px; color: #8fb6cc; pointer-events: none;
  background: rgba(6, 22, 38, 0.5); padding: 3px 8px; border-radius: 2px;
}
.help { font-size: 12px; color: #b7d2e3; line-height: 1.8; }
.help h4 { color: #6ee7ff; margin: 10px 0 4px; }
.help ul { margin: 0; padding-left: 18px; }
.warning { color: #ffb547; margin-top: 12px; font-size: 11px; }
</style>
