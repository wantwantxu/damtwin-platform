<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import dayjs from 'dayjs'
import type { ChartSeries } from '@/types'

const props = withDefaults(defineProps<{
  title: string
  series: ChartSeries[]
  height?: number
  range?: number
  unit?: string
  area?: boolean
  bar?: boolean
  showLegend?: boolean
}>(), { height: 150, range: 24, area: true, bar: false, showLegend: true })

const el = ref<HTMLDivElement>()
let chart: echarts.ECharts | null = null
let observer: ResizeObserver | null = null

function render() {
  if (!chart) return
  const cutoff = dayjs().subtract(props.range, 'hour').valueOf()
  const option: echarts.EChartsOption = {
    animation: false,
    backgroundColor: 'transparent',
    grid: { left: 44, right: 14, top: props.showLegend && props.series.length > 1 ? 28 : 14, bottom: 22 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(8,28,44,0.94)',
      borderColor: 'rgba(80,170,215,0.4)',
      textStyle: { color: '#d9ecf8', fontSize: 11 },
      axisPointer: { type: 'line', lineStyle: { color: 'rgba(90,190,230,0.4)' } },
      formatter: (params: unknown) => {
        const arr = params as { axisValue: number; marker: string; seriesName: string; value: [number, number] }[]
        if (!arr?.length) return ''
        return arr.map((p) => `${dayjs(p.axisValue).format('HH:mm')}<br/>${p.marker} ${p.seriesName}: <b>${Number(p.value[1]).toFixed(2)}</b>`).join('&nbsp;&nbsp;')
      },
    },
    legend: {
      show: props.showLegend && props.series.length > 1,
      top: 0, right: 4, itemWidth: 12, itemHeight: 7,
      textStyle: { color: '#8fb3c9', fontSize: 10 },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: 'rgba(100,160,195,0.3)' } },
      axisLabel: { color: '#7798ad', fontSize: 10, formatter: (v: number) => dayjs(v).format('HH:mm') },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLabel: { color: '#7798ad', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(90,150,185,0.12)' } },
      name: props.unit ?? '',
      nameTextStyle: { color: '#7798ad', fontSize: 10 },
    },
    series: props.series.map((s) => ({
      name: s.name,
      type: props.bar ? 'bar' : 'line',
      smooth: !props.bar,
      showSymbol: false,
      lineStyle: { width: 1.7, color: s.color },
      itemStyle: { color: s.color },
      areaStyle: props.area && !props.bar ? {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: `${s.color}55` },
          { offset: 1, color: `${s.color}00` },
        ]),
      } : undefined,
      data: s.data.filter((d) => d[0] >= cutoff),
    })),
  }
  chart.setOption(option, true)
}

onMounted(() => {
  if (!el.value) return
  chart = echarts.init(el.value, undefined, { renderer: 'canvas' })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(el.value)
  render()
})

watch(() => [props.series, props.range], render, { deep: true })

onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div class="chart-box">
    <div class="chart-title">{{ title }}</div>
    <div ref="el" class="chart-canvas" :style="{ height: height + 'px' }" />
  </div>
</template>

<style scoped>
.chart-box { width: 100%; }
.chart-title { font-size: 11px; color: #9fc4d9; margin-bottom: 2px; padding-left: 2px; }
.chart-canvas { width: 100%; }
</style>
