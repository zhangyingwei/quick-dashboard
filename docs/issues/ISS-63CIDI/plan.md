# 执行计划

## 项目信息

- **项目**: Chrome 新标签页扩展（Vue3 + IndexedDB + Ant Design Vue）
- **需求**: 为 BookmarkPanel 引入树状目录结构，实现左树右内容的书签管理体验
- **优先级**: Medium

---

## 任务列表

### Task-001: ChromeKits.js 数据层扩展

- **类型**: feature
- **优先级**: high
- **复杂度**: medium
- **依赖**: 无

**描述**：
在 `ChromeKits.js` 中新增树形数据获取与按文件夹查询的能力，为上层组件提供结构化的树数据和文件夹内书签查询接口。现有 `_explanTree` 仅收集扁平 ID，需要新增保留层级关系的转换方法。

**执行步骤**：
1. 新增 `_transformDirNode(node)` 私有辅助方法：将 Chrome 原始节点递归映射为 Ant Design Vue `TreeNode` 格式，过滤掉书签叶子节点，仅保留文件夹。
2. 新增 `getBookmarkTreeData()`：调用 `chrome.bookmarks.getTree()`，过滤虚拟根节点 `"0"`，将其子节点挂到人工根节点 `key: "all"`（title: "全部书签"）下，返回完整的树形数组。
3. 新增 `getBookmarksByFolderId(folderId, sort)`：调用 `chrome.bookmarks.getChildren(folderId)`，过滤出 `url !== undefined` 的项，按 `sort` 排序，并通过 `IndexedDbKits.queryItemTags` 为每个书签附加标签，返回完整 Promise。
4. 新增 `getSubFolders(folderId)`：调用 `chrome.bookmarks.getChildren(folderId)`，过滤出 `url === undefined` 的项，返回 `{ id, title }` 列表。
5. 在 `utils/ChromeKits.js` 中保持现有代码不变，追加新方法。

**验收标准**：
- [ ] `getBookmarkTreeData()` 返回的树包含 `"全部书签"` 根节点及 Chrome 原生文件夹层级，无书签叶子节点。
- [ ] `getBookmarksByFolderId("1", "asc")` 返回指定文件夹下的书签数组，每个元素含 `tags` 属性。
- [ ] `getSubFolders("1")` 返回该文件夹下的直接子文件夹列表。
- [ ] 现有 `ChromeKits` 的所有方法行为不变，无回归问题。

---

### Task-002: 新建 BookmarkTree.vue 树形组件

- **类型**: feature
- **优先级**: high
- **复杂度**: medium
- **依赖**: Task-001

**描述**：
创建纯展示型树形目录组件 `BookmarkTree.vue`，封装 Ant Design Vue 的 `a-tree`，负责渲染文件夹层级、处理展开/收起、选中高亮，并向上层抛出交互事件。

**执行步骤**：
1. 新建 `view/BookmarkTree.vue`。
2. 引入 `Tree`（a-tree）及图标组件（`FolderOpenOutlined`、`FolderOutlined`）。
3. 定义 Props：`treeData`（数组）、`selectedKeys`（字符串数组）、`expandedKeys`（字符串数组）、`isDarkModel`（布尔）。
4. 定义 Events：`select(selectedKeys, info)`、`expand(expandedKeys)`、`rightClick({ event, node })`（预留）、`drop({ event, node, dragNode, dragNodesKeys })`（预留）。
5. 模板中使用 `<a-tree>` 绑定 `:tree-data="treeData"`、`:selected-keys="selectedKeys"`、`:expanded-keys="expandedKeys"`，监听 `@select` 和 `@expand`。
6. 使用 `title` slot 自定义节点标题，根据 `isDarkModel` 调整节点文字颜色。
7. 为拖拽和右键菜单预留 `draggable`、`allowDrop`、`@rightClick` 配置（默认关闭 draggable，仅声明事件转发）。

**验收标准**：
- [ ] 组件正确渲染多级文件夹结构，父文件夹前显示展开/收起图标。
- [ ] 点击节点触发 `select` 事件，选中项高亮显示。
- [ ] 展开/收起操作触发 `expand` 事件。
- [ ] 组件支持受控模式，`selectedKeys` 和 `expandedKeys` 由父组件驱动。
- [ ] 暗色模式下树节点文字颜色与现有暗色体系一致。

---

### Task-003: BookmarkPanel.vue 双栏布局改造

- **类型**: feature
- **优先级**: high
- **复杂度**: medium
- **依赖**: Task-002

**描述**：
将 `BookmarkPanel.vue` 从单栏布局改造为左树右内容的双栏布局。引入 `BookmarkTree` 组件作为左侧目录栏，右侧保留原有搜索、排序、卡片列表区域。CSS 层面通过 flex 实现宽度分配与滚动隔离。

**执行步骤**：
1. 在 `<script>` 中引入 `BookmarkTree` 组件并注册到 `components`。
2. 在模板中，将 `bookmark-wapper` 内的直接子元素 `bookmark-content-wrapper` 包入新的 `bookmark-layout` flex 容器。
3. 在 `bookmark-layout` 内，左侧新增 `<BookmarkTree>`，右侧保留原有 `bookmark-content-wrapper`。
4. 调整 CSS：
   - `.bookmark-layout`：`display: flex; width: 70%; margin: 0 auto; min-width: 820px;`
   - `.bookmark-tree-panel`：`width: 220px; flex-shrink: 0; margin-right: 16px; padding-top: 40px;`
   - `.bookmark-content-wrapper`：移除原有 `width: 70%; margin: 0 auto`，改为 `flex: 1;`
5. 确保左侧树栏在内容超出时可纵向滚动（`overflow-y: auto`），右侧内容区仍由页面级 `#app` 滚动驱动，与现有 `registLoadPageEvent` 监听保持一致。

**验收标准**：
- [ ] 页面呈现左树右内容的双栏布局，整体区域相对于视口居中。
- [ ] 视口宽度缩小时，双栏区域最小宽度为 `820px`，不被挤压破坏。
- [ ] 左侧树栏可独立纵向滚动，不影响右侧内容区滚动行为。
- [ ] 右侧内容区内部卡片网格布局、搜索框居中行为保持原有响应式。

---

### Task-004: BookmarkPanel.vue 状态管理与联动逻辑

- **类型**: feature
- **优先级**: high
- **复杂度**: high
- **依赖**: Task-001, Task-003

**描述**：
在 `BookmarkPanel.vue` 中引入树相关状态字段，实现树与内容区的深度联动：树节点选择后加载对应文件夹书签；搜索、排序、滚动分页、子文件夹快捷入口等逻辑按当前视图（全局/文件夹/搜索）正确分发。

**执行步骤**：
1. **新增 data 字段**：
   - `selectedTreeKeys: ["all"]` — 默认选中全部书签
   - `expandedKeys: []` — 展开的节点
   - `bookmarkTreeData: []` — 树数据缓存
   - `subFolders: []` — 当前选中文件夹的子文件夹快捷入口
   - `isSearching: false` — 搜索状态标记
2. **新增 `loadTreeData()`**：调用 `chromeKits.getBookmarkTreeData()` 初始化 `bookmarkTreeData`，在 `created()` 中调用。
3. **新增 `onTreeSelect(selectedKeys, info)`**：
   - 更新 `selectedTreeKeys`
   - 若选中 `"all"`：调用 `initPageInfo(); loadPage();`
   - 若选中具体文件夹：调用 `loadFolderBookmarks(folderId)` 和 `updateSubFolders(folderId)`
   - 清空搜索文本，重置 `isSearching = false`
4. **新增 `loadFolderBookmarks(folderId)`**：
   - 调用 `chromeKits.getBookmarksByFolderId(folderId, this.sort)`
   - 结果写入 `bookmarksPageList`
   - 调用 `loadTagsOfBookmarkItem()` 附加标签
5. **新增 `updateSubFolders(folderId)`**：
   - 调用 `chromeKits.getSubFolders(folderId)`
   - 结果写入 `subFolders`
6. **改造 `registLoadPageEvent()`**：在滚动判定内部增加 `this.selectedTreeKeys[0] === 'all'` 条件，仅全局全部书签视图允许触发 `loadPage()`。文件夹视图下不执行任何加载。
7. **改造 `onSearchSubmit()`**：
   - 非空搜索时设置 `this.isSearching = true`，保持现有搜索逻辑不变。
   - `text === ""` 时：设置 `this.isSearching = false`，按 `selectedTreeKeys[0]` 分发：
     - `"all"` → `initPageInfo(); loadPage();`
     - 其他 → `loadFolderBookmarks(selectedTreeKeys[0])`
8. **改造 `onSortChange(e)`**：
   - 更新 `this.sort`
   - 若 `isSearching || searchTextIsTag() || searchTextIsNoTag()` → `onSearchSubmit()`
   - 若 `selectedTreeKeys[0] === 'all'` → `initPageInfo(); loadPage()`
   - 否则 → `bookmarksPageList = []; loadFolderBookmarks(selectedTreeKeys[0])`
9. **模板中增加子文件夹快捷入口**：在 `bookmarks-items-wrapper` 上方渲染 `subFolders` 横向标签栏，点击后调用 `onTreeSelect([folder.id])` 联动树选中。

**验收标准**：
- [ ] 点击左侧树节点，右侧仅展示该文件夹下的书签卡片（含标签、排序）。
- [ ] 选中 `"全部书签"` 回退到原有全局分页加载逻辑，滚动到底触发 `loadPage()`。
- [ ] 选中具体文件夹后，滚动到底**不再**触发全局 `loadPage()`。
- [ ] 排序切换在全局视图、文件夹视图、搜索视图下均即时生效。
- [ ] 清空搜索后自动回到之前选中的树节点视图（全部书签或具体文件夹）。
- [ ] 选中包含子文件夹的节点时，右侧顶部显示子文件夹快捷入口，点击后联动左侧树选中。
- [ ] 快速连续切换树节点时，异步结果以最后一次选中为准，无竞态错乱。

---

### Task-005: 搜索与树联动及暗色主题覆盖

- **类型**: feature
- **优先级**: medium
- **复杂度**: medium
- **依赖**: Task-003, Task-004

**描述**：
完善搜索状态下树组件的表现，实现搜索匹配节点的视觉高亮；补充暗色主题下树组件的 CSS 覆盖，确保整体视觉一致性。

**执行步骤**：
1. 在 `BookmarkTree.vue` 中为 `a-tree` 增加 `filterTreeNode` 属性，传入一个函数，根据当前搜索文本判定节点是否匹配（匹配则高亮）。
2. `BookmarkPanel` 向 `BookmarkTree` 透传 `searchText`（或计算后的 `filterTreeNode` 函数）。
3. 搜索状态下（`isSearching === true`），树组件保持可见，当前选中节点不变；`filterTreeNode` 仅做视觉高亮，不改变展开/选中状态。
4. 在 `BookmarkPanel.vue` 的 `<style>` 中新增 `.bookmark-dark .ant-tree` 相关覆盖规则：
   - 树节点文字颜色：`rgb(234, 239, 243)`
   - 选中节点背景色与现有暗色高亮体系一致
   - 树组件整体背景透明或匹配暗色背景
5. 确保暗色下 `a-tree` 的展开图标、连接线、hover 态均协调。

**验收标准**：
- [ ] 输入搜索词后，树组件中标题包含搜索词的文件夹节点被高亮显示。
- [ ] 搜索状态下，树组件不自动展开/收起，不改变当前选中节点。
- [ ] 清空搜索后，高亮效果消失。
- [ ] 暗色主题下，树组件文字、选中背景、hover 态、展开图标均与现有暗色体系协调。

---

### Task-006: 边界处理与扩展性预留

- **类型**: feature
- **优先级**: low
- **复杂度**: low
- **依赖**: Task-002, Task-004

**描述**：
处理边界场景（空文件夹、深层嵌套、快速切换），并在 `BookmarkTree` 和 `BookmarkPanel` 中预留拖拽移动书签、文件夹右键菜单的事件接口，为后续迭代做准备。

**执行步骤**：
1. **空文件夹处理**：在 `loadFolderBookmarks` 中，若返回空数组，确保 `bookmarksPageList` 被清空且页面无报错，可显示空状态提示（可选）。
2. **快速切换防竞态**：在 `onTreeSelect` 中，异步加载书签前记录 `const targetKey = selectedKeys[0]`，加载完成后仅当 `this.selectedTreeKeys[0] === targetKey` 时才写入 `bookmarksPageList`。
3. **预留拖拽接口**：
   - `BookmarkTree.vue` 中声明 `draggable` prop（默认 `false`），开启 `a-tree` 的 `draggable` 与 `allowDrop`（仅允许 drop 到非叶子节点或自定义判定）。
   - 监听 `@drop` 事件并向外转发 `{ event, node, dragNode, dragNodesKeys }`。
   - `BookmarkPanel` 中预留 `onBookmarkDrop({ dragNode, node })` 空方法，内部注释说明未来可调用 `chrome.bookmarks.move(dragNode.key, { parentId: node.key })`。
4. **预留右键菜单接口**：
   - `BookmarkTree.vue` 监听 `@rightClick` 事件并向外转发 `{ event, node }`。
   - `BookmarkPanel` 中预留 `onFolderRightClick({ event, node })` 空方法，注释说明未来可实现新建/重命名/删除。

**验收标准**：
- [ ] 选中空文件夹时，右侧展示空白，无控制台报错。
- [ ] 连续快速点击不同树节点，最终内容区展示与最后一次点击一致，无中间状态残留。
- [ ] `BookmarkTree` 的 `rightClick` 和 `drop` 事件在开启时可正常转发到父组件。
- [ ] `BookmarkPanel` 中预留的处理方法存在且注释清晰， ESLint 不报错。

---

## 依赖关系图

```
Task-001 (数据层)
    │
    ├──────► Task-002 (树组件)
    │            │
    │            ├──────► Task-003 (双栏布局)
    │            │            │
    │            │            ├──────► Task-004 (联动逻辑)
    │            │            │            │
    │            │            │            ├──────► Task-005 (搜索+暗色)
    │            │            │            │
    │            │            │            └──────► Task-006 (边界+预留)
    │            │            │
    │            └────────────┴────────────────────► Task-003 也依赖 Task-002
    │
    └──────► Task-004 直接依赖 Task-001 的数据接口
```

## 关键路径

1. **Task-001** → **Task-002** → **Task-003** → **Task-004** → **Task-005**
2. **Task-006** 可与 Task-005 并行，基于 Task-004 完成后的代码进行边界加固。

## 风险评估与缓解

| 风险 | 影响 | 缓解 |
|------|------|------|
| `getChildren` 返回大文件夹时卡顿 | 中 | 文件夹视图不分页，先按常见场景评估；Task-006 中确保空状态和异常边界。 |
| 双栏布局破坏现有响应式 | 中 | Task-003 中通过 `min-width` 和 flex 隔离控制；测试多分辨率。 |
| 暗色主题 `a-tree` 样式冲突 | 低 | Task-005 中按现有 `.bookmark-dark` 模式追加覆盖，逐个状态验证。 |
| 滚动加载事件在文件夹视图误触发 | 高 | Task-004 中严格增加 `selectedTreeKeys[0] === 'all'` 拦截条件。 |

## 工作量估算

| 任务 | 预估耗时 |
|------|----------|
| Task-001 | 1.5h |
| Task-002 | 2h |
| Task-003 | 1.5h |
| Task-004 | 3h |
| Task-005 | 1.5h |
| Task-006 | 1h |
| **总计** | **~10.5h** |
