import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { terrainHeight, terrainSlope } from '@/three/terrain/Terrain'
import { seededRandom } from '@/mock/generators'
import type { MaterialManager } from '@/three/core/MaterialManager'

interface TreeInstance {
  matrix: THREE.Matrix4
  color: THREE.Color
  x: number
  z: number
}

interface TreeType {
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry
  instances: TreeInstance[]
  nearMesh: THREE.InstancedMesh
  farMesh: THREE.InstancedMesh
}

function paint(geo: THREE.BufferGeometry, hex: number, jitter = 0) {
  const c = new THREE.Color(hex)
  const count = geo.getAttribute('position').count
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const v = 1 + (Math.random() - 0.5) * jitter
    arr[i * 3] = c.r * v
    arr[i * 3 + 1] = c.g * v
    arr[i * 3 + 2] = c.b * v
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  // 统一转为非索引几何体，避免锥体（索引）与多面体（非索引）合并失败
  return geo.index ? geo.toNonIndexed() : geo
}

function trunk(h = 5, r = 0.5) {
  const g = new THREE.CylinderGeometry(r * 0.7, r, h, 6)
  g.translate(0, h / 2, 0)
  return paint(g, 0x6a5138, 0.18)
}

function cone(r: number, h: number, y: number, hex: number) {
  const g = new THREE.ConeGeometry(r, h, 7)
  g.translate(0, y, 0)
  return paint(g, hex, 0.16)
}

function blob(r: number, y: number, hex: number, sx = 1, sy = 0.8) {
  const g = new THREE.IcosahedronGeometry(r, 1)
  g.scale(sx, sy, sx)
  g.translate(0, y, 0)
  return paint(g, hex, 0.2)
}

/** 构建 5 种树形的近景 / 远景几何体（0=树干组，1=树冠组） */
function buildTreeShapes() {
  const make = (trunkGeo: THREE.BufferGeometry, foliage: THREE.BufferGeometry[], simple: THREE.BufferGeometry[]) => {
    const crown = mergeGeometries(foliage, false)!
    const near = mergeGeometries([trunkGeo, crown], true)!
    const simpleCrown = mergeGeometries(simple, false)!
    const far = mergeGeometries([trunkGeo.clone(), simpleCrown], true)!
    return { near, far }
  }

  return [
    // 松树：多层塔形树冠
    make(trunk(6, 0.55), [cone(3.4, 6, 6.5, 0x2f6b45), cone(2.7, 5.5, 9.5, 0x36784a), cone(1.9, 4.2, 12.2, 0x3f8650)], [cone(3.4, 11, 8.5, 0x37784b)]),
    // 柏树：窄高树冠
    make(trunk(5, 0.42), [cone(2.2, 13, 9, 0x245b43), cone(1.4, 5, 14, 0x2c6a4b)], [cone(2.4, 15, 10, 0x2a6549)]),
    // 阔叶乔木：分枝 + 多团树冠
    make(trunk(5.5, 0.65), [blob(4, 11, 0x4a8747, 1.1), blob(3.1, 13.5, 0x559352, 1), blob(2.8, 9.5, 0x3f7943, 1.2)], [blob(4.6, 11.5, 0x4d8a49, 1.05)]),
    // 落叶乔木：圆润树冠
    make(trunk(5, 0.5), [blob(3.6, 10.5, 0x6d9a54, 1.05), cone(2.8, 5.5, 13, 0x7ba65d)], [blob(4, 11, 0x6b9854)]),
    // 灌木：低矮多团
    make(trunk(1.4, 0.3), [blob(1.9, 2.1, 0x467b44, 1.2), blob(1.5, 3.1, 0x53894a, 1.1), blob(1.4, 1.6, 0x3d6f3e, 1.3)], [blob(2.2, 2.3, 0x487c44, 1.2)]),
  ]
}

/** 植被风吹动画：按实例世界坐标错相摆动，树冠幅度大于树干 */
function windify(material: THREE.MeshStandardMaterial, windUniform: { value: number }, amplitude: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec3 wOrigin = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
         #else
           vec3 wOrigin = vec3(0.0);
         #endif
         float sway = sin(uWindTime * 1.15 + wOrigin.x * 0.021 + wOrigin.z * 0.017)
                    * ${amplitude.toFixed(3)} * max(0.0, position.y);
         transformed.x += sway;
         transformed.z += sway * 0.42;`,
      )
  }
  material.customProgramCacheKey = () => `wind-${amplitude}`
}

/** 草地适生区：所有露出水面的陆地缓坡，陡崖留给岩石 */
function isGrassZone(x: number, z: number, y: number, slope: number) {
  if (slope >= 1.6 || y > 260) return false
  if (Math.abs(x) < 225 && z > -110 && z < 300) return false // 坝区与工程构筑物
  if (z > 40 && Math.abs(x) < 90) return false // 下游河道
  if (z < 60 && y < 100) return false // 库水位以下
  return y >= 8
}

/** 五类树形 + 分区生态绿化 + 距离 LOD + 风吹动画 */
export class Vegetation {
  readonly group = new THREE.Group()
  private types: TreeType[] = []
  private windUniform = { value: 0 }
  private lodTimer = 0
  readonly treeCount: number
  readonly rockCount: number
  readonly grassCount: number

  constructor(m: MaterialManager) {
    this.group.name = '生态绿化与岩石'
    const shapes = buildTreeShapes()
    const rnd = seededRandom(88123)
    const byType: TreeInstance[][] = shapes.map(() => [])
    const rocksData: { x: number; y: number; z: number; s: number; r: number }[] = []
    const grassData: { x: number; y: number; z: number; s: number; t: number }[] = []
    const dummy = new THREE.Object3D()

    const chooseType = (y: number, slope: number, shore: boolean) => {
      if (shore || y < 30) return rnd() < 0.45 ? 4 : 3
      if (y > 150 || slope > 0.95) return rnd() < 0.7 ? 1 : 4
      if (y > 85) return rnd() < 0.55 ? 0 : 1
      return rnd() < 0.45 ? 0 : rnd() < 0.6 ? 2 : 3
    }

    for (let i = 0; i < 32000; i++) {
      const x = -880 + rnd() * 1760
      const z = -880 + rnd() * 1760
      if (Math.abs(x) < 225 && z > -110 && z < 300) continue
      if (z > 40 && Math.abs(x) < 90) continue
      const y = terrainHeight(x, z)
      const slope = terrainSlope(x, z)
      const shore = z < -30 && y > 90 && y < 101
      if (y < 3 || y > 220) continue

      const density = y > 195 ? 0.14 : slope > 1.15 ? 0.2 : shore ? 0.6 : 0.72
      if (rnd() < density && byType.reduce((s, t) => s + t.length, 0) < 3400) {
        const type = chooseType(y, slope, shore)
        const s = type === 4 ? 0.6 + rnd() * 0.7 : 0.7 + rnd() * 1.05
        dummy.position.set(x, y - 0.4, z)
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0)
        dummy.scale.set(s, s * (0.85 + rnd() * 0.35), s)
        dummy.updateMatrix()
        const tint = new THREE.Color(0xffffff).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.16)
        byType[type].push({ matrix: dummy.matrix.clone(), color: tint, x, z })
      } else if (rocksData.length < 620 && (slope > 0.8 || y > 175) && rnd() < 0.5) {
        rocksData.push({ x, y, z, s: 1.4 + rnd() * 3.8, r: rnd() * Math.PI })
      } else if (grassData.length < 13000 && isGrassZone(x, z, y, slope) && rnd() < 0.85) {
        grassData.push({ x, y, z, s: 0.9 + rnd() * 1.1, t: rnd() })
      }
    }

    // 独立草地采样：全陆地铺草，山脚、库岸、山脊缓坡形成连续草层
    for (let i = 0; i < 42000 && grassData.length < 15000; i++) {
      const x = -880 + rnd() * 1760
      const z = -880 + rnd() * 1760
      const y = terrainHeight(x, z)
      const slope = terrainSlope(x, z)
      if (isGrassZone(x, z, y, slope) && rnd() < 0.85) {
        grassData.push({ x, y, z, s: 0.9 + rnd() * 1.1, t: rnd() })
      }
    }

    // 管理区草坪补充：办公楼周边缓坡散布草丛
    for (let i = 0; i < 1400 && grassData.length < 15500; i++) {
      const x = 225 + rnd() * 105
      const z = -170 + rnd() * 105
      const y = terrainHeight(x, z)
      if (y < 95 || y > 215 || terrainSlope(x, z) > 2.2) continue
      grassData.push({ x, y, z, s: 0.8 + rnd() * 0.8, t: rnd() })
    }

    // 管理区景观树：草坪周边阔叶乔木
    ;[[240, -142], [258, -146], [278, -146], [298, -140], [306, -118], [304, -98], [286, -88], [256, -88], [238, -100], [246, -136]]
      .forEach(([x, z]) => {
        const y = terrainHeight(x, z)
        dummy.position.set(x, y - 0.3, z)
        dummy.rotation.set(0, rnd() * 6.28, 0)
        dummy.scale.setScalar(1.05 + rnd() * 0.5)
        dummy.updateMatrix()
        byType[2].push({ matrix: dummy.matrix.clone(), color: new THREE.Color(0xffffff), x, z })
      })

    // 库岸临水灌木带
    for (let i = 0; i < 90; i++) {
      const z = -460 + rnd() * 380
      const side = rnd() < 0.5 ? -1 : 1
      const x = side * (150 + Math.abs(z) / 900 * 330 + rnd() * 45)
      const y = terrainHeight(x, z)
      if (y < 90 || y > 104) continue
      dummy.position.set(x, y - 0.2, z)
      dummy.rotation.set(0, rnd() * 6.28, 0)
      dummy.scale.setScalar(0.55 + rnd() * 0.6)
      dummy.updateMatrix()
      byType[4].push({ matrix: dummy.matrix.clone(), color: new THREE.Color(0xeaffdc), x, z })
    }

    const barkMat = m.get('bark').clone()
    barkMat.vertexColors = true
    const leafMat = m.get('leaf').clone()
    leafMat.vertexColors = true
    windify(barkMat, this.windUniform, 0.012)
    windify(leafMat, this.windUniform, 0.055)

    shapes.forEach((shape, i) => {
      const count = byType[i].length
      const nearMesh = new THREE.InstancedMesh(shape.near, [barkMat, leafMat], count)
      const farMesh = new THREE.InstancedMesh(shape.far, [barkMat, leafMat], count)
      nearMesh.frustumCulled = false
      farMesh.frustumCulled = false
      nearMesh.castShadow = true
      nearMesh.receiveShadow = true
      this.types.push({ near: shape.near, far: shape.far, instances: byType[i], nearMesh, farMesh })
      this.group.add(nearMesh, farMesh)
    })

    // 岩石
    const rockGeo = new THREE.IcosahedronGeometry(2, 0)
    const rockMesh = new THREE.InstancedMesh(rockGeo, m.get('rock'), rocksData.length)
    rocksData.forEach((r, i) => {
      dummy.position.set(r.x, r.y + r.s * 0.35, r.z)
      dummy.rotation.set(r.r * 0.2, r.r, r.r * 0.15)
      dummy.scale.set(r.s, r.s * 0.62, r.s * 0.85)
      dummy.updateMatrix()
      rockMesh.setMatrixAt(i, dummy.matrix)
      rockMesh.setColorAt(i, new THREE.Color(0xffffff).offsetHSL(0, 0, (r.r / Math.PI - 0.5) * 0.16))
    })
    rockMesh.instanceMatrix.needsUpdate = true
    if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true
    rockMesh.castShadow = true
    rockMesh.receiveShadow = true
    this.group.add(rockMesh)

    // 草地：多叶片草簇，风吹动画使其整体摆动
    const blade = new THREE.ConeGeometry(0.5, 1.8, 4)
    blade.translate(0, 0.9, 0)
    const tuftParts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 5; i++) {
      const g = blade.clone()
      const a = (i / 5) * Math.PI * 2
      g.translate(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55)
      g.rotateY(a)
      tuftParts.push(g)
    }
    const grassGeo = mergeGeometries(tuftParts, false)!
    const grassMat = m.get('grassShort').clone()
    windify(grassMat, this.windUniform, 0.09)
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassData.length)
    grassData.forEach((g, i) => {
      dummy.position.set(g.x, g.y - 0.05, g.z)
      dummy.rotation.set(0, g.t * 6.28, 0)
      dummy.scale.set(g.s, g.s * (0.8 + g.t * 0.6), g.s)
      dummy.updateMatrix()
      grassMesh.setMatrixAt(i, dummy.matrix)
      grassMesh.setColorAt(i, new THREE.Color(0xffffff).offsetHSL((g.t - 0.5) * 0.05, 0.04, 0.08 + (g.t - 0.5) * 0.14))
    })
    grassMesh.instanceMatrix.needsUpdate = true
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true
    this.group.add(grassMesh)

    this.treeCount = byType.reduce((s, t) => s + t.length, 0)
    this.rockCount = rocksData.length
    this.grassCount = grassData.length
    this.updateLOD(new THREE.Vector3(180, 225, 510), true)
  }

  /** 按相机距离切换近景完整树 / 远景简化树 */
  private updateLOD(cameraPos: THREE.Vector3, force = false) {
    this.types.forEach((t) => {
      let nearCount = 0
      let farCount = 0
      t.instances.forEach((inst) => {
        const d = Math.hypot(inst.x - cameraPos.x, cameraPos.z - inst.z)
        const target = d < 520 ? t.nearMesh : t.farMesh
        const idx = d < 520 ? nearCount++ : farCount++
        target.setMatrixAt(idx, inst.matrix)
        target.setColorAt(idx, inst.color)
      })
      t.nearMesh.count = nearCount
      t.farMesh.count = farCount
      t.nearMesh.instanceMatrix.needsUpdate = true
      t.farMesh.instanceMatrix.needsUpdate = true
      if (t.nearMesh.instanceColor) t.nearMesh.instanceColor.needsUpdate = true
      if (t.farMesh.instanceColor) t.farMesh.instanceColor.needsUpdate = true
      void force
    })
  }

  update(dt: number, camera: THREE.Camera) {
    this.windUniform.value += dt
    this.lodTimer += dt
    if (this.lodTimer > 0.35) {
      this.lodTimer = 0
      this.updateLOD(camera.position)
    }
  }
}
