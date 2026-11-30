# 三国策 · Sanguo Ce

从魏、蜀、吴中选择一方，每月给武将派令，经营城池，争夺天下三十六城。三个剧本分别从公元 208、219、228 年开局，支持鼠标与触屏，游戏内语言为简体中文。

![三国策](store/cover.jpg)

## 本地试玩

在仓库根目录运行 `python3 -m http.server 4173`，用浏览器打开 `http://localhost:4173/game/`。进度保存在当前浏览器。

## 从源码构建

使用 Node.js 24，在仓库根目录执行以下命令。

```sh
cd source
npm ci
npm run build -- --outDir ../game --emptyOutDir
```

`source/` 包含游戏源码与运行素材，`game/` 是商店使用的静态网页，`store/` 包含封面、截图和双语介绍。

## 游玩许可

可免费下载安装，供个人非商业游玩，欢迎分享官方游戏页。其他用途见 [许可证](LICENSE)。
