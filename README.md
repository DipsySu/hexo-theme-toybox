# Hexo Theme Toybox

[![CI](https://github.com/DipsySu/hexo-theme-toybox/actions/workflows/ci.yml/badge.svg)](https://github.com/DipsySu/hexo-theme-toybox/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/demo-GitHub%20Pages-f14b41)](https://dipsysu.github.io/hexo-theme-toybox/)
[![License](https://img.shields.io/github/license/DipsySu/hexo-theme-toybox)](LICENSE)
[![Hexo](https://img.shields.io/badge/Hexo-%3E%3D5.3-0e83cd?logo=hexo)](https://hexo.io/)

Toybox 是一个独立维护的 Hexo 像素卡带主题。它把首页做成桌面卡带陈列架，
并让文章、分类、标签与归档沿用同一套彩色塑料卡带、轻量导航和阅读排版。

![Toybox 首页预览](docs/cartridge-library-home.jpg)

[打开在线 Demo](https://dipsysu.github.io/hexo-theme-toybox/)

本分支正在试作 **Pixel Paper Stage**：将像素文章卡片放进纸片舞台，保留原有
切换、分页与阅读功能。线上 Demo 仍为 `main` 版本。试作说明与素材来源见
[纸片舞台说明](docs/paper-stage.md)。

主题所需的布局、样式、脚本、字体和图片都包含在仓库中，不需要向站点
`source` 目录复制额外文件。

## 功能

- 桌面卡带像手牌一样轻叠，点后排卡带将它选到最前，再点封面或标题即可阅读；手机端可横向滑动
- 同一次构建中跨页面一致的文章封面 fallback（社交分享图与 `og:image` 使用同一张），不覆盖文章显式封面
- 键盘切换、触控滚动与分页过渡
- 翻页、读完文章时短暂出现的像素 Sprite 彩蛋，空闲时偶尔出现
- 本机阅读存档，首页可继续上次未读完的文章
- 文章目录、阅读模式、上一篇/下一篇与相关推荐
- 归档、标签、分类、友情链接和 404 页面
- 即开搜索弹窗、失败重试、图片懒加载、Fancybox 和 Share.js
- Light / Dark / Auto 配色
- English / 简体中文 / 繁体中文界面

## 安装

在 Hexo 站点根目录运行：

```bash
git clone --depth=1 https://github.com/DipsySu/hexo-theme-toybox.git themes/toybox
npm install hexo-renderer-pug hexo-renderer-stylus
```

然后在站点 `_config.yml` 中启用主题：

```yml
theme: toybox
```

本地搜索需要额外安装 `hexo-generator-searchdb`；文章字数功能需要
`hexo-wordcount`。未安装时请保持对应选项关闭。

## 配置

将主题的 `_config.yml` 复制为站点根目录 `_config.toybox.yml`，以后只修改站点
覆盖文件，更新主题时就不会覆盖你的配置。

```yml
local_search:
  enable: true
  preload: false # true 会让每个页面加载后都下载整份索引

wordcount:
  enable: true

toybox:
  appearance: paper # paper / cartridge，切回 cartridge 可恢复原版外观
  home:
    fallback_covers:
      - src: /img/home-toybox/featured-island.webp
      - src: /img/home-toybox/card-aqua-scene.jpg
  settings:
    enable: true
    color_mode:
      default: auto # light / dark / auto
    locale:
      default: zh-CN # en / zh-CN / zh-TW，留空时跟随站点 language
```

访客自行切换之前，界面语言使用 `toybox.settings.locale.default`；不设置时跟随页面
语言，也就是站点 `_config.yml` 的 `language`（是列表时按顺序取第一个能匹配的）：
`en*` 显示英文，`zh-TW`、`zh-HK`、`zh-MO` 与 `zh-Hant*` 显示繁体，其他 `zh*` 显示
简体，都不匹配时显示英文。服务端输出的界面文字按同样的规则选词典。另有部分文字
（如版权说明、复制提示、日期后缀）来自 Hexo 的语言文件，Hexo 只认与语言代码同名的
`languages/<代码>.yml`，没有时用 `languages/default.yml`（英文）；站点语言是 `zh-HK`
这类代码时，把最接近的文件复制一份并改成该名字（如 `zh-TW.yml` → `zh-HK.yml`）。

头像、站点图标和菜单可以通过 `avatar`、`favicon`、`nav` 与 `menu` 配置覆盖。
导航栏默认从首帧起固定在顶部（`nav.fixed: true`）；设为 `false` 时导航留在页面
流里，随页面滚走，文章页仍固定。

主题不再加载 Font Awesome，所有图标都是 `source/css/pixel-icons.css` 中的像素蒙版。
`menu` 里的图标仍写作 `fas fa-<名称>` / `fab fa-<名称>`，但只支持已绘制的类名：
`fa-home`、`fa-archive`、`fa-tag`、`fa-tags`、`fa-folder`、`fa-folder-open`、`fa-github`、
`fa-envelope`、`fa-search`、`fa-book-open`、`fa-bookmark`、`fa-gamepad`、`fa-inbox`、
`fa-history`、`fa-clock`、`fa-calendar-alt`、`fa-file-alt`、`fa-list-ul`、`fa-th`、
`fa-eye`、`fa-cog`、`fa-bars` 等（完整列表见该文件）。其他类名会显示为空白占位。

首页推荐在站点 `_config.yml` 中设置 `per_page: 5`；每页文章更多（或 `per_page: 0`）时，卡带保持
最小宽度，货架和选择灯改为横向滚动。默认封面优先使用
`cover.default_cover`，未设置时使用主题自带的 `toybox.home.fallback_covers`。
后备图片按文章时间排序循环分配；新增文章可能改变分配（包括社交平台缓存的分享图）。
需要永久固定图片的文章请在 front matter 中显式设置 `cover`。设置 `cover: false`
仍可关闭该文章封面。

图片懒加载（`lazyload.field: site`）使用浏览器原生的 `loading="lazy"`，图片保留真实
`src`，不依赖任何脚本。它只处理没有声明加载方式的图片：带有 `loading` 属性或
`data-no-lazy` 属性的 `<img>` 保持原样交给浏览器。导航图标、侧栏头像、文章头的书套
封面和首页舞台上的前两张卡带封面随页面直接加载（第一张带 `fetchpriority="high"`），
其余卡带封面使用原生 `loading="lazy"`。旧的 `lazyload.placeholder`、`lazyload.blur`
与 `asset.lazyload` 已不再生效，可以删除。

文章图片的宽高（`image_size`，默认开启，与 `lazyload` 无关）在渲染文章页时写入：站点在
`source/_data/image_sizes.yml`（文件名由 `image_size.data` 指定，Hexo 不会发布
`_data` 目录）里列出图片 URL 与像素宽高，主题给文章正文里 `src` 与之相同的 `<img>`
加上 `width`、`height` 和 `data-image-size`，浏览器在图片下载前就留出位置，减少图片加载引起的
布局跳动。只有带 `data-image-size` 的图片设置 `height: auto`，窄屏缩小时保持比例。首页
摘要和独立页面不处理。

```yaml
# source/_data/image_sizes.yml —— URL: [宽, 高]
https://img.example.com/2024/diagram.png: [1202, 526]
/img/posts/local-photo.jpg: [1600, 900] # 本地图片写生成后的 src 路径
```

- 键写文章 HTML 中实际的 `src`：本地图片写站点内路径（开启 `post_asset_folder` 时
  是解析后的路径），远程图片写完整 URL。`http://`、`https://` 与 `//` 开头的同一
  地址共用一条记录，主机名不区分大小写；路径区分大小写（`%20` 这类转义与原字符等同），
  查询参数须与 `src` 逐字一致（包括其中的转义），带裁剪或缩放参数（如 `?w=200`）的
  地址需要单独一条，不会套用原图尺寸。
- 构建不读取图片文件，也不访问网络；尺寸由作者自行测量后填写（如 macOS 上
  `sips -g pixelWidth -g pixelHeight 图片`）。未列出、已失效或无法测量的图片保持原样。
- 已写 `width` 或 `height`（哪怕只有一个）、带 `data-no-size` 属性、没有 `src` 或位于
  `<picture>` 中的图片不会被改动，注释、代码和属性值里形似 `<img>` 的文字也不会。
  也可以直接在文章里写 `<img src="…" width="…" height="…">`，主题按作者写的尺寸显示。
- 同一图片出现两条不同尺寸，或值不是两个正整数时，该条不生效，`hexo generate`
  会给出 `image_size:` 警告。
- 修改或删除列表条目后，下一次 `hexo generate`（或 `hexo server` 刷新页面）即生效，
  不需要 `hexo clean`。

主题 CSS/JS 链接中的 `?v=` 由文件内容生成：文件不变，链接就不变，未修改主题的
部署不会让访客重新下载这些资源；由 Stylus 生成的 `index.css` 随主题样式源文件和
主题配置变化。带 `?v=` 的请求可以长期缓存；主题字体的文件名本身就是内容哈希，
同样可以长期缓存。图片（包括封面）和 `search.json` 不带版本号，图片适合缓存几天，
HTML 与 `search.json` 应每次重新验证。例如 Nginx：

```nginx
map $uri $toybox_file_cache {
  ~*\.(?:woff2?|ttf|otf)$                   "public, max-age=31536000, immutable";
  ~*\.(?:avif|webp|png|jpe?g|gif|svg|ico)$  "public, max-age=604800";
  default                                   "no-cache";
}
map $arg_v $toybox_cache_control {
  ""      $toybox_file_cache;
  default "public, max-age=31536000, immutable";
}
# server { ... add_header Cache-Control $toybox_cache_control; }
```

站点安装了 [terser](https://github.com/terser/terser)（`npm install terser`）时，主题会在
生成时压缩自己的 `source/js` 脚本，保留 `/*!` 许可注释，不改动全局变量名；未安装时
脚本按原样输出。安装或卸载 terser 后先运行一次 `hexo clean`（或 `hexo generate --force`）：
增量生成不会重写源文件没变的脚本，`public/` 里会留着旧版本。`?v=` 始终按源文件计算，
所以链接不变，已缓存旧版本的访客会继续使用它（两种版本功能相同），直到脚本下次修改。

相关推荐按共同标签数、发布时间、路径排序，每次构建结果一致。文章目录只在文章页
显示，可在 front matter 中用 `toc: false` 关闭。404 页面图片可用
`error_404.background` 设置，默认使用 `error_img.post_page`。

页面与组件规范见 [Cartridge Library 设计规范](docs/cartridge-library.md)。

## 更新

```bash
git -C themes/toybox pull --ff-only
npx hexo clean
npx hexo generate
```

更新前请确认个性化配置都保存在站点根目录 `_config.toybox.yml`。
升级后清理 Hexo 缓存，以移除旧布局记录。主题会忽略仓库内 `demo` 的生成目录，
避免本地开发示例站覆盖实际站点的模板。

以下旧配置已不再生效，可以从 `_config.toybox.yml` 中删除：`toc.page`、
`toc.style_simple`、`rightside_item_order`、`css_prefix`（不再输出旧浏览器前缀）、
`anchor.button.icon` 与 `beautify.title-prefix-icon`（改用像素图标）、
`asset.fontawesome` 与 `asset.typed`、`aside.display`、`aside.position` 与
`cover.position`、`display_mode`（初始配色改由 `toybox.settings.color_mode.default`
决定），以及首页隐藏标题区使用的 `subtitle` 与 `social`（站点副标题仍由站点
`_config.yml` 的 `subtitle` 显示在导航中）、`local_search.unescape`，以及
`busuanzi.site_uv` 与 `busuanzi.site_pv`（没有模板显示这两个计数，主题只在文章页
为 `busuanzi.page_pv` 加载计数脚本）。

## 功能边界

阅读存档只保存在当前浏览器中，按站点根路径隔离，不上传、不跨设备同步。
点击首页「继续阅读」才恢复阅读位置，普通文章链接不自动跳转。读完或清除存档
后入口隐藏；清除存档不会重置配色、语言或已读记录。浏览器禁止本地存储时，
文章阅读和导航仍可正常使用。

Toybox 不内置评论系统、聊天、广告、播放器、数学公式、PWA 或 PJAX。这些能力
需要时应作为站点级扩展接入，避免主题重新变成臃肿的集成包。

## 开发

测试、内置 Pages 示例站与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。`main`
分支更新后，GitHub Actions 会自动重新部署在线 Demo。

## 许可与致谢

Toybox 使用 [Apache-2.0](LICENSE) 许可证。主题早期基于
[Hexo Theme Butterfly](https://github.com/jerryc127/hexo-theme-butterfly) 的
Apache-2.0 代码演进而来，相关署名见 [NOTICE](NOTICE)。Pixelarticons 图标许可见
`source/img/pixel-icons/LICENSE`，Fusion Pixel 字体许可见
`source/fonts/LICENSE-Fusion-Pixel-OFL.txt`。
