import * as THREE from 'three'
import { fbm, noise2D } from '@/utils/noise'

/**
 * 程序化 PBR 贴图管理器
 * 所有贴图由浏览器本地算法生成并缓存，不请求任何外部图片地址；
 * 生成失败时自动回退到纯色/噪声 DataTexture，场景不会因贴图缺失而中断。
 * 如需接入外部贴图资源，可将文件放入 public/textures 并在此扩展加载逻辑。
 */

export type TextureKey =
  | 'concrete' | 'concreteFine' | 'concreteRough' | 'concreteCracked' | 'concreteWet'
  | 'rock' | 'rockWeathered' | 'rockBare' | 'soil' | 'riverbed'
  | 'grass' | 'asphalt' | 'roadEdge' | 'roadLine'
  | 'wall' | 'roof' | 'glass' | 'metal' | 'railing'
  | 'bark' | 'leaf' | 'waterNormal'

export interface TextureSet {
  map: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
  aoMap: THREE.Texture
  displacementMap: THREE.Texture
}

interface SurfacePixel {
  r: number
  g: number
  b: number
  h: number
  rough: number
}

const SIZE = 256

/** 可平铺的分形噪声：四角采样混合，保证纹理接缝连续 */
function tileFbm(x: number, y: number, freq: number, octaves = 4): number {
  const a = fbm(x * freq, y * freq, octaves)
  const b = fbm((x - 1) * freq, y * freq, octaves)
  const c = fbm(x * freq, (y - 1) * freq, octaves)
  const d = fbm((x - 1) * freq, (y - 1) * freq, octaves)
  return a * (1 - x) * (1 - y) + b * x * (1 - y) + c * (1 - x) * y + d * x * y
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

/** 依据材质类型计算单像素颜色 / 高度 / 粗糙度 */
function surfacePixel(kind: TextureKey, x: number, y: number): SurfacePixel {
  const n1 = tileFbm(x, y, 4, 4)
  const n2 = tileFbm(x, y, 13, 3)
  const n3 = tileFbm(x, y, 38, 2)
  const grain = (noise2D(x * 190, y * 190) + 1) * 0.5
  // 混凝土施工分层：每张贴图只保留 2 道很浅的层间线，避免平铺后拉远变成密集横纹
  // （近景的分层与模板缝由 Dam.ts 的 concreteSurface 着色器按世界坐标绘制）
  const lift = Math.abs(Math.sin(y * Math.PI * 2))
  let r = 128, g = 128, b = 128, h = 0.5, rough = 0.8

  switch (kind) {
    case 'concrete':
    case 'concreteFine':
    case 'concreteRough':
    case 'concreteWet':
    case 'concreteCracked': {
      const base = kind === 'concreteWet' ? 128 : kind === 'concreteFine' ? 178 : 162
      const variation = n1 * 26 + n2 * 14 + n3 * 8 + (grain - 0.5) * 12
      const layer = kind === 'concreteFine' ? 0 : lift * (kind === 'concreteWet' ? 4 : 5)
      r = base + variation - layer
      g = base + 5 + variation - layer
      b = base + 10 + variation - layer
      h = 0.5 + n2 * 0.22 + n3 * 0.12 - layer * 0.004
      rough = kind === 'concreteWet' ? 0.42 : kind === 'concreteFine' ? 0.68 : 0.86
      if (kind === 'concreteWet') {
        // 垂直水痕：随 x 变化的暗色条带
        const stain = Math.pow(Math.max(0, Math.sin(x * Math.PI * 7 + n1 * 4)), 8) * (0.35 + y * 0.65)
        r -= stain * 46; g -= stain * 38; b -= stain * 26
        h -= stain * 0.08
        rough -= stain * 0.12
      }
      if (kind === 'concreteCracked') {
        const crack = Math.abs(noise2D(x * 12, y * 30)) < 0.035 ? 1 : 0
        const branch = Math.abs(noise2D(x * 26 + 5, y * 15)) < 0.02 ? 1 : 0
        const c = crack || branch
        r -= c * 70; g -= c * 70; b -= c * 70; h -= c * 0.3
      }
      break
    }
    case 'rock':
    case 'rockWeathered':
    case 'rockBare': {
      const strata = Math.sin(y * Math.PI * (kind === 'rockBare' ? 12 : 7) + n1 * 5) * 0.5 + 0.5
      const warm = kind === 'rockWeathered' ? 18 : 0
      r = 96 + n1 * 52 + strata * 26 + warm
      g = 96 + n1 * 46 + strata * 20 + warm * 0.7
      b = 88 + n1 * 38 + strata * 14 + warm * 0.4
      h = 0.32 + n2 * 0.4 + strata * 0.16
      rough = 0.92
      if (Math.abs(noise2D(x * 9, y * 17)) < 0.04) { r -= 32; g -= 32; b -= 30; h -= 0.2 }
      break
    }
    case 'soil': {
      r = 132 + n1 * 58 + n3 * 16
      g = 104 + n1 * 42 + n3 * 12
      b = 70 + n1 * 30 + n3 * 10
      h = 0.4 + n2 * 0.3
      rough = 0.96
      break
    }
    case 'riverbed': {
      r = 92 + n1 * 44 + n2 * 18
      g = 100 + n1 * 40 + n2 * 16
      b = 92 + n1 * 32 + n2 * 14
      h = 0.35 + n2 * 0.25
      rough = 0.88
      break
    }
    case 'grass': {
      const blade = Math.pow(Math.abs(Math.sin(x * Math.PI * 44 + n2 * 8)), 5)
      r = 62 + n1 * 40 + blade * 30
      g = 104 + n1 * 52 + blade * 38
      b = 58 + n1 * 30 + blade * 18
      h = 0.45 + n2 * 0.2 + blade * 0.2
      rough = 0.94
      break
    }
    case 'asphalt': {
      const aggregate = grain > 0.72 ? 28 : grain < 0.28 ? -20 : 0
      r = 58 + n1 * 18 + aggregate
      g = 64 + n1 * 20 + aggregate
      b = 70 + n1 * 22 + aggregate
      h = 0.5 + n3 * 0.22 + aggregate * 0.004
      rough = 0.82
      break
    }
    case 'roadEdge': {
      r = 120 + n1 * 20; g = 124 + n1 * 20; b = 118 + n1 * 20
      h = 0.5 + n2 * 0.2; rough = 0.9
      break
    }
    case 'roadLine': {
      const bright = 224 + n2 * 12
      r = bright; g = bright * 0.88; b = bright * 0.42
      h = 0.55; rough = 0.7
      break
    }
    case 'wall': {
      const panel = Math.abs(Math.sin(y * Math.PI * 5)) > 0.92 || Math.abs(Math.sin(x * Math.PI * 4)) > 0.96 ? -16 : 0
      r = 196 + n1 * 24 + panel
      g = 202 + n1 * 22 + panel
      b = 204 + n1 * 20 + panel
      h = 0.5 + n2 * 0.12 + panel * 0.004
      rough = 0.86
      break
    }
    case 'roof': {
      const ridge = Math.pow(Math.abs(Math.sin(x * Math.PI * 10)), 12) * 18
      r = 70 + n1 * 30 + ridge
      g = 92 + n1 * 34 + ridge
      b = 108 + n1 * 38 + ridge
      h = 0.5 + n2 * 0.15 + ridge * 0.006
      rough = 0.68
      break
    }
    case 'glass': {
      const sheen = Math.pow(Math.abs(Math.sin(x * Math.PI * 2 + n1 * 2)), 10) * 30
      r = 118 + n2 * 18 + sheen
      g = 168 + n2 * 20 + sheen
      b = 190 + n2 * 22 + sheen
      h = 0.5 + n2 * 0.06
      rough = 0.12
      break
    }
    case 'metal':
    case 'railing': {
      const brush = Math.sin(x * Math.PI * 90) * 6 + n3 * 8
      const base = kind === 'railing' ? 118 : 138
      r = base + brush + n1 * 14
      g = base + 6 + brush + n1 * 14
      b = base + 12 + brush + n1 * 14
      h = 0.5 + n3 * 0.08
      rough = kind === 'railing' ? 0.38 : 0.3
      break
    }
    case 'bark': {
      const fiber = Math.pow(Math.abs(Math.sin(x * Math.PI * 26 + n2 * 6)), 4)
      r = 78 + n1 * 26 + fiber * 24
      g = 64 + n1 * 22 + fiber * 16
      b = 50 + n1 * 18 + fiber * 10
      h = 0.4 + fiber * 0.35 + n2 * 0.15
      rough = 0.96
      break
    }
    case 'leaf': {
      const vein = Math.abs(Math.sin(x * Math.PI * 18 + n2 * 5))
      r = 58 + n1 * 46 + vein * 18
      g = 106 + n1 * 62 + vein * 22
      b = 56 + n1 * 34 + vein * 12
      h = 0.5 + vein * 0.2 + n2 * 0.2
      rough = 0.86
      break
    }
    case 'waterNormal': {
      const wave = Math.sin(x * Math.PI * 6 + n1 * 4) * 0.5 + Math.sin(y * Math.PI * 9 + n2 * 3) * 0.5
      r = 128; g = 128; b = 128
      h = 0.5 + wave * 0.25
      rough = 0.2
      break
    }
  }

  return { r, g, b, h: clamp01(h), rough: clamp01(rough) }
}

function makeTexture(data: Uint8ClampedArray, size: number, srgb: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(data as unknown as BufferSource, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** 由高度场生成法线贴图（Sobel） */
function normalFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8ClampedArray(size * size * 4)
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const len = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255
      data[i + 2] = (1 / len * 0.5 + 0.5) * 255
      data[i + 3] = 255
    }
  }
  return makeTexture(data, size, false)
}

export class TextureManager {
  private cache = new Map<TextureKey, TextureSet>()
  private failed = new Set<TextureKey>()
  private envMap: THREE.Texture | null = null

  get(key: TextureKey): TextureSet {
    const cached = this.cache.get(key)
    if (cached) return cached
    if (this.failed.has(key)) return this.fallback(key)

    try {
      const size = SIZE
      const colors = new Uint8ClampedArray(size * size * 4)
      const rough = new Uint8ClampedArray(size * size * 4)
      const ao = new Uint8ClampedArray(size * size * 4)
      const height = new Float32Array(size * size)

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const p = surfacePixel(key, x / size, y / size)
          const i = (y * size + x) * 4
          colors[i] = p.r; colors[i + 1] = p.g; colors[i + 2] = p.b; colors[i + 3] = 255
          const rv = p.rough * 255
          rough[i] = rv; rough[i + 1] = rv; rough[i + 2] = rv; rough[i + 3] = 255
          const av = (0.72 + p.h * 0.28) * 255
          ao[i] = av; ao[i + 1] = av; ao[i + 2] = av; ao[i + 3] = 255
          height[y * size + x] = p.h
        }
      }

      const set: TextureSet = {
        map: makeTexture(colors, size, true),
        normalMap: normalFromHeight(height, size, key === 'rock' || key === 'rockBare' ? 5 : 2.4),
        roughnessMap: makeTexture(rough, size, false),
        aoMap: makeTexture(ao, size, false),
        displacementMap: makeTexture(
          Uint8ClampedArray.from(height.map((v) => Math.round(v * 255))), size, false,
        ),
      }
      // AO 使用第一套 UV，兼容自定义几何体
      set.aoMap.channel = 0
      this.cache.set(key, set)
      return set
    } catch (e) {
      console.warn(`[TextureManager] ${key} 生成失败，使用程序化回退`, e)
      this.failed.add(key)
      return this.fallback(key)
    }
  }

  /** 生成失败时的纯色/噪声回退贴图 */
  private fallback(key: TextureKey): TextureSet {
    const size = 16
    const color = new Uint8ClampedArray(size * size * 4)
    const rough = new Uint8ClampedArray(size * size * 4)
    const ao = new Uint8ClampedArray(size * size * 4)
    const gray = new Uint8ClampedArray(size * size * 4)
    const tint = key.includes('grass') || key === 'leaf' ? [70, 110, 60]
      : key.includes('rock') ? [100, 100, 92]
        : key.includes('concrete') || key === 'wall' ? [165, 172, 178]
          : key === 'metal' || key === 'railing' ? [130, 140, 150]
            : [120, 120, 120]
    for (let i = 0; i < size * size; i++) {
      color[i * 4] = tint[0]; color[i * 4 + 1] = tint[1]; color[i * 4 + 2] = tint[2]; color[i * 4 + 3] = 255
      rough[i * 4] = 210; rough[i * 4 + 1] = 210; rough[i * 4 + 2] = 210; rough[i * 4 + 3] = 255
      ao[i * 4] = 240; ao[i * 4 + 1] = 240; ao[i * 4 + 2] = 240; ao[i * 4 + 3] = 255
      gray[i * 4] = 128; gray[i * 4 + 1] = 128; gray[i * 4 + 2] = 255; gray[i * 4 + 3] = 255
    }
    const set = {
      map: makeTexture(color, size, true),
      normalMap: makeTexture(gray, size, false),
      roughnessMap: makeTexture(rough, size, false),
      aoMap: makeTexture(ao, size, false),
      displacementMap: makeTexture(rough, size, false),
    }
    set.aoMap.channel = 0
    return set
  }

  /** 生成程序化环境贴图（PMREM 反射用） */
  getEnvironment(renderer?: THREE.WebGLRenderer): THREE.Texture {
    if (this.envMap) return this.envMap
    const w = 256, h = 128
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')!
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#123a63')
    grad.addColorStop(0.48, '#5b8aac')
    grad.addColorStop(0.52, '#6f8f92')
    grad.addColorStop(1, '#2b302c')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    const sun = ctx.createRadialGradient(w * 0.28, h * 0.38, 0, w * 0.28, h * 0.38, 34)
    sun.addColorStop(0, 'rgba(255,244,214,1)')
    sun.addColorStop(0.25, 'rgba(255,220,160,0.65)')
    sun.addColorStop(1, 'rgba(255,220,160,0)')
    ctx.fillStyle = sun
    ctx.fillRect(0, 0, w, h)
    const tex = new THREE.CanvasTexture(canvas)
    tex.mapping = THREE.EquirectangularReflectionMapping
    tex.colorSpace = THREE.SRGBColorSpace
    try {
      if (renderer) {
        const pmrem = new THREE.PMREMGenerator(renderer)
        this.envMap = pmrem.fromEquirectangular(tex).texture
        pmrem.dispose()
      } else this.envMap = tex
    } catch {
      this.envMap = tex
    }
    return this.envMap
  }

  dispose() {
    this.cache.forEach((set) => {
      Object.values(set).forEach((tex) => tex.dispose())
    })
    this.cache.clear()
    this.envMap?.dispose()
    this.envMap = null
  }
}
