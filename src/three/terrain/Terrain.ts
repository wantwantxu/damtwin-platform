import * as THREE from 'three'
import { clamp, fbm, smoothstep } from '@/utils/noise'
import type { MaterialManager } from '@/three/core/MaterialManager'

/** 地形范围与分辨率（演示参数，可在配置中调整） */
export const TERRAIN_CONFIG = {
  minX: -900,
  maxX: 900,
  minZ: -900,
  maxZ: 900,
  segmentsX: 220,
  segmentsZ: 220,
}

/** 河谷中心线（轻微弯曲，坝址处位于 x=0） */
function valleyCenter(z: number) {
  return 32 * Math.sin(z / 280) * smoothstep(60, 320, Math.abs(z))
}

/** 地形高程函数：山体 + 库盆 + 下游河道 + 峡谷 */
export function terrainHeight(x: number, z: number): number {
  const upstream = clamp(-z / 900, 0, 1)
  const downstream = clamp(z / 900, 0, 1)
  const halfWidth = 150 + upstream * 330 + downstream * 95
  const d = Math.abs(x - valleyCenter(z))

  const baseNoise = fbm(x / 260, z / 260, 4) * 9
  const bed = -9 + downstream * 9 + baseNoise

  const t = smoothstep(halfWidth * 0.9, halfWidth + 95, d)
  const mountain = t * (165 + 85 * fbm(x / 210 + 20, z / 210, 5))
  const ridge = (1 - Math.abs(fbm(x / 115, z / 115, 4))) * 52 * t

  const basin = -16 * upstream * (1 - smoothstep(0, halfWidth * 0.85, d))
  const channel = -7 * downstream * (1 - smoothstep(0, 125, d))

  let h = bed + mountain + ridge + basin + channel

  // 坝肩山体：坝址两侧隆起，使坝体两端嵌入岸坡岩体，避免坝端悬空
  const ax = Math.abs(x)
  const ab = 1 - smoothstep(34, 70, Math.abs(z - 4))
  if (ab > 0) {
    const axm = smoothstep(148, 186, ax) * (1 - smoothstep(250, 330, ax))
    if (axm > 0) {
      const target = 116 + 10 * fbm(x / 65 + 7, z / 65, 3)
      if (h < target) h += (target - h) * ab * axm
    }
  }
  return h
}

/** 地形坡度估算（用于植被筛选与材质混合） */
export function terrainSlope(x: number, z: number): number {
  const e = 4
  return Math.hypot(
    (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e),
    (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e),
  )
}

/** 高度/坡度驱动的顶点色，作为纹理混合的轻微调制 */
function elevationTint(y: number, x: number, z: number): THREE.Color {
  const c = new THREE.Color()
  const variation = fbm(x / 55, z / 55, 3) * 0.12
  if (y < 3) c.setHex(0x35484a)
  else if (y < 35) c.setHex(0x355641)
  else if (y < 85) c.setHex(0x3e5040)
  else if (y < 135) c.setHex(0x4d5247)
  else if (y < 195) c.setHex(0x5b6053)
  else c.setHex(0x767a6d)
  c.offsetHSL(variation * 0.06, variation * 0.12, variation * 0.06)
  return c
}

const terrainVertexInject = /* glsl */ `
  varying vec3 vTerrainPos;
  varying vec3 vTerrainNormal;
`

const terrainFragmentInject = /* glsl */ `
  varying vec3 vTerrainPos;
  varying vec3 vTerrainNormal;
  uniform sampler2D uRockTex;
  uniform sampler2D uSoilTex;
  uniform sampler2D uGrassTex;
  uniform sampler2D uWetTex;
  uniform sampler2D uNoiseTex;
  uniform float uResLevel;
  uniform float uDownLevel;

  // 三平面投影：陡坡岩壁不产生拉伸
  vec3 triplanar(sampler2D tex, vec3 p, vec3 n, float scale) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= max(0.0001, w.x + w.y + w.z);
    vec3 cx = texture2D(tex, p.zy * scale).rgb;
    vec3 cy = texture2D(tex, p.xz * scale).rgb;
    vec3 cz = texture2D(tex, p.xy * scale).rgb;
    return cx * w.x + cy * w.y + cz * w.z;
  }
`

const terrainMapInject = /* glsl */ `
  vec3 tN = normalize(vTerrainNormal);
  float tSlope = 1.0 - clamp(tN.y, 0.0, 1.0);
  float tH = vTerrainPos.y;
  float jitter = (texture2D(uNoiseTex, vTerrainPos.xz * 0.004).r - 0.5) * 0.34;
  float soilPatch = texture2D(uNoiseTex, vTerrainPos.xz * 0.011).r;

  // 陆地默认连续草皮；陡崖（坡度大）与高海拔裸岩、岸边湿泥、少量土壤斑块例外
  float wWet = 1.0 - smoothstep(2.0, 7.5, tH + jitter * 8.0);
  float wRock = clamp(
    smoothstep(0.56, 0.80, tSlope + jitter * 0.26)
    + smoothstep(0.62, 0.82, soilPatch) * smoothstep(190.0, 235.0, tH + jitter * 40.0) * 0.55,
    0.0, 1.0
  ) * (1.0 - wWet);
  float remain = max(0.0, 1.0 - wWet - wRock);
  float wSoil = remain * smoothstep(0.58, 0.85, soilPatch) * 0.18;
  float wGrass = remain - wSoil;
  float total = max(0.001, wWet + wRock + wGrass + wSoil);

  vec3 cRock = triplanar(uRockTex, vTerrainPos, tN, 0.022);
  vec3 cSoil = triplanar(uSoilTex, vTerrainPos, tN, 0.016);
  // 草地与混凝土灰调协调：降低饱和度并压暗为浅橄榄绿，避免与坝体形成过强反差
  vec3 gRaw = texture2D(uGrassTex, vTerrainPos.xz * 0.045).rgb;
  vec3 cGrass = mix(gRaw, vec3(0.25, 0.33, 0.19), 0.66) * (0.92 + soilPatch * 0.12);
  vec3 cWet = triplanar(uWetTex, vTerrainPos, tN, 0.028);

  vec3 blended = (cRock * wRock + cSoil * wSoil + cGrass * wGrass + cWet * wWet) / total;
  diffuseColor.rgb *= blended * (0.94 + jitter * 0.18);

  // 岸坡湿润带：随库水位与下游水位实时升降，水线附近形成深色湿泥 / 藻类附着带
  float wl = mix(uDownLevel, uResLevel, 1.0 - smoothstep(-12.0, 12.0, vTerrainPos.z));
  float bankEdge = (texture2D(uNoiseTex, vTerrainPos.xz * 0.021).r - 0.5) * 1.6;
  float wetBank = 1.0 - smoothstep(wl - 0.25, wl + 1.7 + bankEdge, tH);
  float wetLine = 1.0 - smoothstep(wl - 0.1, wl + 0.55 + bankEdge * 0.4, tH);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.44, 0.48, 0.42), wetBank * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.38, 0.42, 0.38), wetLine * 0.55);
  // 水下河床压暗，避免透过半透明水面泛出亮绿色
  float submerged = 1.0 - smoothstep(wl - 1.4, wl + 0.1, tH);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.40, 0.38), submerged);
`

/** 山体地形：高度场 + 多材质纹理混合（岩石/土壤/草地/湿润河岸） */
export class Terrain {
  readonly group = new THREE.Group()
  readonly mesh: THREE.Mesh
  private resLevel = { value: 87.4 }
  private downLevel = { value: 8.5 }

  /** 同步当前库水位 / 下游水位（场景坐标 y），驱动岸坡湿润带随水位升降 */
  setWaterLevels(reservoirY: number, downstreamY: number) {
    this.resLevel.value = reservoirY
    this.downLevel.value = downstreamY
  }

  constructor(materials: MaterialManager) {
    const { minX, maxX, minZ, maxZ, segmentsX, segmentsZ } = TERRAIN_CONFIG
    const cols = segmentsX + 1
    const rows = segmentsZ + 1
    const count = cols * rows
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const uvs = new Float32Array(count * 2)
    const uvs1 = new Float32Array(count * 2)
    const indices: number[] = []

    for (let j = 0; j < rows; j++) {
      const z = minZ + (j / segmentsZ) * (maxZ - minZ)
      for (let i = 0; i < cols; i++) {
        const x = minX + (i / segmentsX) * (maxX - minX)
        const y = terrainHeight(x, z)
        const idx = j * cols + i
        positions[idx * 3] = x
        positions[idx * 3 + 1] = y
        positions[idx * 3 + 2] = z
        const col = elevationTint(y, x, z)
        colors[idx * 3] = col.r
        colors[idx * 3 + 1] = col.g
        colors[idx * 3 + 2] = col.b
        uvs[idx * 2] = (x - minX) / (maxX - minX)
        uvs[idx * 2 + 1] = (z - minZ) / (maxZ - minZ)
        // 第二套 UV 用于高频法线/粗糙度细节贴图
        uvs1[idx * 2] = x * 0.022
        uvs1[idx * 2 + 1] = z * 0.022
      }
    }

    for (let j = 0; j < segmentsZ; j++) {
      for (let i = 0; i < segmentsX; i++) {
        const a = j * cols + i
        const b = a + 1
        const c = a + cols
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geo.setAttribute('uv1', new THREE.BufferAttribute(uvs1, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()

    const detail = materials.detailSet('rock')
    const normalMap = detail.normalMap.clone()
    normalMap.repeat.set(1, 1)
    normalMap.channel = 1
    normalMap.needsUpdate = true
    const roughnessMap = detail.roughnessMap.clone()
    roughnessMap.repeat.set(1, 1)
    roughnessMap.channel = 1
    roughnessMap.needsUpdate = true

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: false,
      roughness: 0.95,
      metalness: 0,
      normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    })

    const rockSet = materials.detailSet('rockWeathered')
    const soilSet = materials.detailSet('soil')
    const grassSet = materials.detailSet('grass')
    const wetSet = materials.detailSet('riverbed')
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRockTex = { value: rockSet.map }
      shader.uniforms.uSoilTex = { value: soilSet.map }
      shader.uniforms.uGrassTex = { value: grassSet.map }
      shader.uniforms.uWetTex = { value: wetSet.map }
      shader.uniforms.uNoiseTex = { value: soilSet.normalMap }
      shader.uniforms.uResLevel = this.resLevel
      shader.uniforms.uDownLevel = this.downLevel
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${terrainVertexInject}`)
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\n vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n vTerrainNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${terrainFragmentInject}`)
        .replace('#include <map_fragment>', terrainMapInject)
    }
    mat.customProgramCacheKey = () => 'terrain-pbr-blend-grass-v3'

    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.name = '地形山体'
    this.mesh.receiveShadow = true
    this.mesh.userData.pickId = 'terrain'
    this.mesh.userData.pickKind = 'terrain'
    this.group.add(this.mesh)

    // 下游河床：泥沙贴图，独立 UV
    const riverGeo = this.createRiverbed()
    const river = new THREE.Mesh(riverGeo, materials.get('riverbed'))
    river.receiveShadow = true
    river.name = '下游河床'
    this.group.add(river)
  }

  private createRiverbed(): THREE.BufferGeometry {
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    const segZ = 60
    const segX = 10
    for (let j = 0; j <= segZ; j++) {
      const z = 60 + (j / segZ) * 840
      const width = 85 + (z / 900) * 55
      for (let i = 0; i <= segX; i++) {
        const x = -width + (i / segX) * width * 2
        positions.push(x, terrainHeight(x, z) + 0.8, z)
        uvs.push(i / segX, j / segZ)
      }
    }
    for (let j = 0; j < segZ; j++) {
      for (let i = 0; i < segX; i++) {
        const a = j * (segX + 1) + i
        const b = a + 1
        const c = a + segX + 1
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
  }
}
