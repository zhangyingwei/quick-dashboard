# Task List

## Task-001: ChromeKits.js 数据层扩展
- [x] `utils/ChromeKits.js` 新增 `_transformDirNode(node)` 私有辅助方法
- [x] `utils/ChromeKits.js` 新增 `getBookmarkTreeData()` 方法
- [x] `utils/ChromeKits.js` 新增 `getBookmarksByFolderId(folderId, sort)` 方法
- [x] `utils/ChromeKits.js` 新增 `getSubFolders(folderId)` 方法
- [x] 验证 `getBookmarkTreeData()` 返回的树结构正确（含 `"all"` 根节点，无书签叶子）
- [x] 验证 `getBookmarksByFolderId()` 返回的书签含 `tags` 且已排序
- [x] 验证 `getSubFolders()` 仅返回子文件夹

## Task-002: 新建 BookmarkTree.vue 树形组件
- [x] 新建 `view/BookmarkTree.vue` 文件
- [x] 引入 `Tree`（a-tree）及 `FolderOpenOutlined`、`FolderOutlined`
- [x] 定义 Props：`treeData`、`selectedKeys`、`expandedKeys`、`isDarkModel`
- [x] 定义 Events：`select`、`expand`、`rightClick`、`drop`
- [x] 模板中使用 `a-tree` 绑定树数据、选中项、展开项
- [x] 自定义 `title` slot 实现文件夹图标与文字
- [x] 预留 `draggable` / `allowDrop` / `@rightClick` 配置
- [x] 验证树渲染、展开收起、选中高亮正常
- [x] 验证暗色模式下文字颜色正确

## Task-003: BookmarkPanel.vue 双栏布局改造
- [x] `view/BookmarkPanel.vue` `<script>` 引入并注册 `BookmarkTree` 组件
- [x] 模板结构调整：新增 `bookmark-layout` 包裹 `bookmark-tree-panel` + `bookmark-content-wrapper`
- [x] 左侧树栏放置 `<BookmarkTree>` 并绑定基础 Props
- [x] CSS 新增 `.bookmark-layout`（flex、width:70%、margin:auto、min-width:820px）
- [x] CSS 新增 `.bookmark-tree-panel`（width:220px、flex-shrink:0、overflow-y:auto）
- [x] 修改 `.bookmark-content-wrapper`：移除独立 width/margin，改为 `flex:1`
- [x] 验证整体双栏居中、左侧可独立滚动、右侧响应式未破坏

## Task-004: BookmarkPanel.vue 状态管理与联动逻辑
- [x] `data()` 新增：`selectedTreeKeys`、`expandedKeys`、`bookmarkTreeData`、`subFolders`、`isSearching`
- [x] `created()` 中在 `loadPage()` 前调用 `loadTreeData()`
- [x] 新增 `loadTreeData()`：调用 `chromeKits.getBookmarkTreeData()` 写入 `bookmarkTreeData`
- [x] 新增 `onTreeSelect(selectedKeys, info)`：更新选中，分发 `"all"` / 文件夹加载
- [x] 新增 `loadFolderBookmarks(folderId)`：调用 `getBookmarksByFolderId`，写入列表，加载标签
- [x] 新增 `updateSubFolders(folderId)`：调用 `getSubFolders`，写入 `subFolders`
- [x] 改造 `registLoadPageEvent()`：增加 `selectedTreeKeys[0] === 'all'` 判定
- [x] 改造 `onSearchSubmit()`：`text === ""` 时按 `selectedTreeKeys[0]` 分发回退；非空时设置 `isSearching = true`
- [x] 改造 `onSortChange(e)`：按搜索态 / `"all"` 视图 / 文件夹视图 三种分支分发重载
- [x] 模板中在 `bookmarks-items-wrapper` 上方增加 `subFolders` 横向快捷入口，点击联动 `onTreeSelect`
- [x] 验证点击树节点联动右侧内容
- [x] 验证 `"全部书签"` 回退到全局分页，滚动加载正常
- [x] 验证文件夹视图下滚动不触发全局加载
- [x] 验证排序在三种视图下均生效
- [x] 验证子文件夹快捷入口可点击联动

## Task-005: 搜索与树联动及暗色主题覆盖
- [x] `BookmarkTree.vue` 增加 `filterTreeNode` 属性支持搜索高亮
- [x] `BookmarkPanel` 向 `BookmarkTree` 透传 `searchText` 或 `filterTreeNode` 函数
- [x] 验证搜索时树中匹配节点高亮，不改变展开/选中状态
- [x] 验证清空搜索后高亮消失
- [x] `BookmarkPanel.vue` `<style>` 新增 `.bookmark-dark .ant-tree` 文字颜色覆盖
- [x] 新增 `.bookmark-dark .ant-tree-node-selected` 背景色覆盖
- [x] 新增 `.bookmark-dark .ant-tree-switcher` 图标颜色覆盖
- [x] 验证暗色主题下树组件视觉协调

## Task-006: 边界处理与扩展性预留
- [x] `loadFolderBookmarks` 中空数组处理，确保 `bookmarksPageList` 清空且无报错
- [x] `onTreeSelect` 中增加竞态防护：异步加载后以最终 `selectedTreeKeys[0]` 为准写入结果
- [x] `BookmarkTree.vue` 声明 `draggable` prop，开启 `a-tree draggable/allowDrop`，监听 `@drop` 并转发
- [x] `BookmarkPanel` 预留 `onBookmarkDrop({ dragNode, node })` 空方法并加注释
- [x] `BookmarkTree.vue` 监听 `@rightClick` 并转发 `{ event, node }`
- [x] `BookmarkPanel` 预留 `onFolderRightClick({ event, node })` 空方法并加注释
- [x] 验证空文件夹无报错
- [x] 验证快速切换树节点无竞态错乱
- [x] 验证预留事件可正常触发到父组件
- [x] ESLint 检查通过
