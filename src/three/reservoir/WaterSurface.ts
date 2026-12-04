import * as THREE from 'three'
import { terrainHeight } from '@/three/terrain/Terrain'

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uAmplitude;
  uniform vec2 uFlowDir;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;

  float wave(vec2 p, float t) {
    float w1 = sin(dot(p, vec2(0.021, 0.012)) * 3.0 + t * 1.15) * 0.52;
    float w2 = sin(dot(p, vec2(-0.016, 0.026)) * 4.4 - t * 1.65) * 0.31;
    float w3 = sin(dot(p, normalize(uFlowDir) * 0.037) * 6.2 + t * 2.25) * 0.17;
    float w4 = sin(p.x * 0.006 - p.y * 0.009 + t * 0.55) * 0.36;
    return (w1 + w2 + w3 + w4) * uAmplitude;
  }

  void main() {
    vUv = uv;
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
  uniform float uOpacity;
  uniform float uTime;
  uniform float uFlowStrength;
  uniform float uRain;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec2 vUv;

  void main() {
    // 高度纹理按世界坐标采样，避免两块水面 UV 方向不一致导致水线错位
    vec2 heightUv = vec2((vWorld.x + 900.0) / 1800.0, (vWorld.z + 900.0) / 1800.0);
    float terrainH = texture2D(uHeightMap, heightUv).r * uHeightRange + uHeightMin;
    float depth = uWaterY - terrainH;
    if (depth < -0.4) discard;

    vec3 n = normalize(vNormalW);
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

    float depthMix = clamp(depth / 38.0, 0.0, 1.0);
    vec3 base = mix(uShallow, uDeep, depthMix);
    base = mix(base, vec3(0.28, 0.52, 0.72), fresnel * 0.55);

    float spec = pow(max(dot(reflect(-normalize(uSunDir), n), viewDir), 0.0), 64.0);
    float glitter = sin(vWorld.x * 0.12 + uTime * 2.0) * sin(vWorld.z * 0.15 - uTime * 1.6);
    base += uSunColor * spec * (1.1 + 0.35 * glitter);

    // 岸线白沫：水深小于 2.5m 时显现
    float foam = 1.0 - smoothstep(0.2, 2.8, depth);
    float foamNoise = sin(vWorld.x * 0.25 + uTime * 1.8) * sin(vWorld.z * 0.22 - uTime * 1.4);
    base += vec3(0.42, 0.58, 0.62) * foam * (0.45 + 0.25 * foamNoise);

    // 岸边湿润过渡带
    float wetBank = 1.0 - smoothstep(0.0, 9.0, depth);
    base += vec3(0.10, 0.13, 0.10) * wetBank * 0.65;

    // 泄洪流量驱动的流线（下游水面扩散）
    float stream = sin(vWorld.z * 0.075 - uTime * (1.0 + uFlowStrength * 4.5) + sin(vWorld.x * 0.06) * 2.0);
    float streak = pow(max(0.0, stream), 12.0);
    base += vec3(0.48, 0.64, 0.67) * streak * uFlowStrength * 0.55;

    // 雨滴涟漪
    float rainRipple = sin(length(fract(vWorld.xz * 0.05) - 0.5) * 42.0 - uTime * 9.0);
    base += vec3(0.30, 0.42, 0.48) * pow(max(0.0, rainRipple), 18.0) * uRain * 0.5;

    float alpha = uOpacity * (0.78 + fresnel * 0.22) + uRain * 0.03;
    gl_FragColor = vec4(base, alpha);
  }
`

/** 生成地形高度纹理（R 通道存储归一化高程），用于水深刻度与自动水线 */
function createHeightTexture(): THREE.DataTexture {
  const size = 160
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

function createWaterUniforms(heightTex: THREE.DataTexture, waterY: number, amplitude: number, flow: [number, number]) {
  return {
    uTime: { value: 0 },
    uAmplitude: { value: amplitude },
    uFlowDir: { value: new THREE.Vector2(flow[0], flow[1]) },
    uHeightMap: { value: heightTex },
    uHeightMin: { value: -30 },
    uHeightRange: { value: 290 },
    uWaterY: { value: waterY },
    uDeep: { value: new THREE.Color(0x10456b) },
    uShallow: { value: new THREE.Color(0x2b8aa0) },
    uSunColor: { value: new THREE.Color(0xffeccb) },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
    uOpacity: { value: 0.88 },
    uFlowStrength: { value: 0 },
    uRain: { value: 0 },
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

  constructor() {
    this.resUniforms = createWaterUniforms(this.heightTex, 88, 0.42, [0.35, -0.94])
    this.downUniforms = createWaterUniforms(this.heightTex, 8, 0.62, [0.1, 1.0])
    this.downUniforms.uDeep.value = new THREE.Color(0x1a5a6e)
    this.downUniforms.uShallow.value = new THREE.Color(0x3f9a9e)
    this.downUniforms.uOpacity.value = 0.82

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

    // 下游河道水面
    const downGeo = new THREE.PlaneGeometry(280, 840, 40, 70)
    downGeo.rotateX(-Math.PI / 2)
    downGeo.translate(0, 0, 480)
    this.downstream = new THREE.Mesh(downGeo, this.matDownstream)
    this.downstream.name = '下游水面'
    this.downstream.renderOrder = 2
    this.downstream.userData.pickId = 'water-downstream'
    this.downstream.userData.pickKind = 'water'
    this.group.add(this.downstream)
  }

  /** 水位变化联动：同步网格高度、着色器水深与岸线 */
  setLevels(reservoirY: number, downstreamY: number) {
    this.reservoir.position.y = reservoirY
    this.downstream.position.y = downstreamY
    this.resUniforms.uWaterY.value = reservoirY
    this.downUniforms.uWaterY.value = downstreamY
  }

  /** 专题模式配色 */
  setHighlight(mode: string) {
    if (mode === 'hydrology') {
      this.resUniforms.uDeep.value.setHex(0x0d6ea5)
      this.resUniforms.uShallow.value.setHex(0x3fd4d0)
      this.resUniforms.uOpacity.value = 0.95
    } else if (mode === 'flood') {
      this.resUniforms.uDeep.value.setHex(0x5a4630)
      this.resUniforms.uShallow.value.setHex(0xa88a58)
      this.resUniforms.uOpacity.value = 0.94
    } else {
      this.resUniforms.uDeep.value.setHex(0x10456b)
      this.resUniforms.uShallow.value.setHex(0x2b8aa0)
      this.resUniforms.uOpacity.value = 0.88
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

  update(dt: number, flowBoost: number) {
    this.resUniforms.uTime.value += dt
    this.downUniforms.uTime.value += dt * (1 + flowBoost * 0.8)
    this.resUniforms.uAmplitude.value = 0.42 + flowBoost * 0.25
    this.downUniforms.uAmplitude.value = 0.62 + flowBoost * 0.4
  }
}
