import * as THREE from 'three'
import type { GateInfo } from '@/types'
import type { MaterialManager } from '@/three/core/MaterialManager'
import { Gate } from './Gate'

/** 溢洪道：闸墩、启闭机桥、闸门、消力池、下游泄洪河道 */
export class Spillway {
  readonly group = new THREE.Group()
  readonly gates: Gate[] = []
  private materials: THREE.Material[] = []

  constructor(gateInfos: GateInfo[], m: MaterialManager) {
    this.group.name = '溢洪道及泄洪设施'
    const concrete = m.get('dam')
    const dark = m.get('damFine')
    const metal = m.get('metal')
    this.materials.push(concrete, dark, metal)

    // 闸墩（6 个，分隔 5 孔）
    const pierXs = [-50, -30, -10, 10, 30, 50]
    pierXs.forEach((x) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(4, 36, 15), concrete)
      pier.position.set(x, 96, -20)
      pier.castShadow = true
      pier.receiveShadow = true
      this.group.add(pier)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 16), dark)
      cap.position.set(x, 114.8, -20)
      this.group.add(cap)
      // 闸门导轨
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 38, 1.4), metal)
      rail.position.set(x + (x < 0 ? 2.1 : -2.1), 96, -13.2)
      this.group.add(rail)
    })

    // 启闭机工作桥
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(112, 2.2, 8), concrete)
    bridge.position.set(0, 126.5, -21)
    bridge.castShadow = true
    this.group.add(bridge)
    for (let x = -54; x <= 54; x += 9) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 0.5), metal)
      post.position.set(x, 128.6, -18)
      this.group.add(post)
    }
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(112, 0.2, 0.22), metal)
    handrail.position.set(0, 129.8, -18)
    this.group.add(handrail)

    // 启闭机房
    const house = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 9), concrete)
    house.position.set(0, 132.5, -24)
    house.castShadow = true
    this.group.add(house)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(24, 0.8, 11), dark)
    roof.position.set(0, 138, -24)
    this.group.add(roof)

    // 消力池
    const apron = new THREE.Mesh(new THREE.BoxGeometry(132, 14, 145), concrete)
    apron.position.set(0, -5, 125)
    apron.receiveShadow = true
    this.group.add(apron)
    // 消力墩（实例化）
    const blockGeo = new THREE.BoxGeometry(2.6, 3.4, 2.6)
    const blocks = new THREE.InstancedMesh(blockGeo, dark, 60)
    const dummy = new THREE.Object3D()
    let n = 0
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 10; col++) {
        dummy.position.set(-54 + col * 12 + (row % 2) * 6, 4.2, 80 + row * 16)
        dummy.rotation.y = (row + col) * 0.1
        dummy.updateMatrix()
        blocks.setMatrixAt(n++, dummy.matrix)
      }
    }
    blocks.instanceMatrix.needsUpdate = true
    blocks.castShadow = true
    this.group.add(blocks)

    // 下游导墙
    ;[-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 28, 210), concrete)
      wall.position.set(side * 68, 2, 150)
      wall.castShadow = true
      wall.receiveShadow = true
      this.group.add(wall)
    })

    // 尾坎
    const endSill = new THREE.Mesh(new THREE.BoxGeometry(132, 12, 8), concrete)
    endSill.position.set(0, -2, 198)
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
