import * as THREE from 'three'
import { terrainHeight } from '@/three/terrain/Terrain'
import type { MaterialManager } from '@/three/core/MaterialManager'

interface BuildingOptions {
  x: number
  z: number
  width: number
  height: number
  depth: number
  pickId: string
  pickKind?: string
  name: string
  floors?: number
}

/** 建筑物工厂：墙体 + 屋顶 + 玻璃幕墙 + 门，全部使用 PBR 贴图材质 */
function createBuilding(opts: BuildingOptions, m: MaterialManager): THREE.Group {
  const g = new THREE.Group()
  g.name = opts.name
  const base = terrainHeight(opts.x, opts.z)
  g.position.set(opts.x, base, opts.z)
  g.userData.pickId = opts.pickId
  g.userData.pickKind = opts.pickKind ?? 'building'
  g.userData.labelY = opts.height + 6

  const walls = new THREE.Mesh(new THREE.BoxGeometry(opts.width, opts.height, opts.depth), m.get('wall'))
  walls.position.y = opts.height / 2
  walls.castShadow = true
  walls.receiveShadow = true
  g.add(walls)

  const roof = new THREE.Mesh(new THREE.BoxGeometry(opts.width + 2, 1.2, opts.depth + 2), m.get('roof'))
  roof.position.y = opts.height + 0.6
  roof.castShadow = true
  g.add(roof)

  // 窗户：带环境反射的玻璃 PBR 材质
  const floors = opts.floors ?? Math.max(1, Math.floor(opts.height / 8))
  const cols = Math.max(2, Math.floor(opts.width / 7))
  const winGeo = new THREE.PlaneGeometry(3, 3.2)
  const windows = new THREE.InstancedMesh(winGeo, m.get('glass'), floors * cols * 2)
  const dummy = new THREE.Object3D()
  let n = 0
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const wx = -opts.width / 2 + ((c + 0.5) / cols) * opts.width
      const wy = 5 + f * ((opts.height - 6) / floors)
      dummy.position.set(wx, wy, opts.depth / 2 + 0.06)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      windows.setMatrixAt(n++, dummy.matrix)
      dummy.position.set(wx, wy, -opts.depth / 2 - 0.06)
      dummy.rotation.y = Math.PI
      dummy.updateMatrix()
      windows.setMatrixAt(n++, dummy.matrix)
      dummy.rotation.y = 0
    }
  }
  windows.instanceMatrix.needsUpdate = true
  g.add(windows)

  const door = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5, 0.5), m.get('metal'))
  door.position.set(0, 2.5, opts.depth / 2 + 0.3)
  g.add(door)
  return g
}

/** 沿路径生成贴地沥青路面带（带 UV，纹理不拉伸） */
function createRoad(points: [number, number][], width: number, m: MaterialManager): THREE.Mesh {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  let length = 0
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i]
    const prev = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]
    const dx = next[0] - prev[0]
    const dz = next[1] - prev[1]
    const len = Math.hypot(dx, dz) || 1
    const nx = (-dz / len) * width
    const nz = (dx / len) * width
    if (i > 0) length += Math.hypot(x - prev[0], z - prev[1])
    pos.push(x + nx, terrainHeight(x + nx, z + nz) + 1.2, z + nz)
    pos.push(x - nx, terrainHeight(x - nx, z - nz) + 1.2, z - nz)
    uv.push(length / 12, 0, length / 12, 1)
    if (i > 0) {
      const a = (i - 1) * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const road = new THREE.Mesh(geo, m.get('asphalt'))
  road.receiveShadow = true
  return road
}

export class Buildings {
  readonly group = new THREE.Group()

  constructor(m: MaterialManager) {
    this.group.name = '水工建筑物与设施'

    this.group.add(createBuilding({
      x: 268, z: -120, width: 46, height: 26, depth: 20, floors: 3,
      pickId: 'building-office', name: '管理办公楼',
    }, m))

    this.group.add(createBuilding({
      x: 145, z: 115, width: 72, height: 20, depth: 34, floors: 2,
      pickId: 'building-powerhouse', name: '发电厂房',
    }, m))

    const intake = createBuilding({
      x: 128, z: -92, width: 22, height: 46, depth: 18, floors: 4,
      pickId: 'building-intake', name: '进水口',
    }, m)
    intake.position.y = Math.max(intake.position.y, 68)
    this.group.add(intake)

    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 14, 16, 1, true), m.get('damDark'))
    tunnel.rotation.x = Math.PI / 2
    tunnel.position.set(118, 76, -62)
    tunnel.userData.pickId = 'building-tunnel'
    tunnel.userData.pickKind = 'building'
    tunnel.name = '引水隧洞入口'
    this.group.add(tunnel)
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(8.4, 16),
      new THREE.MeshBasicMaterial({ color: 0x0c141a, side: THREE.DoubleSide }),
    )
    hole.position.set(118, 76, -55)
    this.group.add(hole)

    this.group.add(createBuilding({
      x: 205, z: 62, width: 16, height: 9, depth: 14,
      pickId: 'building-gallery', name: '排水廊道出口',
    }, m))

    this.group.add(createBuilding({
      x: -225, z: -95, width: 18, height: 11, depth: 14,
      pickId: 'building-observatory', name: '观测站',
    }, m))

    // 坝区道路（左右岸）
    this.group.add(createRoad([[300, -340], [280, -220], [268, -120], [245, -20], [258, 80], [275, 190], [300, 320]], 6, m))
    this.group.add(createRoad([[-290, -330], [-250, -200], [-225, -95], [-230, 20], [-255, 150], [-290, 300]], 5, m))
    // 办公楼景观道路
    this.group.add(createRoad([[268, -82], [268, -60], [252, -35], [245, -20]], 3.2, m))

    // 下游桥梁（桥面抬高至高水位以上，避免泄洪时被淹）
    const bridge = new THREE.Group()
    bridge.name = '下游交通桥'
    bridge.userData.pickId = 'building-bridge'
    bridge.userData.pickKind = 'building'
    const deck = new THREE.Mesh(new THREE.BoxGeometry(190, 2.4, 12), m.get('damFine'))
    deck.position.set(0, 25, 260)
    deck.castShadow = true
    bridge.add(deck)
    const railMat = m.get('railing')
    ;[-1, 1].forEach((s) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(190, 1.4, 0.5), railMat)
      rail.position.set(0, 26.9, 260 + s * 5.7)
      bridge.add(rail)
      ;[-80, -40, 0, 40, 80].forEach((x) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(3, 34, 4), m.get('dam'))
        pier.position.set(x, 9, 260 + s * 4)
        pier.castShadow = true
        bridge.add(pier)
      })
    })
    this.group.add(bridge)

    // 边坡防护格梁（右岸）
    for (let i = 0; i < 6; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(60, 1.1, 1.8), m.get('damDark'))
      beam.position.set(215 + i * 4, 20 + i * 12, -30 + i * 12)
      beam.rotation.z = -0.3
      this.group.add(beam)
    }

    // 发电机组外观设备（厂房前）
    for (let i = 0; i < 3; i++) {
      const unit = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5.5, 9, 12), m.get('metal'))
      unit.position.set(110 + i * 34, terrainHeight(110 + i * 34, 165) + 5, 165)
      unit.castShadow = true
      unit.userData.pickId = `EQ-0${i + 1}`
      unit.userData.pickKind = 'equipment'
      unit.name = `${i + 1}# 机组`
      this.group.add(unit)
    }

    this.addManagementLandscape(m)
  }

  /** 管理区草坪、绿篱、花坛与景观铺装 */
  private addManagementLandscape(m: MaterialManager) {
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(72, 52), m.get('grassShort'))
    lawn.rotation.x = -Math.PI / 2
    lawn.position.set(268, terrainHeight(268, -120) + 0.9, -118)
    lawn.receiveShadow = true
    this.group.add(lawn)

    const hedgeGeo = new THREE.BoxGeometry(3.2, 1.5, 1.6)
    const hedge = new THREE.InstancedMesh(hedgeGeo, m.get('leaf'), 46)
    const dummy = new THREE.Object3D()
    let n = 0
    for (let i = 0; i < 14; i++) {
      dummy.position.set(236 + i * 4.8, lawn.position.y + 0.8, -144)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      hedge.setMatrixAt(n++, dummy.matrix)
      dummy.position.set(236 + i * 4.8, lawn.position.y + 0.8, -92)
      dummy.updateMatrix()
      hedge.setMatrixAt(n++, dummy.matrix)
    }
    for (let i = 1; i < 9; i++) {
      dummy.position.set(234, lawn.position.y + 0.8, -144 + i * 6.5)
      dummy.rotation.y = Math.PI / 2
      dummy.updateMatrix()
      hedge.setMatrixAt(n++, dummy.matrix)
      dummy.position.set(301, lawn.position.y + 0.8, -144 + i * 6.5)
      dummy.updateMatrix()
      hedge.setMatrixAt(n++, dummy.matrix)
    }
    hedge.count = n
    hedge.instanceMatrix.needsUpdate = true
    hedge.castShadow = true
    this.group.add(hedge)

    // 花坛：带颜色扰动的植被贴图
    const bedMat = m.get('leaf').clone()
    bedMat.color.setHex(0xb56a86)
    for (const [x, z] of [[250, -104], [286, -104]] as [number, number][]) {
      const bed = new THREE.Mesh(new THREE.CircleGeometry(5, 16), bedMat)
      bed.rotation.x = -Math.PI / 2
      bed.position.set(x, terrainHeight(x, z) + 1.0, z)
      this.group.add(bed)
    }
  }
}
