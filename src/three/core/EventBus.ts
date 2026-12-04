import type * as THREE from 'three'

export interface PickPayload {
  object: THREE.Object3D
  kind: string
  id: string
  point: THREE.Vector3
}

type Handler<T> = (payload: T) => void

/** 轻量事件总线：用于三维场景与 Vue 业务层解耦 */
export class EventBus {
  private handlers = new Map<string, Set<Handler<unknown>>>()

  on<T>(event: string, handler: Handler<T>) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set())
    this.handlers.get(event)!.add(handler as Handler<unknown>)
    return () => this.off(event, handler)
  }

  off<T>(event: string, handler: Handler<T>) {
    this.handlers.get(event)?.delete(handler as Handler<unknown>)
  }

  emit<T>(event: string, payload: T) {
    this.handlers.get(event)?.forEach((h) => (h as Handler<T>)(payload))
  }

  clear() {
    this.handlers.clear()
  }
}

export const sceneBus = new EventBus()
