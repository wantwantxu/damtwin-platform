import * as THREE from 'three'
import gsap from 'gsap'
import { watch, type WatchStopHandle } from 'vue'
import { SceneManager } from './core/SceneManager'
import { MaterialManager } from './core/MaterialManager'
import { Terrain, terrainHeight } from './terrain/Terrain'
import { WaterSurface } from './reservoir/WaterSurface'
import { Dam } from './dam/Dam'
import { Spillway } from './dam/Spillway'
import { Buildings } from './buildings/Buildings'
import { Vegetation } from './vegetation/Vegetation'
import { Sky } from './effects/Sky'
import { WaterFlow } from './effects/WaterFlow'
import { MonitorMarkers } from './monitor/MonitorMarkers'
import { LabelManager } from './labels/LabelManager'
import { ViewController } from './controls/ViewController'
import { useReservoirStore, useSceneStore } from '@/stores'
import { getGateControl } from '@/services/gateControl'
import type { ThemeMode, ViewPreset } from '@/types'

const THEME_VIEW: Record<ThemeMode, ViewPreset> = {
  overview: 'panorama',
  hydrology: 'reservoirTop',
  safety: 'damFront',
  flood: 'spillway',
  equipment: 'powerhouse',
  video: 'crest',
}

/** 数字孪生场景总装：PBR 资源、模型构建、数据联动、交互分发、资源释放 */
export class DigitalTwinScene {
  readonly manager: SceneManager
  readonly materials: MaterialManager
  private terrain!: Terrain
  private water!: WaterSurface
  private dam!: Dam
  private spillway!: Spillway
  private buildings!: Buildings
  private vegetation!: Vegetation
  private sky!: Sky
  private flow!: WaterFlow
  private markers!: MonitorMarkers
  private labels = new LabelManager()
  private views!: ViewController
  private gateControl = getGateControl()
  private store = useReservoirStore()
  private sceneStore = useSceneStore()
  private watchers: WatchStopHandle[] = []
  private disposed = false

  constructor(container: HTMLElement) {
    this.manager = new SceneManager(container, (perf) => {
      this.sceneStore.performance = perf
    })
    this.materials = new MaterialManager(this.manager.renderer)
    this.materials.applyEnvironment(this.manager.scene, this.manager.renderer)

    this.sky = new Sky(this.manager.scene, this.manager.sun, this.manager.hemi, this.manager.ambient)
    this.terrain = new Terrain(this.materials)
    this.water = new WaterSurface()
    this.dam = new Dam(this.materials)
    this.spillway = new Spillway(this.store.gates, this.materials, this.dam.concrete)
    this.buildings = new Buildings(this.materials)
    this.vegetation = new Vegetation(this.materials)
    this.flow = new WaterFlow(this.store.gates.map((g) => g.x))
    this.markers = new MonitorMarkers(this.store.monitors)

    const scene = this.manager.scene
    scene.add(this.sky.group)
    scene.add(this.terrain.group)
    scene.add(this.water.group)
    scene.add(this.dam.group)
    scene.add(this.spillway.group)
    scene.add(this.flow.group)
    scene.add(this.buildings.group)
    scene.add(this.vegetation.group)
    scene.add(this.markers.group)
    scene.add(this.labels.group)

    this.buildLabels()
    this.buildDisplays()

    this.manager.registerInteractive([
      this.dam.bodyGroup,
      // 地形网格面数极高且业务侧忽略地形拾取，不加入交互列表以降低 pointermove 求交开销
      ...this.spillway.gates.map((g) => g.group),
      ...this.markers.getInteractive(),
      this.buildings.group,
    ])

    this.views = new ViewController(this.manager.camera, this.manager.controls, this.manager.renderer.domElement)

    // 用渲染循环的时钟驱动 GSAP，避免后台/软件渲染时 ticker 被节流导致闸门动画停滞
    gsap.ticker.remove(gsap.updateRoot)
    this.manager.onUpdate((dt, elapsed) => {
      gsap.updateRoot(elapsed)
      // 防止相机钻入山体或水面以下：拖拽降低视角时把相机抬到地形与水面之上
      const cam = this.manager.camera
      const datum = this.store.reservoirInfo.datum
      const waterY = (cam.position.z < 0
        ? this.store.hydrology.waterLevel
        : this.store.hydrology.downstreamLevel) - datum
      const floor = Math.max(terrainHeight(cam.position.x, cam.position.z) + 12, waterY + 5)
      if (cam.position.y < floor) cam.position.y = floor
      const flowRatio = Math.min(1.5, this.store.totalOutflow / 2400)
      this.spillway.update(dt)
      this.flow.update(dt, flowRatio)
      this.water.update(dt, Math.min(1, flowRatio))
      this.water.setFlowStrength(flowRatio)
      // 水面反射 / 高光随天空与天气同步；水舌落点、水痕带与岸坡湿润带跟随平滑后的水位
      this.water.setAtmosphere(this.sky.atmosphere)
      this.flow.setAtmosphere(this.sky.atmosphere)
      this.flow.setWaterLevel(this.water.downstreamLevelY)
      this.flow.setReservoirLevel(this.water.reservoirLevelY)
      this.dam.setWaterLineLevel(this.water.reservoirLevelY)
      this.terrain.setWaterLevels(this.water.reservoirLevelY, this.water.downstreamLevelY)
      this.vegetation.update(dt, this.manager.camera)
      this.sky.update(dt, this.manager.camera)
      this.markers.update(dt, this.manager.camera, this.sceneStore.layers.labels)
      this.labels.update(this.manager.camera, this.sceneStore.layers.labels)
      this.views.update(dt)
    })

    this.bindWatchers()
    this.bindEvents()
    this.syncAll()
  }

  /** 主场景内的独立展示屏（信息牌） */
  private buildDisplays() {
    const board = new THREE.Group()
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(34, 16, 1.2),
      this.materials.get('metal'),
    )
    board.add(frame)
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(31, 13),
      new THREE.MeshBasicMaterial({ color: 0x1c6f9e, transparent: true, opacity: 0.85 }),
    )
    screen.position.z = 0.7
    board.add(screen)
    for (let i = 0; i < 5; i++) {
      const bar = new THREE.Mesh(
        new THREE.PlaneGeometry(24 - i * 2, 0.7),
        new THREE.MeshBasicMaterial({ color: 0x6fe4ff, transparent: true, opacity: 0.7 - i * 0.1 }),
      )
      bar.position.set(-1, 4 - i * 2.3, 0.8)
      board.add(bar)
    }
    board.position.set(268, terrainHeight(268, -120) + 15, -98)
    board.rotation.y = -0.35
    this.buildings.group.add(board)
  }

  private buildLabels() {
    this.labels.add('dam', '混凝土重力坝', '坝高 110m', [0, 148, -10], 'dam')
    this.store.gates.forEach((g) => {
      this.labels.add(g.id, `闸门 ${g.id}`, `开度 ${g.opening}%`, [g.x, 156, -21], 'gate')
    })
    this.labels.add('powerhouse', '发电厂房', '3×30MW', [145, terrainHeight(145, 115) + 34, 115], 'building')
    this.labels.add('office', '管理办公楼', '', [268, terrainHeight(268, -120) + 40, -120], 'building', true)
    this.labels.add('intake', '进水口塔', '', [128, 128, -92], 'building', true)
    this.labels.add('bridge', '下游交通桥', '', [0, 38, 260], 'building', true)
    this.labels.add('reservoir', '库区水面', '动态水位', [-230, 100, -280], 'water')
  }

  private bindWatchers() {
    this.watchers.push(
      watch(
        () => this.store.hydrology.waterLevel,
        (v) => {
          const y = v - this.store.reservoirInfo.datum
          const downY = this.store.hydrology.downstreamLevel - this.store.reservoirInfo.datum
          this.water.setLevels(y, downY)
        },
      ),
      watch(
        () => this.store.hydrology.downstreamLevel,
        (v) => {
          const downY = v - this.store.reservoirInfo.datum
          this.water.setLevels(this.store.hydrology.waterLevel - this.store.reservoirInfo.datum, downY)
        },
      ),
      watch(
        () => this.store.gates.map((g) => `${g.opening}/${g.discharge}`).join(','),
        () => {
          const openings = this.store.gates.map((g) => g.opening)
          const discharges = this.store.gates.map((g) => g.discharge)
          this.spillway.setOpenings(openings)
          this.flow.setOpenings(openings, discharges)
          this.store.gates.forEach((g) => this.labels.setText(g.id, `开度 ${g.opening.toFixed(0)}%`))
        },
      ),
      watch(
        () => this.store.activeTheme,
        (theme) => {
          this.markers.applyTheme(theme)
          this.labels.applyTheme(theme)
          this.water.setHighlight(theme)
          this.sky.setMood(theme)
          this.store.setView(THEME_VIEW[theme])
        },
      ),
      watch(
        () => this.sceneStore.weather,
        (weather) => {
          this.sky.setWeather(weather)
          this.water.setRain(weather === 'rainy' ? 1 : 0)
        },
      ),
      watch(
        () => this.store.activeView,
        (view) => this.views.goTo(view),
      ),
      watch(
        () => this.store.monitors.map((m) => `${m.id}:${m.value}:${m.status}`).join('|'),
        () => this.markers.updateValues(this.store.monitors),
      ),
      watch(
        () => this.store.selectedId,
        (id) => {
          this.spillway.highlight(id)
          this.markers.setSelected(id)
        },
      ),
      watch(
        () => ({ ...this.sceneStore.layers }),
        (layers) => {
          this.terrain.group.visible = layers.terrain
          this.water.group.visible = layers.water
          this.dam.group.visible = layers.dam
          this.spillway.group.visible = layers.gates
          this.flow.group.visible = layers.flow
          this.buildings.group.visible = layers.buildings
          this.vegetation.group.visible = layers.vegetation
          this.markers.group.visible = layers.monitors
          this.sky.group.visible = layers.sky
          this.labels.setVisible(layers.labels)
          this.markers.setLabelsVisible(layers.labels)
        },
        { deep: true },
      ),
    )
  }

  private bindEvents() {
    this.manager.bus.on<{ kind: string; id: string; point: THREE.Vector3 }>('pick', ({ kind, id }) => {
      if (kind === 'terrain' || kind === 'water') return
      this.store.select(kind as 'gate' | 'monitor' | 'building' | 'equipment' | 'dam', id)
    })
    this.manager.bus.on<{ point: THREE.Vector3 }>('pickDouble', ({ point }) => {
      this.views.focusOn(point)
    })
  }

  /** 首帧同步全部状态 */
  private syncAll() {
    const y = this.store.hydrology.waterLevel - this.store.reservoirInfo.datum
    const downY = this.store.hydrology.downstreamLevel - this.store.reservoirInfo.datum
    this.water.setLevels(y, downY)
    this.flow.setWaterLevel(downY)
    this.flow.setReservoirLevel(y)
    this.dam.setWaterLineLevel(y)
    this.water.setRain(this.sceneStore.weather === 'rainy' ? 1 : 0)
    this.sky.setWeather(this.sceneStore.weather)
    const openings = this.store.gates.map((g) => g.opening)
    this.spillway.setOpenings(openings)
    this.flow.setOpenings(openings, this.store.gates.map((g) => g.discharge))
    this.markers.updateValues(this.store.monitors)
    this.markers.applyTheme(this.store.activeTheme)
    this.labels.applyTheme(this.store.activeTheme)
    this.water.setAtmosphere(this.sky.atmosphere)
    this.flow.setAtmosphere(this.sky.atmosphere)
    this.terrain.setWaterLevels(y, downY)
  }

  goToView(view: ViewPreset) {
    this.store.setView(view)
  }

  toggleFirstPerson() {
    if (this.views.isFirstPerson) this.views.exitFirstPerson()
    else this.views.enterFirstPerson(() => {
      this.sceneStore.firstPerson = false
      this.views.goTo('panorama', 0.8)
    })
    this.sceneStore.firstPerson = this.views.isFirstPerson
  }

  resetView() {
    this.sceneStore.firstPerson = false
    if (this.views.isFirstPerson) this.views.exitFirstPerson()
    this.views.goTo('panorama')
    this.store.setView('panorama')
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.watchers.forEach((w) => w())
    this.gateControl.dispose()
    this.views.dispose()
    this.manager.dispose()
    this.materials.dispose()
    gsap.ticker.add(gsap.updateRoot)
  }
}
