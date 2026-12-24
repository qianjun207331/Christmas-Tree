# Christmas Memories · A Tree Full of Love

一棵可以沉浸其中的 **Luxury Christmas Wonderland** 3D 圣诞记忆艺术作品。午夜蓝与深紫色的星云夜空下，300 张奶油金边照片聚成一棵发光的圣诞树，香槟金灯海、飘雪、星尘和魔法粒子在树身周围缓慢流动。双手合十还会从紫金色魔法光环中召出一只优雅的 **Magic Reindeer**。

![Christmas Memories 实际运行截图](./preview.png)

## 视觉与交互亮点

- **梦幻夜空**：午夜蓝到深紫的动态渐变、远处星云、细腻星尘、缓慢飘落的雪花，以及柔和体积光、Bloom、暗角和环境雾。
- **电影感圣诞树**：保留原有锥形树体与聚合逻辑，加入香槟金、暖白与少量冰蓝灯光、灯光呼吸、树顶动态辉光和环绕树身的金色魔法粒子。
- **三色光粒子与 OK 鹿**：树聚合后缠绕蓝、紫、粉三色光粒子；比出 OK 手势会召出一只由三色光粒子构成的鹿。
- **Magic Reindeer 梦幻小鹿**：半透明珍珠白与香槟金材质的 3D 小鹿由 `AnimationMixer` 驱动，具备自然眨眼、轻微摆头、鹿角闪烁、呼吸、缓慢行走与脚下金色星光轨迹。召唤时粒子向小鹿汇聚并出现紫金魔法光环，消散时分解为数千金色、紫色和粉色粒子，围绕圣诞树旋转后回归照片树。
- **高级回忆系统**：保留原有 5 张照片素材和 300 张照片挂饰数量，改为实例化渲染的奶油白相框与柔和金色边缘光。照片均匀分布在树面外侧，带自然漂浮、轻微旋转和悬停放大。
- **精致回忆详情**：点击照片或 **Open Memories** 后打开玻璃拟态回忆卡片，包含照片标题、短句、回忆文字、分页圆点与上一张/下一张导航。
- **许愿仪式**：树聚合后点击树顶星星；画面渐暗、星星升起、金色粒子绽放并显示祝福文字，随后星光回归、圣诞树重新点亮。
- **玻璃拟态界面**：Champagne Gold 强调色、极简排版、响应式布局，桌面和手机浏览器均可使用；开发调试按钮与调试状态不再显示。
- **性能优化**：300 张照片从大量独立网格改为 5 个 `InstancedMesh` 绘制批次；小鹿模型采用共享几何与材质并使用动画混合器；雪、星尘、拍摄粒子和魔法粒子数量按屏幕宽度自适应，移动端关闭部分阴影并降低粒子开销。

## 启动

项目使用 React、TypeScript、Vite、Three.js、React Three Fiber、Drei 和 Postprocessing。

```bash
npm ci
npm run dev
```

打开终端显示的本地地址（通常为 `http://127.0.0.1:5173/`）。

生产构建与本地预览：

```bash
npm run build
npm run preview
```

## 操作方式

| 操作 | 效果 |
| --- | --- |
| 点击 **Disperse / Assemble Tree** | 让照片、装饰、灯光和粒子平滑散开或重新聚成圣诞树 |
| 点击树顶星星 | 触发许愿仪式：渐暗、星星升起、金色粒子绽放、显示祝福，最后重新点亮 |
| 点击 **✦ Light Deer** | 预览 OK 手势对应的三色光粒子鹿 |
| 点击 **✧ Magic Reindeer** | 手动召唤或送走 3D 梦幻小鹿；即使拒绝摄像头权限也可使用 |
| 点击 **Enable Camera / Turn Camera Off** | 主动开启或关闭摄像头与双手手势识别；摄像头默认关闭，不会在页面加载时请求权限 |
| 点击 **Open Memories** 或树上的照片 | 打开回忆详情；使用左右按钮或方向键切换，Esc 或右上角关闭 |
| 拖动 / 滚轮 | 手动旋转视角与缩放；空闲时镜头会缓慢自动环绕并带轻微 3D 漂移 |

### 摄像头手势

摄像头默认处于关闭状态。需要手势时点击右上角 **Enable Camera**，在 `localhost`、`127.0.0.1` 或 HTTPS 页面授权；随后手势在浏览器本地识别，页面会显示当前手势提示。点击 **Turn Camera Off** 会立即停止视频流并释放摄像头。

- **双手合十**：保持约 0.4 秒，召唤 Magic Reindeer；单手持久或快速晃动不会误触发
- **双手张开或明显分开**：保持约 0.3 秒，让小鹿分解为粒子并回归圣诞树
- **握拳**：聚合圣诞树
- **张掌**：散开圣诞树（查看照片时张掌约半秒可关闭详情）
- **左右移手**：旋转视角
- **OK 手势**：召出光粒子鹿（拇指与食指成圆，其余三指伸直，保持约 0.2 秒）
- **食指瞄准 + 拇指食指捏合**：打开照片；查看照片时食指向左/右划可翻页

完整说明见[中文手势使用指南](./手势使用指南.md)。

## 替换照片

支持 **PNG、JPG 和 JPEG**。将图片放入 `public/photos/`，然后在 [`src/App.tsx`](./src/App.tsx) 的 `bodyPhotoPaths` 中更新文件名，保留真实扩展名。现有照片素材与数量保持不变：

- `gifts.png`
- `wreath.png`
- `gingerbread.png`
- `snow-globe.png`
- `ornament.png`

回忆详情中的标题和短句位于 [`src/PhotoViewer.tsx`](./src/PhotoViewer.tsx) 的 `memoryDetails`，可按自己的照片内容修改。

## 验证

```bash
npm run lint
npm run build
node --test tests/handInteraction.test.mjs tests/dualHandInteraction.test.mjs
```

测试覆盖捏合选图、张掌关闭、滑动翻页、握拳聚合、OK 手势去抖、双手合十召唤、双手张开消散、冷却防重复和单双手误触保护。建议同时运行 `npm run dev`，检查照片详情、散开/聚合、许愿仪式、Magic Reindeer 和桌面/移动端布局。

## 技术与素材来源

- 3D 场景：Three.js、React Three Fiber、Drei、Postprocessing
- 手势识别：Google MediaPipe Gesture Recognizer（本地运行）
- Magic Reindeer：Three.js 程序化雕塑几何、珍珠白物理材质、香槟金鹿角、`AnimationMixer` 双动画片段与自适应 GPU 粒子
- 环境光：Greg Zaal 的 [Dikhololo Night](https://polyhaven.com/a/dikhololo_night)（CC0）
- 圣诞主题图：项目内置生成素材
- 3D 场景基础来自[上游 Christmas Tree 项目](https://github.com/moleculemmeng020425/christmas-tree)，上游以 MIT 许可发布
