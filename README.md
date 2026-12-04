# dam-twin-platform · 水库大坝数字孪生可视化平台

一套**纯前端**实现的水库大坝数字孪生演示系统。基于 Vue 3 + TypeScript + Vite + Three.js，所有三维模型均由程序化建模生成，所有业务数据均由本地 JSON 与算法模拟，**不依赖后端服务、在线地图、Cesium Ion、外部 AI 模型或任何付费三维服务**。

> ⚠️ **重要声明**：系统中的水库名称、特征水位、监测数值、设备状态等全部为**演示数据**，由本地算法生成，不代表任何真实水库的实测值，不得用于工程设计、调度决策或安全评估。

---

## 一、安装与启动

环境要求：Node.js ≥ 18（推荐 20 / 22），npm ≥ 9。

```bash
npm install
npm run dev
```

浏览器访问终端提示的地址（默认 `http://localhost:5173`）。

生产构建：

```bash
npm run build
npm run preview
```

浏览器需支持 WebGL 2。首次打开会加载地形高度纹理与程序化模型，约需 1–3 秒。

---

## 二、技术栈

| 层次 | 技术 |
| --- | --- |
| 框架 | Vue 3、TypeScript、Vite |
| UI | Element Plus（深色适配）、Pinia |
| 三维 | Three.js、OrbitControls、EffectComposer、CSS2DRenderer |
| 动画 / 图表 / 时间 | GSAP、ECharts、Day.js |

---

## 三、功能概览

### 1. 三维数字孪生场景（页面核心区域）

- **地形系统**：`BufferGeometry` + Perlin 噪声分形叠加生成左右山体、上游库盆、下游河道与峡谷地貌；通过三平面投影（triplanar）按高程、坡度、临水距离混合岩石、土壤、草地、湿泥 PBR 贴图；草地为陆地默认覆盖层，岩石仅出现在陡崖与高海拔裸岩带；草地采用低饱和浅橄榄绿，与混凝土坝体色调协调。
- **大坝主体**：自定义棱柱 `BufferGeometry` 构建非溢流坝段、溢流坝段，含坝顶防浪墙、交通道路与标线、照明设施、横缝、下游检修平台、排水廊道与坝肩挡墙。迎水面采用潮湿混凝土，坝顶为细颗粒混凝土，下游面为普通混凝土；在 PBR 贴图之上按世界坐标叠加模板分块（3m×6m 错缝）、施工缝、竖向雨痕与板块色差，呈现真实浇筑观感；这些细节随相机距离平滑淡出，拉远后不会出现密集线条；迎水面水痕带随水位实时升降。
- **溢洪道**：6 个闸墩、5 孔钢闸门（门叶边框、加劲梁、吊耳、钢丝绳、液压杆、启闭机）、启闭机桥、启闭机房、消力池、消力墩与下游导墙；闸门采用 GSAP 平滑启闭，门叶、液压杆、钢丝绳长度与开度实时同步。
- **动态水面**：自定义 `ShaderMaterial`，多组正弦波叠加 + 解析法线 + 菲涅尔 + 高光 + 岸线白沫；通过地形高度纹理计算水深，**水位变化自动更新库岸水线**；受泄洪流量驱动产生下游扩散流线，雨天叠加雨滴涟漪。
- **泄洪效果链**：主水舌从闸门门叶下缘贴合而出（水层厚度 = 闸门提升高度，且不超过堰顶以上水头），沿堰顶、鼻坎贴面流下后跌入消力池 → 跌水段白沫 → 飞溅粒子（上限 1100）→ 水雾（上限 260）→ 消力池翻滚泡沫 → 下游扩散；落点、水花与泡沫高度随下游水位联动。开度按 0 / 1–20 / 20–50 / 50–80 / 80–100% 五级联动水流厚度、速度、粒子数量与业务面板。
- **水工建筑物**：管理办公楼、发电厂房、进水口塔、引水隧洞入口、排水廊道出口、观测站、坝区道路、下游交通桥、边坡格梁、发电机组；全部采用墙体、屋顶、玻璃（clearcoat）、金属、沥青等 PBR 材质。
- **环境**：天空穹顶、太阳光晕、实例化云层、山谷薄雾、方向光阴影、指数雾、PMREM 程序化环境反射；晴天 / 阴天 / 雨天 / 傍晚四种环境模式联动光照、天空、雾、云、雨幕与曝光。
- **生态绿化**：5 类树形（松树、柏树、阔叶乔木、落叶乔木、灌木）近景 / 远景 LOD；按高度、坡度、临水距离分区布置；约 3400 棵树、620 块岩石、15500 簇草；陆地默认连续草皮覆盖，陡崖与高海拔山脊才露岩；管理区草坪 / 绿篱 / 景观树、库岸灌木带；树冠与草簇均带风吹 shader 动画。

### 2. 交互

左键旋转 / 滚轮缩放 / 右键平移；单击大坝、闸门、监测点、建筑物、设备弹出详情；双击聚焦；7 个 GSAP 平滑快捷视角；第一人称 WASD 漫游；图层显隐；全景/坝顶/溢洪道/下游/厂房/库区俯视切换。

页面布局：三维场景全屏铺满，顶栏、专题/视角/环境工具条、左右业务面板与底部时序面板全部悬浮在场景之上；左右与底部面板默认收起为单个图标，点击图标展开、点 « » 收起。

### 3. 业务功能

- 水库基础信息与特征水位
- 实时水情：水位、库容、蓄水率、入/出库流量、降雨、下游水位
- 洪水预警：超汛限、超设计洪水位、流量异常、下游超警戒，自动分级
- 闸门调度：多闸门联合调度、4 套调度方案、开度—泄流量—水位联动；「闸」打开调度控制台，支持 0–100% 目标开度滑块、启闭速度、全部开启 / 关闭、单孔开启 / 关闭、指定开度、暂停 / 继续
- 六大专题模式：综合态势、水库水情、大坝安全、泄洪调度、工程设备、视频监控；切换时联动视角、图层、水面配色与天空氛围
- 环境模式：工具栏「晴天 / 阴天 / 雨天 / 傍晚」实时切换，光照、天空、雾、雨幕与水面同步变化
- ECharts 图表：水位、入/出库流量、库容、变形、渗流压力、雨量、闸门开度；支持 1/6/24 小时范围切换
- 性能监测面板：FPS、Draw Calls、三角面数、几何体与纹理数量

---

## 四、目录结构

```
src/
├── assets/styles/        全局样式与三维 CSS2D 标签样式
├── components/
│   ├── panels/           顶栏、左右业务面板、底部时序面板、三维工具栏
│   ├── charts/           通用 ECharts 趋势图组件
│   └── dialogs/          实体详情弹窗（闸门/监测/设备/建筑/大坝）
├── views/Dashboard/      页面总布局与生命周期
├── stores/               Pinia：reservoir（业务）/ scene（界面与图层）
├── mock/
│   ├── data/             本地 JSON：水库、监测点、闸门、设备、调度方案
│   └── generators/       历史数据生成、库容/泄流计算、预警计算
├── three/
│   ├── core/             渲染器、后期处理、光照、事件总线、TextureManager、MaterialManager
│   ├── terrain/          地形高度场、河床、PBR 多材质混合 shader
│   ├── dam/              大坝棱柱建模、溢洪道、闸门（含钢丝绳与液压杆）
│   ├── reservoir/        水面 ShaderMaterial（水线 / 流线 / 雨滴涟漪）
│   ├── buildings/        水工建筑物、道路桥梁、管理区景观
│   ├── vegetation/       五类树形、LOD、风吹动画、岩石与草簇
│   ├── effects/          天空 / 天气系统、完整泄洪效果链
│   ├── controls/         视角预设、GSAP 动画、第一人称
│   ├── labels/           构筑物 CSS2D 标签
│   ├── monitor/          监测点三维标识与浮动数值标签
│   └── DigitalTwinScene.ts  场景总装与数据联动
├── services/            gateControl：GSAP 闸门调度服务（目标开度 / 速度 / 方案 / 暂停）
├── utils/                噪声函数与数学工具
└── types/                全局 TypeScript 类型
```

---

## 五、数据模拟逻辑

数据分为四类，全部在浏览器本地运行：

1. **固定基础数据** — `src/mock/data/reservoir.json`：库容、特征水位、坝体尺寸等，不随模拟变化。
2. **动态模拟数据** — `stores/reservoir.ts` 的 `tick()`：每 2 秒执行一次，代表 3 分钟模拟时间。入库流量按正弦基线 + 随机扰动 + 可选洪水脉冲生成；支持暂停、重置与「模拟洪水过程」。
3. **计算生成数据** — `src/mock/generators/index.ts`：
   - 库容曲线：`V = V总 × ((Z − Z死) / (Z正常 − Z死))^1.55`
   - 单孔泄流：`Q = 1.7 × B × H^1.5 × (开度/100)^1.15`，`H = 水位 − 堰顶高程(178m)`
   - 水量平衡：`ΔV = (Q入 − Q出) × Δt / 10000`（万 m³）→ 反算水位
   - 渗压、位移、变形、扬压力按水位偏差与周期性函数生成
   - 预警按阈值自动判定（汛限 182m、设计 202.5m、校核 206m 等）
4. **用户操作数据** — 闸门开度、调度方案、专题模式、视角选择、图层显隐，直接驱动三维场景与业务面板。

历史曲线在初始化时由确定性种子生成 24 小时（144 点），随后随模拟逐步滚动更新。所有界面均标注「演示数据 · 非真实监测值」。

---

## 六、模型参数配置方法

### 1. 水库特征参数

编辑 `src/mock/data/reservoir.json`：

```json
{
  "normalLevel": 188.0,        // 正常蓄水位（高程 m）
  "floodLimitLevel": 182.0,    // 汛限水位
  "checkFloodLevel": 206.0,    // 校核洪水位
  "totalCapacity": 28600,      // 总库容（万 m³）
  "datum": 100.0               // 高程基准：场景 y = 高程 − datum
}
```

修改后，水位、库容、预警阈值与水面高度自动联动。

### 2. 地形与坝体几何

- 地形范围 / 网格密度：`src/three/terrain/Terrain.ts` → `TERRAIN_CONFIG`
- 河谷宽度、山体高度、库盆下切：`terrainHeight(x, z)` 中的 `halfWidth`、`mountain`、`basin`、`channel`
- 坝体横剖面：`src/three/dam/Dam.ts` → `NON_OVERFLOW_PROFILE` / `OVERFLOW_PROFILE`（坐标为 `[z, y]`，场景单位 m）
- 闸门数量、位置、尺寸：`src/mock/data/gates.json`
- 调度方案：`src/mock/data/gates.json` → `plans`
- 监测点空间坐标与阈值：`src/mock/data/monitoring.json` → `position` / `limit`

### 3. 水面外观

`src/three/reservoir/WaterSurface.ts`：修改 `uDeep` / `uShallow` 颜色、`uOpacity`、波幅 `uAmplitude` 与流向 `uFlowDir`。

### 4. PBR 贴图与材质

`src/three/core/TextureManager.ts` 统一生成全部贴图，默认不读取任何外部图片地址：

- 纹理类型：`concrete` / `concreteFine` / `concreteRough` / `concreteCracked` / `concreteWet`、`rock` / `rockWeathered` / `rockBare`、`soil` / `riverbed`、`grass`、`asphalt` / `roadLine`、`wall` / `roof` / `glass` / `metal` / `railing`、`bark` / `leaf`、`waterNormal`
- 每种材质包含 Base Color、Normal、Roughness、AO、Displacement 五张贴图；由 `DataTexture` 程序化生成，噪声基于分形 FBM
- 地形 shader 按高程 / 坡度 / 临水距离混合上述贴图，使用三平面投影避免陡坡拉伸
- 当前版本不请求任何外部图片，贴图全部由浏览器本地算法生成；生成失败会自动回退到纯色 + 噪声贴图，不会导致场景崩溃。如需接入外部贴图，可将文件放入 `public/textures/` 并在 `TextureManager` 中扩展加载逻辑
- 材质参数集中配置在 `src/three/core/MaterialManager.ts` 的 `PRESETS`（含颜色、repeat、粗糙度、金属度、法线强度、AO 强度）

### 5. 闸门调度与泄洪参数

- 闸门启闭速度：`src/types/index.ts` → `GateInfo.speed`（默认 12%/秒），也可在调度控制台实时修改
- 调度方案：`src/mock/data/gates.json` → `plans`
- 泄洪效果分级与水流外观：`src/three/effects/WaterFlow.ts`（`MAX_PARTICLES`、`MAX_MIST`、`effectLevel()`、shader uniform）
- 泄流量公式：`src/mock/generators/index.ts` → `gateDischarge()`

### 6. 视角预设

`src/three/controls/ViewController.ts` → `VIEW_PRESETS`，格式为 `{ pos: [x,y,z], target: [x,y,z] }`。

---

## 七、性能设计

- 树木、岩石、草簇、闸门消力墩、坝顶灯杆、云层均使用 `InstancedMesh`；树木按相机距离每 0.35 秒切换近景 / 远景几何体
- 地形与坝体使用 `BufferGeometry`；贴图由 `DataTexture` 一次性程序化生成并缓存复用
- 阴影仅由一盏方向光投射，贴图 2048²，范围限定在坝区
- 水花粒子与消力池泡沫使用 GPU shader 动画，CPU 只更新开度与强度 uniform
- 监测标签统一池化管理，按相机距离与专题模式分级显示；总览与视频专题不显示测点标签，构筑物标签只保留大坝、库区、厂房三处主标签
- 页面卸载时调用 `DigitalTwinScene.dispose()` 释放场景、材质、贴图、调度服务与事件监听，并恢复 GSAP 默认 ticker
- 响应窗口尺寸变化（`ResizeObserver`）
- 顶栏「ƒ」按钮可开启实时性能面板

---

## 八、浏览器兼容与已知限制

- 推荐 Chrome / Edge 最新版；需启用硬件加速
- 三维场景铺满整个视口，顶栏、左右业务面板、底部时序面板全部悬浮其上；左右与底部面板默认收起为单个图标，点击图标展开
- 视频监控专题以摄像机空间位置与模拟预览窗口呈现，不接入真实视频流
- 系统为演示性质，不含真实水文预报模型与有限元结构分析
