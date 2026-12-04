import * as THREE from 'three'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { MonitorPoint, MonitorType } from '@/types'
import { MONITOR_TYPE_LABEL } from '@/stores/reservoir'

const TYPE_COLORS: Partial<Record<MonitorType, number>> = {
  surfaceDeformation: 0x49d6ff,
  horizontalDisplacement: 0x7b8cff,
  verticalDisplacement: 0x9f7bff,
  seepagePressure: 0x3ad0b0,
  seepageFlow: 0x2fe0c0,
  upliftPressure: 0x4fb0ff,
  crack: 0xffb45c,
  temperature: 0xff7c7c,
  stressStrain: 0xd98bff,
  waterLevel: 0x5ce1ff,
  inflow: 0x6ddc8a,
  outflow: 0xffd166,
  rainfall: 0x8ed8ff,
  downstreamLevel: 0x8ecfff,
}

interface Marker {
  point: MonitorPoint
  group: THREE.Group
  label: CSS2DObject
  labelEl: HTMLDivElement
  material: THREE.MeshStandardMaterial
  ring: THREE.Mesh
}

/** 三维监测点 + 浮动数值标签（统一管理，距离控制显示） */
export class MonitorMarkers {
  readonly group = new THREE.Group()
  private markers: Marker[] = []
  private time = 0
  private compactLabels = false

  constructor(points: MonitorPoint[]) {
    this.group.name = '监测点与测点标签'
    points.forEach((p) => {
      const color = TYPE_COLORS[p.type] ?? 0x5ce1ff
      const g = new THREE.Group()
      g.position.set(...p.position)
      g.userData.pickId = p.id
      g.userData.pickKind = 'monitor'

      const material = new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 1.4, roughness: 0.3,
      })
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), material)
      g.add(sphere)
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 7, 6),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5 }),
      )
      stem.position.y = 4.6
      g.add(stem)
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.3, 20), ringMat)
      ring.rotation.x = -Math.PI / 2
      g.add(ring)

      const el = document.createElement('div')
      el.className = `twin-label monitor-label ${p.category}`
      const name = document.createElement('span')
      name.className = 'twin-label-name'
      name.textContent = MONITOR_TYPE_LABEL[p.type]
      const value = document.createElement('span')
      value.className = 'twin-label-value'
      value.textContent = `${p.value} ${p.unit}`
      el.append(name, value)
      const label = new CSS2DObject(el)
      label.position.set(0, 11, 0)
      label.center.set(0.5, 1)
      g.add(label)

      this.group.add(g)
      this.markers.push({ point: p, group: g, label, labelEl: el, material, ring })
    })
  }

  updateValues(points: MonitorPoint[]) {
    points.forEach((p) => {
      const m = this.markers.find((x) => x.point.id === p.id)
      if (!m) return
      m.point = p
      const valueEl = m.labelEl.querySelector('.twin-label-value')
      if (valueEl) valueEl.textContent = `${p.value} ${p.unit}`
      const color = TYPE_COLORS[p.type] ?? 0x5ce1ff
      m.material.color.setHex(p.status === 'danger' ? 0xff4d4d : p.status === 'warning' ? 0xffb45c : color)
      m.material.emissive.copy(m.material.color)
      m.labelEl.dataset.status = p.status
    })
  }

  /** 专题模式：显示对应类别测点 */
  applyTheme(theme: string) {
    // 总览与视频专题不显示测点标签（数值在右侧面板可查），把画面留给三维场景
    this.compactLabels = theme === 'overview' || theme === 'video'
    this.markers.forEach((m) => {
      let visible = true
      if (theme === 'safety') visible = m.point.category === 'safety'
      else if (theme === 'hydrology') visible = m.point.category === 'hydrology'
      else if (theme === 'flood') visible = ['hydrology', 'gate'].includes(m.point.category) || ['waterLevel', 'inflow', 'outflow', 'downstreamLevel'].includes(m.point.type)
      else if (theme === 'equipment') visible = false
      else if (theme === 'video') visible = false
      m.group.visible = visible
    })
  }

  setLabelsVisible(visible: boolean) {
    this.markers.forEach((m) => (m.label.visible = visible))
  }

  setSelected(id: string | null) {
    this.markers.forEach((m) => {
      m.material.emissiveIntensity = m.point.id === id ? 3 : 1.4
      m.ring.scale.setScalar(m.point.id === id ? 1.5 : 1)
    })
  }

  update(dt: number, camera: THREE.Camera, labelsOn: boolean) {
    this.time += dt
    this.markers.forEach((m, i) => {
      if (!m.group.visible) return
      m.ring.rotation.z += dt * 0.6
      const pulse = 1 + Math.sin(this.time * 2.4 + i) * 0.12
      m.ring.scale.setScalar(pulse * (m.point.id ? 1 : 1))
      const dist = camera.position.distanceTo(m.group.position)
      const limit = m.point.category === 'safety' ? 430 : 560
      m.label.visible = labelsOn && dist < limit && !this.compactLabels
    })
  }

  getInteractive() {
    return this.markers.map((m) => m.group)
  }

  /** 供弹窗展示的类型中文名 */
  typeLabel(type: MonitorType) {
    return MONITOR_TYPE_LABEL[type]
  }
}
