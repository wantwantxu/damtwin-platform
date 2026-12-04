import * as THREE from 'three'

/**
 * 泄洪建筑物几何（场景坐标，与 Dam / Spillway 保持一致）
 * 闸门门叶下游面 z=-20.4；溢流堰顶 y=78（z -25 ~ -13）；鼻坎末端 z=5、y=79.7；之后为自由跌落。
 */
const GATE_FACE_Z = -20.4
const CREST_Y = 78
const SILL_END_Z = 5
const SILL_END_Y = 79.7
const JET_SPEED = 9 // 鼻坎出口水平流速（演示值，决定跌水落点）
const SHEET_END_Z = 78
const GATE_HEIGHT = 18
const GATE_HALF_WIDTH = 6.8

/** 结构面高程：堰顶 → 鼻坎 → 自由跌落抛物线 */
function structureY(z: number): number {
  if (z <= -14) return CREST_Y
  if (z <= SILL_END_Z) return Math.max(CREST_Y, 77.3 + 0.08 * (z + 25.07))
  const dz = z - SILL_END_Z
  return SILL_END_Y - 0.5 * 9.81 * (dz / JET_SPEED) ** 2
}

/** 水层厚度权重：闸门处等于开度高度，沿程加速变薄 */
function thicknessWeight(z: number): number {
  if (z <= -14) return 1
  if (z <= SILL_END_Z) return 1 - 0.4 * ((z + 14) / (SILL_END_Z + 14))
  return Math.max(0.12, 0.6 - (z - SILL_END_Z) * 0.012)
}

/** 水舌半宽：闸孔内受闸墩约束等宽，跌落后横向扩散 */
function halfWidth(z: number): number {
  if (z <= SILL_END_Z) return GATE_HALF_WIDTH
  return GATE_HALF_WIDTH + Math.min(4.2, (z - SILL_END_Z) * 0.11)
}

/** 跌水落点（抛物线与下游水面交点） */
function landingZ(waterY: number): number {
  const drop = Math.max(0, SILL_END_Y - waterY)
  return SILL_END_Z + JET_SPEED * Math.sqrt((2 * drop) / 9.81)
}

/** 主水舌：带流向、泡沫、边缘扰动与分级强度的着色器 */
const flowVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uLevel;
  uniform float uLift;
  uniform float uWaterY;
  attribute float aThick;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec3 p = position;
    float t = uTime * uSpeed;
    float ripple = sin(p.z * 0.13 - t * 5.0 + p.x * 0.35) * (0.22 + uLevel * 0.2)
                 + sin(p.z * 0.26 + t * 3.2) * 0.18;
    // 水面 = 结构面 + 闸门开度对应的水层厚度；跌入消力池后贴着下游水面
    float surface = p.y + aThick * uLift + 0.35 + ripple * (0.12 + uv.y * 0.88);
    p.y = max(surface, uWaterY + 0.3 + ripple * 0.35);
    // 闸门处（uv.y=0）不产生横向摆动，保证与门叶贴合
    p.x += sin(p.z * 0.07 + t * 2.4 + uv.x * 6.0) * (0.2 + uLevel * 0.35) * uv.y;
    vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

const flowFragment = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSpeed;
  uniform float uLevel;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    if (uIntensity < 0.008) discard;
    vec2 p = vUv * vec2(11.0, 20.0);
    p.y -= uTime * uSpeed * 3.2;
    float streak = sin(p.x * 2.6 + sin(p.y * 0.55) * 2.6 + uTime * 0.5) * 0.5 + 0.5;
    float fine = sin(p.x * 7.0 - p.y * 1.6 + uTime * 4.0) * 0.5 + 0.5;
    float foam = smoothstep(0.4, 0.95, streak) * (0.55 + 0.45 * hash(floor(p * 1.6)));
    foam += fine * 0.18 * uLevel;

    // 鼻坎后的跌水段（v≈0.26~0.6）白色泡沫增强
    float fall = smoothstep(0.24, 0.32, vUv.y) * smoothstep(0.7, 0.55, vUv.y);
    foam += fall * (0.35 + 0.4 * hash(floor(p * 3.0))) * uLevel;
    // 落水点附近翻滚白水
    float plunge = smoothstep(0.5, 0.6, vUv.y) * smoothstep(0.9, 0.66, vUv.y);
    foam += plunge * (0.4 + 0.5 * hash(floor(p * 2.4))) * (0.5 + uLevel * 0.5);

    float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
    float head = smoothstep(0.0, 0.012, vUv.y);
    float tail = smoothstep(1.0, 0.72, vUv.y);
    vec3 col = mix(uColor, vec3(0.94, 0.98, 1.0), clamp(foam, 0.0, 1.0) * (0.55 + uLevel * 0.1));
    col *= 0.86 + 0.22 * sin(vUv.y * 30.0 - uTime * uSpeed * 8.0);
    float alpha = clamp(uIntensity * (0.42 + foam * 0.5) * edge * head * tail, 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`

/** 消力池翻滚泡沫：旋转涡旋 + 白沫 */
const turmoilFragment = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    if (uIntensity < 0.008) discard;
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    float swirl = sin(a * 4.0 - uTime * 3.5 + uSeed * 6.0 + r * 12.0) * 0.5 + 0.5;
    float cells = hash(floor((p + uTime * 0.05) * 26.0 + uSeed));
    float foam = smoothstep(0.35, 0.9, swirl) * (0.5 + 0.5 * cells);
    float falloff = pow(1.0 - clamp(r, 0.0, 1.0), 1.4);
    vec3 col = mix(vec3(0.24, 0.62, 0.7), vec3(0.95, 0.99, 1.0), foam);
    gl_FragColor = vec4(col, clamp(uIntensity * falloff * (0.28 + foam * 0.6), 0.0, 0.9));
  }
`

const turmoilVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/** 水花粒子：点精灵 + 重力 + 生命周期 */
const particleVertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (320.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`
const particleFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.12, d);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`

interface FlowGate {
  x: number
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  turmoilMats: THREE.ShaderMaterial[]
  turmoilPlanes: THREE.Mesh[]
  intensity: number
  discharge: number
  level: number
  lift: number
}

const MAX_PARTICLES = 1100
const MAX_MIST = 260

/** 完整泄洪效果链：主水舌 → 跌水 → 飞溅粒子 → 消力池翻滚 → 水雾 */
export class WaterFlow {
  readonly group = new THREE.Group()
  private gates: FlowGate[] = []
  private openings: number[] = []
  private discharges: number[] = []
  private particles: THREE.Points
  private mist: THREE.Points
  private pPos: Float32Array
  private pVel: Float32Array
  private pLife: Float32Array
  private pSize: Float32Array
  private pAlpha: Float32Array
  private mPos: Float32Array
  private mLife: Float32Array
  private emitAcc = 0
  private time = 0
  private waterY = 8.5
  private reservoirY = 88

  constructor(gateXs: number[]) {
    this.group.name = '泄洪水流与消能'

    gateXs.forEach((x) => {
      const geo = this.createSheet()
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: Math.random() * 10 },
          uIntensity: { value: 0 },
          uSpeed: { value: 1 },
          uLevel: { value: 0 },
          uLift: { value: 0 },
          uWaterY: { value: this.waterY },
          uColor: { value: new THREE.Color(0x7cc9dc) },
        },
        vertexShader: flowVertex,
        fragmentShader: flowFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geo, mat)
      // 几何以闸孔中心为原点，保证缩放/摆动不会让水舌偏离闸门
      mesh.position.x = x
      mesh.renderOrder = 3
      mesh.name = `泄洪水舌-${x}`
      this.group.add(mesh)

      // 消力池内两片翻滚泡沫（落水点 → 下游）
      const turmoilMats: THREE.ShaderMaterial[] = []
      const turmoilPlanes: THREE.Mesh[] = []
      for (let i = 0; i < 2; i++) {
        const tm = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: Math.random() * 10 },
            uIntensity: { value: 0 },
            uSeed: { value: x * 0.1 + i * 3.7 },
          },
          vertexShader: turmoilVertex,
          fragmentShader: turmoilFragment,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(19, 34), tm)
        plane.rotation.x = -Math.PI / 2
        plane.position.set(x, this.waterY + 0.35 + i * 0.15, 48 + i * 30)
        plane.renderOrder = 4
        this.group.add(plane)
        turmoilMats.push(tm)
        turmoilPlanes.push(plane)
      }
      this.gates.push({ x, mesh, mat, turmoilMats, turmoilPlanes, intensity: 0, discharge: 0, level: 0, lift: 0 })
    })

    // 飞溅粒子
    this.pPos = new Float32Array(MAX_PARTICLES * 3)
    this.pVel = new Float32Array(MAX_PARTICLES * 3)
    this.pLife = new Float32Array(MAX_PARTICLES)
    this.pSize = new Float32Array(MAX_PARTICLES)
    this.pAlpha = new Float32Array(MAX_PARTICLES)
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3))
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1))
    pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1))
    const pMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xdff6ff) } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.particles = new THREE.Points(pGeo, pMat)
    this.particles.frustumCulled = false
    this.particles.renderOrder = 5
    this.group.add(this.particles)

    // 水雾（上升消散）
    this.mPos = new Float32Array(MAX_MIST * 3)
    this.mLife = new Float32Array(MAX_MIST)
    const mGeo = new THREE.BufferGeometry()
    mGeo.setAttribute('position', new THREE.BufferAttribute(this.mPos, 3))
    mGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX_MIST).fill(9), 1))
    mGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX_MIST), 1))
    const mMistMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xc8e7f2) } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
      opacity: 0.35,
    })
    this.mist = new THREE.Points(mGeo, mMistMat)
    this.mist.frustumCulled = false
    this.mist.renderOrder = 5
    this.group.add(this.mist)
  }

  /** 水舌曲面：以闸孔中心为原点，沿结构面从闸门下游面铺到消力池 */
  private createSheet(): THREE.BufferGeometry {
    const segU = 12
    const segV = 40
    const pos: number[] = []
    const uv: number[] = []
    const thick: number[] = []
    const idx: number[] = []
    for (let j = 0; j <= segV; j++) {
      const v = j / segV
      const z = GATE_FACE_Z + (SHEET_END_Z - GATE_FACE_Z) * v
      const y = structureY(z)
      const w = halfWidth(z)
      const tk = thicknessWeight(z)
      for (let i = 0; i <= segU; i++) {
        const u = i / segU
        pos.push((u - 0.5) * w * 2, y, z)
        uv.push(u, v)
        thick.push(tk)
      }
    }
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * (segU + 1) + i
        const b = a + 1
        const c = a + segU + 1
        const d = c + 1
        idx.push(a, c, b, b, c, d)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('aThick', new THREE.Float32BufferAttribute(thick, 1))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }

  /** 开度与泄流量同步注入（由业务 watcher 驱动） */
  setOpenings(openings: number[], discharges: number[]) {
    this.openings = openings
    this.discharges = discharges
  }

  /** 下游水位联动：水舌落点、消力池泡沫与水花高度随之调整 */
  setWaterLevel(y: number) {
    this.waterY = y
    this.gates.forEach((g) => {
      g.mat.uniforms.uWaterY.value = y
      g.turmoilPlanes.forEach((p, i) => {
        p.position.y = y + 0.35 + i * 0.15
      })
    })
  }

  /** 上游库水位联动：闸孔出流水深不会超过堰顶以上水头 */
  setReservoirLevel(y: number) {
    this.reservoirY = y
  }

  private effectLevel(opening: number) {
    if (opening <= 0) return 0
    if (opening <= 20) return 1
    if (opening <= 50) return 2
    if (opening <= 80) return 3
    return 4
  }

  private spawnParticle(gateIndex: number, impact: boolean) {
    let idx = -1
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) { idx = i; break }
    }
    if (idx < 0) return
    const gate = this.gates[gateIndex]
    const i3 = idx * 3
    if (impact) {
      // 落水点飞溅
      const z0 = landingZ(this.waterY)
      this.pPos[i3] = gate.x + (Math.random() - 0.5) * 13
      this.pPos[i3 + 1] = this.waterY + 0.5 + Math.random() * 2
      this.pPos[i3 + 2] = z0 - 4 + Math.random() * 14
      this.pVel[i3] = (Math.random() - 0.5) * 22
      this.pVel[i3 + 1] = 11 + Math.random() * 20
      this.pVel[i3 + 2] = (Math.random() - 0.15) * 20
      this.pSize[idx] = 1.8 + Math.random() * 3.4
    } else {
      // 闸门出口水花：贴着门叶下缘
      this.pPos[i3] = gate.x + (Math.random() - 0.5) * 12
      this.pPos[i3 + 1] = CREST_Y + gate.lift + Math.random() * 1.5
      this.pPos[i3 + 2] = GATE_FACE_Z + Math.random() * 7
      this.pVel[i3] = (Math.random() - 0.5) * 9
      this.pVel[i3 + 1] = 1 + Math.random() * 6
      this.pVel[i3 + 2] = 4 + Math.random() * 9
      this.pSize[idx] = 1.1 + Math.random() * 2.2
    }
    this.pLife[idx] = 0.5 + Math.random() * 1.4
    this.pAlpha[idx] = Math.min(0.92, 0.35 + gate.intensity * 0.55)
  }

  private spawnMist(gateIndex: number) {
    let idx = -1
    for (let i = 0; i < MAX_MIST; i++) {
      if (this.mLife[i] <= 0) { idx = i; break }
    }
    if (idx < 0) return
    const i3 = idx * 3
    const z0 = landingZ(this.waterY)
    this.mPos[i3] = this.gates[gateIndex].x + (Math.random() - 0.5) * 18
    this.mPos[i3 + 1] = this.waterY + 1 + Math.random() * 4
    this.mPos[i3 + 2] = z0 + Math.random() * 30
    this.mLife[idx] = 1.4 + Math.random() * 2.2
  }

  update(dt: number, flowRatio: number) {
    this.time += dt
    let totalIntensity = 0

    this.gates.forEach((g, i) => {
      const opening = this.openings[i] ?? 0
      const target = opening / 100
      g.intensity += (target - g.intensity) * Math.min(1, dt * 3)
      g.level = this.effectLevel(opening)
      g.discharge = this.discharges[i] ?? 0
      // 闸门实际提升高度决定闸孔出流水层厚度；开度大于堰上水头时按自由出流取水头
      const head = Math.max(0.6, this.reservoirY - CREST_Y - 0.3)
      g.lift = Math.min(g.intensity * GATE_HEIGHT, head)
      const strength = g.intensity * (0.45 + flowRatio * 0.55)
      totalIntensity += strength

      const u = g.mat.uniforms
      u.uTime.value += dt
      u.uIntensity.value = strength
      u.uLevel.value = g.level / 4
      u.uLift.value = g.lift
      u.uSpeed.value = 0.7 + g.level * 0.42 + flowRatio * 0.5
      g.turmoilMats.forEach((tm) => {
        tm.uniforms.uTime.value += dt
        tm.uniforms.uIntensity.value = strength * (0.55 + g.level * 0.12)
      })
    })

    // 粒子发射速率随泄流量变化
    this.emitAcc += totalIntensity * dt * 115
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1
      const active = this.gates.map((g, i) => ({ g, i })).filter(({ g }) => g.intensity > 0.02)
      if (!active.length) break
      const pick = active[Math.floor(Math.random() * active.length)]
      this.spawnParticle(pick.i, Math.random() > 0.42)
      if (Math.random() < 0.16) this.spawnMist(pick.i)
    }

    // 飞溅粒子物理
    const posAttr = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute
    const sizeAttr = this.particles.geometry.getAttribute('aSize') as THREE.BufferAttribute
    const alphaAttr = this.particles.geometry.getAttribute('aAlpha') as THREE.BufferAttribute
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) { this.pAlpha[i] = 0; continue }
      const i3 = i * 3
      this.pVel[i3 + 1] -= 22 * dt // 重力
      this.pPos[i3] += this.pVel[i3] * dt
      this.pPos[i3 + 1] += this.pVel[i3 + 1] * dt
      this.pPos[i3 + 2] += this.pVel[i3 + 2] * dt
      this.pLife[i] -= dt
      if (this.pPos[i3 + 1] < this.waterY + 0.2 || this.pLife[i] <= 0) this.pLife[i] = 0
      this.pAlpha[i] = Math.max(0, Math.min(0.9, this.pLife[i] * 0.65))
    }
    posAttr.needsUpdate = true
    sizeAttr.needsUpdate = true
    alphaAttr.needsUpdate = true

    // 水雾上升
    const mPosAttr = this.mist.geometry.getAttribute('position') as THREE.BufferAttribute
    const mAlphaAttr = this.mist.geometry.getAttribute('aAlpha') as THREE.BufferAttribute
    for (let i = 0; i < MAX_MIST; i++) {
      if (this.mLife[i] <= 0) { mAlphaAttr.setX(i, 0); continue }
      this.mLife[i] -= dt
      this.mPos[i * 3 + 1] += dt * 5
      this.mPos[i * 3] += dt * 2.5
      mAlphaAttr.setX(i, Math.max(0, this.mLife[i] * 0.12))
    }
    mPosAttr.needsUpdate = true
    mAlphaAttr.needsUpdate = true
  }
}
