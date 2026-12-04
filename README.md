# Love Collectible

纯原生网页的「纪念照片抽卡」模板：撕开卡包 → 一键翻开 → 拖拽配对 → 故事由虚到实浮现 → 通关进入爱心粒子墙终章（握拳 / 点屏弹出拍立得）。

**换上你自己的照片和故事就能用。** 仓库里只有抽象色块示例图，不含任何人脸或私人素材。

> English (short): Zero-dependency Node 18+ static game. Tear a foil pack, flip photo cards, drag-to-match, then unlock a heart-wall ending. Drop your own JPEGs into `assets/` and edit `src/cards-config.js`.

## 本地运行

需要 **Node.js 18+**，零 npm 依赖：

```bash
node server.mjs
# 或
npm start
```

浏览器打开终端打印的地址（默认 `http://127.0.0.1:4180`）。

### 检查模式

| 地址 | 作用 |
|------|------|
| `/?review=1` | 检查模式：可长按切换幕次、跳过配对等 |
| `/?review=1&ending=1` | 直接进入爱心墙终章 |
| `/ending` | 终章页面 |

正式分享给别人时，不要带 `review=1`。

## 目录结构

```
love-collectible/
├── index.html              # 主玩法页
├── ending.html             # 爱心粒子墙终章
├── server.mjs              # 零依赖静态服务器（含 /ending 路由）
├── package.json
├── LICENSE                 # MIT + 上游致谢
├── README.md
├── assets/
│   ├── pack/cover.jpg      # 卡包封面（示例）
│   ├── backgrounds/
│   │   └── journal.jpg     # 共用水彩/手帐风背景（示例）
│   └── cards/
│       ├── sample-act0-01.jpg … sample-act0-04.jpg   # 示范幕 0（4 张）
│       └── sample-act1-01.jpg … sample-act1-06.jpg   # 示范幕 1（6 张）
└── src/
    ├── cards-config.js     # ★ 唯一数据入口：幕、卡、故事、封面
    ├── main.js             # 撕包 / 翻卡 / 流程
    ├── act1-match.js       # 拖拽配对 + 故事栏
    ├── styles.css
    ├── sound.js            # Web Audio 程序化音效（示例不含 BGM）
    ├── ending.js           # 终章
    └── ending.css
```

## 如何换成你的照片

1. **封面**  
   用你的封面图覆盖 `assets/pack/cover.jpg`（建议竖图，约 3:4）。

2. **背景**  
   用暖色虚化手帐 / 风景图覆盖 `assets/backgrounds/journal.jpg`。  
   代码里 `SHARED_BACKGROUND` 指向它，舞台和配对页共用。

3. **卡面**  
   - 把照片放进 `assets/cards/`，文件名任意（建议英文/数字）。  
   - 在 `src/cards-config.js` 里改对应 `image: 'assets/cards/你的文件.jpg'`。  
   - `name` / `tag` / `trait` / `story` 改成你想展示的文案。

4. **加一幕**  
   - 在 `ACTS` 数组追加一个对象（抄示范幕即可）。  
   - 卡数支持 **4 / 6 / 9**（配对布局已内置）。  
   - 把新幕的 `id` 加进文件底部的 `PLAY_ORDER`。  
   - 所有可玩幕通关后会进入爱心墙；终章照片来自 `CARD_POOL`（即全部可玩卡）。

5. **刷缓存**  
   改图或改配置后，把 `ASSET_CACHE`（`cards-config.js` 顶部）和 HTML 里的 `?v=` 改成新字符串，避免浏览器吃旧图。

### 示例：改第一张卡

```js
photoCard({
  id: 'my-first',
  name: '我们的第一张照片',
  tag: 'DAY1',
  trait: '写一句短描述',
  serial: '001/004',
  image: 'assets/cards/my-first.jpg',
  artPosition: 'center 46%', // 可微调裁切焦点
}),
```

## 隐私提醒

- 示例资源全是抽象色块，可安全放进公开仓库。  
- **若你换成了私密照片，请不要把 `assets/cards/`（以及真实封面/背景）推到公开 GitHub。**  
- 本仓库刻意不含 BGM、不含品牌字标图、不含角色 SDF 图。

## 玩法概览

1. 双击 / 拖撕卡包封口  
2. 「一键翻开」翻完本包照片卡  
3. 拖拽配对；全部配对后右侧故事由虚到实  
4. 「下一步」进入下一幕；全部通关后进入爱心粒子墙  
5. 终章：握拳或点击屏幕弹出拍立得；张开五指回到星云；`H` 隐藏界面

## 致谢

交互骨架改编自 MIT 协议的 [prism-holo-pack](https://github.com/Lone3m-tech/prism-holo-pack)（SimpleMkt / Lone3m-tech）及后续洁净室重写。本仓库已去掉原演示站品牌素材，并换成可替换的照片卡数据结构。

## License

MIT — 见 `LICENSE`。
