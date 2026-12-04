import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { PerformanceInfo } from '@/stores/scene'
import { EventBus, sceneBus, type PickPayload } from './EventBus'

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer
  readonly labelRenderer: CSS2DRenderer
  readonly controls: OrbitControls
  readonly composer: EffectComposer
  readonly clock = new THREE.Clock()
  readonly bus: EventBus = sceneBus
  readonly sun: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight
  readonly ambient: THREE.AmbientLight

  private container: HTMLElement
  private resizeObserver: ResizeObserver
  private updateCallbacks: ((dt: number, elapsed: number) => void)[] = []
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private downPos = { x: 0, y: 0 }
  private dragging = false
  private lastHover = 0
  private interactive: THREE.Object3D[] = []
  private frameId = 0
  private frames = 0
  private fpsTime = 0
  private disposed = false
  private onPerf?: (info: PerformanceInfo) => void

  constructor(container: HTMLElement, onPerf?: (info: PerformanceInfo) => void) {
    this.container = container
    this.onPerf = onPerf
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)

    this.camera = new THREE.PerspectiveCamera(48, width / height, 1, 6000)
    this.camera.position.set(180, 225, 510)

    // preserveDrawingBuffer 保证掉帧时画布保留上一帧，避免拖拽旋转时短暂黑屏
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.setSize(width, height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.outline = 'none'
    container.appendChild(this.renderer.domElement)

    this.labelRenderer = new CSS2DRenderer()
    this.labelRenderer.setSize(width, height)
    const labelDom = this.labelRenderer.domElement
    labelDom.style.position = 'absolute'
    labelDom.style.top = '0'
    labelDom.style.left = '0'
    labelDom.style.pointerEvents = 'none'
    labelDom.style.zIndex = '4'
    container.appendChild(labelDom)

    this.scene.background = new THREE.Color(0x0a1b30)
    this.scene.fog = new THREE.FogExp2(0x0c2138, 0.00052)

    // 光照
    this.hemi = new THREE.HemisphereLight(0x9ec9ff, 0x1a2c3c, 1.05)
    this.scene.add(this.hemi)
    this.ambient = new THREE.AmbientLight(0x40618a, 0.38)
    this.scene.add(this.ambient)
    this.scene.userData.setExposure = (v: number) => {
      this.renderer.toneMappingExposure = v
    }
    this.sun = new THREE.DirectionalLight(0xffe9c4, 1.7)
    this.sun.position.set(-380, 520, 320)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.camera.near = 50
    this.sun.shadow.camera.far = 1600
    this.sun.shadow.camera.left = -620
    this.sun.shadow.camera.right = 620
    this.sun.shadow.camera.top = 620
    this.sun.shadow.camera.bottom = -620
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.6
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)
    this.sun.target.position.set(0, 40, 0)

    // 控制器
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 78, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07
    this.controls.minDistance = 55
    this.controls.maxDistance = 1700
    this.controls.maxPolarAngle = Math.PI * 0.495
    this.controls.screenSpacePanning = true
    this.controls.update()

    // 后期处理
    // 只保留渲染与输出通道：UnrealBloomPass 在坝面高光等极端亮度下
    // 会把 NaN 扩散到整帧，导致拖拽旋转时出现全黑画面。
    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new OutputPass())

    this.bindInteraction()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.animate()
  }

  /** 注册可拾取对象 */
  registerInteractive(objects: THREE.Object3D[]) {
    objects.forEach((o) => {
      if (!this.interactive.includes(o)) this.interactive.push(o)
    })
  }

  clearInteractive() {
    this.interactive = []
  }

  onUpdate(cb: (dt: number, elapsed: number) => void) {
    this.updateCallbacks.push(cb)
    return () => {
      this.updateCallbacks = this.updateCallbacks.filter((f) => f !== cb)
    }
  }

  private bindInteraction() {
    const dom = this.renderer.domElement
    dom.addEventListener('pointerdown', (e) => {
      this.downPos = { x: e.clientX, y: e.clientY }
      if (e.button === 0) this.dragging = true
    })
    dom.addEventListener('pointerup', (e) => {
      this.dragging = false
      const dist = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y)
      if (dist > 5 || e.button !== 0) return
      const hit = this.pick(e)
      if (hit) this.bus.emit('pick', hit)
      else this.bus.emit('pickEmpty', null)
    })
    dom.addEventListener('pointercancel', () => { this.dragging = false })
    window.addEventListener('blur', this.onWindowBlur)
    dom.addEventListener('dblclick', (e) => {
      const hit = this.pick(e)
      if (hit) this.bus.emit('pickDouble', hit)
    })
    dom.addEventListener('pointermove', (e) => {
      // 拖拽期间禁止射线拾取：地形与实例化植被的求交开销很大，
      // 会阻塞 requestAnimationFrame，造成画面卡顿甚至短暂黑屏。
      if (this.dragging) {
        dom.style.cursor = 'grabbing'
        return
      }
      const now = performance.now()
      if (now - this.lastHover < 90) return
      this.lastHover = now
      const hit = this.pick(e)
      dom.style.cursor = hit ? 'pointer' : 'grab'
      this.bus.emit('hover', hit)
    })
  }

  private onWindowBlur = () => { this.dragging = false }

  private pick(e: PointerEvent | MouseEvent): PickPayload | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.interactive, true)
    if (!hits.length) return null
    let obj: THREE.Object3D | null = hits[0].object
    while (obj && !(obj.userData && obj.userData.pickId)) obj = obj.parent
    if (!obj) return null
    return {
      object: obj,
      kind: String(obj.userData.pickKind ?? 'unknown'),
      id: String(obj.userData.pickId),
      point: hits[0].point.clone(),
    }
  }

  resize() {
    if (this.disposed) return
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    this.composer.setSize(width, height)
    this.labelRenderer.setSize(width, height)
  }

  private animate = () => {
    if (this.disposed) return
    this.frameId = requestAnimationFrame(this.animate)
    const dt = Math.min(this.clock.getDelta(), 0.1)
    const elapsed = this.clock.elapsedTime
    this.controls.update()
    this.updateCallbacks.forEach((cb) => cb(dt, elapsed))
    this.composer.render()
    this.labelRenderer.render(this.scene, this.camera)

    this.frames++
    this.fpsTime += dt
    if (this.fpsTime >= 1 && this.onPerf) {
      this.onPerf({
        fps: Math.round(this.frames / this.fpsTime),
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      })
      this.frames = 0
      this.fpsTime = 0
    }
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frameId)
    this.resizeObserver.disconnect()
    window.removeEventListener('blur', this.onWindowBlur)
    this.controls.dispose()
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat?.dispose()
    })
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.labelRenderer.domElement.remove()
    this.bus.clear()
    this.updateCallbacks = []
  }
}
