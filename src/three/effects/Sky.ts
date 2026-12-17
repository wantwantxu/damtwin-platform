import * as THREE from 'three'
import { seededRandom } from '@/mock/generators'
import type { WeatherMode } from '@/types'

const skyVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const skyFragment = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform float uSunGlow;
  void main() {
    vec3 dir = normalize(vWorld);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(h, 0.75));
    float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 260.0);
    float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 12.0);
    col += vec3(1.0, 0.86, 0.6) * (sun * 1.6 + glow * 0.28) * uSunGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`

interface WeatherPreset {
  top: number
  horizon: number
  sunColor: number
  sunIntensity: number
  hemi: number
  ambient: number
  fog: number
  fogColor: number
  cloudOpacity: number
  sunGlow: number
  rain: number
  exposure: number
  sunPos: [number, number, number]
}

const PRESETS: Record<WeatherMode, WeatherPreset> = {
  sunny: {
    top: 0x0b2a4d, horizon: 0x4b7896, sunColor: 0xffe9c4, sunIntensity: 1.7,
    hemi: 1.05, ambient: 0.38, fog: 0.00052, fogColor: 0x0c2138,
    cloudOpacity: 0.34, sunGlow: 1, rain: 0, exposure: 1.0, sunPos: [-380, 520, 320],
  },
  cloudy: {
    top: 0x354654, horizon: 0x8297a2, sunColor: 0xd9e2e8, sunIntensity: 0.8,
    hemi: 0.82, ambient: 0.52, fog: 0.00095, fogColor: 0x3c505c,
    cloudOpacity: 0.66, sunGlow: 0.25, rain: 0, exposure: 0.96, sunPos: [-300, 480, 260],
  },
  rainy: {
    top: 0x25343e, horizon: 0x5f7076, sunColor: 0xb8ccd6, sunIntensity: 0.38,
    hemi: 0.62, ambient: 0.46, fog: 0.00145, fogColor: 0x2c3d46,
    cloudOpacity: 0.78, sunGlow: 0.06, rain: 1, exposure: 0.92, sunPos: [-260, 430, 240],
  },
  dusk: {
    top: 0x101d3c, horizon: 0xc47f57, sunColor: 0xffb280, sunIntensity: 1.05,
    hemi: 0.52, ambient: 0.3, fog: 0.00072, fogColor: 0x533f46,
    cloudOpacity: 0.42, sunGlow: 1.2, rain: 0, exposure: 0.98, sunPos: [520, 150, -260],
  },
}

/** 天空穹顶、动态云层、山谷薄雾、雨幕与环境模式 */
export class Sky {
  readonly group = new THREE.Group()
  readonly rainUniform = { value: 0 }
  /** 当前天空 / 太阳参数（供水面、水流反射与高光复用） */
  readonly atmosphere = {
    top: new THREE.Color(0x0b2a4d),
    horizon: new THREE.Color(0x4b7896),
    sunColor: new THREE.Color(0xffe9c4),
    sunDir: new THREE.Vector3(-0.5, 0.8, 0.4).normalize(),
  }
  private skyMat: THREE.ShaderMaterial
  private clouds: THREE.InstancedMesh
  private cloudMat: THREE.MeshStandardMaterial
  private mist: THREE.Group
  private rain: THREE.LineSegments
  private rainPos: Float32Array
  private scene: THREE.Scene
  private sun: THREE.DirectionalLight
  private hemi: THREE.HemisphereLight
  private ambient: THREE.AmbientLight
  private weather: WeatherMode = 'sunny'
  private theme: string = 'overview'
  private time = 0

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, ambient: THREE.AmbientLight) {
    this.group.name = '天空、云层与大气'
    this.scene = scene
    this.sun = sun
    this.hemi = hemi
    this.ambient = ambient

    const uniforms = {
      uTop: { value: new THREE.Color(0x0b2a4d) },
      uHorizon: { value: new THREE.Color(0x4b7896) },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
      uSunGlow: { value: 1 },
    }
    this.skyMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), this.skyMat)
    dome.frustumCulled = false
    this.group.add(dome)

    // 动态云层
    const rnd = seededRandom(4455)
    const cloudGeo = new THREE.SphereGeometry(1, 8, 6)
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xdce8f0, transparent: true, opacity: 0.34, roughness: 1, depthWrite: false, fog: false,
    })
    this.clouds = new THREE.InstancedMesh(cloudGeo, this.cloudMat, 64)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < 64; i++) {
      const angle = rnd() * Math.PI * 2
      const radius = 700 + rnd() * 1400
      dummy.position.set(Math.cos(angle) * radius, 360 + rnd() * 340, Math.sin(angle) * radius)
      dummy.scale.set(70 + rnd() * 120, 12 + rnd() * 24, 40 + rnd() * 90)
      dummy.updateMatrix()
      this.clouds.setMatrixAt(i, dummy.matrix)
    }
    this.clouds.instanceMatrix.needsUpdate = true
    this.group.add(this.clouds)

    // 山谷薄雾：程序化径向渐变贴图
    this.mist = new THREE.Group()
    const mistTex = this.createMistTexture()
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({
        map: mistTex, transparent: true, opacity: 0.16, depthWrite: false, fog: true,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.set(-420 + i * 140, 24 + (i % 3) * 10, -280 + i * 105)
      sprite.scale.set(420, 90, 1)
      sprite.userData.phase = i * 0.8
      this.mist.add(sprite)
    }
    this.group.add(this.mist)

    // 雨幕（相机附近局部）
    const drops = 620
    this.rainPos = new Float32Array(drops * 6)
    for (let i = 0; i < drops; i++) this.resetDrop(i, true)
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3))
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xa8d8e8, transparent: true, opacity: 0.46, depthWrite: false,
    })
    this.rain = new THREE.LineSegments(rainGeo, rainMat)
    this.rain.frustumCulled = false
    this.rain.visible = false
    this.group.add(this.rain)

    this.setWeather('sunny')
  }

  private createMistTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(64, 32, 2, 64, 32, 62)
    g.addColorStop(0, 'rgba(210,232,240,0.6)')
    g.addColorStop(0.5, 'rgba(190,216,228,0.24)')
    g.addColorStop(1, 'rgba(180,210,225,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 64)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  private resetDrop(i: number, initial = false) {
    const i6 = i * 6
    const x = (Math.random() - 0.5) * 620
    const y = initial ? Math.random() * 320 : 260 + Math.random() * 90
    const z = (Math.random() - 0.5) * 620
    this.rainPos[i6] = x
    this.rainPos[i6 + 1] = y
    this.rainPos[i6 + 2] = z
    this.rainPos[i6 + 3] = x + 1.2
    this.rainPos[i6 + 4] = y - 14
    this.rainPos[i6 + 5] = z
  }

  /** 天气模式切换：光照、天空、雾、云、雨、曝光统一联动 */
  setWeather(mode: WeatherMode) {
    this.weather = mode
    this.apply()
  }

  /** 专题模式色调（保留天气基础，仅做偏移） */
  setMood(theme: string) {
    this.theme = theme
    this.apply()
  }

  private apply() {
    const p = PRESETS[this.weather]
    let top = p.top
    let horizon = p.horizon
    if (this.theme === 'flood') { top = 0x2b3338; horizon = 0x7d7666 }
    else if (this.theme === 'safety') { top = 0x081f3a; horizon = 0x35628a }
    this.skyMat.uniforms.uTop.value.setHex(top)
    this.skyMat.uniforms.uHorizon.value.setHex(horizon)
    this.skyMat.uniforms.uSunGlow.value = p.sunGlow
    this.skyMat.uniforms.uSunDir.value.set(...p.sunPos).normalize()
    this.atmosphere.top.setHex(top)
    this.atmosphere.horizon.setHex(horizon)
    this.atmosphere.sunColor.setHex(p.sunColor)
    this.atmosphere.sunDir.set(...p.sunPos).normalize()

    this.sun.intensity = p.sunIntensity
    this.sun.color.setHex(p.sunColor)
    this.sun.position.set(...p.sunPos)
    this.hemi.intensity = p.hemi
    this.ambient.intensity = p.ambient
    const fog = this.scene.fog as THREE.FogExp2 | null
    if (fog) { fog.density = p.fog; fog.color.setHex(p.fogColor) }
    this.scene.background = new THREE.Color(p.fogColor)
    this.cloudMat.opacity = p.cloudOpacity
    this.cloudMat.color.setHex(this.weather === 'rainy' ? 0x8fa1a8 : this.weather === 'dusk' ? 0xe0a884 : 0xdce8f0)
    this.rain.visible = p.rain > 0
    this.rainUniform.value = p.rain
    this.mist.children.forEach((s) => {
      ;(s as THREE.Sprite).material.opacity = this.weather === 'rainy' ? 0.28 : this.weather === 'cloudy' ? 0.22 : 0.14
    })
    if (this.scene.userData.setExposure) this.scene.userData.setExposure(p.exposure)
  }

  update(dt: number, camera: THREE.Camera) {
    this.time += dt
    this.clouds.rotation.y += dt * (this.weather === 'rainy' ? 0.006 : 0.002)
    this.mist.children.forEach((s) => {
      const phase = Number(s.userData.phase)
      s.position.x += Math.sin(this.time * 0.12 + phase) * dt * 1.6
      ;(s as THREE.Sprite).material.rotation = Math.sin(this.time * 0.08 + phase) * 0.04
    })
    if (!this.rain.visible) return
    // 雨幕跟随相机 XZ
    this.rain.position.set(camera.position.x, 0, camera.position.z)
    const attr = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < this.rainPos.length / 6; i++) {
      const i6 = i * 6
      this.rainPos[i6 + 1] -= dt * 190
      this.rainPos[i6 + 4] -= dt * 190
      if (this.rainPos[i6 + 1] < -20) this.resetDrop(i)
    }
    attr.needsUpdate = true
  }
}
