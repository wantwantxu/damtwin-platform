import * as THREE from 'three'
import type { MaterialManager } from '@/three/core/MaterialManager'
import {
  DAM,
  NON_OVERFLOW_PROFILE,
  buildOverflowProfile,
} from './profile'

export { NON_OVERFLOW_PROFILE, DAM } from './profile'

const OVERFLOW_PROFILE = buildOverflowProfile()

/**
 * 自定义棱柱：带 UV 与按面划分的材质组
 * 材质索引：0 普通混凝土（下游面） / 1 迎水面潮湿混凝土 / 2 细混凝土顶面
 */
export function createDamPrism(profile: [number, number][], xStart: number, xEnd: number): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const groups: { start: number; count: number; materialIndex: number }[] = []
  const pushVertex = (x: number, y: number, z: number, u: number, v: number) => {
    pos.push(x, y, z)
    uv.push(u, v)
  }
  const pushQuad = (
    a: [number, number, number], b: [number, number, number],
    c: [number, number, number], d: [number, number, number],
    uvMode: 'side' | 'cap', materialIndex: number,
  ) => {
    const start = pos.length / 3
    const put = (p: [number, number, number]) => {
      if (uvMode === 'side') pushVertex(p[0], p[1], p[2], p[0] / 8, p[1] / 6)
      else pushVertex(p[0], p[1], p[2], p[2] / 8, p[1] / 6)
    }
    put(a); put(b); put(c); put(a); put(c); put(d)
    groups.push({ start, count: 6, materialIndex })
  }

  for (let i = 0; i < profile.length; i++) {
    const [z1, y1] = profile[i]
    const [z2, y2] = profile[(i + 1) % profile.length]
    const a: [number, number, number] = [xStart, y1, z1]
    const b: [number, number, number] = [xStart, y2, z2]
    const c: [number, number, number] = [xEnd, y2, z2]
    const d: [number, number, number] = [xEnd, y1, z1]
    // 0=上游面（潮湿） 1=堰顶/坝顶（细混凝土） 2=下游面/基础
    pushQuad(a, b, c, d, 'side', i === 0 ? 1 : i === 1 ? 2 : 0)
  }

  const pushTri = (
    a: [number, number, number], b: [number, number, number], c: [number, number, number],
    materialIndex: number,
  ) => {
    const start = pos.length / 3
    pushVertex(a[0], a[1], a[2], a[2] / 8, a[1] / 6)
    pushVertex(b[0], b[1], b[2], b[2] / 8, b[1] / 6)
    pushVertex(c[0], c[1], c[2], c[2] / 8, c[1] / 6)
    groups.push({ start, count: 3, materialIndex })
  }

  const p = profile
  for (let i = 1; i < p.length - 1; i++) {
    pushTri(
      [xStart, p[0][1], p[0][0]], [xStart, p[i + 1][1], p[i + 1][0]], [xStart, p[i][1], p[i][0]],
      0,
    )
    pushTri(
      [xEnd, p[0][1], p[0][0]], [xEnd, p[i][1], p[i][0]], [xEnd, p[i + 1][1], p[i + 1][0]],
      0,
    )
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  groups.forEach((g) => geo.addGroup(g.start, g.count, g.materialIndex))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

export interface ConcreteOptions {
  /** 模板缝压暗强度 */
  seam?: number
  /** 板块色差强度 */
  tone?: number
  /** 竖向雨痕强度 */
  streak?: number
  /** 坝段横缝强度 */
  joint?: number
  /** 迎水面：启用随水位变化的湿润带 / 藻斑 */
  wet?: boolean
}

/** 共享水位 uniform：所有坝体混凝土材质引用同一个对象，水位变化时统一更新 */
export type WaterUniform = { value: number }

/**
 * 混凝土施工观感：在 PBR 贴图之上按世界坐标叠加多尺度色差、模板分块（2.4m 升层 × 7.2m 板宽错缝）、
 * 坝段横缝（15m）、竖向雨痕、泛碱白斑，以及迎水面随水位升降的湿润带与藻类附着。
 * 细节强度随相机距离淡出，拉远后不会退化成密集线条。
 */
export function concreteSurface(
  mat: THREE.MeshStandardMaterial,
  opt: ConcreteOptions = {},
  waterUniform: WaterUniform = { value: -999 },
) {
  const seam = (opt.seam ?? 0.16).toFixed(3)
  const tone = (opt.tone ?? 0.1).toFixed(3)
  const streak = (opt.streak ?? 0.26).toFixed(3)
  const joint = (opt.joint ?? 0.3).toFixed(3)
  const wet = opt.wet ? 1 : 0
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterY = waterUniform
    shader.uniforms.uWetZone = { value: wet }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDamPos;\nvarying vec3 vDamNrm;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
  vDamPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vDamNrm = normalize(mat3(modelMatrix) * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
  varying vec3 vDamPos;
  varying vec3 vDamNrm;
  uniform float uWaterY;
  uniform float uWetZone;
  float gWet = 0.0;
  float dHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float dNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = dHash(i);
    float b = dHash(i + vec2(1.0, 0.0));
    float c = dHash(i + vec2(0.0, 1.0));
    float d = dHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float dFbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * dNoise(p);
      p = p * 2.03 + vec2(17.3, 9.1);
      a *= 0.5;
    }
    return s / 0.9375;
  }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec3 dp = vDamPos;
    vec3 dn = normalize(vDamNrm);
    float dist = length(vViewPosition);
    float detail = 1.0 - smoothstep(160.0, 520.0, dist);
    float hc = dp.x + dp.z * 0.55;

    // 1. 大尺度色差与斑驳，打破单一平涂感
    float big = dFbm(dp.xz * 0.011 + vec2(dp.y * 0.008, 3.0));
    float med = dFbm(vec2(hc * 0.06, dp.y * 0.075) + 11.0);
    diffuseColor.rgb *= 0.88 + big * 0.17 + (med - 0.5) * ${tone} * 1.6;

    // 2. 模板分块（2.4m 升层 × 7.2m 板宽，错缝）与升层缝
    float liftH = 2.4;
    float row = floor(dp.y / liftH);
    float rowOff = mod(row, 2.0) * 3.6;
    float fy = fract(dp.y / liftH);
    float fx = fract((hc + rowOff) / 7.2);
    float seamH = (1.0 - smoothstep(0.0, 0.05, fy)) + smoothstep(0.965, 1.0, fy);
    float seamV = (1.0 - smoothstep(0.0, 0.014, fx)) + smoothstep(0.986, 1.0, fx);
    float seam = clamp(seamH + seamV * 0.8, 0.0, 1.0) * detail;
    float panelTone = dHash(vec2(floor((hc + rowOff) / 7.2), row));
    diffuseColor.rgb *= 1.0 + (panelTone - 0.5) * 0.06 * detail;
    diffuseColor.rgb *= 1.0 - seam * ${seam};

    // 3. 坝段横缝（每 15m，仅上/下游立面）
    float faceMask = step(abs(dn.x), 0.55) * step(abs(dn.y), 0.72);
    float jd = abs(fract(dp.x / 15.0 + 0.5) - 0.5) * 15.0;
    float joint = (1.0 - smoothstep(0.02, 0.11, jd)) * faceMask * detail;
    diffuseColor.rgb *= 1.0 - joint * ${joint};

    // 4. 竖向雨痕 / 渗水污渍：坝顶附近更重，向下渐弱
    float topBias = smoothstep(30.0, 108.0, dp.y) * 0.7 + 0.3;
    float streakField = dFbm(vec2(hc * 0.42, dp.y * 0.014) + 5.0);
    float streakFine = dNoise(vec2(hc * 1.6, dp.y * 0.02 + 3.0));
    float streak = smoothstep(0.54, 0.80, streakField) * (0.45 + 0.55 * streakFine) * topBias;
    streak *= smoothstep(4.0, 22.0, dp.y);
    diffuseColor.rgb *= 1.0 - streak * ${streak};
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.80, 0.78, 0.70), streak * 0.55);

    // 4b. 坝趾近地面潮湿 / 泥渍渐变
    float baseDirt = (1.0 - smoothstep(0.0, 30.0, dp.y)) * 0.24;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.70, 0.73, 0.66), baseDirt);

    // 5. 泛碱白斑
    float efflo = smoothstep(0.66, 0.88, dFbm(vec2(hc * 0.8 + 40.0, dp.y * 0.05))) * detail;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.16 + vec3(0.015), efflo * 0.32);

    // 6. 迎水面水位变动带：湿润压暗 + 藻类附着（随水位实时升降）
    if (uWetZone > 0.5) {
      float wl = uWaterY;
      float e1 = (dNoise(vec2(hc * 0.33, 7.0)) - 0.5) * 1.1 + (dNoise(vec2(hc * 1.5, 2.0)) - 0.5) * 0.35;
      float wetBand = 1.0 - smoothstep(wl - 0.5, wl + 1.7 + e1, dp.y);
      float algae = (1.0 - smoothstep(wl + 0.7 + e1, wl + 2.7 + e1, dp.y)) * smoothstep(wl - 7.0, wl - 0.5, dp.y);
      diffuseColor.rgb *= mix(1.0, 0.58, wetBand);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.68, 0.42), algae * 0.7);
      gWet = wetBand * 0.85 + algae * 0.15;
    }
  }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.32, clamp(gWet, 0.0, 1.0));`,
      )
  }
  mat.customProgramCacheKey = () => `dam-concrete-v2-${seam}-${tone}-${streak}-${joint}-${wet}`
  return mat
}

export interface DamConcrete {
  mat: THREE.MeshStandardMaterial
  wet: THREE.MeshStandardMaterial
  fine: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
}

/** 非溢流坝段 x 区间（左右岸各一段） */
const NON_OVERFLOW_SPANS: [number, number][] = [[-DAM.halfLength, -DAM.overflowHalf], [DAM.overflowHalf, DAM.halfLength]]
const FACE_ANGLE = Math.atan2(135, 68) // 下游坝面与竖直方向夹角

/** 下游坝面某高程处的 z 坐标（非溢流段） */
function faceZ(y: number) {
  return DAM.toeZ - ((DAM.toeZ - DAM.crestBackZ) / (DAM.crestY - DAM.baseY)) * y
}

export class Dam {
  readonly group = new THREE.Group()
  readonly bodyGroup = new THREE.Group()
  readonly concrete: DamConcrete
  private materials: THREE.Material[] = []
  private waterUniform: WaterUniform = { value: 88 }
  private railing: THREE.Material

  constructor(materials: MaterialManager) {
    this.group.name = '混凝土重力坝'
    this.bodyGroup.name = '坝体结构'
    this.group.add(this.bodyGroup)

    // 克隆后注入施工观感，避免影响其它模块共用的材质实例
    const mat = concreteSurface(materials.get('dam').clone(), { seam: 0.17, tone: 0.1, streak: 0.3, joint: 0.34 }, this.waterUniform)
    const wet = concreteSurface(materials.get('damWet').clone(), { seam: 0.12, tone: 0.06, streak: 0.1, joint: 0.3, wet: true }, this.waterUniform)
    const fine = concreteSurface(materials.get('damFine').clone(), { seam: 0.1, tone: 0.06, streak: 0.06, joint: 0.2 }, this.waterUniform)
    const dark = concreteSurface(materials.get('damDark').clone(), { seam: 0.22, tone: 0.1, streak: 0.2, joint: 0.3 }, this.waterUniform)
    // 混凝土综合色调：略偏暖的中灰，避免远景发白
    mat.color.setHex(0xd2cfc8)
    wet.color.setHex(0xc4cccd)
    fine.color.setHex(0xd8d5ce)
    dark.color.setHex(0x8d959b)
    this.concrete = { mat, wet, fine, dark }
    this.railing = materials.get('railing')
    this.materials.push(mat, wet, fine, dark)
    const faceMaterials = [mat, wet, fine]

    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      const mesh = new THREE.Mesh(createDamPrism(NON_OVERFLOW_PROFILE, x0, x1), faceMaterials)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.bodyGroup.add(mesh)
    })
    const overflow = new THREE.Mesh(createDamPrism(OVERFLOW_PROFILE, -DAM.overflowHalf, DAM.overflowHalf), faceMaterials)
    overflow.castShadow = true
    overflow.receiveShadow = true
    this.bodyGroup.add(overflow)

    this.addCrestRoad(materials)
    this.addParapet(materials)
    this.addWalkways()
    this.addWeepHoles(materials)
    this.addLighting(materials)
    this.addDamSign()

    this.bodyGroup.userData.pickId = 'dam-main'
    this.bodyGroup.userData.pickKind = 'dam'
    this.setWaterLineLevel(88)
  }

  /** 更新迎水面湿润带 / 藻斑高度（场景坐标 y = 高程 - datum） */
  setWaterLineLevel(y: number) {
    this.waterUniform.value = y
  }

  /** 坝顶公路：仅铺设在左右岸非溢流坝段（溢流段为闸墩与启闭机桥） */
  private addCrestRoad(m: MaterialManager) {
    const asphalt = m.get('asphalt')
    const lineMat = m.get('roadLine')
    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      const len = x1 - x0
      const cx = (x0 + x1) / 2
      const road = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 11.2), asphalt)
      road.position.set(cx, DAM.crestY + 0.25, -19.1)
      road.receiveShadow = true
      this.bodyGroup.add(road)
      // 上游侧人行道 + 路缘石
      const walk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 2.4), this.concrete.fine)
      walk.position.set(cx, DAM.crestY + 0.34, -23.6)
      walk.receiveShadow = true
      this.bodyGroup.add(walk)
      const curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 0.4), this.concrete.fine)
      curb.position.set(cx, DAM.crestY + 0.42, -13.5)
      curb.castShadow = true
      this.bodyGroup.add(curb)
      // 道路边线（实线）与中心虚线
      ;[-14.2, -24.0].forEach((z) => {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(len - 1, 0.04, 0.18), lineMat)
        edge.position.set(cx, DAM.crestY + 0.52, z)
        this.bodyGroup.add(edge)
      })
      for (let x = x0 + 4; x < x1 - 2; x += 9) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.04, 0.22), lineMat)
        dash.position.set(x, DAM.crestY + 0.52, -19.1)
        this.bodyGroup.add(dash)
      }
    })
  }

  /** 防浪墙（分段留缝）+ 下游侧栏杆 */
  private addParapet(m: MaterialManager) {
    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      // 上游防浪墙：12m 一段，段间留 0.2m 伸缩缝
      for (let x = x0; x < x1; x += 12) {
        const seg = Math.min(11.8, x1 - x)
        const wall = new THREE.Mesh(new THREE.BoxGeometry(seg, 1.35, 0.46), this.concrete.fine)
        wall.position.set(x + seg / 2, DAM.crestY + 0.55 + 0.675, DAM.upstreamTopZ + 0.42)
        wall.castShadow = true
        wall.receiveShadow = true
        this.bodyGroup.add(wall)
        // 压顶
        const cap = new THREE.Mesh(new THREE.BoxGeometry(seg + 0.12, 0.16, 0.64), this.concrete.dark)
        cap.position.set(x + seg / 2, DAM.crestY + 0.55 + 1.35 + 0.08, DAM.upstreamTopZ + 0.42)
        this.bodyGroup.add(cap)
      }
      // 下游侧栏杆：立柱 + 上下横杆
      const len = x1 - x0
      const cx = (x0 + x1) / 2
      const railZ = -13.95
      const baseY = DAM.crestY + 0.5
      ;[0.55, 1.05].forEach((h) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len - 0.6, 0.1, 0.12), this.railing)
        rail.position.set(cx, baseY + h, railZ)
        rail.castShadow = true
        this.bodyGroup.add(rail)
      })
      const postGeo = new THREE.BoxGeometry(0.14, 1.15, 0.14)
      const posts = new THREE.InstancedMesh(postGeo, this.railing, Math.floor(len / 3) + 1)
      const dummy = new THREE.Object3D()
      let n = 0
      for (let x = x0 + 0.5; x <= x1 - 0.5; x += 3) {
        dummy.position.set(x, baseY + 0.575, railZ)
        dummy.updateMatrix()
        posts.setMatrixAt(n++, dummy.matrix)
      }
      posts.count = n
      posts.instanceMatrix.needsUpdate = true
      posts.castShadow = true
      this.bodyGroup.add(posts)
    })
  }

  /** 下游坝面检修马道：仅布置在非溢流坝段，带栏杆与牛腿，打破大面积平整坝面 */
  private addWalkways() {
    const levels = [88, 58, 28]
    const railGeo = new THREE.BoxGeometry(0.12, 1.05, 0.12)
    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      const xa = x0 + 3
      const xb = x1 - 3
      const len = xb - xa
      const cx = (xa + xb) / 2
      levels.forEach((y) => {
        const zf = faceZ(y)
        const slab = new THREE.Mesh(new THREE.BoxGeometry(len, 0.34, 2.3), this.concrete.mat)
        slab.position.set(cx, y + 0.1, zf + 1.0)
        slab.castShadow = true
        slab.receiveShadow = true
        this.bodyGroup.add(slab)
        // 栏杆：立柱（实例化）+ 双横杆
        const postCount = Math.floor(len / 4) + 1
        const posts = new THREE.InstancedMesh(railGeo, this.railing, postCount)
        const dummy = new THREE.Object3D()
        for (let i = 0; i < postCount; i++) {
          dummy.position.set(xa + (i / (postCount - 1)) * len, y + 0.27 + 0.52, zf + 2.02)
          dummy.updateMatrix()
          posts.setMatrixAt(i, dummy.matrix)
        }
        posts.instanceMatrix.needsUpdate = true
        posts.castShadow = true
        this.bodyGroup.add(posts)
        ;[0.55, 1.02].forEach((h) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.1), this.railing)
          rail.position.set(cx, y + 0.27 + h, zf + 2.02)
          this.bodyGroup.add(rail)
        })
        // 牛腿托架
        const bracketCount = Math.floor(len / 8)
        for (let i = 0; i < bracketCount; i++) {
          const bx = xa + ((i + 0.5) / bracketCount) * len
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 1.5), this.concrete.dark)
          bracket.position.set(bx, y - 0.36, zf + 0.75)
          bracket.castShadow = true
          this.bodyGroup.add(bracket)
        }
      })
    })
  }

  /** 下游坝面排水孔（两排小孔）+ 坝趾排水明沟 */
  private addWeepHoles(m: MaterialManager) {
    const rows = [18, 50]
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x1c2429, roughness: 0.95, metalness: 0 })
    this.materials.push(holeMat)
    const geo = new THREE.BoxGeometry(0.5, 0.5, 0.22)
    const list: [number, number, number][] = []
    rows.forEach((y) => {
      const z = faceZ(y)
      for (let x = -172; x <= 172; x += 11) {
        if (Math.abs(x) < 56) continue
        list.push([x, y, z])
      }
    })
    const holes = new THREE.InstancedMesh(geo, holeMat, list.length)
    const dummy = new THREE.Object3D()
    list.forEach(([x, y, z], i) => {
      // 贴合下游坝面法线，略突出于坝面
      dummy.position.set(x, y + 0.05, z + 0.06)
      dummy.rotation.set(-FACE_ANGLE, 0, 0)
      dummy.updateMatrix()
      holes.setMatrixAt(i, dummy.matrix)
    })
    holes.instanceMatrix.needsUpdate = true
    this.bodyGroup.add(holes)

    // 坝趾排水沟（沿下游坝趾的浅槽）
    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      const len = x1 - x0 - 6
      const cx = (x0 + x1) / 2
      const drain = new THREE.Mesh(new THREE.BoxGeometry(len, 0.7, 2.2), this.concrete.dark)
      drain.position.set(cx, 0.4, DAM.toeZ - 2.2)
      this.bodyGroup.add(drain)
    })
  }

  /** 坝顶路灯：仅非溢流坝段 */
  private addLighting(m: MaterialManager) {
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.24, 7.4, 6)
    const poleMat = m.get('railing')
    const lampGeo = new THREE.SphereGeometry(0.6, 8, 6)
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffe6a8, emissive: 0xffcf6a, emissiveIntensity: 2, roughness: 0.3,
    })
    this.materials.push(poleMat, lampMat)
    const xs: number[] = []
    NON_OVERFLOW_SPANS.forEach(([x0, x1]) => {
      for (let x = x0 + 8; x <= x1 - 8; x += 14) xs.push(x)
    })
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, xs.length)
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, xs.length)
    const dummy = new THREE.Object3D()
    xs.forEach((x, i) => {
      dummy.position.set(x, DAM.crestY + 0.55 + 3.7, -14.2)
      dummy.updateMatrix()
      poles.setMatrixAt(i, dummy.matrix)
      dummy.position.set(x, DAM.crestY + 0.55 + 7.5, -14.2)
      dummy.updateMatrix()
      lamps.setMatrixAt(i, dummy.matrix)
    })
    poles.instanceMatrix.needsUpdate = true
    lamps.instanceMatrix.needsUpdate = true
    poles.castShadow = true
    this.bodyGroup.add(poles, lamps)
  }

  /** 下游坝面坝名标识（程序化画布文字，贴合坝面坡度） */
  private addDamSign() {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 1024, 256)
    ctx.font = 'bold 176px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(46, 62, 74, 0.86)'
    const text = '青溪水库'
    const spacing = 218
    const startX = 512 - spacing * 1.5
    ;[0, 1, 2, 3].forEach((i) => ctx.fillText(text[i], startX + i * spacing, 132))
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.88,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(50, 12.5), mat)
    const x = 104
    const y = 62
    const zf = faceZ(y)
    const nx = 0
    const ny = 0.893
    const nz = 0.451
    plane.position.set(x + nx * 0.12, y + ny * 0.12, zf + nz * 0.12)
    plane.rotation.x = -FACE_ANGLE
    plane.renderOrder = 1
    plane.name = '坝名标识'
    this.bodyGroup.add(plane)
  }
}
