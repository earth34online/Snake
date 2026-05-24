# 双龙戏珠

现在项目只保留网页端。

## 运行

1. 确保本机有 `Python 3.10+`
2. 在项目根目录运行：

```bash
python server.py
```

或者：

```bash
npm start
```

默认地址是 [http://localhost:3000](http://localhost:3000)。

## 当前版本重点

- 游戏最终命名统一为 `双龙戏珠`
- 战场是固定大地图，镜头跟随蛇头，不再把整张地图缩进屏幕
- 双人对战使用各自视角，不再做同屏共视野
- 雷达以地图中心为基准，只显示我方、敌方、龙珠和能量标记
- 战斗 HUD 收敛到左上角分数和右上角雷达，减少遮挡
- 开场动画会自动播放并转入整备界面
- 蛇形和场景都改成中文卡片横滑选择
- 后端只保留 Python 方案

## 目录

- [server.py](./server.py) Python 服务端入口
- [snakeCore.py](./snakeCore.py) 对战规则与房间逻辑
- [public/index.html](./public/index.html) 网页结构
- [public/styles.css](./public/styles.css) 页面样式
- [public/app.js](./public/app.js) 前端交互与画面渲染
