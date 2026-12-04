import gsap from 'gsap'
import { useReservoirStore } from '@/stores'

/**
 * 闸门调度控制服务：以 GSAP 驱动目标开度平滑过渡，
 * 同时维护目标开度、启闭速度、运行状态与实时泄流量。
 */
export class GateControlService {
  private store = useReservoirStore()
  private tweens = new Map<string, gsap.core.Tween>()
  private startSpeeds = new Map<string, number>()
  private paused = false

  private clamp(v: number, max: number) {
    return Math.max(0, Math.min(max, v))
  }

  /** 设置单孔目标开度（平滑启闭） */
  setTarget(id: string, target: number, speed?: number) {
    const gate = this.store.gates.find((g) => g.id === id)
    if (!gate) return
    this.tweens.get(id)?.kill()
    this.tweens.delete(id)
    const to = this.clamp(Math.round(target), gate.maxOpening)
    gate.targetOpening = to
    if (speed !== undefined) gate.speed = Math.max(1, speed)

    if (Math.abs(to - gate.opening) < 0.5) {
      gate.opening = to
      gate.moving = false
      this.store.refreshGates()
      return
    }

    gate.moving = true
    this.startSpeeds.set(id, gate.speed)
    const duration = Math.abs(to - gate.opening) / Math.max(1, gate.speed)
    const tween = gsap.to(gate, {
      opening: to,
      duration,
      ease: 'none',
      onUpdate: () => this.store.refreshGates(),
      onComplete: () => {
        gate.opening = to
        gate.moving = false
        this.store.refreshGates()
        this.tweens.delete(id)
      },
    })
    this.tweens.set(id, tween)
    if (this.paused) tween.pause()
  }

  /** 多孔联合调度（可分别指定速度与目标） */
  setAll(target: number, speed?: number) {
    this.store.gates.forEach((g) => this.setTarget(g.id, target, speed))
  }

  openAll(speed?: number) { this.setAll(100, speed) }
  closeAll(speed?: number) { this.setAll(0, speed) }
  openOne(id: string, speed?: number) { this.setTarget(id, 100, speed) }
  closeOne(id: string, speed?: number) { this.setTarget(id, 0, speed) }

  /** 立即设定开度（不经过启闭动画） */
  setExact(id: string, opening: number) {
    this.tweens.get(id)?.kill()
    this.tweens.delete(id)
    this.store.setGateOpening(id, opening)
  }

  applyPlan(planId: string, speed?: number) {
    const plan = this.store.dispatchPlans.find((p) => p.id === planId)
    if (!plan) return
    plan.gateOpenings.forEach((v, i) => {
      const gate = this.store.gates[i]
      if (gate) this.setTarget(gate.id, v, speed)
    })
  }

  setSpeed(id: string, speed: number) {
    const gate = this.store.gates.find((g) => g.id === id)
    if (!gate) return
    const old = this.startSpeeds.get(id) ?? gate.speed
    gate.speed = Math.max(1, speed)
    const tween = this.tweens.get(id)
    if (tween) tween.timeScale(Math.max(0.2, gate.speed / Math.max(1, old)))
  }

  pauseAll() {
    this.paused = true
    this.tweens.forEach((t) => t.pause())
  }

  resumeAll() {
    this.paused = false
    this.tweens.forEach((t) => t.resume())
  }

  get isPaused() {
    return this.paused
  }

  stopAll() {
    this.tweens.forEach((t) => t.kill())
    this.tweens.clear()
    this.store.gates.forEach((g) => {
      g.moving = false
      g.targetOpening = g.opening
    })
    this.store.refreshGates()
  }

  dispose() {
    this.stopAll()
  }
}

let singleton: GateControlService | null = null
/** 供 Vue 面板与三维场景共享同一调度服务实例（需在 Pinia 激活后调用） */
export function getGateControl(): GateControlService {
  if (!singleton) singleton = new GateControlService()
  return singleton
}

