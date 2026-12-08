;(function () {
  'use strict'

  var dictionaries = {
    en: {
      'settings.open': 'Appearance and language',
      'settings.title': 'Settings',
      'settings.close': 'Close settings',
      'settings.color': 'Color mode',
      'settings.language': 'Language',
      'settings.tools': 'Quick controls',
      'mode.light': 'Light',
      'mode.dark': 'Dark',
      'mode.auto': 'Auto',
      'locale.en': 'English',
      'locale.zh-CN': 'Simplified',
      'locale.zh-TW': 'Traditional',
      'nav.home': 'Home',
      'nav.archives': 'Archives',
      'nav.tags': 'Tags',
      'nav.categories': 'Categories',
      'nav.github': 'GitHub',
      'nav.search': 'Search',
      'nav.menu': 'Menu',
      'home.recent': 'Recent Posts',
      'home.onThisPage': 'On this page',
      'home.library': 'Post library',
      'home.pageNumber': 'Page',
      'home.continueReading': 'Continue Reading',
      'home.resumeTitle': 'Continue reading {{title}}, {{progress}}% read',
      'home.clearSave': 'Clear reading save',
      'home.visibleRange': '{{start}}-{{end}} of {{total}} posts',
      'home.jumpPage': 'Jump to page',
      'home.pageOption': 'Page {{current}} of {{total}}',
      'home.read': 'Read Article',
      'home.readTitle': 'Read article: {{title}}',
      'home.previous': 'Previous article',
      'home.next': 'Next article',
      'home.select': 'Select article',
      'home.articles': 'Posts',
      'home.tags': 'Tags',
      'home.categories': 'Categories',
      'home.contentShelf': 'Content shelf',
      'home.articlePosition': 'Post {{current}} / {{total}}',
      'home.selectionStatus': 'Post {{current}} of {{total}} selected',
      'home.selectionEmpty': 'No selectable posts',
      'home.currentArticle': 'Current article: {{title}}',
      'home.selectIndex': 'Select post {{index}}',
      'home.cartridgePagination': 'Post cartridges, page {{current}} of {{total}}',
      'status.cleared': 'Read',
      'post.created': 'Created',
      'post.updated': 'Updated',
      'post.wordcount': 'Word count',
      'post.readingTime': 'Reading time',
      'post.minute': ' min',
      'post.pageViews': 'Post views',
      'post.previous': 'Previous post',
      'post.next': 'Next post',
      'post.copyrightAuthor': 'Author:',
      'post.copyrightLink': 'Permalink:',
      'post.copyrightNotice': 'Copyright:',
      'post.progress': 'Reading Progress',
      'post.toc': 'Contents',
      'post.closeToc': 'Close contents',
      'post.copyCode': 'Copy code',
      'post.copied': 'Copied',
      'post.copyFailed': 'Copy failed',
      'post.toggleCode': 'Expand or collapse code',
      'post.expandCode': 'Show the whole code block',
      'post.related': 'Related Posts',
      'date.justNow': 'Just now',
      'date.minute': '{{count}} minute ago',
      'date.minutes': '{{count}} minutes ago',
      'date.hour': '{{count}} hour ago',
      'date.hours': '{{count}} hours ago',
      'date.day': '{{count}} day ago',
      'date.days': '{{count}} days ago',
      'date.month': '{{count}} month ago',
      'date.months': '{{count}} months ago',
      'page.profile': 'Player profile',
      'page.friends': 'Linked friend sites',
      'page.screenshots': 'Game screenshot collection',
      'page.lost': 'Return to the last save point',
      'search.title': 'Search',
      'search.close': 'Close search',
      'search.loading': 'Loading database',
      'search.error': 'Search could not load. Please try again.',
      'search.retry': 'Retry',
      'search.placeholder': 'Search posts',
      'search.empty': 'No results for: {{query}}',
      'search.stats': '{{hits}} posts found',
      'footer.framework': 'Framework',
      'footer.theme': 'Theme',
      'rightside.motionOn': 'Motion On',
      'rightside.motionOff': 'Motion Off',
      'rightside.motionOnReduced': 'Motion On (reduced motion is on in system settings, so card tilt and transitions stay reduced)',
      'rightside.motionOffReduced': 'Motion Off (reduced motion is on in system settings)',
      'rightside.enableMotion': 'Enable pixel motion',
      'rightside.disableMotion': 'Disable pixel motion',
      'rightside.gamepadKeysOn': 'A/B Keys On',
      'rightside.gamepadKeysOff': 'A/B Keys Off',
      'rightside.gamepadKeysHint': 'A opens the selected cartridge; B goes back to the previous page on this site',
      'rightside.spriteLab': 'Sprite Lab',
      'rightside.closeSpriteLab': 'Close Sprite Lab',
      'rightside.settings': 'Settings',
      'rightside.backTop': 'Back to top',
      'rightside.readMode': 'Reading mode',
      'rightside.exitReadMode': 'Exit reading mode',
      'rightside.hideAside': 'Toggle sidebar',
      'rightside.toc': 'Table of contents',
      'sprite.close': 'Close Sprite Lab',
      'sprite.runtimeCount': '{{count}} runtime sprites',
      'sprite.filterAll': 'All',
      'sprite.filterRetro': 'Arcade',
      'sprite.filterCute': 'Cute',
      'sprite.filterPlatform': 'Platform',
      'sprite.filterLabel': 'Filter sprites',
      'sprite.dropHint': 'Select a sprite to send it onto the side rails',
      'sprite.preview': 'Preview sprite {{index}}',
      'sprite.previewStatus': 'Previewing #{{index}} · {{group}}',
      'sprite.motionOff': 'Pixel motion is off, so sprites stay still in this panel',
      'sprite.motionReduced': 'Reduced motion is on in system settings, so sprites stay still in this panel',
      'sprite.railCovered': 'This panel covers the side rails, so the sprite only appears here',
      'sprite.groupRetro': 'Arcade',
      'sprite.groupCute': 'Cute',
      'sprite.groupPlatform': 'Platform',
      'notFound.home': 'Return Home',
      'notFound.archives': 'View Archives',
      'notFound.title': 'Page Not Found',
      'empty.title': 'Nothing loaded here yet',
      'empty.hint': 'Waiting for the next cartridge',
      'common.previousPage': 'Previous page',
      'common.nextPage': 'Next page',
      'common.skipToContent': 'Skip to content',
      'collection.home': 'Home',
      'collection.archives': 'Archives',
      'collection.tags': 'Tags',
      'collection.categories': 'Categories',
      'collection.breadcrumb': 'Breadcrumb',
      'collection.sections': 'Collections',
      'collection.posts': 'Posts: {{count}}',
      'collection.tagCount': 'Tags: {{count}}',
      'collection.categoryCount': 'Categories: {{count}}',
      'collection.itemLabel': '{{name}}, posts: {{count}}',
      'collection.filterTags': 'Filter tags',
      'collection.filterPlaceholder': 'Type a tag name',
      'collection.clearFilter': 'Clear filter',
      'collection.sort': 'Sort',
      'collection.sortCount': 'Most posts',
      'collection.sortName': 'Name (A–Z)',
      'collection.tagResults': '{{shown}} of {{total}} tags',
      'collection.tagAll': 'Showing all {{total}} tags',
      'collection.noTags': 'No tags match this filter.',
      'collection.resetFilter': 'Show all tags',
      'collection.emptyTags': 'No tags yet.',
      'collection.emptyCategories': 'No categories yet.',
      'collection.emptyPosts': 'No posts in this collection yet.',
      'collection.backToLibrary': 'Back to the library',
      'collection.latest': 'Latest: {{title}}',
      'collection.allPosts': 'All posts',
      'collection.allPostsOption': 'All posts ({{count}})',
      'collection.allTags': 'All tags',
      'collection.allCategories': 'All categories',
      'collection.archiveNav': 'Archive years',
      'collection.tagNav': 'Tag list',
      'collection.categoryNav': 'Category list',
      'collection.jump': 'Go to collection',
      'collection.pagination': 'Pages',
      'collection.range': '{{start}}–{{end}} of {{total}} posts',
      'collection.previousPage': 'Previous page',
      'collection.nextPage': 'Next page',
      'collection.jumpPage': 'Jump to page',
      'collection.pageOption': 'Page {{current}} of {{total}}'
    },
    'zh-CN': {
      'settings.open': '配色与语言',
      'settings.title': '偏好设置',
      'settings.close': '关闭设置',
      'settings.color': '配色模式',
      'settings.language': '界面语言',
      'settings.tools': '快捷功能',
      'mode.light': '浅色',
      'mode.dark': '深色',
      'mode.auto': '自动',
      'locale.en': 'English',
      'locale.zh-CN': '简体中文',
      'locale.zh-TW': '繁體中文',
      'nav.home': '主页',
      'nav.archives': '归档',
      'nav.tags': '标签',
      'nav.categories': '分类',
      'nav.github': 'GitHub',
      'nav.search': '搜索',
      'nav.menu': '菜单',
      'home.recent': '近期文章',
      'home.onThisPage': '本页文章',
      'home.library': '文章库',
      'home.pageNumber': '页码',
      'home.continueReading': '继续阅读',
      'home.resumeTitle': '继续阅读《{{title}}》，已读 {{progress}}%',
      'home.clearSave': '清除阅读存档',
      'home.visibleRange': '{{start}}-{{end}} / {{total}} 篇文章',
      'home.jumpPage': '跳转到指定页',
      'home.pageOption': '第 {{current}} 页 / 共 {{total}} 页',
      'home.read': '阅读文章',
      'home.readTitle': '阅读文章：{{title}}',
      'home.previous': '选择上一篇',
      'home.next': '选择下一篇',
      'home.select': '选择文章',
      'home.articles': '文章',
      'home.tags': '标签',
      'home.categories': '分类',
      'home.contentShelf': '内容收藏架',
      'home.articlePosition': '文章 {{current}} / {{total}}',
      'home.selectionStatus': '已选择第 {{current}} 篇，共 {{total}} 篇',
      'home.selectionEmpty': '没有可选择的文章',
      'home.currentArticle': '当前文章：{{title}}',
      'home.selectIndex': '选择第 {{index}} 篇',
      'home.cartridgePagination': '文章卡带分页，第 {{current}} 页，共 {{total}} 页',
      'status.cleared': '已读',
      'post.created': '发表于',
      'post.updated': '更新于',
      'post.wordcount': '字数总计',
      'post.readingTime': '阅读时长',
      'post.minute': '分钟',
      'post.pageViews': '阅读量',
      'post.previous': '上一篇',
      'post.next': '下一篇',
      'post.copyrightAuthor': '文章作者：',
      'post.copyrightLink': '文章链接：',
      'post.copyrightNotice': '版权声明：',
      'post.progress': '阅读进度',
      'post.toc': '文章目录',
      'post.closeToc': '关闭目录',
      'post.copyCode': '复制代码',
      'post.copied': '复制成功',
      'post.copyFailed': '复制失败',
      'post.toggleCode': '展开或收起代码',
      'post.expandCode': '展开完整代码',
      'post.related': '相关推荐',
      'date.justNow': '刚刚',
      'date.minute': '{{count}} 分钟前',
      'date.minutes': '{{count}} 分钟前',
      'date.hour': '{{count}} 小时前',
      'date.hours': '{{count}} 小时前',
      'date.day': '{{count}} 天前',
      'date.days': '{{count}} 天前',
      'date.month': '{{count}} 个月前',
      'date.months': '{{count}} 个月前',
      'page.profile': '个人资料页',
      'page.friends': '好友联机站点',
      'page.screenshots': '游戏截图收藏',
      'page.lost': '返回存档点继续',
      'search.title': '搜索',
      'search.close': '关闭搜索',
      'search.loading': '数据库加载中',
      'search.error': '搜索暂时无法加载，请重试。',
      'search.retry': '重试',
      'search.placeholder': '搜索文章',
      'search.empty': '找不到您查询的内容：{{query}}',
      'search.stats': '共找到 {{hits}} 篇文章',
      'footer.framework': '框架',
      'footer.theme': '主题',
      'rightside.motionOn': '动效开启',
      'rightside.motionOff': '动效已关闭',
      'rightside.motionOnReduced': '动效开启（系统已开启减弱动态效果，卡带倾斜和界面过渡仍保持减弱）',
      'rightside.motionOffReduced': '动效已关闭（系统已开启减弱动态效果）',
      'rightside.enableMotion': '开启像素动效',
      'rightside.disableMotion': '关闭像素动效',
      'rightside.gamepadKeysOn': 'A/B 按键开启',
      'rightside.gamepadKeysOff': 'A/B 按键已关闭',
      'rightside.gamepadKeysHint': 'A 打开选中的卡带，B 返回本站的上一页',
      'rightside.spriteLab': 'Sprite 测试台',
      'rightside.closeSpriteLab': '关闭 Sprite 测试台',
      'rightside.settings': '设置',
      'rightside.backTop': '回到顶部',
      'rightside.readMode': '阅读模式',
      'rightside.exitReadMode': '退出阅读模式',
      'rightside.hideAside': '单栏和双栏切换',
      'rightside.toc': '目录',
      'sprite.close': '关闭 Sprite 测试台',
      'sprite.runtimeCount': '{{count}} 个运行时素材',
      'sprite.filterAll': '全部',
      'sprite.filterRetro': '街机',
      'sprite.filterCute': '可爱',
      'sprite.filterPlatform': '平台',
      'sprite.filterLabel': '筛选素材',
      'sprite.dropHint': '点击素材可投放到侧边轨道',
      'sprite.preview': '预览 Sprite {{index}}',
      'sprite.previewStatus': '正在预览 #{{index}} · {{group}}',
      'sprite.motionOff': '像素动效已关闭，素材只在面板里静止预览',
      'sprite.motionReduced': '系统已开启减弱动态效果，素材只在面板里静止预览',
      'sprite.railCovered': '侧边轨道被面板挡住了，素材只在这里预览',
      'sprite.groupRetro': '街机',
      'sprite.groupCute': '可爱',
      'sprite.groupPlatform': '平台',
      'notFound.home': '返回主页',
      'notFound.archives': '查看归档',
      'notFound.title': '页面走丢了',
      'empty.title': '这里还没有装入内容',
      'empty.hint': '等待下一张卡带',
      'common.previousPage': '上一页',
      'common.nextPage': '下一页',
      'common.skipToContent': '跳到正文',
      'collection.home': '主页',
      'collection.archives': '归档',
      'collection.tags': '标签',
      'collection.categories': '分类',
      'collection.breadcrumb': '当前位置',
      'collection.sections': '收藏分区',
      'collection.posts': '{{count}} 篇文章',
      'collection.tagCount': '{{count}} 个标签',
      'collection.categoryCount': '{{count}} 个分类',
      'collection.itemLabel': '{{name}}，{{count}} 篇文章',
      'collection.filterTags': '筛选标签',
      'collection.filterPlaceholder': '输入标签名称',
      'collection.clearFilter': '清除筛选',
      'collection.sort': '排序',
      'collection.sortCount': '文章最多',
      'collection.sortName': '名称排序',
      'collection.tagResults': '显示 {{shown}} / {{total}} 个标签',
      'collection.tagAll': '显示全部 {{total}} 个标签',
      'collection.noTags': '没有符合筛选的标签。',
      'collection.resetFilter': '显示全部标签',
      'collection.emptyTags': '还没有标签。',
      'collection.emptyCategories': '还没有分类。',
      'collection.emptyPosts': '这个收藏里还没有文章。',
      'collection.backToLibrary': '返回文章库',
      'collection.latest': '最新：{{title}}',
      'collection.allPosts': '全部文章',
      'collection.allPostsOption': '全部文章（{{count}}）',
      'collection.allTags': '全部标签',
      'collection.allCategories': '全部分类',
      'collection.archiveNav': '归档年份',
      'collection.tagNav': '标签列表',
      'collection.categoryNav': '分类列表',
      'collection.jump': '切换收藏',
      'collection.pagination': '分页',
      'collection.range': '{{start}}-{{end}} / {{total}} 篇文章',
      'collection.previousPage': '上一页',
      'collection.nextPage': '下一页',
      'collection.jumpPage': '跳转到指定页',
      'collection.pageOption': '第 {{current}} 页 / 共 {{total}} 页'
    },
    'zh-TW': {
      'settings.open': '配色與語言',
      'settings.title': '偏好設定',
      'settings.close': '關閉設定',
      'settings.color': '配色模式',
      'settings.language': '介面語言',
      'settings.tools': '快捷功能',
      'mode.light': '淺色',
      'mode.dark': '深色',
      'mode.auto': '自動',
      'locale.en': 'English',
      'locale.zh-CN': '簡體中文',
      'locale.zh-TW': '繁體中文',
      'nav.home': '主頁',
      'nav.archives': '歸檔',
      'nav.tags': '標籤',
      'nav.categories': '分類',
      'nav.github': 'GitHub',
      'nav.search': '搜尋',
      'nav.menu': '選單',
      'home.recent': '近期文章',
      'home.onThisPage': '本頁文章',
      'home.library': '文章庫',
      'home.pageNumber': '頁碼',
      'home.continueReading': '繼續閱讀',
      'home.resumeTitle': '繼續閱讀《{{title}}》，已讀 {{progress}}%',
      'home.clearSave': '清除閱讀存檔',
      'home.visibleRange': '{{start}}-{{end}} / {{total}} 篇文章',
      'home.jumpPage': '跳轉到指定頁',
      'home.pageOption': '第 {{current}} 頁 / 共 {{total}} 頁',
      'home.read': '閱讀文章',
      'home.readTitle': '閱讀文章：{{title}}',
      'home.previous': '選擇上一篇',
      'home.next': '選擇下一篇',
      'home.select': '選擇文章',
      'home.articles': '文章',
      'home.tags': '標籤',
      'home.categories': '分類',
      'home.contentShelf': '內容收藏架',
      'home.articlePosition': '文章 {{current}} / {{total}}',
      'home.selectionStatus': '已選擇第 {{current}} 篇，共 {{total}} 篇',
      'home.selectionEmpty': '沒有可選擇的文章',
      'home.currentArticle': '目前文章：{{title}}',
      'home.selectIndex': '選擇第 {{index}} 篇',
      'home.cartridgePagination': '文章卡帶分頁，第 {{current}} 頁，共 {{total}} 頁',
      'status.cleared': '已讀',
      'post.created': '發表於',
      'post.updated': '更新於',
      'post.wordcount': '字數總計',
      'post.readingTime': '閱讀時長',
      'post.minute': '分鐘',
      'post.pageViews': '閱讀量',
      'post.previous': '上一篇',
      'post.next': '下一篇',
      'post.copyrightAuthor': '文章作者：',
      'post.copyrightLink': '文章連結：',
      'post.copyrightNotice': '版權聲明：',
      'post.progress': '閱讀進度',
      'post.toc': '文章目錄',
      'post.closeToc': '關閉目錄',
      'post.copyCode': '複製程式碼',
      'post.copied': '複製成功',
      'post.copyFailed': '複製失敗',
      'post.toggleCode': '展開或收起程式碼',
      'post.expandCode': '展開完整程式碼',
      'post.related': '相關推薦',
      'date.justNow': '剛剛',
      'date.minute': '{{count}} 分鐘前',
      'date.minutes': '{{count}} 分鐘前',
      'date.hour': '{{count}} 小時前',
      'date.hours': '{{count}} 小時前',
      'date.day': '{{count}} 天前',
      'date.days': '{{count}} 天前',
      'date.month': '{{count}} 個月前',
      'date.months': '{{count}} 個月前',
      'page.profile': '個人資料頁',
      'page.friends': '好友聯機站點',
      'page.screenshots': '遊戲截圖收藏',
      'page.lost': '返回存檔點繼續',
      'search.title': '搜尋',
      'search.close': '關閉搜尋',
      'search.loading': '資料庫載入中',
      'search.error': '搜尋暫時無法載入，請重試。',
      'search.retry': '重試',
      'search.placeholder': '搜尋文章',
      'search.empty': '找不到您查詢的內容：{{query}}',
      'search.stats': '共找到 {{hits}} 篇文章',
      'footer.framework': '框架',
      'footer.theme': '主題',
      'rightside.motionOn': '動效開啟',
      'rightside.motionOff': '動效已關閉',
      'rightside.motionOnReduced': '動效開啟（系統已開啟減少動態效果，卡帶傾斜和介面過渡仍保持減弱）',
      'rightside.motionOffReduced': '動效已關閉（系統已開啟減少動態效果）',
      'rightside.enableMotion': '開啟像素動效',
      'rightside.disableMotion': '關閉像素動效',
      'rightside.gamepadKeysOn': 'A/B 按鍵開啟',
      'rightside.gamepadKeysOff': 'A/B 按鍵已關閉',
      'rightside.gamepadKeysHint': 'A 開啟選中的卡帶，B 返回本站的上一頁',
      'rightside.spriteLab': 'Sprite 測試台',
      'rightside.closeSpriteLab': '關閉 Sprite 測試台',
      'rightside.settings': '設定',
      'rightside.backTop': '回到頂部',
      'rightside.readMode': '閱讀模式',
      'rightside.exitReadMode': '離開閱讀模式',
      'rightside.hideAside': '單欄和雙欄切換',
      'rightside.toc': '目錄',
      'sprite.close': '關閉 Sprite 測試台',
      'sprite.runtimeCount': '{{count}} 個運行時素材',
      'sprite.filterAll': '全部',
      'sprite.filterRetro': '街機',
      'sprite.filterCute': '可愛',
      'sprite.filterPlatform': '平台',
      'sprite.filterLabel': '篩選素材',
      'sprite.dropHint': '點擊素材可投放到側邊軌道',
      'sprite.preview': '預覽 Sprite {{index}}',
      'sprite.previewStatus': '正在預覽 #{{index}} · {{group}}',
      'sprite.motionOff': '像素動效已關閉，素材只在面板裡靜止預覽',
      'sprite.motionReduced': '系統已開啟減少動態效果，素材只在面板裡靜止預覽',
      'sprite.railCovered': '側邊軌道被面板擋住了，素材只在這裡預覽',
      'sprite.groupRetro': '街機',
      'sprite.groupCute': '可愛',
      'sprite.groupPlatform': '平台',
      'notFound.home': '返回主頁',
      'notFound.archives': '查看歸檔',
      'notFound.title': '頁面走丟了',
      'empty.title': '這裡還沒有裝入內容',
      'empty.hint': '等待下一張卡帶',
      'common.previousPage': '上一頁',
      'common.nextPage': '下一頁',
      'common.skipToContent': '跳到正文',
      'collection.home': '主頁',
      'collection.archives': '歸檔',
      'collection.tags': '標籤',
      'collection.categories': '分類',
      'collection.breadcrumb': '目前位置',
      'collection.sections': '收藏分區',
      'collection.posts': '{{count}} 篇文章',
      'collection.tagCount': '{{count}} 個標籤',
      'collection.categoryCount': '{{count}} 個分類',
      'collection.itemLabel': '{{name}}，{{count}} 篇文章',
      'collection.filterTags': '篩選標籤',
      'collection.filterPlaceholder': '輸入標籤名稱',
      'collection.clearFilter': '清除篩選',
      'collection.sort': '排序',
      'collection.sortCount': '文章最多',
      'collection.sortName': '名稱排序',
      'collection.tagResults': '顯示 {{shown}} / {{total}} 個標籤',
      'collection.tagAll': '顯示全部 {{total}} 個標籤',
      'collection.noTags': '沒有符合篩選的標籤。',
      'collection.resetFilter': '顯示全部標籤',
      'collection.emptyTags': '還沒有標籤。',
      'collection.emptyCategories': '還沒有分類。',
      'collection.emptyPosts': '這個收藏裡還沒有文章。',
      'collection.backToLibrary': '返回文章庫',
      'collection.latest': '最新：{{title}}',
      'collection.allPosts': '全部文章',
      'collection.allPostsOption': '全部文章（{{count}}）',
      'collection.allTags': '全部標籤',
      'collection.allCategories': '全部分類',
      'collection.archiveNav': '歸檔年份',
      'collection.tagNav': '標籤列表',
      'collection.categoryNav': '分類列表',
      'collection.jump': '切換收藏',
      'collection.pagination': '分頁',
      'collection.range': '{{start}}-{{end}} / {{total}} 篇文章',
      'collection.previousPage': '上一頁',
      'collection.nextPage': '下一頁',
      'collection.jumpPage': '跳轉到指定頁',
      'collection.pageOption': '第 {{current}} 頁 / 共 {{total}} 頁'
    }
  }

  var themeConfig = (window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.toybox) || {}
  var defaultMode = themeConfig.colorMode || 'auto'
  var defaultLocale = themeConfig.locale || 'zh-CN'
  var supportedModes = ['light', 'dark', 'auto']
  var supportedLocales = ['en', 'zh-CN', 'zh-TW']
  // localStorage keys this runtime (and the pre-paint script) restores.
  var SYNCED_KEYS = ['toybox-color-mode', 'theme', 'toybox-locale', 'toybox-aside']
  var currentMode = 'auto'
  var currentLocale = 'zh-CN'
  var mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  var pendingRoots = []
  var ready = false
  var switchToken = 0

  // Storage may be blocked; every access degrades to "nothing saved".
  function storage (method, key, value) {
    try {
      return window.localStorage[method](key, value) || undefined
    } catch (error) {}
  }

  function normalizeMode (mode) {
    return supportedModes.indexOf(mode) !== -1 ? mode : 'auto'
  }

  function knownLocale (locale) {
    if (locale === 'zh_cn' || locale === 'zh-cn') return 'zh-CN'
    if (locale === 'zh_tw' || locale === 'zh-tw') return 'zh-TW'
    return supportedLocales.indexOf(locale) !== -1 ? locale : ''
  }

  // An unknown saved value falls back to the site default, as the pre-paint script in head.pug does.
  function normalizeLocale (locale) {
    return knownLocale(locale) || knownLocale(defaultLocale) || 'zh-CN'
  }

  function interpolate (text, params) {
    return String(text).replace(/\{\{(\w+)\}\}/g, function (_, key) {
      return params && params[key] !== undefined ? params[key] : ''
    })
  }

  function t (key, params) {
    var active = dictionaries[currentLocale] || dictionaries['zh-CN']
    var fallback = dictionaries['zh-CN']
    return interpolate(active[key] || fallback[key] || key, params || {})
  }

  function readParams (el) {
    try {
      return el.dataset.toyboxI18nParams ? JSON.parse(el.dataset.toyboxI18nParams) : {}
    } catch (error) {
      return {}
    }
  }

  // translated attribute -> dataset suffix of its key ('' is the text content)
  var BOUND_SUFFIX = { '': '', title: 'Title', 'aria-label': 'Aria', placeholder: 'Placeholder' }
  var BOUND_SELECTOR = '[data-toybox-i18n], [data-toybox-i18n-title], [data-toybox-i18n-aria], [data-toybox-i18n-placeholder]'

  // Unchanged values are skipped so a re-translation never mutates the DOM.
  function translateBoundElement (el) {
    var params = readParams(el)
    Object.keys(BOUND_SUFFIX).forEach(function (attribute) {
      var key = el.dataset['toyboxI18n' + BOUND_SUFFIX[attribute]]
      if (!key) return
      var value = t(key, params)
      if (!attribute) {
        if (el.textContent !== value) el.textContent = value
      } else if (el.getAttribute(attribute) !== value) el.setAttribute(attribute, value)
    })
  }

  function translateBound (root) {
    if (!root || root.nodeType !== 1 && root.nodeType !== 9) return
    if (root.nodeType === 1 && root.matches(BOUND_SELECTOR)) translateBoundElement(root)
    root.querySelectorAll(BOUND_SELECTOR).forEach(translateBoundElement)
  }

  function bind (el, key, params, attribute) {
    if (!el) return el
    el.dataset['toyboxI18n' + BOUND_SUFFIX[attribute || '']] = key
    if (params) el.dataset.toyboxI18nParams = JSON.stringify(params)
    translateBoundElement(el)
    return el
  }

  function translateMenus () {
    var root = window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.root || '/'
    var routeKeys = {
      '/': 'nav.home',
      '/archives/': 'nav.archives',
      '/tags/': 'nav.tags',
      '/categories/': 'nav.categories'
    }
    document.querySelectorAll('#menus .menus_items a.site-page, #sidebar-menus .menus_items a.site-page').forEach(function (anchor) {
      var span = anchor.querySelector('span')
      if (!span) return
      var key
      try {
        var url = new URL(anchor.href, window.location.origin)
        var pathname = url.pathname
        if (root !== '/' && pathname.indexOf(root) === 0) pathname = '/' + pathname.slice(root.length)
        key = url.origin === window.location.origin ? routeKeys[pathname] : /github\.com$/i.test(url.hostname) ? 'nav.github' : ''
      } catch (error) {}
      if (key) bind(span, key)
    })
    bind(document.querySelector('#search-button .search span'), 'nav.search')
    bindLabel(document.querySelector('#search-button .search'), 'nav.search')
  }

  // Icon buttons carry the same text as their tooltip and accessible name.
  function bindLabel (el, key) {
    bind(el, key, null, 'title')
    bind(el, key, null, 'aria-label')
  }

  // The dialog title, input and loading text are declared in local-search.pug.
  function translateSearch () {
    bindLabel(document.querySelector('#local-search .search-close-button'), 'search.close')
    if (window.GLOBAL_CONFIG && window.GLOBAL_CONFIG.localSearch && window.GLOBAL_CONFIG.localSearch.languages) {
      window.GLOBAL_CONFIG.localSearch.languages.hits_empty = t('search.empty', { query: '${query}' })
      window.GLOBAL_CONFIG.localSearch.languages.hits_stats = t('search.stats', { hits: '${hits}' })
    }
  }

  function translateChrome () {
    translateMenus()
    translateSearch()
    bindLabel(document.getElementById('toybox-preferences-btn'), 'settings.open')
    bindLabel(document.getElementById('toybox-preferences-close'), 'settings.close')
    bindLabel(document.getElementById('go-up'), 'rightside.backTop')
    bindLabel(document.getElementById('readmode'), 'rightside.readMode')
    bindLabel(document.getElementById('hide-aside-btn'), 'rightside.hideAside')
    syncAsideButton()
    bindLabel(document.getElementById('mobile-toc-button'), 'rightside.toc')
    bind(document.querySelector('.relatedPosts > .headline span'), 'post.related')
  }

  function syncAsideButton () {
    var button = document.getElementById('hide-aside-btn')
    if (button) button.setAttribute('aria-pressed', String(document.documentElement.classList.contains('hide-aside')))
  }

  function markPressed (selector, name, current) {
    document.querySelectorAll(selector).forEach(function (button) {
      var selected = button.dataset[name] === current
      button.classList.toggle('is-active', selected)
      button.setAttribute('aria-pressed', String(selected))
    })
  }

  function applyLocale (locale, persist) {
    currentLocale = normalizeLocale(locale)
    document.documentElement.lang = currentLocale
    document.documentElement.dataset.toyboxLocale = currentLocale
    if (persist !== false) storage('setItem', 'toybox-locale', currentLocale)
    translateBound(document)
    translateChrome()
    markPressed('button[data-toybox-locale]', 'toyboxLocale', currentLocale)
    document.dispatchEvent(new CustomEvent('toybox:locale-change', { detail: { locale: currentLocale } }))
  }

  function resolvedMode (mode) {
    return mode === 'auto' ? (mediaQuery.matches ? 'dark' : 'light') : mode
  }

  // The page swaps every colour in one frame; controls with their own colour
  // fades would trail behind it. Suspend all transitions for two frames.
  function suppressTransitions () {
    var root = document.documentElement
    var token = ++switchToken
    root.classList.add('toybox-mode-switching')
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (token === switchToken) root.classList.remove('toybox-mode-switching')
      })
    })
  }

  // The browser UI (address bar, status bar) takes the surface colour of the
  // live skin, so it also follows custom skins and palette overrides.
  function syncThemeColor () {
    var meta = document.querySelector('meta[name="theme-color"]')
    if (!meta || !document.body || typeof window.getComputedStyle !== 'function') return
    var surface = window.getComputedStyle(document.body).getPropertyValue('--color-surface').trim()
    if (surface && meta.getAttribute('content') !== surface) meta.setAttribute('content', surface)
  }

  function applyColorMode (mode, persist) {
    currentMode = normalizeMode(mode)
    var resolved = resolvedMode(currentMode)
    // The pre-paint script already applied the saved theme before initialize().
    if (ready && document.documentElement.getAttribute('data-theme') !== resolved) suppressTransitions()
    document.documentElement.dataset.toyboxColorMode = currentMode
    document.documentElement.setAttribute('data-theme', resolved)
    syncThemeColor()
    if (persist !== false) {
      storage('setItem', 'toybox-color-mode', currentMode)
      if (currentMode === 'auto') storage('removeItem', 'theme')
      else storage('setItem', 'theme', currentMode)
    }
    markPressed('button[data-toybox-color-mode]', 'toyboxColorMode', currentMode)
    document.dispatchEvent(new CustomEvent('toybox:color-mode-change', { detail: { mode: currentMode, resolved: resolved } }))
  }

  function setPanelOpen (open) {
    var panel = document.getElementById('toybox-preferences-panel')
    var button = document.getElementById('toybox-preferences-btn')
    if (!panel || !button || (!open && panel.hidden)) return
    // Focus goes back to the gear only if it was in the closing panel (or nowhere): search,
    // read mode and the sprite lab close the panel on their way in and place focus themselves.
    var focused = document.activeElement
    var returnFocus = !open && (!focused || focused === document.body || panel.contains(focused))
    panel.hidden = !open
    button.classList.toggle('is-active', open)
    button.setAttribute('aria-expanded', String(open))
    if (open) {
      positionPanel(panel, button)
      var active = panel.querySelector('button.is-active') || panel.querySelector('button')
      if (active) active.focus()
    } else if (returnFocus) {
      button.focus({ preventScroll: true })
    }
  }

  function positionPanel (panel, button) {
    var viewportGap = 12
    var anchor = button.getBoundingClientRect()
    var panelWidth = panel.offsetWidth
    var left = Math.min(window.innerWidth - panelWidth - viewportGap, Math.max(viewportGap, anchor.right - panelWidth))
    var top = Math.min(window.innerHeight - panel.offsetHeight - viewportGap, anchor.bottom + 12)
    panel.style.setProperty('--toybox-preferences-left', Math.round(left) + 'px')
    panel.style.setProperty('--toybox-preferences-top', Math.max(viewportGap, Math.round(top)) + 'px')
  }

  function setupPanel () {
    var panel = document.getElementById('toybox-preferences-panel')
    var openButton = document.getElementById('toybox-preferences-btn')
    var closeButton = document.getElementById('toybox-preferences-close')
    if (!panel || !openButton) return
    openButton.addEventListener('click', function () { setPanelOpen(panel.hidden) })
    closeButton.addEventListener('click', function () { setPanelOpen(false) })
    panel.querySelectorAll('[data-toybox-color-mode]').forEach(function (button) {
      button.addEventListener('click', function () { applyColorMode(button.dataset.toyboxColorMode, true) })
    })
    panel.querySelectorAll('[data-toybox-locale]').forEach(function (button) {
      button.addEventListener('click', function () { applyLocale(button.dataset.toyboxLocale, true) })
    })
    // Esc closes the panel unless a layer above it (search, the lightbox) has the key.
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || panel.hidden || event.defaultPrevented || document.querySelector('.fancybox__container')) return
      event.preventDefault()
      setPanelOpen(false)
    })
    window.addEventListener('resize', function () {
      if (!panel.hidden) positionPanel(panel, openButton)
    })
  }

  function translatePendingRoots () {
    var roots = pendingRoots
    pendingRoots = []
    roots.forEach(function (root) {
      if (root.isConnected) translateBound(root)
    })
  }

  // Only element subtrees inserted after init need translating: text-node swaps
  // (reading meter, TOC percent, search stats) must not trigger a document scan.
  function observeDynamicUi () {
    new MutationObserver(function (records) {
      var queued = pendingRoots.length > 0
      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (node.nodeType === 1 && pendingRoots.indexOf(node) === -1) pendingRoots.push(node)
        })
      })
      if (!queued && pendingRoots.length) window.requestAnimationFrame(translatePendingRoots)
    }).observe(document.body, { childList: true, subtree: true })
  }

  function readStored () {
    return {
      mode: normalizeMode(storage('getItem', 'toybox-color-mode') || storage('getItem', 'theme') || defaultMode),
      locale: normalizeLocale(storage('getItem', 'toybox-locale') || defaultLocale),
      aside: storage('getItem', 'toybox-aside')
    }
  }

  // Another tab, or the page's own life before a back/forward cache restore,
  // may have saved newer preferences: apply only what differs, never write back.
  function syncFromStorage () {
    var stored = readStored()
    var root = document.documentElement
    if (stored.mode !== currentMode || resolvedMode(stored.mode) !== root.getAttribute('data-theme')) applyColorMode(stored.mode, false)
    if (stored.locale !== currentLocale) applyLocale(stored.locale, false)
    // Same rule as the pre-paint script: no saved layout keeps the current one.
    if (stored.aside && root.classList.contains('hide-aside') !== (stored.aside === 'hide')) {
      btf.preserveReadingPosition(function () { root.classList.toggle('hide-aside', stored.aside === 'hide') })
      syncAsideButton()
    }
  }

  function initialize () {
    var stored = readStored()
    currentLocale = stored.locale
    currentMode = stored.mode
    setupPanel()
    applyColorMode(currentMode, false)
    applyLocale(currentLocale, false)
    ready = true
    // Bound here, not at load: the server-side dictionary loader runs this file
    // without a DOM (scripts/helpers/collections.js) and never initializes.
    window.addEventListener('storage', function (event) {
      if (event.key === null || SYNCED_KEYS.indexOf(event.key) !== -1) syncFromStorage()
    })
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) syncFromStorage()
    })
    observeDynamicUi()
    // Re-sync chrome labels and pressed states once the other DOMContentLoaded
    // handlers have run.
    window.requestAnimationFrame(translateChrome)
  }

  window.ToyboxSettings = {
    t: t,
    bind: bind,
    applyLocale: applyLocale,
    applyColorMode: applyColorMode,
    getLocale: function () { return currentLocale },
    getColorMode: function () { return currentMode },
    closePanel: function () { setPanelOpen(false) },
    dictionaries: dictionaries
  }

  mediaQuery.addEventListener('change', function () {
    if (currentMode === 'auto') applyColorMode('auto', false)
  })

  if (document.readyState === 'loading') {
    // This script ends <body>, so nearly all text is parsed: translate it now
    // rather than after the deferred scripts; initialize() repeats it at
    // DOMContentLoaded for whatever came later. Skipped without a DOM (the
    // server-side dictionary loader).
    if (document.body) applyLocale(readStored().locale, false)
    document.addEventListener('DOMContentLoaded', initialize, { once: true })
  } else initialize()
})()
