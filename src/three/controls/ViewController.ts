import gsap from 'gsap'
import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { ViewPreset } from '@/types'
import { terrainHeight } from '@/three/terrain/Terrain'

export const VIEW_PRESETS: Record<ViewPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  panorama: { pos: [180, 225, 510], target: [0, 78, 0] },
  damFront: { pos: [0, 138, 430], target: [0, 88, -15] },
  crest: { pos: [0, 152, 105], target: [0, 112, -20] },
  spillway: { pos: [0, 138, 230], target: [0, 100, -18] },
  downstream: { pos: [240, 105, 430], target: [0, 30, 130] },
  powerhouse: { pos: [250, 70, 245], target: [145, 22, 112] },
  reservoirTop: { pos: [-60, 560, -300], target: [-40, 85, -290] },
}

/** 视角控制器：GSAP 平滑预设 + 第一人称漫游 */
export class ViewController {
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private dom: HTMLElement
  private tween?: gsap.core.Timeline
  private firstPerson = false
  private keys = new Set<string>()
  private yaw = 0
  private pitch = 0
  private onExitFirstPerson?: () => void

  constructor(camera: THREE.PerspectiveCamera, controls: OrbitControls, dom: HTMLElement) {
    this.camera = camera
    this.controls = controls
    this.dom = dom

    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    document.addEventListener('pointerlockchange', this.onPointerLockChange)
    document.addEventListener('mousemove', this.onMouseMove)
  }

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code)
    if (this.firstPerson && e.code === 'Escape') this.exitFirstPerson()
  }
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code)

  private onPointerLockChange = () => {
    if (this.firstPerson && document.pointerLockElement !== this.dom) this.exitFirstPerson()
  }

  private onMouseMove = (e: MouseEvent) => {
    if (!this.firstPerson || document.pointerLockElement !== this.dom) return
    this.yaw -= e.movementX * 0.0022
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - e.movementY * 0.0022))
    const dir = new THREE.Vector3(
      Math.cos(this.pitch) * Math.sin(this.yaw),
      Math.sin(this.pitch),
      Math.cos(this.pitch) * Math.cos(this.yaw),
    )
    this.camera.lookAt(this.camera.position.clone().add(dir))
  }

  /** 切换到预设视角 */
  goTo(preset: ViewPreset, duration = 1.5) {
    if (this.firstPerson) this.exitFirstPerson()
    const p = VIEW_PRESETS[preset]
    if (!p) return
    this.tween?.kill()
    this.controls.enabled = false
    this.tween = gsap.timeline({
      onUpdate: () => this.controls.update(),
      onComplete: () => {
        this.controls.enabled = true
        this.controls.update()
      },
    })
    this.tween.to(this.camera.position, { x: p.pos[0], y: p.pos[1], z: p.pos[2], duration, ease: 'power2.inOut' }, 0)
    this.tween.to(this.controls.target, { x: p.target[0], y: p.target[1], z: p.target[2], duration, ease: 'power2.inOut' }, 0)
  }

  /** 双击聚焦到对象 */
  focusOn(position: THREE.Vector3, distance = 170) {
    if (this.firstPerson) this.exitFirstPerson()
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    const pos = position.clone().add(dir.multiplyScalar(distance))
    pos.y = Math.max(pos.y, position.y + 35)
    this.tween?.kill()
    this.controls.enabled = false
    this.tween = gsap.timeline({
      onUpdate: () => this.controls.update(),
      onComplete: () => {
        this.controls.enabled = true
        this.controls.update()
      },
    })
    this.tween.to(this.camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: 1.2, ease: 'power2.inOut' }, 0)
    this.tween.to(this.controls.target, { x: position.x, y: position.y, z: position.z, duration: 1.2, ease: 'power2.inOut' }, 0)
  }

  /** 进入第一人称漫游 */
  enterFirstPerson(onExit?: () => void) {
    if (this.firstPerson) return
    this.tween?.kill()
    this.firstPerson = true
    this.onExitFirstPerson = onExit
    this.controls.enabled = false
    const target = this.controls.target
    const dir = target.clone().sub(this.camera.position)
    this.yaw = Math.atan2(dir.x, dir.z)
    this.pitch = Math.asin(Math.max(-1, Math.min(1, dir.clone().normalize().y)))
    this.camera.position.set(0, terrainHeight(0, 190) + 12, 190)
    this.look()
    this.dom.requestPointerLock?.()
  }

  exitFirstPerson() {
    if (!this.firstPerson) return
    this.firstPerson = false
    this.controls.enabled = true
    if (document.pointerLockElement === this.dom) document.exitPointerLock()
    this.onExitFirstPerson?.()
    this.onExitFirstPerson = undefined
  }

  get isFirstPerson() {
    return this.firstPerson
  }

  private look() {
    const dir = new THREE.Vector3(
      Math.cos(this.pitch) * Math.sin(this.yaw),
      Math.sin(this.pitch),
      Math.cos(this.pitch) * Math.cos(this.yaw),
    )
    this.camera.lookAt(this.camera.position.clone().add(dir))
  }

  update(dt: number) {
    if (!this.firstPerson) return
    const speed = (this.keys.has('ShiftLeft') ? 190 : 85) * dt
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw))
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    const move = new THREE.Vector3()
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward)
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward)
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right)
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right)
    if (this.keys.has('KeyQ')) move.y -= 1
    if (this.keys.has('KeyE')) move.y += 1
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed)
      this.camera.position.add(move)
      const floor = terrainHeight(this.camera.position.x, this.camera.position.z) + 5
      this.camera.position.y = Math.max(this.camera.position.y, floor)
    }
    this.look()
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    document.removeEventListener('pointerlockchange', this.onPointerLockChange)
    document.removeEventListener('mousemove', this.onMouseMove)
    this.tween?.kill()
  }
}
