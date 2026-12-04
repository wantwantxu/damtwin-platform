import * as THREE from 'three'
import { TextureManager, type TextureKey, type TextureSet } from './TextureManager'

export type MaterialName =
  | 'dam' | 'damWet' | 'damFine' | 'damDark' | 'damCracked'
  | 'rock' | 'soil' | 'grass' | 'grassShort' | 'riverbed'
  | 'asphalt' | 'roadEdge' | 'roadLine'
  | 'wall' | 'roof' | 'glass' | 'metal' | 'railing'
  | 'bark' | 'leaf'

interface Preset {
  key: TextureKey
  repeat: [number, number]
  color: number
  roughness: number
  metalness: number
  normalScale: number
  aoIntensity: number
  channel?: number
  physical?: boolean
  emissive?: number
}

const PRESETS: Record<MaterialName, Preset> = {
  dam: { key: 'concrete', repeat: [1, 1], color: 0xffffff, roughness: 0.86, metalness: 0.02, normalScale: 0.55, aoIntensity: 0.7 },
  damWet: { key: 'concreteWet', repeat: [1, 1], color: 0xd7e1e6, roughness: 0.5, metalness: 0.04, normalScale: 0.4, aoIntensity: 0.55 },
  damFine: { key: 'concreteFine', repeat: [1, 1], color: 0xffffff, roughness: 0.74, metalness: 0.02, normalScale: 0.35, aoIntensity: 0.65 },
  damDark: { key: 'concreteRough', repeat: [1, 1], color: 0x9aa6ae, roughness: 0.9, metalness: 0.02, normalScale: 0.6, aoIntensity: 0.75 },
  damCracked: { key: 'concreteCracked', repeat: [1, 1], color: 0xe2e7ea, roughness: 0.9, metalness: 0.01, normalScale: 0.7, aoIntensity: 0.8 },
  rock: { key: 'rockWeathered', repeat: [3, 3], color: 0xffffff, roughness: 0.94, metalness: 0, normalScale: 0.85, aoIntensity: 0.9 },
  soil: { key: 'soil', repeat: [5, 5], color: 0xffffff, roughness: 0.97, metalness: 0, normalScale: 0.5, aoIntensity: 0.85 },
  grass: { key: 'grass', repeat: [7, 7], color: 0xffffff, roughness: 0.95, metalness: 0, normalScale: 0.55, aoIntensity: 0.8 },
  grassShort: { key: 'grass', repeat: [12, 12], color: 0xf2f5e4, roughness: 0.96, metalness: 0, normalScale: 0.4, aoIntensity: 0.7 },
  riverbed: { key: 'riverbed', repeat: [8, 8], color: 0xffffff, roughness: 0.98, metalness: 0, normalScale: 0.6, aoIntensity: 0.9 },
  asphalt: { key: 'asphalt', repeat: [2, 2], color: 0xffffff, roughness: 0.88, metalness: 0, normalScale: 0.4, aoIntensity: 0.7 },
  roadEdge: { key: 'roadEdge', repeat: [2, 2], color: 0xffffff, roughness: 0.9, metalness: 0, normalScale: 0.35, aoIntensity: 0.7 },
  roadLine: { key: 'roadLine', repeat: [1, 1], color: 0xffffff, roughness: 0.7, metalness: 0, normalScale: 0.15, aoIntensity: 0.4, emissive: 0x2a2408 },
  wall: { key: 'wall', repeat: [1, 1], color: 0xffffff, roughness: 0.84, metalness: 0.02, normalScale: 0.35, aoIntensity: 0.7 },
  roof: { key: 'roof', repeat: [2, 2], color: 0xffffff, roughness: 0.68, metalness: 0.12, normalScale: 0.4, aoIntensity: 0.7 },
  glass: { key: 'glass', repeat: [1, 1], color: 0xffffff, roughness: 0.12, metalness: 0.22, normalScale: 0.12, aoIntensity: 0.2, physical: true, emissive: 0x0a2230 },
  metal: { key: 'metal', repeat: [1, 1], color: 0xffffff, roughness: 0.34, metalness: 0.72, normalScale: 0.3, aoIntensity: 0.4 },
  railing: { key: 'railing', repeat: [1, 1], color: 0xffffff, roughness: 0.4, metalness: 0.65, normalScale: 0.3, aoIntensity: 0.4 },
  bark: { key: 'bark', repeat: [1, 1], color: 0xffffff, roughness: 0.96, metalness: 0, normalScale: 0.6, aoIntensity: 0.8 },
  leaf: { key: 'leaf', repeat: [1, 1], color: 0xffffff, roughness: 0.85, metalness: 0, normalScale: 0.35, aoIntensity: 0.7 },
}

/**
 * 统一材质管理：所有主要模型通过本类取得带 PBR 贴图的材质，
 * 纹理重复/通道/环境反射集中配置，避免模型间共用不合适贴图。
 */
export class MaterialManager {
  readonly textures = new TextureManager()
  private cache = new Map<string, THREE.MeshStandardMaterial>()
  private clones: THREE.Texture[] = []

  constructor(renderer?: THREE.WebGLRenderer) {
    if (renderer) this.textures.getEnvironment(renderer)
  }

  private cloneSet(set: TextureSet, repeat: [number, number], channel: number): TextureSet {
    const clone = (tex: THREE.Texture) => {
      const c = tex.clone()
      c.repeat.set(repeat[0], repeat[1])
      c.channel = channel
      c.needsUpdate = true
      this.clones.push(c)
      return c
    }
    return {
      map: clone(set.map),
      normalMap: clone(set.normalMap),
      roughnessMap: clone(set.roughnessMap),
      aoMap: clone(set.aoMap),
      displacementMap: clone(set.displacementMap),
    }
  }

  get(name: MaterialName): THREE.MeshStandardMaterial {
    const cached = this.cache.get(name)
    if (cached) return cached
    const p = PRESETS[name]
    const set = this.cloneSet(this.textures.get(p.key), p.repeat, p.channel ?? 0)
    const common = {
      color: p.color,
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new THREE.Vector2(p.normalScale, p.normalScale),
      roughnessMap: set.roughnessMap,
      aoMap: set.aoMap,
      aoMapIntensity: p.aoIntensity,
      roughness: p.roughness,
      metalness: p.metalness,
      envMapIntensity: p.physical ? 1.4 : 0.85,
      emissive: p.emissive ?? 0x000000,
      emissiveIntensity: p.emissive ? 0.35 : 0,
      side: THREE.FrontSide,
    }
    const mat = p.physical
      ? new THREE.MeshPhysicalMaterial({ ...common, clearcoat: 0.5, clearcoatRoughness: 0.12 })
      : new THREE.MeshStandardMaterial(common)
    mat.name = `pbr-${name}`
    this.cache.set(name, mat)
    return mat
  }

  /** 需要不同贴图比例时使用（例如近景/远景同一材质） */
  getScaled(name: MaterialName, repeatX: number, repeatY: number): THREE.MeshStandardMaterial {
    const key = `${name}:${repeatX}x${repeatY}`
    const cached = this.cache.get(key)
    if (cached) return cached
    const p = PRESETS[name]
    const set = this.cloneSet(this.textures.get(p.key), [repeatX, repeatY], p.channel ?? 0)
    const mat = new THREE.MeshStandardMaterial({
      color: p.color,
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new THREE.Vector2(p.normalScale, p.normalScale),
      roughnessMap: set.roughnessMap,
      aoMap: set.aoMap,
      aoMapIntensity: p.aoIntensity,
      roughness: p.roughness,
      metalness: p.metalness,
      envMapIntensity: 0.85,
      side: THREE.FrontSide,
    })
    mat.name = `pbr-${key}`
    this.cache.set(key, mat)
    return mat
  }

  /** 获取地形专用的贴图集合（自定义 Shader 混合使用） */
  detailSet(key: TextureKey): TextureSet {
    return this.textures.get(key)
  }

  applyEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.environment = this.textures.getEnvironment(renderer)
    scene.environmentIntensity = 0.55
  }

  dispose() {
    this.cache.forEach((m) => m.dispose())
    this.cache.clear()
    this.clones.forEach((t) => t.dispose())
    this.clones = []
    this.textures.dispose()
  }
}
