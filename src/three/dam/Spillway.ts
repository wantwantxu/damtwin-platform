import * as THREE from 'three'
import type { GateInfo } from '@/types'
import type { MaterialManager } from '@/three/core/MaterialManager'
import type { DamConcrete } from './Dam'
import { Gate } from './Gate'
import { DAM, OGEE, chuteY } from './profile'

/** 沿泄槽坡面走向的导墙/闸墩侧剖面，沿 x 方向拉伸成实体 */
function createChuteWallGeometry(z0: number, z1: number, rise: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const taperZ = z1 - 4.5
  shape.moveTo(z0, chuteY(z0) - 0.9)
  shape.lineTo(z1, chuteY(z1) - 0.9)
  shape.lineTo(z1, chuteY(z1) + 0.5)
  shape.lineTo(taperZ, chuteY(taperZ) + rise)
  shape.lineTo(z0, chuteY(z0) + rise)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  // 形状平面 (x=z, y=y)，拉伸方向转为世界 x
  geo.rotateY(-Math.PI / 2)
  geo.translate(thickness / 2, 0, 0)
  geo.computeVertexNormals()
  return geo
}

/** 闸墩平面轮廓（上游半圆墩头 + 矩形墩身），沿 y 方向拉伸 */
function createPierGeometry(height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const r = 2
  shape.moveTo(-r, -28)
  shape.absarc(0, -28, r, Math.PI, Math.PI * 2, false)
  shape.lineTo(r, -10)
  shape.lineTo(-r, -10)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  // 形状 (x, z) 平面沿 y 拉伸
  geo.rotateX(Math.PI / 2)
  geo.translate(0, height, 0)
  geo.computeVertexNormals()
  return geo
}

/** 溢洪道：闸墩、导墙、启闭机桥、启闭机房、闸门、消力池、下游导墙 */
export class Spillway {
  readonly group = new THREE.Group()
  readonly gates: Gate[] = []
  private materials: THREE.Material[] = []

  constructor(gateInfos: GateInfo[], m: MaterialManager, concrete: DamConcrete) {
    this.group.name = '溢洪道及泄洪设施'
    const mat = concrete.mat
    const fine = concrete.fine
    const dark = concrete.dark
    const metal = m.get('metal')
    const railing = m.get('railing')
    this.materials.push(mat, fine, dark, metal, railing)

    // 闸墩（6 个，分隔 5 孔）：圆头墩 + 墩顶盖板 + 闸门槽导轨 + 泄槽导墙
    const pierXs = [-50, -30, -10, 10, 30, 50]
    const pierTop = 114.4
    const pierGeo = createPierGeometry(pierTop - DAM.overflowY)
    pierXs.forEach((x) => {
      const pier = new THREE.Mesh(pierGeo, mat)
      pier.position.set(x, DAM.overflowY, 0)
      pier.castShadow = true
      pier.receiveShadow = true
      this.group.add(pier)

      // 墩顶盖板（略挑出）
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.1, 20.8), fine)
      cap.position.set(x, pierTop + 0.55, -20)
      cap.castShadow = true
      cap.receiveShadow = true
      this.group.add(cap)

      // 闸门槽钢导轨（两侧）
      ;[-1, 1].forEach((side) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, pierTop - DAM.overflowY - 2, 1.8), metal)
        rail.position.set(x + side * 2.02, (pierTop + DAM.overflowY) / 2 - 0.5, DAM.gateZ)
        this.group.add(rail)
      })

      // 泄槽导墙：沿堰面下延，末端收坡
      const chuteWall = new THREE.Mesh(createChuteWallGeometry(-10.5, 10.5, 4.6, 2.3), mat)
      chuteWall.position.x = x
      chuteWall.castShadow = true
      chuteWall.receiveShadow = true
      this.group.add(chuteWall)
    })

    // 启闭机工作桥：桥面 + 纵梁 + 立柱
    const bridgeY = 126.4
    const deck = new THREE.Mesh(new THREE.BoxGeometry(116, 0.9, 7.6), mat)
    deck.position.set(0, bridgeY, -20.5)
    deck.castShadow = true
    deck.receiveShadow = true
    this.group.add(deck)
    ;[-17.5, -23.5].forEach((z) => {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(116, 1.9, 0.9), dark)
      girder.position.set(0, bridgeY - 1.2, z)
      girder.castShadow = true
      this.group.add(girder)
    })
    pierXs.forEach((x) => {
      const column = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10.4, 2.6), fine)
      column.position.set(x, pierTop + 1.1 + 5.2, -20.5)
      column.castShadow = true
      this.group.add(column)
    })
    // 桥面栏杆
    ;[-17.0, -24.0].forEach((z) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(116, 0.14, 0.14), railing)
      rail.position.set(0, bridgeY + 1.55, z)
      this.group.add(rail)
      const mid = new THREE.Mesh(new THREE.BoxGeometry(116, 0.08, 0.1), railing)
      mid.position.set(0, bridgeY + 0.95, z)
      this.group.add(mid)
    })
    const postGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16)
    const bridgePosts = new THREE.InstancedMesh(postGeo, railing, 60)
    const dummy = new THREE.Object3D()
    let pn = 0
    for (let x = -57; x <= 57; x += 3.8) {
      ;[-17.0, -24.0].forEach((z) => {
        dummy.position.set(x, bridgeY + 0.45 + 0.575, z)
        dummy.updateMatrix()
        bridgePosts.setMatrixAt(pn++, dummy.matrix)
      })
    }
    bridgePosts.count = pn
    bridgePosts.instanceMatrix.needsUpdate = true
    bridgePosts.castShadow = true
    this.group.add(bridgePosts)

    // 启闭机房：墙体 + 玻璃窗带 + 门 + 挑檐屋顶
    const house = new THREE.Mesh(new THREE.BoxGeometry(22, 9.4, 8.6), m.get('wall'))
    house.position.set(0, bridgeY + 0.45 + 4.7, -22.5)
    house.castShadow = true
    house.receiveShadow = true
    this.group.add(house)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.75, 10.8), dark)
    roof.position.set(0, bridgeY + 0.45 + 9.4 + 0.38, -22.5)
    roof.castShadow = true
    this.group.add(roof)
    const glass = new THREE.Mesh(new THREE.BoxGeometry(17, 1.9, 0.16), m.get('glass'))
    glass.position.set(0, bridgeY + 0.45 + 6.4, -18.14)
    this.group.add(glass)
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 0.2), metal)
    door.position.set(-7.2, bridgeY + 0.45 + 1.8, -18.12)
    this.group.add(door)
    const door2 = door.clone()
    door2.position.x = 7.2
    this.group.add(door2)

    // 消力池底板（覆盖泄槽末端至尾坎，与泄槽坡脚衔接）
    const apronLen = DAM.basinEndZ - DAM.basinStartZ
    const apron = new THREE.Mesh(new THREE.BoxGeometry(DAM.basinHalfWidth * 2, 14, apronLen), mat)
    apron.position.set(0, DAM.basinFloorY - 7, (DAM.basinStartZ + DAM.basinEndZ) / 2)
    apron.receiveShadow = true
    this.group.add(apron)

    // 消力墩（实例化，交错布置）
    const blockGeo = new THREE.BoxGeometry(2.6, 2.8, 2.6)
    const blocks = new THREE.InstancedMesh(blockGeo, dark, 50)
    let n = 0
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 10; col++) {
        dummy.position.set(-54 + col * 12 + (row % 2) * 6, DAM.basinFloorY + 1.4, 86 + row * 15)
        dummy.rotation.y = (row + col) * 0.1
        dummy.updateMatrix()
        blocks.setMatrixAt(n++, dummy.matrix)
      }
    }
    blocks.instanceMatrix.needsUpdate = true
    blocks.castShadow = true
    blocks.receiveShadow = true
    this.group.add(blocks)

    // 下游导墙（加高至 y=26，可容纳高水位泄洪）
    ;[-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 38, 232), mat)
      wall.position.set(side * (DAM.basinHalfWidth + 2), 7, 146)
      wall.castShadow = true
      wall.receiveShadow = true
      this.group.add(wall)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.6, 232), fine)
      cap.position.set(side * (DAM.basinHalfWidth + 2), 26.3, 146)
      cap.castShadow = true
      this.group.add(cap)
    })

    // 尾坎
    const endSill = new THREE.Mesh(new THREE.BoxGeometry(DAM.basinHalfWidth * 2, 9, 7), mat)
    endSill.position.set(0, 0.5, DAM.basinEndZ)
    endSill.castShadow = true
    this.group.add(endSill)

    // 闸门
    gateInfos.forEach((info) => {
      const gate = new Gate(info, m)
      this.gates.push(gate)
      this.group.add(gate.group)
    })
  }

  update(dt: number) {
    this.gates.forEach((g) => g.update(dt))
  }

  setOpenings(openings: number[]) {
    this.gates.forEach((g, i) => g.setOpening(openings[i] ?? 0))
  }

  highlight(id: string | null) {
    this.gates.forEach((g) => g.setHighlight(g.id === id))
  }
}

// 供外部读取的溢流堰面参数（避免重复定义）
export { OGEE }
