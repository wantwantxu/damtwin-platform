import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { WeatherMode } from '@/types'

export interface LayerVisibility {
  terrain: boolean
  water: boolean
  dam: boolean
  gates: boolean
  buildings: boolean
  vegetation: boolean
  monitors: boolean
  labels: boolean
  flow: boolean
  sky: boolean
}

export interface PerformanceInfo {
  fps: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
}

export const useSceneStore = defineStore('scene', () => {
  const layers = ref<LayerVisibility>({
    terrain: true,
    water: true,
    dam: true,
    gates: true,
    buildings: true,
    vegetation: true,
    monitors: true,
    labels: true,
    flow: true,
    sky: true,
  })
  const performance = ref<PerformanceInfo>({ fps: 60, drawCalls: 0, triangles: 0, geometries: 0, textures: 0 })
  const firstPerson = ref(false)
  const showPerf = ref(false)
  const isFullscreen = ref(false)
  const leftCollapsed = ref(true)
  const rightCollapsed = ref(true)
  const bottomCollapsed = ref(true)
  const bottomTab = ref<'level' | 'flow' | 'storage' | 'safety'>('level')
  const timeRange = ref<1 | 6 | 24>(24)
  const layerPanelOpen = ref(false)
  const gatePanelOpen = ref(false)
  const weather = ref<WeatherMode>('sunny')
  const helpOpen = ref(false)
  const watermark = ref('演示数据 · 非真实监测值')

  function toggleLayer(key: keyof LayerVisibility) {
    layers.value[key] = !layers.value[key]
  }

  function setAllLayers(value: boolean) {
    Object.keys(layers.value).forEach((k) => {
      layers.value[k as keyof LayerVisibility] = value
    })
  }

  return {
    layers, performance, firstPerson, showPerf, isFullscreen,
    leftCollapsed, rightCollapsed, bottomCollapsed,
    bottomTab, timeRange, layerPanelOpen, gatePanelOpen, weather, helpOpen, watermark,
    toggleLayer, setAllLayers,
  }
})
