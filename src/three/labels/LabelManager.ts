import * as THREE from 'three'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'

interface TwinLabel {
  id: string
  category: 'dam' | 'gate' | 'building' | 'water' | 'equipment'
  object: CSS2DObject
  el: HTMLDivElement
  anchor: THREE.Vector3
  /** 次要标签：只在对应专题或拉近后显示，总览不占位 */
  minor: boolean
  /** 当前专题下是否允许显示 */
  themed: boolean
}

/** 工程构筑物空间标签（区别于监测点标签） */
export class LabelManager {
  readonly group = new THREE.Group()
  private labels: TwinLabel[] = []
  private layerOn = true

  add(
    id: string,
    title: string,
    subtitle: string,
    position: [number, number, number],
    category: TwinLabel['category'],
    minor = false,
  ) {
    const el = document.createElement('div')
    el.className = `twin-label structure-label ${category}`
    const t = document.createElement('span')
    t.className = 'twin-label-name'
    t.textContent = title
    el.append(t)
    if (subtitle) {
      const s = document.createElement('span')
      s.className = 'twin-label-value'
      s.textContent = subtitle
      el.append(s)
    }
    const object = new CSS2DObject(el)
    object.position.set(0, 0, 0)
    object.center.set(0.5, 1)
    const anchor = new THREE.Vector3(...position)
    const holder = new THREE.Group()
    holder.position.copy(anchor)
    holder.add(object)
    this.group.add(holder)
    this.labels.push({ id, category, object, el, anchor, minor, themed: true })
  }

  setText(id: string, subtitle: string) {
    const label = this.labels.find((l) => l.id === id)
    if (!label) return
    const el = label.el.querySelector('.twin-label-value')
    if (el) el.textContent = subtitle
  }

  /**
   * 专题模式：只保留与专题相关的标签。
   * 注意：CSS2DRenderer 每帧会重写 element.style.display，因此必须通过 object.visible 控制，
   * 直接改 DOM 样式会被渲染器覆盖。
   */
  applyTheme(theme: string) {
    this.labels.forEach((l) => {
      if (theme === 'hydrology') l.themed = l.category === 'water' || l.category === 'dam'
      else if (theme === 'safety') l.themed = l.category === 'dam' || (l.category === 'building' && !l.minor)
      else if (theme === 'flood') l.themed = l.category === 'gate' || l.category === 'water'
      else if (theme === 'equipment') l.themed = l.category === 'building' || l.category === 'equipment'
      else if (theme === 'video') l.themed = l.category === 'building'
      // 总览：只保留大坝、库区与厂房三处主标签，其余让位给三维画面
      else l.themed = l.category === 'dam' || l.category === 'water' || (l.category === 'building' && !l.minor)
    })
  }

  setVisible(visible: boolean) {
    this.layerOn = visible
  }

  update(camera: THREE.Camera, labelsOn: boolean) {
    this.labels.forEach((l) => {
      const limit = l.minor ? 520 : 950
      l.object.visible = this.layerOn && labelsOn && l.themed && camera.position.distanceTo(l.anchor) < limit
    })
  }
}
