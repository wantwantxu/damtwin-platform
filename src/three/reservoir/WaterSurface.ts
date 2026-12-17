import * as THREE from 'three'
import { terrainHeight } from '@/three/terrain/Terrain'

export interface WaterAtmosphere {
  top: THREE.Color
  horizon: THREE.Color
  sunColor: THREE.Color
  sunDir: THREE.Vector3
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uAmplitude;
  uniform vec2 uFlowDir;
  varying vec3 vWorld;
  varying vec3 vNormalW;

  float wave(vec2 p, float t) {
    vec2 d = normalize(uFlowDir + vec2(0.0001));
    float w1 = sin(dot(p, vec2(0.021, 0.012)) * 3.0 + t * 1.15) * 0.5;
    float w2 = sin(dot(p, vec2(-0.016, 0.026)) * 4.4 - t * 1.65) * 0.3;
    float w3 = sin(dot(p, d) * 0.085 + t * 2.1) * 0.22;
    float w4 = sin(p.x * 0.006 - p.y * 0.009 + t * 0.55) * 0.34;
    return (w1 + w2 + w3 + w4) * uAmplitude;
  }

  void main() {
    vec3 pos = position;
    float eps = 2.0;
    float h = wave(pos.xz, uTime);
    float hx = wave(pos.xz + vec2(eps, 0.0), uTime);
    float hz = wave(pos.xz + vec2(0.0, eps), uTime);
    pos.y += h;
    vNormalW = normalize(vec3(-(hx - h) / eps, 1.0, -(hz - h) / eps));
    vec4 world = modelMatrix * vec4(pos, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uHeightMap;
  uniform float uHeightMin;
  uniform float uHeightRange;
  uniform float uWaterY;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec2 uFlowDir;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uFlowStrength;
  uniform float uRain;
  uniform float uLevelVel;
  uniform float uDownstream;
  uniform float uDetail;
  varying vec3 vWorld;
  varying vec3 vNormalW;

  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = wHash(i);
    float b = wHash(i + vec2(1.0, 0.0));
    float c = wHash(i + vec2(0.0, 1.0));
    float d = wHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float wFbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * wNoise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return s / 0.875;
  }
  // 随流向平流的高频波纹高度场（用于解析法线扰动）
  float rippleField(vec2 p, float t) {
    vec2 d = normalize(uFlowDir + vec2(0.0001));
    float n1 = wNoise(p * 0.055 + d * t * 0.5);
    float n2 = wNoise(p * 0.16 - d * t * 0.7 + 23.0);
    return n1 * 0.66 + n2 * 0.34;
  }

  void main() {
    // 高度纹理按世界坐标采样，避免两块水面 UV 方向不一致导致水线错位
    vec2 heightUv = vec2((vWorld.x + 900.0) / 1800.0, (vWorld.z + 900.0) / 1800.0);
    float terrainH = texture2D(uHeightMap, heightUv).r * uHeightRange + uHeightMin;
    float depth = uWaterY - terrainH;
    if (depth < -0.35) discard;

    vec2 p = vWorld.xz;
    float e = 1.5;
    float r0 = rippleField(p, uTime);
    float rx = rippleField(p + vec2(e, 0.0), uTime);
    float rz = rippleField(p + vec2(0.0, e), uTime);
    float amp = (0.5 + uFlowStrength * 0.85) * uDetail;
    vec3 n = normalize(vec3(
      vNormalW.x * mix(0.55, 1.0, uDetail) - (rx - r0) / e * 6.8 * amp,
      1.0,
      vNormalW.z * mix(0.55, 1.0, uDetail) - (rz - r0) / e * 6.8 * amp
    ));

    vec3 viewDir = normalize(cameraPosition - vWorld);
    float ndv = clamp(dot(n, viewDir), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

    // 天空反射（随天气 / 专题模式变化）
    vec3 reflDir = reflect(-viewDir, n);
    float skyF = clamp(reflDir.y * 1.35 + 0.08, 0.0, 1.0);
    vec3 skyCol = mix(uSkyHorizon, uSkyTop, pow(skyF, 0.8));

    // 水深决定的体色（浅水偏绿、深水偏蓝）
    float depthMix = clamp(depth / 26.0, 0.0, 1.0);
    vec3 body = mix(uShallow, uDeep, pow(depthMix, 0.65));
    float crest = clamp((r0 - 0.5) * 2.2, 0.0, 1.0);
    body += uSunColor * 0.06 * crest * (0.4 + 0.6 * (1.0 - depthMix));
    vec3 col = mix(body, skyCol, fresnel * 0.72);

    // 日光镜面高光 + 细碎波光
    vec3 hvec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(n, hvec), 0.0), 240.0);
    float glint = smoothstep(0.6, 0.92, wNoise(p * 1.4 + vec2(uTime * 1.7, -uTime * 1.3)));
    col += uSunColor * spec * (1.5 + glint * 2.2);

    // 岸线白沫：浅水区随波浪拍岸，水位上涨时叠加涌浪白边
    float shoreN = wNoise(p * 0.3 + vec2(uTime * 0.45, -uTime * 0.35));
    float shoreBand = 1.0 - smoothstep(0.0, 2.4 + shoreN * 2.2, depth);
    float lap = 0.5 + 0.5 * sin(depth * 3.6 - uTime * 2.3 + shoreN * 6.5 + p.x * 0.045);
    float foam = shoreBand * smoothstep(0.28, 0.84, lap * 0.62 + shoreN * 0.5);
    foam += (1.0 - smoothstep(0.0, 0.5, depth)) * 0.75;
    foam += shoreBand * clamp(uLevelVel, 0.0, 1.0) * 0.6 * smoothstep(0.2, 0.8, shoreN);
    foam = clamp(foam, 0.0, 1.0);

    if (uDownstream > 0.5) {
      // 泄洪：下游水面泡沫带与顺流条纹（越靠近消力池越强）
      float s1 = wFbm(vec2(p.x * 0.3 + sin(p.y * 0.02) * 0.9, p.y * 0.055 - uTime * (2.0 + uFlowStrength * 3.2)));
      float s2 = wNoise(vec2(p.x * 0.9, p.y * 0.16 - uTime * 6.0));
      float streak = smoothstep(0.6, 0.84, s1 * 0.82 + s2 * 0.26) * smoothstep(0.16, 0.55, uFlowStrength);
      float nearBasin = 1.0 - smoothstep(60.0, 260.0, p.y - 60.0);
      streak *= 0.22 + 0.78 * nearBasin;
      foam = clamp(foam + streak * 0.75, 0.0, 1.0);
    } else {
      // 库区风生细纹
      float wind = wFbm(vec2(p.x * 0.028, p.y * 0.011 - uTime * 0.12));
      col += vec3(0.03, 0.045, 0.05) * smoothstep(0.58, 0.85, wind);
    }

    // 雨滴涟漪：网格单元扩散圆环
    if (uRain > 0.01) {
      vec2 rp = p * 0.15;
      vec2 cell = floor(rp);
      vec2 f = fract(rp) - 0.5;
      float rnd = wHash(cell);
      vec2 c = (vec2(wHash(cell + 3.1), wHash(cell + 7.7)) - 0.5) * 0.55;
      float ph = fract(uTime * (0.85 + rnd * 0.7) + rnd * 11.0);
      float r = length(f - c);
      float ring = smoothstep(0.045, 0.0, abs(r - ph * 0.42)) * (1.0 - ph);
      col += vec3(0.45, 0.56, 0.62) * ring * uRain * 0.55;
    }

    col = mix(col, vec3(0.9, 0.94, 0.96), foam * 0.88);
    float alpha = clamp(mix(0.55, uOpacity, depthMix) + fresnel * 0.22 + foam * 0.5, 0.0, 0.985);
    gl_FragColor = vec4(col, alpha);
  }
`

/** 生成地形高度纹理（R 通道存储归一化高程），用于水深刻度与自动水线 */
function createHeightTexture(): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const hMin = -30
  const hRange = 290
  for (let j = 0; j < size; j++) {
    const z = -900 + (j / (size - 1)) * 1800
    for (let i = 0; i < size; i++) {
      const x = -900 + (i / (size - 1)) * 1800
      const h = terrainHeight(x, z)
      const v = Math.max(0, Math.min(255, Math.round(((h - hMin) / hRange) * 255)))
      const idx = (j * size + i) * 4
      data[idx] = v
      data[idx + 1] = v
      data[idx + 2] = v
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.needsUpdate = true
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

function createWaterUniforms(
  heightTex: THREE.DataTexture,
  waterY: number,
  amplitude: number,
  flow: [number, number],
  downstream: boolean,
) {
  return {
    uTime: { value: 0 },
    uAmplitude: { value: amplitude },
    uFlowDir: { value: new THREE.Vector2(flow[0], flow[1]) },
    uHeightMap: { value: heightTex },
    uHeightMin: { value: -30 },
    uHeightRange: { value: 290 },
    uWaterY: { value: waterY },
    uDeep: { value: new THREE.Color(0x0d3d5c) },
    uShallow: { value: new THREE.Color(0x2e7f95) },
    uSunColor: { value: new THREE.Color(0xffeccb) },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
    uSkyTop: { value: new THREE.Color(0x0b2a4d) },
    uSkyHorizon: { value: new THREE.Color(0x4b7896) },
    uOpacity: { value: 0.9 },
    uFlowStrength: { value: 0 },
    uRain: { value: 0 },
    uLevelVel: { value: 0 },
    uDownstream: { value: downstream ? 1 : 0 },
    uDetail: { value: downstream ? 1.0 : 0.62 },
  }
}

export class WaterSurface {
  readonly group = new THREE.Group()
  readonly reservoir: THREE.Mesh
  readonly downstream: THREE.Mesh
  private heightTex = createHeightTexture()
  private matReservoir: THREE.ShaderMaterial
  private matDownstream: THREE.ShaderMaterial
  private resUniforms: ReturnType<typeof createWaterUniforms>
  private downUniforms: ReturnType<typeof createWaterUniforms>
  /** 当前显示水位（平滑过渡后的场景坐标 y） */
  private resY = 88
  private downY = 8.5
  private targetRes = 88
  private targetDown = 8.5
  private snapped = false
  private levelVel = 0

  constructor() {
    this.resUniforms = createWaterUniforms(this.heightTex, 88, 0.3, [0.35, -0.94], false)
    this.downUniforms = createWaterUniforms(this.heightTex, 8.5, 0.4, [0.08, 1.0], true)
    this.downUniforms.uDeep.value = new THREE.Color(0x0d323c)
    this.downUniforms.uShallow.value = new THREE.Color(0x2a6664)
    this.downUniforms.uOpacity.value = 0.92

    this.matReservoir = new THREE.ShaderMaterial({
      uniforms: this.resUniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.matDownstream = new THREE.ShaderMaterial({
      uniforms: this.downUniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    // 库区水面：坝上游至库尾
    const resGeo = new THREE.PlaneGeometry(1800, 875, 110, 70)
    resGeo.rotateX(-Math.PI / 2)
    resGeo.translate(0, 0, -462.5)
    this.reservoir = new THREE.Mesh(resGeo, this.matReservoir)
    this.reservoir.name = '库区水面'
    this.reservoir.renderOrder = 2
    this.reservoir.userData.pickId = 'water-reservoir'
    this.reservoir.userData.pickKind = 'water'
    this.group.add(this.reservoir)

    // 下游水面：从泄槽坡脚（消力池）一直延伸到下游河道
    const downGeo = new THREE.PlaneGeometry(320, 900, 44, 84)
    downGeo.rotateX(-Math.PI / 2)
    downGeo.translate(0, 0, 470)
    this.downstream = new THREE.Mesh(downGeo, this.matDownstream)
    this.downstream.name = '下游水面'
    this.downstream.renderOrder = 2
    this.downstream.userData.pickId = 'water-downstream'
    this.downstream.userData.pickKind = 'water'
    this.group.add(this.downstream)
  }

  /** 当前平滑后的库水位（场景坐标 y） */
  get reservoirLevelY() {
    return this.resY
  }

  /** 当前平滑后的下游水位（场景坐标 y） */
  get downstreamLevelY() {
    return this.downY
  }

  /** 水位目标值：实际显示水位在 update 中平滑过渡，避免跳变 */
  setLevels(reservoirY: number, downstreamY: number) {
    this.targetRes = reservoirY
    this.targetDown = downstreamY
    if (!this.snapped) {
      this.resY = reservoirY
      this.downY = downstreamY
      this.snapped = true
      this.reservoir.position.y = reservoirY
      this.downstream.position.y = downstreamY
      this.resUniforms.uWaterY.value = reservoirY
      this.downUniforms.uWaterY.value = downstreamY
    }
  }

  /** 专题模式配色 */
  setHighlight(mode: string) {
    if (mode === 'hydrology') {
      this.resUniforms.uDeep.value.setHex(0x0c5d8f)
      this.resUniforms.uShallow.value.setHex(0x38b7b4)
      this.resUniforms.uOpacity.value = 0.95
    } else if (mode === 'flood') {
      this.resUniforms.uDeep.value.setHex(0x4a3c2c)
      this.resUniforms.uShallow.value.setHex(0x927952)
      this.resUniforms.uOpacity.value = 0.94
    } else {
      this.resUniforms.uDeep.value.setHex(0x0d3d5c)
      this.resUniforms.uShallow.value.setHex(0x2e7f95)
      this.resUniforms.uOpacity.value = 0.9
    }
  }

  /** 泄洪流量驱动下游流线与波幅 */
  setFlowStrength(value: number) {
    this.downUniforms.uFlowStrength.value = Math.max(0, Math.min(1.5, value))
    this.resUniforms.uFlowStrength.value = Math.max(0, value * 0.18)
  }

  /** 雨天水面涟漪 */
  setRain(value: number) {
    this.resUniforms.uRain.value = value
    this.downUniforms.uRain.value = value
  }

  /** 同步天空 / 太阳参数，使水面反射与当前天气、专题氛围一致 */
  setAtmosphere(a: WaterAtmosphere) {
    ;[this.resUniforms, this.downUniforms].forEach((u) => {
      u.uSkyTop.value.copy(a.top)
      u.uSkyHorizon.value.copy(a.horizon)
      u.uSunColor.value.copy(a.sunColor)
      u.uSunDir.value.copy(a.sunDir)
    })
  }

  update(dt: number, flowBoost: number) {
    // 水位平滑过渡（约 1.5s 时间常数），模拟真实水位缓升缓降
    const k = 1 - Math.exp(-dt * 1.9)
    const prevDown = this.downY
    this.resY += (this.targetRes - this.resY) * k
    this.downY += (this.targetDown - this.downY) * k
    this.reservoir.position.y = this.resY
    this.downstream.position.y = this.downY
    this.resUniforms.uWaterY.value = this.resY
    this.downUniforms.uWaterY.value = this.downY

    // 下游水位上升速率 → 岸线涌浪白沫增强
    const vel = (this.downY - prevDown) / Math.max(dt, 0.001)
    const targetVel = Math.max(0, Math.min(1, vel * 1.1))
    this.levelVel += (targetVel - this.levelVel) * Math.min(1, dt * 3.5)
    this.downUniforms.uLevelVel.value = this.levelVel

    this.resUniforms.uTime.value += dt
    this.downUniforms.uTime.value += dt * (1 + flowBoost * 0.8)
    this.resUniforms.uAmplitude.value = 0.3 + flowBoost * 0.2
    this.downUniforms.uAmplitude.value = 0.4 + flowBoost * 0.38 + this.levelVel * 0.5
  }
}
