# Three.js 复古未来主义房间场景还原技术方案

## 0. 项目定义

### 0.1 目标

以参考图 `6256a589ac183c9dea9d6efeddf10d1d.png` 为唯一视觉目标，在 PC 浏览器 WebGL 环境中使用 Vue 3、TypeScript、Vite 与 Three.js，从空白 Scene 按“空间 → 构图 → 光照 → 家具 → 主体 → 细节 → 后期”的顺序还原一间低照度复古未来主义工作室。本项目不使用 Nuxt。

### 0.2 非目标

- 不讨论 Blender 建模、材质或打灯流程。
- 不为不可见背面制作无收益的细节。
- 不在构图稳定前加入复杂交互或高成本 Shader。
- 能由 Three.js 基础几何体、CanvasTexture 或程序化材质完成的内容，不引入外部模型。

### 0.3 视觉验收基准

参考图是横向、低照度、近正视的桌面场景：画面上半部为暗墙和红橙色百叶窗，中部由青蓝边缘光勾勒 CRT 与主机，下半部是近黑色桌面，左侧信息密度较高，右侧留有暗墙负空间。最终画面应优先匹配这些关系，而不是追求单个模型的几何精度。

---

## 1. 参考图视觉拆解

### 1.1 空间层级

```text
Scene
├── Environment
│   ├── Floor / Desk plane
│   ├── Left wall and dark shelving
│   ├── Back wall
│   ├── Right wall / negative space
│   └── Ceiling strip (mostly hidden)
├── WindowArea
│   ├── Recess and frame
│   ├── Warm emissive exterior plane
│   └── Horizontal blinds
├── Furniture
│   └── Wide dark desk
├── MainObjects
│   ├── CRT monitor
│   ├── Retro computer tower
│   └── Keyboard
├── SecondaryProps
│   ├── Books and small electronics
│   ├── Cup and glasses
│   └── Posters / square wall notes
├── Lighting
│   ├── Warm window key
│   ├── Cyan CRT rim
│   ├── Blue ambient fill
│   └── Purple right-side fill
└── PostProcessing
    ├── Bloom
    ├── Vignette
    ├── Color adjustment
    └── Optional grain
```

### 1.2 相对比例与位置（初始值）

采用米制，房间宽 `20`、高 `10`、深 `12`，地面高度定义为 `y = 0`。这些数值只作为可调配置，不得散落在业务代码中。

| 元素 | 位置/比例（相对房间） | 画面作用 |
|---|---|---|
| 后墙 | `z = -6`，覆盖全宽 | 深蓝黑背景 |
| 百叶窗 | 后墙中央偏右，占宽约 52%、高约 55% | 红橙色水平节奏，主视觉锚点 |
| 桌面 | `y = 3.0`，从左至右约 82% 画幅 | 将场景切成上下两层 |
| CRT | 桌面中轴略偏左，屏幕中心约画幅 50% | 青蓝轮廓的视觉重心 |
| 主机 | CRT 右下或其下方，宽约 CRT 的 75% | 压低中景重心 |
| 左侧道具 | 画幅左 1/4，深度较后 | 填充信息但保持低对比 |
| 右侧墙 | 画幅右 1/4 | 暗色留白和紫色渐变 |

前景是桌面和键盘，中景是 CRT/主机，背景是百叶窗、海报与墙体。相机需看到桌面前缘，但不暴露房间底部和天花板的大量区域。

### 1.3 色彩与材质

- 阴影：`#050812` 到 `#111426` 的深蓝黑，不使用纯黑。
- 窗光：`#ff3d16` 红橙，百叶窗缝隙逐渐衰减。
- CRT 边缘：`#0b9dcc` 青蓝，屏幕高光可偏青绿。
- 右侧补光：低饱和暗紫 `#321c3d`。
- 墙体/桌面：低反射、较高粗糙度；塑料外壳略带蓝色且半哑光；金属只保留极少数高光。

---

## 2. 工程架构

### 2.1 推荐目录

```text
new_room/
├── docs/
│   └── THREEJS_RETRO_ROOM_TECHNICAL_PLAN.md
├── src/
│   ├── views/RetroRoom/RetroRoomView.vue
│   ├── composables/useThree.ts
│   ├── three/
│   │   ├── core/Experience.ts
│   │   ├── core/ResourceManager.ts
│   │   ├── core/SceneManager.ts
│   │   ├── core/CameraManager.ts
│   │   ├── core/RendererManager.ts
│   │   ├── config/room.ts
│   │   ├── world/Room.ts
│   │   ├── world/Window.ts
│   │   ├── world/Blinds.ts
│   │   ├── world/Desk.ts
│   │   ├── world/Props.ts
│   │   ├── objects/CRT.ts
│   │   ├── objects/Computer.ts
│   │   ├── objects/ExternalModel.ts
│   │   ├── lights/Lighting.ts
│   │   ├── shaders/crt.ts
│   │   ├── shaders/blinds.ts
│   │   ├── postprocessing/PostProcessing.ts
│   │   └── utils/dispose.ts
│   └── assets/{models,textures}/
├── public/models/
└── package.json
```

Vue 组件只负责 canvas、加载状态、错误提示和生命周期；Three.js 对象、更新循环、资源释放全部位于 `src/three`。

### 2.2 生命周期

`useThree(canvasRef)` 创建 `Experience`，依次初始化 scene/camera/renderer/world/lights/postprocessing，启动 `requestAnimationFrame`。组件 `onUnmounted` 调用 `experience.dispose()`：停止 RAF，移除 resize/鼠标监听，递归释放 geometry、material、texture、render target，清空 GLTF 缓存引用并调用 `renderer.dispose()`。

### 2.3 基础配置

```ts
export const ROOM_CONFIG = {
  width: 20, height: 10, depth: 12,
  floorY: 0, desktopTopY: 3.0,
  window: { width: 10.4, height: 5.4, bottomY: 3.9 },
} as const

export const CAMERA_CONFIG = {
  position: { x: 0.2, y: 4.4, z: 15.5 },
  target: { x: 0.0, y: 3.5, z: -3.6 },
  fov: 42, near: 0.1, far: 80,
} as const
```

使用 `PerspectiveCamera`。正式模式固定相机；Debug 模式才挂载 `OrbitControls`。鼠标视差只改变相机目标的极小偏移（水平不超过 `0.18`、垂直不超过 `0.10`）。

### 2.4 Renderer 与 Resize

- `WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })`
- `outputColorSpace = SRGBColorSpace`，使用 `ACESFilmicToneMapping`，曝光从 `1.0` 开始调参。
- `setPixelRatio(Math.min(window.devicePixelRatio, 2))`，低端模式可限制为 `1.25`。
- ResizeObserver 读取 canvas 容器尺寸，更新 camera aspect、renderer size 和 EffectComposer size；禁止只监听 window resize。
- 目标画布比例以参考图约 `1.815:1` 为基准；容器比例变化时保持主体构图，不拉伸画面。

---

## 3. 场景搭建方案

### Phase 01：基础系统

建立 Scene、PerspectiveCamera、Renderer、Resize、RenderLoop、ResourceManager。先渲染一个可见网格或纯色背景，确认 canvas、色彩空间和卸载流程。

**验收：** 浏览器显示空 Three.js 场景；改变窗口尺寸无拉伸；路由离开后无 RAF、WebGL 或事件监听泄漏。

### Phase 02：房间灰盒

使用 `BoxGeometry` 创建后墙、左右墙、地面和隐藏天花板；使用浅薄 Box 标出窗户凹槽。墙体内侧法线或双面材质确保从相机可见。灰盒阶段只允许 Box/Plane/Primitive，不得导入 CRT、书本等模型。

**验收：** 相机画面中墙、窗、桌面区域的占比接近参考图，且未添加细节也能判断空间朝向。

### Phase 03：主相机与构图

锁定相机位置和 `lookAt`，通过渲染截图与参考图对比：百叶窗中心略高于 CRT 屏幕中心，桌面前缘位于画面下方约 72% 处，左右留白关系稳定。只在 Debug 面板中调整 FOV、位置、target，确认后回写 `CAMERA_CONFIG`。

**验收：** 灰盒截图与参考图的主轮廓、消失线、主体占位关系一致。

### Phase 04：窗户与程序化百叶窗

`Blinds` 类接收 `{ width, height, count, thickness, gap, rotation }`，在局部坐标中循环创建 slat。每片使用 `BoxGeometry(width, thickness, 0.06)`，沿 Y 均匀排列；外框使用四条 Box，支持线使用少量细圆柱或线段。

```ts
for (let i = 0; i < count; i++) {
  const slat = new THREE.Mesh(slatGeometry, blindMaterial)
  slat.position.set(0, bottom + i * (thickness + gap), 0)
  slat.rotation.z = rotation
  group.add(slat)
}
```

优先采用真实遮挡 + 一个暖色矩形发光窗外平面。`RectAreaLight` 不产生实时阴影；需要百叶窗投影时使用单个低角度 `DirectionalLight`/`SpotLight`，或在墙面使用 Shader/纹理叠加水平光带作为 Fake Shadow。不要为每片叶片创建独立材质或独立实时阴影光源。

**验收：** 百叶窗比例与参考图一致；光带横向连续、间距可读，移动镜头不会产生明显穿帮。

### Phase 05：分层光照

| 光源 | 类型/初始色值 | 初始强度 | 作用 |
|---|---|---:|---|
| Ambient Fill | `HemisphereLight`，蓝灰 | 0.10 | 保留阴影轮廓 |
| Window Key | `RectAreaLight`，`#ff4a1a` | 5.0 | 窗后暖光和桌面横向光带，不产生阴影 |
| Blind Shadow | 低角度 `DirectionalLight`/`SpotLight`（可选） | 1.4 | 百叶窗投影；性能不足时关闭并使用 Fake Shadow |
| Window Rim | Point/Spot，`#c92b18` | 1.2 | 百叶窗边缘和后墙红光 |
| Blue Fill | Point，`#087da8` | 2.0 | CRT 左侧、桌面前缘冷色轮廓 |
| CRT Accent | Point，`#0aaed1` | 0.8 | 局部屏幕溢光 |
| Right Fill | Point，`#321c3d` | 0.5 | 右墙暗紫层次 |

仅 Blind Shadow、必要时 Blue Fill 产生阴影；shadow map 1024 起步，使用 `PCFSoftShadowMap`，并设置合理 near/far 和 bias。使用 `RectAreaLight` 时需先调用 `RectAreaLightUniformsLib.init()`。窗外平面与 CRT 屏幕采用 emissive/basic 材质，不依赖环境光才能发亮。

**验收：** 没有家具时已经具备“深蓝黑环境 + 红橙窗光 + 青蓝边缘 + 暗紫右墙”的色彩关系，画面不死黑也不泛白。

### Phase 06：桌子和主体占位

桌面、前挡板、侧支撑使用 BoxGeometry；对相机不可见的底部和背面不建模。先放 CRT、主机、键盘的 Box 占位，按参考图调整三者间距和高度。

**验收：** 桌面前缘、CRT 中心、主机体量与参考图重合；光照不会因家具加入而改变整体层次。

### Phase 07：主视觉资产与 GLB 接入

| 物体 | 实现 | 理由 |
|---|---|---|
| CRT 外壳 | **External GLB Asset** | 曲面外壳、厚边框和后部结构复杂 |
| 复古电脑主机 | Three.js Box/圆角替代；若需真实工业细节则 **External GLB Asset** | 参考图中大部分轮廓可由组合几何完成 |
| 键盘 | Three.js InstancedMesh 按键 + Box 底座 | 重复按键适合实例化 |
| 桌子、墙、窗框、百叶窗 | Three.js | 结构规则、需精确控制构图 |
| 书本、杯子、墙面方块 | Three.js | 低复杂度且可快速调整 |
| 特殊曲面家具 | **External GLB Asset** | 基础几何难以稳定还原 |

统一 `loadModel({ name, url, position, rotation, scale, castShadow, receiveShadow })` 接口。`LoadingManager` 提供总体进度，GLTFLoader 结果按 name 缓存；加载后递归设置阴影、归一化包围盒尺寸、按配置变换，并可按材质标签进行有限的颜色/roughness 覆盖。模型加载失败时使用对应的 Box/Primitive 占位物，不得阻塞首屏。禁止在组件内直接调用 `$fetch` 或散落 GLTFLoader。

GLB 资源释放需要遍历 scene：释放 Mesh geometry、Material（含 map/normalMap/emissiveMap 等纹理），从 ResourceManager 删除缓存；共享 geometry/material 要用引用计数，避免释放仍被其他实例使用。

### Phase 08：次级物体与墙面装饰

- 键盘：底座 Box + `InstancedMesh` 键帽，黑暗处保持低面数。
- 书本：数个薄 Box，颜色只做深红、暗青、褐黑区分。
- 海报/图案：PlaneGeometry + CanvasTexture；文字和图形使用 Canvas/SVG 生成纹理，不在场景中堆放高模文字。
- 左侧背景：低对比柜体、显示器或收纳物，用少量 Box 与 Plane 表达体块。
- 杯子、眼镜、小电子设备：仅保留主相机能读出的轮廓。

按 P0（CRT、窗、百叶窗、主光）、P1（桌、主机、键盘、书）、P2（海报、背景道具）分级制作，P2 可用 Instancing、合并静态几何或纹理平面。

### Phase 09：统一材质

集中创建材质工厂，禁止每个物体自行定义颜色常量。颜色纹理使用 `SRGBColorSpace`，法线、粗糙度等数据纹理不使用 sRGB；明确 emissive/basic 材质是否设置 `toneMapped: false`，避免曝光和 Bloom 调整造成颜色漂移。

```ts
environment: MeshStandardMaterial({ color: 0x0b1020, roughness: 0.78, metalness: 0.05 })
plastic:     MeshStandardMaterial({ color: 0x12304a, roughness: 0.48, metalness: 0.02 })
metal:       MeshStandardMaterial({ color: 0x25303a, roughness: 0.32, metalness: 0.72 })
screen:      MeshBasicMaterial({ color: 0x06252a, toneMapped: false })
```

屏幕通过 emissive/basic 保持可见；粗糙度差异用于分离墙、桌面、塑料和金属轮廓。

### Phase 10：CRT 屏幕效果

先用深绿静态屏幕和微弱青色 glow 完成构图，再开启可选 Shader。Shader uniform 建议：`uTime`、`uScanlineStrength`、`uNoiseStrength`、`uFlicker`、`uRgbOffset`、`uEnabled`。实现顺序为静态颜色 → 扫描线 → 低幅噪声 → 微闪烁 → RGB 偏移；所有参数可由 Debug 面板关闭。

屏幕 glow 使用小型 PointLight 或 emissive bloom，避免透明叠层过多。Shader 仅应用于屏幕平面，不用于整面墙。

### Phase 11：后期处理

使用 `EffectComposer`：`RenderPass → UnrealBloomPass → 自定义 Color/Vignette Pass → 可选 FilmGrain Pass`。Bloom 只让窗外发光面、CRT、红色 LED 超过阈值；通过 threshold/strength/radius 防止整图泛白。Vignette 压暗四角，色彩调整维持阴影偏蓝紫、中间调中性暗、亮部偏橙红。后期必须可配置开关，低端模式可关闭 grain 和 bloom 降级；后期初始化失败时退回普通 `WebGLRenderer`。

### Phase 12：性能优化与验收

- 目标 60 FPS，最低可接受 30 FPS；Draw Calls 目标 `< 120`。
- DPR 为 `min(devicePixelRatio, 2)`，低端配置可降至 `1.25`。
- 百叶窗共享 geometry/material；键盘使用 InstancedMesh；静态墙面可合并。
- 纹理优先 1K，海报 512；启用 KTX2/Basis（资源链路具备时）。
- GLB 采用 Draco/Meshopt 压缩，避免重复加载；只为主要光源启用阴影。
- 每帧只更新视差、CRT uniform 和必要动画；静态对象不进入 update 列表。
- 不可见对象按层级关闭；离开页面完整 dispose。
- 验收记录浏览器、GPU、DPR、GPU/CPU 帧时间、三角形数和纹理显存估算，并分别测试 DPR 1、1.25、2。
- 移动端默认关闭视差、实时阴影和 FilmGrain，必要时关闭 Bloom；限制最大 DPR 为 `1.25`。

验收时记录 Chrome Performance、renderer.info.render.calls、三角形数、显存和 FPS；至少验证 1920×1080 DPR 1/2、1366×768、窗口缩放和路由反复进入退出。

---

## 4. 统一更新与资源接口

```ts
export interface Updatable { update(delta: number, elapsed: number): void }

export interface ModelOptions {
  name: string; url: string;
  position?: THREE.Vector3Tuple;
  rotation?: THREE.EulerTuple;
  scale?: number | THREE.Vector3Tuple;
  castShadow?: boolean; receiveShadow?: boolean;
}
```

`Experience.update()` 只遍历注册的 Updatable；`ResourceManager.loadModel` 负责加载、缓存和进度，`disposeObject3D` 负责递归释放。所有事件监听器和 RAF 都由 Experience 持有，方便统一清理。

---

## 5. 开发与调参流程

1. 建立 Phase 01 空场景并确认生命周期。
2. 完成灰盒后立即锁定相机和截图基准。
3. 先调百叶窗和暖光，再加入桌面与主体占位。
4. 用占位体确认画面后才接入 CRT GLB。
5. 逐级增加 P1/P2 道具，始终以主相机画面为取舍依据。
6. 最后开启 CRT Shader、Bloom、Vignette 和轻微视差。
7. 每个阶段保存一张固定分辨率截图，避免后期效果掩盖构图问题。

### 建议 Debug 面板

提供相机 position/target/FOV、房间尺寸、百叶窗 count/rotation、各光源 intensity/color、曝光、Bloom、Vignette、CRT Shader 开关，以及 FPS/Draw Calls/三角形统计。Debug 控件只在开发构建暴露。

### 最终交付检查清单

- [ ] 主相机截图与参考图的空间比例、视觉重心和冷暖关系一致。
- [ ] 房间和百叶窗由程序化 Three.js 几何体构成。
- [ ] 外部模型仅限标记的 External GLB Asset，并有统一加载、缓存、阴影和释放流程。
- [ ] CRT 屏幕效果可关闭，后期效果可降级。
- [ ] Vue 卸载后无 RAF、事件、WebGL 资源泄漏。
- [ ] `npm run build` 无报错。
- [ ] PC 浏览器目标设备达到 30 FPS 以上，性能指标已记录。
