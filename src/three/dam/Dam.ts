import * as THREE from 'three'
import type { MaterialManager } from '@/three/core/MaterialManager'

/** 坝体横剖面（z, y）：上游坝踵 → 上游坝顶 → 下游坝顶 → 下游坝趾 */
export const NON_OVERFLOW_PROFILE: [number, number][] = [
  [-35, -25],
  [-25, 110],
  [-13, 110],
  [55, -25],
]
export const OVERFLOW_PROFILE: [number, number][] = [
  [-35, -25],
  [-25, 78],
  [-13, 78],
  [55, -25],
]

/**
 * 自定义棱柱：带 UV 与按面划分的材质组
 * 材质索引：0 普通混凝土 / 1 迎水面潮湿混凝土 / 2 细混凝土顶面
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
      if (uvMode === 'side') pushVertex(p[0], p[1], p[2], p[0] / 10, p[1] / 8)
      else pushVertex(p[0], p[1], p[2], p[2] / 10, p[1] / 8)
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
    // 0=上游面（潮湿） 1=坝顶（细混凝土） 2=下游面 3=坝基
    pushQuad(a, b, c, d, 'side', i === 0 ? 1 : i === 1 ? 2 : 0)
  }

  const pushTri = (
    a: [number, number, number], b: [number, number, number], c: [number, number, number],
    materialIndex: number,
  ) => {
    const start = pos.length / 3
    pushVertex(a[0], a[1], a[2], a[2] / 10, a[1] / 8)
    pushVertex(b[0], b[1], b[2], b[2] / 10, b[1] / 8)
    pushVertex(c[0], c[1], c[2], c[2] / 10, c[1] / 8)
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

/**
 * 混凝土施工观感：在 PBR 贴图之上按世界坐标叠加模板分块、施工缝、雨痕与泛碱。
 * 让大面混凝土呈现真实的浇筑分层与模板拼缝，而不是单一贴图平铺。
 * 细节强度随相机距离淡出，拉远后不会退化成密密麻麻的线条。
 */
function concreteSurface(
  mat: THREE.MeshStandardMaterial,
  opt: { seam?: number; tone?: number; streak?: number } = {},
) {
  const seam = (opt.seam ?? 0.3).toFixed(3)
  const tone = (opt.tone ?? 0.11).toFixed(3)
  const streak = (opt.streak ?? 0.2).toFixed(3)
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDamPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n vDamPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
  varying vec3 vDamPos;
  float damHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec3 dp = vDamPos;
    // 近景才显示模板分块与施工缝，拉远后平滑淡出，避免密集线条与摩尔纹
    float detail = 1.0 - smoothstep(130.0, 420.0, length(vViewPosition));
    float rowIdx = floor(dp.y / 3.0);
    float rowOff = mod(rowIdx, 2.0) * 2.6;
    float fh = fract(dp.y / 3.0);
    float fv = fract((dp.x + rowOff) / 6.0);
    float seamMask = clamp(max(smoothstep(0.955, 1.0, fh) + (1.0 - smoothstep(0.0, 0.035, fh)),
                               smoothstep(0.975, 1.0, fv) + (1.0 - smoothstep(0.0, 0.018, fv))), 0.0, 1.0) * detail;
    float toneVar = mix(0.5, damHash(vec2(floor((dp.x + rowOff) / 6.0), rowIdx)), detail);
    float streakMask = pow(sin(dp.x * 0.85 + sin(dp.y * 0.11) * 1.6) * 0.5 + 0.5, 5.0)
                     * smoothstep(15.0, 110.0, dp.y) * detail;
    diffuseColor.rgb *= 0.94 + toneVar * ${tone};
    diffuseColor.rgb *= 1.0 - seamMask * ${seam};
    diffuseColor.rgb *= 1.0 - streakMask * ${streak};
  }`,
      )
  }
  mat.customProgramCacheKey = () => `dam-concrete-${seam}-${tone}-${streak}`
  return mat
}

export class Dam {
  readonly group = new THREE.Group()
  readonly bodyGroup = new THREE.Group()
  private materials: THREE.Material[] = []
  private mat!: THREE.MeshStandardMaterial
  private matWet!: THREE.MeshStandardMaterial
  private matFine!: THREE.MeshStandardMaterial
  private matDark!: THREE.MeshStandardMaterial
  private railing!: THREE.MeshStandardMaterial
  private waterline: THREE.Mesh
  private waterlineMat: THREE.MeshStandardMaterial

  constructor(materials: MaterialManager) {
    this.group.name = '混凝土重力坝'
    this.bodyGroup.name = '坝体结构'
    this.group.add(this.bodyGroup)

    // 克隆后注入施工观感，避免影响其它模块共用的材质实例
    this.mat = concreteSurface(materials.get('dam').clone())
    this.matWet = concreteSurface(materials.get('damWet').clone(), { seam: 0.18, tone: 0.07, streak: 0.08 })
    this.matFine = concreteSurface(materials.get('damFine').clone(), { seam: 0.2, tone: 0.08, streak: 0.1 })
    this.matDark = concreteSurface(materials.get('damDark').clone(), { seam: 0.34, tone: 0.12, streak: 0.22 })
    this.railing = materials.get('railing')
    const mat = this.mat
    const matWet = this.matWet
    const matFine = this.matFine
    const matDark = this.matDark
    this.materials.push(mat, matWet, matFine, matDark)
    const faceMaterials = [mat, matWet, matFine]

    ;[[-180, -52], [52, 180]].forEach(([x0, x1]) => {
      const mesh = new THREE.Mesh(createDamPrism(NON_OVERFLOW_PROFILE, x0, x1), faceMaterials)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.bodyGroup.add(mesh)
    })
    const overflow = new THREE.Mesh(createDamPrism(OVERFLOW_PROFILE, -52, 52), faceMaterials)
    overflow.castShadow = true
    overflow.receiveShadow = true
    this.bodyGroup.add(overflow)

    const sill = new THREE.Mesh(new THREE.BoxGeometry(104, 3, 30), matDark)
    sill.position.set(0, 77, -10)
    sill.rotation.x = -0.08
    sill.castShadow = true
    this.bodyGroup.add(sill)

    // 随水位变化的水痕带（迎水面）
    this.waterlineMat = new THREE.MeshStandardMaterial({
      map: materials.detailSet('concreteWet').map,
      normalMap: materials.detailSet('concreteWet').normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0x8ea5ae,
      transparent: true,
      opacity: 0.62,
      roughness: 0.55,
      metalness: 0.03,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    const wlGeo = new THREE.BufferGeometry()
    wlGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3))
    wlGeo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(16), 2))
    wlGeo.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7])
    this.waterline = new THREE.Mesh(wlGeo, this.waterlineMat)
    this.waterline.name = '迎水面水位变化水痕'
    this.waterline.renderOrder = 1
    this.bodyGroup.add(this.waterline)

    this.addJoints()
    this.addCrestRoad(materials)
    this.addParapet(materials)
    this.addPlatforms()
    this.addDrainage(materials)
    this.addLighting(materials)
    this.addAbutments(materials)

    this.bodyGroup.userData.pickId = 'dam-main'
    this.bodyGroup.userData.pickKind = 'dam'
    this.setWaterLineLevel(88)
  }

  /** 更新水痕覆盖高度（场景坐标 y = 高程 - datum） */
  setWaterLineLevel(y: number) {
    const top = Math.max(-24, Math.min(109, y + 2.5))
    const zAt = (h: number) => -35 + (10 / 135) * (h + 25) - 0.45
    const p = this.waterline.geometry.getAttribute('position') as THREE.BufferAttribute
    const u = this.waterline.geometry.getAttribute('uv') as THREE.BufferAttribute
    const set = (i: number, x: number, h: number, uu: number, vv: number) => {
      p.setXYZ(i, x, h, zAt(h))
      u.setXY(i, uu, vv)
    }
    // 非溢流段左右两块
    set(0, -180, -24, 0, 0); set(1, -180, top, 0, 1)
    set(2, -52, -24, 1, 0); set(3, -52, top, 1, 1)
    set(4, 52, -24, 0, 0); set(5, 52, top, 0, 1)
    set(6, 180, -24, 1, 0); set(7, 180, top, 1, 1)
    p.needsUpdate = true
    u.needsUpdate = true
    this.waterline.geometry.computeBoundingSphere()
  }

  /** 坝体横缝：沿坝轴每 15m 一条 */
  private addJoints() {
    const mat = this.matDark
    const base = -25
    const upAngle = Math.atan2(10, 135)
    for (let x = -172.5; x <= 172.5; x += 15) {
      const isOverflow = Math.abs(x) < 50
      const h = isOverflow ? 78 : 110
      const total = h - base
      const cy = (h + base) / 2
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, total, 0.7), mat)
      strip.position.set(x, cy, -35 + (10 / 135) * total * 0.5)
      strip.rotation.x = upAngle
      this.bodyGroup.add(strip)
      const dz = 55 - (68 / 135) * total
      const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, total, 0.7), mat)
      strip2.position.set(x, cy, (55 + dz) / 2)
      strip2.rotation.x = -Math.atan2(68, 135)
      this.bodyGroup.add(strip2)
    }
  }

  private addCrestRoad(m: MaterialManager) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(360, 1.4, 11.6), m.get('asphalt'))
    road.position.set(0, 110.7, -19)
    road.receiveShadow = true
    this.bodyGroup.add(road)
    for (let x = -174; x <= 174; x += 12) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 0.35), m.get('roadLine'))
      line.position.set(x, 111.45, -19)
      this.bodyGroup.add(line)
    }
  }

  private addParapet(m: MaterialManager) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(360, 2.8, 1.2), this.matFine)
    wall.position.set(0, 112.7, -24.2)
    wall.castShadow = true
    this.bodyGroup.add(wall)
    const railMat = m.get('railing')
    for (let x = -178; x <= 178; x += 8) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.6, 0.35), railMat)
      post.position.set(x, 112, -13.5)
      this.bodyGroup.add(post)
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(360, 0.22, 0.25), railMat)
    rail.position.set(0, 112.8, -13.5)
    this.bodyGroup.add(rail)
  }

  private addPlatforms() {
    const railMat = this.railing
    ;[24, 48, 72, 96].forEach((y) => {
      const zFace = 55 - (68 / 110) * y
      const slab = new THREE.Mesh(new THREE.BoxGeometry(352, 1.1, 6.5), this.mat)
      slab.position.set(0, y, zFace + 2.8)
      slab.castShadow = true
      this.bodyGroup.add(slab)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(352, 0.18, 0.2), railMat)
      rail.position.set(0, y + 1.8, zFace + 5.8)
      this.bodyGroup.add(rail)
    })
  }

  private addDrainage(m: MaterialManager) {
    const gallery = new THREE.Mesh(new THREE.BoxGeometry(28, 7, 3), this.matDark)
    gallery.position.set(128, 12, 46)
    gallery.rotation.x = -Math.atan2(68, 110)
    this.bodyGroup.add(gallery)
    const pipeMat = m.get('metal')
    for (let x = -160; x <= 160; x += 40) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 8), pipeMat)
      p.rotation.x = Math.PI / 2 - 0.55
      p.position.set(x, 9, 58)
      this.bodyGroup.add(p)
    }
  }

  private addLighting(m: MaterialManager) {
    const poleGeo = new THREE.CylinderGeometry(0.22, 0.3, 7, 6)
    const poleMat = m.get('railing')
    const lampGeo = new THREE.SphereGeometry(0.75, 8, 6)
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffe6a8, emissive: 0xffcf6a, emissiveIntensity: 2, roughness: 0.3,
    })
    this.materials.push(poleMat, lampMat)
    const count = 18
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count)
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, count)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
      const x = -170 + (i / (count - 1)) * 340
      dummy.position.set(x, 114.8, -15.2)
      dummy.updateMatrix()
      poles.setMatrixAt(i, dummy.matrix)
      dummy.position.set(x, 118.5, -15.2)
      dummy.updateMatrix()
      lamps.setMatrixAt(i, dummy.matrix)
    }
    poles.instanceMatrix.needsUpdate = true
    lamps.instanceMatrix.needsUpdate = true
    this.bodyGroup.add(poles, lamps)
  }

  private addAbutments(m: MaterialManager) {
    const mat = m.get('rock')
    ;[-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(28, 46, 95), mat)
      wall.position.set(side * 196, 20, 5)
      wall.rotation.z = side * -0.18
      wall.castShadow = true
      wall.receiveShadow = true
      this.bodyGroup.add(wall)
      for (let i = 0; i < 5; i++) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(29, 0.8, 1.6), this.matDark)
        beam.position.set(side * 196, 8 + i * 9, -18 + i * 9)
        beam.rotation.z = side * -0.18
        this.bodyGroup.add(beam)
      }
    })
  }
}
