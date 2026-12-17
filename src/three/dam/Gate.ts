import * as THREE from 'three'
import type { GateInfo } from '@/types'
import type { MaterialManager } from '@/three/core/MaterialManager'

/** 单孔平板钢闸门：门叶、边框、加劲梁、支铰、启闭机、钢丝绳 */
export class Gate {
  readonly group = new THREE.Group()
  readonly leaf = new THREE.Group()
  readonly id: string
  readonly x: number
  readonly width: number
  readonly height: number
  private rod: THREE.Mesh
  private ropes: THREE.Mesh[] = []
  private motor: THREE.Mesh
  private targetLift = 0
  private currentLift = -1
  private leafMaterial: THREE.MeshStandardMaterial
  private motorMaterial: THREE.MeshStandardMaterial

  constructor(info: GateInfo, m: MaterialManager) {
    this.id = info.id
    this.x = info.x
    this.width = info.width
    this.height = info.height
    this.group.name = info.name
    this.group.position.set(info.x, 0, -21)
    this.group.userData.pickId = info.id
    this.group.userData.pickKind = 'gate'

    const steel = m.get('metal').clone()
    const dark = m.get('railing')
    this.leafMaterial = steel
    this.motorMaterial = dark.clone()
    this.motorMaterial.color.setHex(0x8fa5b2)

    // 门叶主体（关闭时下缘位于堰顶 y=78）
    const leafMesh = new THREE.Mesh(new THREE.BoxGeometry(info.width - 0.4, info.height, 1.1), steel)
    leafMesh.castShadow = true
    leafMesh.position.y = 78 + info.height / 2
    this.leaf.add(leafMesh)

    // 门叶边框
    ;[-1, 1].forEach((s) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.8, info.height, 1.8), dark)
      side.position.set(s * (info.width / 2 - 0.5), 78 + info.height / 2, 0.2)
      this.leaf.add(side)
    })
    const bottomBeam = new THREE.Mesh(new THREE.BoxGeometry(info.width, 1.4, 2), dark)
    bottomBeam.position.set(0, 78.7, 0.2)
    this.leaf.add(bottomBeam)

    // 横向加劲梁
    for (let i = 1; i <= 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(info.width - 0.2, 0.55, 1.8), dark)
      rib.position.set(0, 78 + (info.height / 5) * i, 0.35)
      this.leaf.add(rib)
    }
    // 吊耳
    const lug = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 2), dark)
    lug.position.set(0, 78 + info.height + 0.8, 0)
    this.leaf.add(lug)
    this.group.add(this.leaf)

    // 启闭机桥上电机与底座
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.6, 12), this.motorMaterial)
    motor.position.set(0, 130, 0)
    motor.castShadow = true
    this.motor = motor
    this.group.add(motor)
    const base = new THREE.Mesh(new THREE.BoxGeometry(6, 1.4, 6), dark)
    base.position.set(0, 127.8, 0)
    this.group.add(base)

    // 液压杆
    this.rod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1, 10), this.motorMaterial)
    this.rod.position.set(0, 110, 0)
    this.group.add(this.rod)

    // 两侧钢丝绳：从启闭机卷筒连接至门叶吊耳
    const ropeGeo = new THREE.CylinderGeometry(0.12, 0.12, 1, 6)
    ;[-1, 1].forEach((s) => {
      const rope = new THREE.Mesh(ropeGeo, dark)
      rope.position.set(s * 3.2, 110, 0)
      rope.userData.offsetX = s * 3.2
      this.ropes.push(rope)
      this.group.add(rope)
    })
  }

  setOpening(opening: number) {
    this.targetLift = (Math.max(0, Math.min(100, opening)) / 100) * this.height
    // 运行指示：启闭机外壳轻微泛绿，而非整机高亮
    this.motorMaterial.emissive.setHex(opening > 1 ? 0x123c2a : 0x000000)
    this.motorMaterial.emissiveIntensity = opening > 1 ? 0.45 : 0
  }

  get lift() {
    return this.currentLift < 0 ? 0 : this.currentLift
  }

  update(dt: number) {
    if (Math.abs(this.targetLift - this.currentLift) < 0.002 && this.currentLift >= 0) return
    if (this.currentLift < 0) this.currentLift = 0
    this.currentLift += (this.targetLift - this.currentLift) * Math.min(1, dt * 8)
    this.leaf.position.y = this.currentLift

    const top = 78 + this.height + this.currentLift
    const rodTop = 128.5
    const len = Math.max(1, rodTop - top)
    this.rod.scale.y = len
    this.rod.position.y = top + len / 2

    const ropeTop = 128
    const ropeLen = Math.max(1, ropeTop - top)
    this.ropes.forEach((r) => {
      r.scale.y = ropeLen
      r.position.y = top + ropeLen / 2
      r.position.x = Number(r.userData.offsetX)
    })
  }

  setHighlight(on: boolean) {
    this.leafMaterial.emissive.setHex(on ? 0x1a5f8a : 0x000000)
    this.leafMaterial.emissiveIntensity = on ? 0.8 : 0
  }
}
