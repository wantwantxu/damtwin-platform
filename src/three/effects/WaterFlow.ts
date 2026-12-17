import * as THREE from 'three'
import { DAM, OGEE, CHUTE_END_Z, chuteY, chuteNormal, plungeZ } from '@/three/dam/profile'
import type { WaterAtmosphere } from '@/three/reservoir/WaterSurface'

const GATE_FACE_Z = DAM.gateFaceZ
const GATE_HEIGHT = 18
const GATE_HALF_WIDTH = 7.25
const SHEET_END_Z = CHUTE_END_Z + 0.6
const FOAM_FIELD_Z0 = 22
const FOAM_FIELD_Z1 = 134
const FOAM_FIELD_CENTER = (FOAM_FIELD_Z0 + FOAM_FIELD_Z1) / 2
const FOAM_FIELD_DEPTH = FOAM_FIELD_Z1 - FOAM_FIELD_Z0

/** 闸孔内受闸墩约束等宽，泄槽下段逐渐扩散 */
function halfWidth(z: number): number {
  if (z <= OGEE.endZ) return GATE_HALF_WIDTH
  return GATE_HALF_WIDTH + Math.min(2.3, (z - OGEE.endZ) * 0.055)
}

/** 水层厚度权重：闸门处等于开度高度，沿泄槽加速变薄，末端掺气膨胀 */
function depthWeight(z: number): number {
  const p = Math.max(0, Math.min(1, (z - GATE_FACE_Z) / (SHEET_END_Z - GATE_FACE_Z)))
  const thin = 1 - 0.78 * Math.min(1, Math.max(0, (p - 0.12) / 0.78))
  const aerate = 0.3 * Math.max(0, (p - 0.78) / 0.22)
  return thin + aerate
}

/* ------------------------------------------------------------------ */
/* 主水舌：贴合堰顶与泄槽曲面，沿程加速掺气，带顺流条纹与白水           */
/* ------------------------------------------------------------------ */
const sheetVertex = /* glsl */ `
  uniform float uTime;
  uniform float uLift;
  uniform float uWaterY;
  attribute vec3 aNormal;
  attribute float aThick;
  varying vec2 vUv;
  varying vec3 vNrm;
  varying float vSub;

  void main() {
    vUv = uv;
    vec3 p = position;
    // 水层厚度 = 闸门提升高度 × 沿程厚度权重；始终贴附在过流面上
    float depth = 0.22 + uLift * aThick;
    p += aNormal * depth;
    // 表面波纹（沿泄槽方向传播）
    float rip = sin(p.z * 0.85 - uTime * 8.5 + p.x * 0.45) * 0.10
              + sin(p.z * 1.6 + uTime * 12.0 + uv.x * 9.0) * 0.055;
    p += aNormal * rip * (0.35 + uv.y);
    float surfY = p.y;
    vSub = clamp((surfY - uWaterY) / 2.4, 0.0, 1.0);
    p.y = max(p.y, uWaterY + 0.16);
    vNrm = normalize(mat3(modelMatrix) * aNormal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

const sheetFragment = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSpeed;
  uniform float uLevel;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec3 vNrm;
  varying float vSub;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * noise(p);
      p = p * 2.07 + vec2(11.3, 5.7);
      a *= 0.5;
    }
    return s / 0.875;
  }

  void main() {
    if (uIntensity < 0.008) discard;
    float t = uTime * uSpeed;
    float prog = vUv.y;
    float across = vUv.x * 18.0;
    // 沿泄槽方向高速流动的条纹（各向异性拉伸噪声）
    float along = prog * 68.0 - t * 9.0;
    float n1 = fbm(vec2(across * 0.8 + sin(prog * 7.0) * 0.8, along * 0.45));
    float n2 = fbm(vec2(across * 2.7, along * 1.15 + 7.0));
    float streak = smoothstep(0.44, 0.76, n1) * 0.85 + smoothstep(0.54, 0.82, n2) * 0.45;

    // 堰顶水舌光滑青绿，沿泄槽逐渐掺气变白，入池前完全白化
    float foamBase = smoothstep(0.10, 0.60, prog);
    float lip = (1.0 - smoothstep(0.0, 0.07, prog)) * 0.4;
    float foam = clamp(foamBase * (0.38 + streak * 0.95) + lip * (0.45 + 0.55 * n2), 0.0, 1.0);

    // 侧向边缘随水流抖动羽化 + 边壁掺气白边
    float wob = (n2 - 0.5) * 0.07;
    float edge = smoothstep(0.0, 0.07 + wob * 0.6, vUv.x) * smoothstep(1.0, 0.93 - wob * 0.6, vUv.x);
    float sideDist = min(vUv.x, 1.0 - vUv.x);
    float edgeFoam = (1.0 - smoothstep(0.0, 0.17, sideDist)) * 0.42;
    foam = clamp(foam + edgeFoam * (0.35 + streak), 0.0, 1.0);

    vec3 glassy = vec3(0.018, 0.10, 0.12);
    vec3 aerated = vec3(0.11, 0.28, 0.31);
    vec3 white = vec3(0.88, 0.94, 0.96);
    vec3 col = mix(glassy, aerated, smoothstep(0.05, 0.48, prog));
    col = mix(col, white, foam);

    // 法线光照 + 高速水流表面波光
    float ndl = clamp(dot(normalize(vNrm), normalize(uSunDir)) * 0.5 + 0.55, 0.0, 1.0);
    col *= 0.76 + 0.36 * ndl;
    float glint = pow(max(0.0, n1 * n2 * 2.25 - 0.5), 3.0);
    col += uSunColor * glint * (1.0 - foam * 0.55) * 0.85;
    // 泄槽驻波明暗
    col *= 0.88 + 0.16 * sin(prog * 72.0 - t * 10.0 + vUv.x * 5.0);

    float vis = clamp(uIntensity * 6.0, 0.0, 1.0);
    float alpha = vis * (0.86 + 0.12 * foam) * edge * mix(0.2, 1.0, vSub);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.98));
  }
`

/* ------------------------------------------------------------------ */
/* 消力池水跃翻滚泡沫场：随下游水位浮动的起伏水面 + 顺流白沫            */
/* ------------------------------------------------------------------ */
const foamVertex = /* glsl */ `
  uniform float uTime;
  uniform float uFlow;
  uniform float uPlungeZ;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * noise(p);
      p = p * 2.05 + vec2(7.1, 3.3);
      a *= 0.5;
    }
    return s / 0.875;
  }

  void main() {
    vec3 p = position;
    float s = p.z - uPlungeZ;
    // 水跃旋滚：入池点处隆起最高，向下游衰减
    float roller = exp(-max(s, 0.0) * 0.042) * smoothstep(-3.0, 1.5, s);
    float turb = fbm(vec2(p.x * 0.07, p.z * 0.055 - uTime * 1.8));
    float h = roller * (2.4 + 3.2 * uFlow) * (0.5 + 0.85 * turb);
    float rip = (noise(vec2(p.x * 0.2, p.z * 0.16 - uTime * 3.0)) - 0.5) * 0.8;
    h += rip * smoothstep(-2.0, 6.0, s) * (1.0 - smoothstep(45.0, 95.0, s));
    p.y += h;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const foamFragment = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uFlow;
  uniform float uPlungeZ;
  uniform float uSpanMin;
  uniform float uSpanMax;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * noise(p);
      p = p * 2.06 + vec2(9.3, 4.1);
      a *= 0.5;
    }
    return s / 0.875;
  }

  void main() {
    if (uIntensity < 0.01) discard;
    float wx = vWorld.x;
    float wz = vWorld.z;
    float s = wz - uPlungeZ;
    float t = uTime;

    // 只在开启的闸孔下游形成泡沫带，向下游逐渐横向扩散
    float spread = smoothstep(-2.0, 36.0, s) * 16.0;
    float mask = smoothstep(uSpanMin - 9.0 - spread, uSpanMin + 2.0, wx)
               * (1.0 - smoothstep(uSpanMax - 2.0, uSpanMax + 9.0 + spread, wx));

    // 顺流拉长的翻滚泡沫纹理
    float n1 = fbm(vec2(wx * 0.30 + sin(wz * 0.05) * 1.0, wz * 0.06 - t * 3.0));
    float n2 = fbm(vec2(wx * 0.78, wz * 0.16 - t * 5.2));
    float foamTex = smoothstep(0.42, 0.72, n1 * 0.64 + n2 * 0.42);

    float roller = exp(-max(s, 0.0) * 0.04) * smoothstep(-4.0, 2.0, s);
    float trail = smoothstep(-3.0, 3.0, s) * (1.0 - smoothstep(26.0, 68.0, s));
    float foamAmt = clamp(roller * (0.72 + 0.55 * foamTex) + trail * foamTex * 0.4, 0.0, 1.0);

    vec3 deep = vec3(0.018, 0.075, 0.09);
    vec3 aerated = vec3(0.16, 0.30, 0.32);
    vec3 white = vec3(0.86, 0.92, 0.95);
    vec3 col = mix(deep, aerated, smoothstep(0.0, 0.55, foamTex));
    col = mix(col, white, smoothstep(0.22, 0.82, foamAmt));
    col += vec3(0.12, 0.14, 0.15) * pow(foamTex, 4.0) * roller;

    float side = 1.0 - smoothstep(54.0, 64.0, abs(wx));
    float zfade = smoothstep(24.0, 34.0, wz) * (1.0 - smoothstep(100.0, 134.0, wz));
    float alpha = uIntensity * clamp(foamAmt * 0.95 + trail * 0.07, 0.0, 0.96) * mask * side * zfade;
    gl_FragColor = vec4(col, alpha);
  }
`

/* ------------------------------------------------------------------ */
/* 水花 / 水雾粒子                                                      */
/* ------------------------------------------------------------------ */
const particleVertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (430.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`
const particleFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform sampler2D uMap;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    if (tex.a < 0.01) discard;
    gl_FragColor = vec4(uColor, tex.a * vAlpha);
  }
`

function createSpriteTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  return tex
}

interface FlowGate {
  x: number
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  intensity: number
  discharge: number
  level: number
  lift: number
}

const MAX_PARTICLES = 2200
const MAX_MIST = 320

/** 完整泄洪效果链：闸孔出流 → 堰面/泄槽水舌 → 水跃旋滚泡沫场 → 飞溅粒子 → 水雾 → 下游扩散 */
export class WaterFlow {
  readonly group = new THREE.Group()
  private gates: FlowGate[] = []
  private openings: number[] = []
  private discharges: number[] = []
  private foamMesh: THREE.Mesh
  private foamMat: THREE.ShaderMaterial
  private particles: THREE.Points
  private mist: THREE.Points
  private pPos: Float32Array
  private pVel: Float32Array
  private pLife: Float32Array
  private pMaxLife: Float32Array
  private pSize: Float32Array
  private pAlpha: Float32Array
  private mPos: Float32Array
  private mVel: Float32Array
  private mLife: Float32Array
  private mMaxLife: Float32Array
  private mBaseSize: Float32Array
  private emitAcc = 0
  private time = 0
  private waterY = 8.5
  private reservoirY = 88
  private currentPlungeZ = plungeZ(8.5)
  private sunDir = new THREE.Vector3(-0.5, 0.8, 0.4).normalize()
  private sunColor = new THREE.Color(0xffeccb)
  private shared = {
    uWaterY: { value: 8.5 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xffeccb) },
  }

  constructor(gateXs: number[]) {
    this.group.name = '泄洪水流与消能'

    // 消力池水跃泡沫场
    const foamGeo = new THREE.PlaneGeometry(DAM.basinHalfWidth * 2, FOAM_FIELD_DEPTH, 72, 56)
    foamGeo.rotateX(-Math.PI / 2)
    foamGeo.translate(0, 0, FOAM_FIELD_CENTER)
    this.foamMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uFlow: { value: 0 },
        uPlungeZ: { value: this.currentPlungeZ },
        uSpanMin: { value: 0 },
        uSpanMax: { value: 0 },
      },
      vertexShader: foamVertex,
      fragmentShader: foamFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.foamMesh = new THREE.Mesh(foamGeo, this.foamMat)
    this.foamMesh.position.y = this.waterY + 0.04
    this.foamMesh.renderOrder = 4
    this.foamMesh.frustumCulled = false
    this.foamMesh.name = '消力池水跃泡沫'
    this.group.add(this.foamMesh)

    // 每孔一条贴面水舌
    gateXs.forEach((x) => {
      const geo = this.createSheet()
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: Math.random() * 10 },
          uIntensity: { value: 0 },
          uSpeed: { value: 1 },
          uLevel: { value: 0 },
          uLift: { value: 0 },
          uWaterY: this.shared.uWaterY,
          uSunDir: this.shared.uSunDir,
          uSunColor: this.shared.uSunColor,
        },
        vertexShader: sheetVertex,
        fragmentShader: sheetFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.x = x
      mesh.renderOrder = 3
      mesh.name = `泄洪水舌-${x}`
      this.group.add(mesh)
      this.gates.push({ x, mesh, mat, intensity: 0, discharge: 0, level: 0, lift: 0 })
    })

    const spriteTex = createSpriteTexture()

    // 飞溅水花
    this.pPos = new Float32Array(MAX_PARTICLES * 3)
    this.pVel = new Float32Array(MAX_PARTICLES * 3)
    this.pLife = new Float32Array(MAX_PARTICLES)
    this.pMaxLife = new Float32Array(MAX_PARTICLES)
    this.pSize = new Float32Array(MAX_PARTICLES)
    this.pAlpha = new Float32Array(MAX_PARTICLES)
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3))
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1))
    pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1))
    const pMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xf2fbff) }, uMap: { value: spriteTex } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
    })
    this.particles = new THREE.Points(pGeo, pMat)
    this.particles.frustumCulled = false
    this.particles.renderOrder = 6
    this.group.add(this.particles)

    // 水雾（上升、扩散、消散）
    this.mPos = new Float32Array(MAX_MIST * 3)
    this.mVel = new Float32Array(MAX_MIST * 3)
    this.mLife = new Float32Array(MAX_MIST)
    this.mMaxLife = new Float32Array(MAX_MIST)
    this.mBaseSize = new Float32Array(MAX_MIST)
    const mGeo = new THREE.BufferGeometry()
    mGeo.setAttribute('position', new THREE.BufferAttribute(this.mPos, 3))
    mGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX_MIST), 1))
    mGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX_MIST), 1))
    const mMistMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xe6f3f8) }, uMap: { value: spriteTex } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
    })
    this.mist = new THREE.Points(mGeo, mMistMat)
    this.mist.frustumCulled = false
    this.mist.renderOrder = 5
    this.group.add(this.mist)
  }

  /** 水舌曲面：以闸孔中心为原点，沿 WES 堰面与泄槽曲面铺到消力池 */
  private createSheet(): THREE.BufferGeometry {
    const segU = 10
    const segV = 72
    const pos: number[] = []
    const uv: number[] = []
    const nrm: number[] = []
    const thick: number[] = []
    const idx: number[] = []
    for (let j = 0; j <= segV; j++) {
      const v = j / segV
      const z = GATE_FACE_Z + (SHEET_END_Z - GATE_FACE_Z) * v
      const y = chuteY(z)
      const [ny, nz] = chuteNormal(z)
      const w = halfWidth(z)
      const tk = depthWeight(z)
      for (let i = 0; i <= segU; i++) {
        const u = i / segU
        pos.push((u - 0.5) * w * 2, y, z)
        uv.push(u, v)
        nrm.push(0, ny, nz)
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
    geo.setAttribute('aNormal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('aThick', new THREE.Float32BufferAttribute(thick, 1))
    geo.setIndex(idx)
    geo.computeBoundingSphere()
    return geo
  }

  /** 开度与泄流量同步注入（由业务 watcher 驱动） */
  setOpenings(openings: number[], discharges: number[]) {
    this.openings = openings
    this.discharges = discharges
  }

  /** 下游水位联动：水舌入池点、水跃泡沫场与水花高度随之调整 */
  setWaterLevel(y: number) {
    this.waterY = y
    this.shared.uWaterY.value = y
    this.currentPlungeZ = plungeZ(y)
    this.foamMat.uniforms.uPlungeZ.value = this.currentPlungeZ
    this.foamMesh.position.y = y + 0.04
  }

  /** 上游库水位联动：闸孔出流水深不超过堰顶以上水头 */
  setReservoirLevel(y: number) {
    this.reservoirY = y
  }

  /** 同步太阳方向与颜色，用于水舌高光 */
  setAtmosphere(a: WaterAtmosphere) {
    this.sunDir.copy(a.sunDir)
    this.sunColor.copy(a.sunColor)
    this.shared.uSunDir.value.copy(a.sunDir)
    this.shared.uSunColor.value.copy(a.sunColor)
  }

  private effectLevel(opening: number) {
    if (opening <= 0) return 0
    if (opening <= 20) return 1
    if (opening <= 50) return 2
    if (opening <= 80) return 3
    return 4
  }

  private spawnParticle(gateIndex: number, kind: number) {
    let idx = -1
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) { idx = i; break }
    }
    if (idx < 0) return
    const gate = this.gates[gateIndex]
    const i3 = idx * 3
    const rnd = Math.random
    if (kind === 0) {
      // 入池点飞溅：高速向上、向下游抛射
      this.pPos[i3] = gate.x + (rnd() - 0.5) * 15
      this.pPos[i3 + 1] = this.waterY + 0.6 + rnd() * 1.8
      this.pPos[i3 + 2] = this.currentPlungeZ - 1.5 + rnd() * 5
      this.pVel[i3] = (rnd() - 0.5) * 11
      this.pVel[i3 + 1] = 9 + rnd() * 23
      this.pVel[i3 + 2] = 3 + rnd() * 18
      this.pSize[idx] = 1.4 + rnd() * 3.6
      this.pMaxLife[idx] = 0.45 + rnd() * 1.05
    } else if (kind === 1) {
      // 水跃旋滚区抛洒水花
      this.pPos[i3] = gate.x + (rnd() - 0.5) * 22
      this.pPos[i3 + 1] = this.waterY + 1.2 + rnd() * 3.4
      this.pPos[i3 + 2] = this.currentPlungeZ + 3 + rnd() * 34
      this.pVel[i3] = (rnd() - 0.5) * 14
      this.pVel[i3 + 1] = 5 + rnd() * 14
      this.pVel[i3 + 2] = 5 + rnd() * 14
      this.pSize[idx] = 0.9 + rnd() * 2.6
      this.pMaxLife[idx] = 0.4 + rnd() * 0.9
    } else {
      // 闸门出口 / 泄槽水雾
      this.pPos[i3] = gate.x + (rnd() - 0.5) * 13
      this.pPos[i3 + 1] = DAM.overflowY + gate.lift + rnd() * 1.3
      this.pPos[i3 + 2] = GATE_FACE_Z + 1 + rnd() * 11
      this.pVel[i3] = (rnd() - 0.5) * 7
      this.pVel[i3 + 1] = 0.5 + rnd() * 4
      this.pVel[i3 + 2] = 5 + rnd() * 10
      this.pSize[idx] = 0.8 + rnd() * 1.6
      this.pMaxLife[idx] = 0.4 + rnd() * 0.7
    }
    this.pLife[idx] = this.pMaxLife[idx]
    this.pAlpha[idx] = 0.45 + rnd() * 0.4
  }

  private spawnMist(gateIndex: number) {
    let idx = -1
    for (let i = 0; i < MAX_MIST; i++) {
      if (this.mLife[i] <= 0) { idx = i; break }
    }
    if (idx < 0) return
    const i3 = idx * 3
    const rnd = Math.random
    const gate = this.gates[gateIndex]
    this.mPos[i3] = gate.x + (rnd() - 0.5) * 34
    this.mPos[i3 + 1] = this.waterY + 2 + rnd() * 5
    this.mPos[i3 + 2] = this.currentPlungeZ + rnd() * 32
    this.mVel[i3] = (rnd() - 0.5) * 3
    this.mVel[i3 + 1] = 2.6 + rnd() * 3.4
    this.mVel[i3 + 2] = 1 + rnd() * 5
    this.mMaxLife[idx] = 2.2 + rnd() * 2.4
    this.mLife[idx] = this.mMaxLife[idx]
    this.mBaseSize[idx] = 11 + rnd() * 16
  }

  update(dt: number, flowRatio: number) {
    this.time += dt
    let totalStrength = 0
    let minX = Infinity
    let maxX = -Infinity

    this.gates.forEach((g, i) => {
      const opening = this.openings[i] ?? 0
      const target = opening / 100
      g.intensity += (target - g.intensity) * Math.min(1, dt * 2.6)
      if (target === 0 && g.intensity < 0.002) g.intensity = 0
      g.level = this.effectLevel(opening)
      g.discharge = this.discharges[i] ?? 0
      // 闸门实际提升高度决定闸孔出流水层厚度；开度大于堰上水头时按自由出流取水头
      const head = Math.max(0.6, this.reservoirY - DAM.overflowY - 0.25)
      g.lift = Math.min(g.intensity * GATE_HEIGHT, head)
      const strength = g.intensity * (0.45 + flowRatio * 0.55)
      totalStrength += strength
      if (g.intensity > 0.02) {
        minX = Math.min(minX, g.x)
        maxX = Math.max(maxX, g.x)
      }
      const u = g.mat.uniforms
      u.uTime.value += dt
      u.uIntensity.value = strength
      u.uLevel.value = g.level / 4
      u.uLift.value = g.lift
      u.uSpeed.value = 0.75 + g.level * 0.4 + flowRatio * 0.5
    })

    // 消力池泡沫场：强度、水跃高度与横向覆盖范围
    const fu = this.foamMat.uniforms
    fu.uTime.value += dt
    fu.uIntensity.value = Math.min(1, totalStrength / 0.6)
    fu.uFlow.value = Math.min(1.2, flowRatio)
    fu.uSpanMin.value = Number.isFinite(minX) ? minX : 0
    fu.uSpanMax.value = Number.isFinite(maxX) ? maxX : 0

    // 粒子发射速率随泄流量变化
    this.emitAcc += totalStrength * dt * 340
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1
      const active: number[] = []
      this.gates.forEach((g, i) => {
        if (g.intensity > 0.02) active.push(i)
      })
      if (!active.length) break
      const pick = active[Math.floor(Math.random() * active.length)]
      const r = Math.random()
      const kind = r < 0.55 ? 0 : r < 0.85 ? 1 : 2
      this.spawnParticle(pick, kind)
      if (Math.random() < 0.12) this.spawnMist(pick)
    }

    // 飞溅粒子物理
    const posAttr = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute
    const sizeAttr = this.particles.geometry.getAttribute('aSize') as THREE.BufferAttribute
    const alphaAttr = this.particles.geometry.getAttribute('aAlpha') as THREE.BufferAttribute
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) { this.pAlpha[i] = 0; continue }
      const i3 = i * 3
      this.pVel[i3 + 1] -= 21 * dt // 重力
      this.pPos[i3] += this.pVel[i3] * dt
      this.pPos[i3 + 1] += this.pVel[i3 + 1] * dt
      this.pPos[i3 + 2] += this.pVel[i3 + 2] * dt
      this.pLife[i] -= dt
      if (this.pPos[i3 + 1] < this.waterY + 0.15 || this.pLife[i] <= 0) {
        this.pLife[i] = 0
        this.pAlpha[i] = 0
        continue
      }
      const t = this.pLife[i] / this.pMaxLife[i]
      this.pAlpha[i] = Math.min(0.82, t * 1.5 * (0.5 + 0.5 * Math.min(1, this.pLife[i] * 4)))
    }
    posAttr.needsUpdate = true
    sizeAttr.needsUpdate = true
    alphaAttr.needsUpdate = true

    // 水雾：上升、扩散、渐隐
    const mPosAttr = this.mist.geometry.getAttribute('position') as THREE.BufferAttribute
    const mSizeAttr = this.mist.geometry.getAttribute('aSize') as THREE.BufferAttribute
    const mAlphaAttr = this.mist.geometry.getAttribute('aAlpha') as THREE.BufferAttribute
    for (let i = 0; i < MAX_MIST; i++) {
      if (this.mLife[i] <= 0) {
        mAlphaAttr.setX(i, 0)
        continue
      }
      const i3 = i * 3
      this.mLife[i] -= dt
      this.mPos[i3] += this.mVel[i3] * dt
      this.mPos[i3 + 1] += this.mVel[i3 + 1] * dt
      this.mPos[i3 + 2] += this.mVel[i3 + 2] * dt
      const age = 1 - this.mLife[i] / this.mMaxLife[i]
      const fade = Math.sin(Math.PI * Math.min(1, age)) ** 0.8
      mAlphaAttr.setX(i, Math.max(0, fade * 0.16))
      mSizeAttr.setX(i, this.mBaseSize[i] * (0.55 + 0.95 * age))
    }
    mPosAttr.needsUpdate = true
    mSizeAttr.needsUpdate = true
    mAlphaAttr.needsUpdate = true
  }
}
