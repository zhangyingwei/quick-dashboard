# 技术设计文档：书签树状目录管理

## 1. 需求概述

当前 `BookmarkPanel` 采用平铺式卡片列表展示全部书签。本次需求在书签面板左侧增加与 Chrome 原生书签文件夹层级一致的**树形目录导航栏**，实现：

1. 左侧树形目录栏：基于 Chrome Bookmarks API 展示文件夹层级，支持展开/收起、选中高亮。
2. 右侧内容区联动：点击树节点后仅展示该文件夹下的书签卡片，保留现有卡片样式、标签与排序。
3. 搜索与树联动：搜索状态下临时忽略树形筛选，展示所有匹配结果；可选高亮含结果的文件夹。
4. 扩展性预留：为拖拽移动书签、文件夹右键菜单预留事件接口。

## 2. 现状分析

### 2.1 现有架构

```
tabIndex.vue
  └── BookmarkPanel.vue          ← 主面板（搜索、排序、分页、卡片列表）
        ├── BookmarkCard.vue     ← 单个书签卡片（标题、面包屑路径、标签）
        ├── NewBookmarkDrawer.vue
        └── ChromeKits.js        ← Chrome API 封装
              └── IndexedDbKits.js  ← 标签 IndexedDB 操作
```

### 2.2 关键源码分析

**BookmarkPanel.vue** 当前状态管理：

> **证据**: `view/BookmarkPanel.vue:85-120`
>
> ```javascript
> data() {
>   return {
>     searchText: "",
>     bookmarksPageList: [],      // 当前展示的书签卡片列表
>     bookmarksDirs: [{ id: 0, title: "全部书签" }],
>     pageIndex: 0, pageSize: 40,
>     filter: { type: "all", tag: "博客", dirId: "" },  // dirId 已存在但未被 loadPage 使用
>     sort: "asc", sortKeys: ["asc"],
>     canLoad: true,
>   };
> }
> ```

**BookmarkPanel.vue** 现有加载逻辑：

> **证据**: `view/BookmarkPanel.vue:185-200`
>
> ```javascript
> loadPage() {
>   NProgress.start();
>   this.pageIndex += 1;
>   chromeKits.getBookmarksWithPage(this.pageIndex, this.pageSize, this.sort)
>     .then((bookmarks) => {
>       this.bookmarksPageList = [...this.bookmarksPageList, ...bookmarks];
>       NProgress.done();
>     });
> }
> ```

- `loadPage()` 始终加载**全部**书签并分页，未使用 `filter.dirId`。
- `quickselect-wrapper` 已隐藏（`v-if="false"`），其内的文件夹分页逻辑废弃。

**BookmarkPanel.vue** 搜索逻辑：

> **证据**: `view/BookmarkPanel.vue:135-165`
>
> ```javascript
> onSearchSubmit() {
>   const text = this.searchText;
>   if (text === "") { this.pageIndex = 0; this.bookmarksPageList = []; this.loadPage(); return; }
>   else if (this.searchTextIsTag()) { /* 标签搜索 */ }
>   else if (this.searchTextIsNoTag()) { /* 无标签搜索 */ }
>   else { /* 名称搜索：chromeKits.searchBookmarks(text) */ }
> }
> ```

- 搜索时直接覆盖 `bookmarksPageList`，不使用分页。
- 搜索为空时回退到 `loadPage()` 全部加载。

**BookmarkCard.vue** 文件夹路径获取：

> **证据**: `view/BookmarkCard.vue:130-145`
>
> ```javascript
> async getDir() {
>   var cusorInfo = this.info;
>   this.dirs = [];
>   while (cusorInfo.parentId) {
>     this.dirs.push(cusorInfo.title);
>     cusorInfo = await chromeKits.getById(cusorInfo.parentId);
>     cusorInfo = cusorInfo[0];
>   }
>   this.dirs = this.dirs.reverse().slice(0, this.dirs.length - 1);
> }
> ```

- 每个卡片独立通过 `chrome.bookmarks.get` 向上递归查询父级文件夹，效率低且已造成 N+1 查询。
- 树状目录功能实施后，可通过在数据层一次性构建父子映射来优化（当前设计暂不改动 BookmarkCard，保持兼容）。

**ChromeKits.js** 树解析方法：

> **证据**: `utils/ChromeKits.js:130-140`
>
> ```javascript
> _explanTree(tree, bookmarkIds, dirIds) {
>   if(!tree) { return; }
>   tree.forEach(item => {
>     if (item.url) {
>       bookmarkIds.push(item.id);
>     } else {
>       dirIds.push(item.id);
>       this._explanTree(item.children, bookmarkIds, dirIds);
>     }
>   });
> }
> ```

- `_explanTree` 仅用于递归收集 `bookmarkIds` 与 `dirIds`，**不保留层级关系**。
- 需要新增一个保留层级的树转换方法。

### 2.3 现有数据流

```
chrome.bookmarks.getTree() ──► ChromeKits._explanTree ──► 扁平 ID 列表
                                              │
                                              ▼
                     chrome.bookmarks.get(idsPage) ──► bookmarksPageList
                                              │
                                              ▼
                         IndexedDbKits.queryItemTags ──► 附加 tags
```

**问题识别**：
1. `filter.dirId` 已定义但从未参与查询，属于未完成的文件夹筛选逻辑。
2. 无树形数据缓存，每次 `_explanTree` 都从 Chrome API 重建。
3. 滚动分页（`registLoadPageEvent`）仅适用于全局加载，不支持按文件夹分页。

### 2.4 技术债务

> **证据**: `view/BookmarkPanel.vue:245-265`
>
> ```javascript
> loadTagsOfBookmarkItem() {
>   this.bookmarksPageList.forEach((item) => {
>     const store = self.getStore();
>     store.index("itemId").getAll(itemId).onsuccess = function (event) {
>       // ...
>     };
>   });
> }
> ```

- 标签加载仍使用原生 IndexedDB API（非 Dexie），与 `IndexedDbKits` 中的 Dexie 封装并存。本次设计**不改动**此部分，保持现状。

---

## 3. 技术方案

### 3.1 整体架构

采用**左树右内容**的双栏布局：

```
┌─────────────────────────────────────────────────────┐
│  BookmarkPanel                                      │
│  ┌──────────────┬─────────────────────────────────┐ │
│  │ BookmarkTree │  Header (搜索 + 排序 + 子文件夹) │ │
│  │              ├─────────────────────────────────┤ │
│  │  - 全部书签  │  bookmarks-items-wrapper        │ │
│  │  - 书签栏    │  ┌─────┐ ┌─────┐ ┌─────┐       │ │
│  │  - 文件夹 A  │  │Card │ │Card │ │Card │       │ │
│  │    - 子夹A1  │  └─────┘ └─────┘ └─────┘       │ │
│  │  - 文件夹 B  │  ...                            │ │
│  │              │                                 │ │
│  └──────────────┴─────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### 3.2 组件职责划分

| 组件 | 状态 | 职责 |
|------|------|------|
| `BookmarkPanel.vue` | 修改 | 布局容器；管理搜索/排序/树选中状态；分发数据加载；协调左右栏联动。 |
| `BookmarkTree.vue` | 新增 | 纯展示组件；封装 `a-tree`；接收 `treeData`/`selectedKeys`/`expandedKeys`；抛出 `select`/`expand`/`rightClick`/`drop` 事件。 |
| `BookmarkCard.vue` | 无修改 | 保持现有逻辑不变。 |
| `ChromeKits.js` | 修改 | 新增树结构转换、按文件夹获取书签、获取子文件夹方法。 |

### 3.3 树形数据获取与转换

Chrome `getTree()` 原始数据结构：

> **证据**: Chrome Bookmarks API 文档及 `_explanTree` 对 `item.children` 的访问
>
> ```javascript
> // 原始节点
> { id: "1", title: "书签栏", url: undefined, children: [...] }
> { id: "12", title: "某书签", url: "https://...", parentId: "1" }
> ```

Ant Design Vue `a-tree` 需要的 `treeData` 结构：

```typescript
interface TreeNode {
  title: string;
  key: string;
  children?: TreeNode[];
  isLeaf?: boolean;
}
```

**转换策略**：

1. 在 `ChromeKits.js` 中新增 `getBookmarkTreeData()`，调用 `chrome.bookmarks.getTree()` 后将原始节点映射为 `treeData` 格式。
2. 过滤掉顶层根节点（Chrome 返回的虚拟根 `"0"`），将其子节点挂到人工根节点 `"全部书签"` 下。
3. 仅保留**文件夹节点**（`!item.url`）作为树节点，书签节点不显示在目录树中。

> **假设**: 树形目录仅展示文件夹，不展示具体书签叶子节点。
> **理由**: 需求描述明确为"文件夹层级"导航，且右侧内容区已展示书签卡片。若树中混合展示书签，会导致左右重复且树体积膨胀。

### 3.4 内容区联动逻辑

**文件夹选中 → 加载书签**：

1. 用户点击树节点，`BookmarkPanel` 记录 `selectedTreeKeys`。
2. 若选中 `"all"`（全部书签），调用现有 `loadPage()` 逻辑加载全局书签。
3. 若选中具体文件夹 `dirId`，调用 `ChromeKits.getBookmarksByFolderId(dirId, sort)`：
   - 内部使用 `chrome.bookmarks.getChildren(dirId)` 获取直接子项；
   - 过滤出 `url !== undefined` 的项（仅书签，不含子文件夹）；
   - 按当前 `sort` 排序；
   - 通过 `IndexedDbKits.queryItemTags` 附加标签；
   - 返回完整列表。
4. `BookmarkPanel` 将结果写入 `bookmarksPageList`，**不再分页**（文件夹内书签数量通常远小于总量，且 Chrome `getChildren` 不支持原生分页）。
5. 若该文件夹还有子文件夹，提取并在内容区顶部展示为快捷入口（面包屑/子文件夹栏）。

**滚动加载拦截（`registLoadPageEvent` 改造）**：

> **证据**: `view/BookmarkPanel.vue:243-261`
>
> ```javascript
> registLoadPageEvent() {
>   // ... 滚动判定 ...
>   if (this.bookmarksPageList.length > 0 && this.canLoad) {
>     if (!this.searchText && !this.searchTextIsTag() && !this.searchTextIsNoTag()) {
>       this.loadPage();
>     }
>   }
> }
> ```

在现有拦截逻辑（非搜索态才触发 `loadPage`）基础上，**增加文件夹视图拦截**：仅当 `selectedTreeKeys[0] === 'all'` 时才允许调用 `loadPage()`。若用户已选中具体文件夹（`selectedTreeKeys[0] !== 'all'`）且非搜索态，滚动事件**不得**触发全局 `loadPage()`，避免混入全部书签。

改造后判定条件伪代码：
```
if (非搜索态 && selectedTreeKeys[0] === 'all' && 滚动到底) {
  loadPage(); // 全局分页
} else {
  // 文件夹视图：不执行任何加载，已一次性加载完毕
}
```

**子文件夹快捷入口**：

- 新增 `subFolders` 数组，存放当前选中文件夹的直接子文件夹。
- 在 `bookmarks-items-wrapper` 上方渲染横向子文件夹标签栏，点击后相当于选中对应树节点。

### 3.5 搜索与排序的分发逻辑

**状态判定**：

```
isSearching = searchText !== "" && !searchTextIsTag() && !searchTextIsNoTag()
            || searchText startsWith("#") || searchText === "!#"
```

即：任何非空的搜索文本都视为搜索态。

**搜索态行为**：

1. **内容区**：忽略 `selectedTreeKeys`，展示全部匹配结果（保持现有 `onSearchSubmit` 逻辑不变）。
2. **树形栏**：保持可见，当前选中节点不变，但高亮包含搜索结果的文件夹节点（可选，通过 `filterTreeNode` 实现）。
3. 搜索清空后，自动回退到树选中节点对应的内容展示。

> **假设**: 搜索高亮树节点采用 Ant Design Vue `filterTreeNode` 属性，仅视觉高亮，不改变展开/选中状态。
> **理由**: `filterTreeNode` 是官方支持的高亮搜索匹配节点的方式，改动最小。

**`onSearchSubmit` 分发逻辑（重点改造）**：

> **证据**: `view/BookmarkPanel.vue:145-170`
>
> ```javascript
> onSearchSubmit() {
>   const text = this.searchText;
>   if (text === "") {
>     this.pageIndex = 0;
>     this.bookmarksPageList = [];
>     this.loadPage(); // 当前固定回退全局加载
>     return;
>   }
>   // ... 标签/无标签/名称搜索 ...
> }
> ```

- **清空搜索（`text === ""`）**：不可固定调用 `loadPage()`。需检查 `selectedTreeKeys[0]`：
  - 若为 `'all'`：调用 `initPageInfo(); loadPage();` 回退到全局全部书签分页视图。
  - 若为非 `'all'` 的文件夹 ID：调用 `loadFolderBookmarks(selectedTreeKeys[0])` 回退到当前选中文件夹视图，保持 `pageIndex` 等分页状态干净（文件夹视图不分页）。
- **非空搜索**：保持现有搜索逻辑，设置 `isSearching = true`，直接覆盖 `bookmarksPageList`，忽略树筛选。

**`onSortChange` 分发逻辑（重点改造）**：

> **证据**: `view/BookmarkPanel.vue:284-290`
>
> ```javascript
> onSortChange(e) {
>   this.sort = e.key;
>   this.sortKeys[0] = e.key;
>   this.onSearchSubmit(); // 当前固定调用搜索回退
> }
> ```

排序变更后，需根据当前所处视图分发重载，而非固定调用 `onSearchSubmit()`：

1. **搜索/标签筛选态**（`isSearching || searchTextIsTag() || searchTextIsNoTag()`）：调用 `onSearchSubmit()`，让现有搜索逻辑按新 `sort` 重新查询并排序结果。
2. **全局全部书签视图**（`selectedTreeKeys[0] === 'all'` 且非搜索态）：调用 `initPageInfo(); loadPage();`。`initPageInfo` 重置分页参数并清空列表，随后 `loadPage` 按新 `sort` 加载第 1 页全局书签。
3. **文件夹视图**（`selectedTreeKeys[0] !== 'all'` 且非搜索态）：清空 `bookmarksPageList = []`，调用 `loadFolderBookmarks(selectedTreeKeys[0])`。`loadFolderBookmarks` 内部使用最新 `this.sort` 对 `getChildren` 结果排序，实现文件夹内书签的即时重排。

分发决策伪代码：
```
onSortChange(sortKey) {
  更新 this.sort = sortKey
  if (处于搜索态) {
    onSearchSubmit()
  } else if (selectedTreeKeys[0] === 'all') {
    initPageInfo()
    loadPage()
  } else {
    bookmarksPageList = []
    loadFolderBookmarks(selectedTreeKeys[0])
  }
}
```

### 3.6 双栏布局 CSS 方案

**DOM 层级关系**：

在 `bookmark-wapper` 内部新增一层布局容器 `bookmark-layout`，将左侧 `BookmarkTree` 与右侧原有 `bookmark-content-wrapper` 并列为同级 flex item，而非将树嵌入 `bookmark-content-wrapper` 内部。

```
bookmark-wapper
  └── bookmark-layout                    ← 新增 flex 容器，承担居中职责
        ├── bookmark-tree-panel          ← BookmarkTree 根节点
        └── bookmark-content-wrapper     ← 原有内容区，去除独立 margin
```

**宽度分配策略**：

> **证据**: `view/BookmarkPanel.vue:336-343`
>
> ```css
> .bookmark-wapper .bookmark-content-wrapper {
>   width: 70%;
>   margin: 0 auto;
>   min-width: 600px;
> }
> ```

1. **外层容器 `bookmark-layout`**：承接原有 `bookmark-content-wrapper` 的 `width: 70%; margin: 0 auto;`，确保整体双栏区域仍相对于视口居中。同时提高 `min-width` 至 `820px`（原内容区最小 600px + 树栏 220px），防止左侧树栏挤压后内容区过小。
2. **左侧树栏 `bookmark-tree-panel`**：固定宽度 `220px`，`flex-shrink: 0`，高度随内容或视口滚动自适应。内部树节点过多时自身可纵向滚动，不影响右侧内容区滚动。
3. **右侧内容区 `bookmark-content-wrapper`**：移除原有的 `width: 70%; margin: 0 auto`，改为 `flex: 1`，自适应剩余宽度。保留内部元素的原有响应式行为（如搜索框居中、卡片网格布局）。

```css
.bookmark-layout {
  display: flex;
  width: 70%;
  margin: 0 auto;
  min-width: 820px;
}
.bookmark-tree-panel {
  width: 220px;
  flex-shrink: 0;
  margin-right: 16px;
  padding-top: 40px; /* 与右侧 header padding 对齐 */
}
.bookmark-content-wrapper {
  flex: 1;
  /* 移除 width 与 margin，由父级 bookmark-layout 统管居中 */
}
```

**滚动隔离**：右侧 `bookmark-content-wrapper` 本身不独立滚动，页面级滚动仍由 `#app` 容器驱动（与现有 `registLoadPageEvent` 监听 `#app` 保持一致）。左侧树栏若超出可视高度，开启 `overflow-y: auto`，实现局部滚动，避免双滚动条冲突。

### 3.7 扩展性设计（预留接口）

**拖拽移动书签（预留）**：

- `BookmarkTree.vue` 开启 `a-tree` 的 `draggable` 与 `allowDrop`（仅允许拖放到文件夹节点）。
- `BookmarkPanel` 监听 `BookmarkTree` 的 `@drop` 事件，事件参数包含 `dragNode`（被拖书签）与 `node`（目标文件夹）。
- 预留方法签名：
  ```typescript
  moveBookmark(bookmarkId: string, targetFolderId: string): Promise<void>
  ```
- **风险**: Chrome `chrome.bookmarks.move` 需要 `bookmarks` 权限（已有），但拖拽操作需考虑跨层级移动的异步反馈与错误处理；另外 `a-tree` 的拖拽 API 与自定义卡片拖拽（从右侧拖向左侧）需额外处理 DOM 事件。

**文件夹右键菜单（预留）**：

- `BookmarkTree.vue` 监听 `a-tree` 的 `@rightClick` 事件，向外抛出 `folder-right-click` 事件。
- `BookmarkPanel` 预留处理方法：
  ```typescript
  onFolderRightClick({ event, node }): void
  ```
- **风险**: 新建/重命名/删除文件夹涉及 Chrome Bookmarks API 的写权限，误操作可能导致用户数据丢失；需二次确认。当前设计仅预留事件接口，不实现菜单 UI。

---

## 4. 接口定义

### 4.1 新增组件：BookmarkTree.vue

**Props**：

```typescript
interface BookmarkTreeProps {
  treeData: TreeNode[];           // 树形数据
  selectedKeys: string[];         // 受控选中项
  expandedKeys: string[];         // 受控展开项
  isDarkModel: boolean;           // 暗色主题
  // 预留
  draggable?: boolean;            // 是否可拖拽，默认 false
}
```

**Events**：

```typescript
interface BookmarkTreeEvents {
  select(selectedKeys: string[], info: { node: any, selected: boolean }): void;
  expand(expandedKeys: string[]): void;
  rightClick({ event: MouseEvent, node: any }): void;   // 预留
  drop({ event: DragEvent, node: any, dragNode: any, dragNodesKeys: string[] }): void; // 预留
}
```

### 4.2 ChromeKits.js 新增方法

```javascript
// 获取格式化后的树形数据（供 a-tree 使用）
// 根节点 key 为 "all"，仅包含文件夹节点
getBookmarkTreeData(): Promise<TreeNode[]>

// 获取指定文件夹下的直接书签（不含子文件夹）
// 返回结果已附加 IndexedDB 标签
getBookmarksByFolderId(folderId: string, sort: "asc"|"desc"): Promise<BookmarkItem[]>

// 获取指定文件夹下的直接子文件夹
getSubFolders(folderId: string): Promise<{ id: string, title: string }[]>
```

### 4.3 BookmarkPanel.vue 新增/修改方法

```javascript
// data 新增字段
selectedTreeKeys: ["all"];      // 默认选中全部书签
expandedKeys: [];                // 展开的节点
bookmarkTreeData: [];            // 树数据缓存
subFolders: [];                  // 当前选中文件夹的子文件夹
isSearching: false;              // 是否处于搜索状态

// methods 新增/修改
loadTreeData(): void             // 初始化时加载树数据并缓存
onTreeSelect(selectedKeys, info): void   // 树节点选择回调
onTreeExpand(expandedKeys): void         // 树展开回调
loadFolderBookmarks(folderId): void      // 加载指定文件夹书签
updateSubFolders(folderId): void         // 更新子文件夹快捷入口

// methods 关键改造
registLoadPageEvent(): void      // 滚动加载事件，增加文件夹视图拦截
onSearchSubmit(): void           // 清空搜索时按 selectedTreeKeys 分发回退
onSortChange(e): void            // 排序变更时按搜索态/全局视图/文件夹视图分发重载
```

---

## 5. 数据模型

### 5.1 树节点数据结构

```typescript
interface TreeNode {
  title: string;           // 文件夹名称
  key: string;             // 文件夹 ID（字符串）或 "all"
  children?: TreeNode[];   // 子文件夹
  isLeaf?: boolean;        // 是否为叶子文件夹（无子文件夹）
}
```

### 5.2 Chrome 原始节点映射

| Chrome API 字段 | TreeNode 字段 | 说明 |
|----------------|---------------|------|
| `item.id` | `key` | ID 转为字符串 |
| `item.title` | `title` | 文件夹名称 |
| `item.children` | `children` | 过滤 url 节点后递归映射 |
| — | `isLeaf` | 映射时根据 `children` 中是否含文件夹判断 |

### 5.3 状态机

```
[初始加载]
    │
    ▼
┌──────────────┐     点击树节点      ┌──────────────┐
│  全部书签视图  │ ─────────────────► │  文件夹视图   │
│ (loadPage)   │ ◄───────────────── │(folder load) │
└──────────────┘     点击"全部书签"   └──────────────┘
    │
    │ 输入搜索词
    ▼
┌──────────────┐     清空搜索        ┌──────────────┐
│   搜索视图    │ ─────────────────► │ 回退前一视图  │
│(search/tag)  │                    │ (全部/文件夹) │
└──────────────┘                    └──────────────┘
```

---

## 6. 风险评估

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| `chrome.bookmarks.getChildren` 返回数量不可控，大文件夹可能卡顿 | 中 | 文件夹视图不分页，但先按常见场景评估；若文件夹超大，可后续增加虚拟滚动或分页。 |
| 树数据缓存与 Chrome 书签实际结构不同步 | 中 | 当前设计在 `created()` 中一次性加载树数据。书签变更后需刷新页面才能同步，属于可接受范围（原全局加载同样如此）。 |
| 暗色主题下 `a-tree` 样式冲突 | 低 | 项目已有大量 `.bookmark-dark` 覆盖样式，按现有模式对 `.ant-tree` 及相关类增加暗色覆盖即可。 |
| 拖拽功能预留接口与实际 `a-tree` drop 事件语义不符 | 低 | 预留阶段仅声明事件转发，不实现具体逻辑；后续实现时再细化。 |
| `BookmarkPanel` 布局从单栏改为双栏，可能影响现有响应式 | 中 | 原布局 `width: 70%; margin: 0 auto`。改为双栏后左侧树固定宽度（如 240px），右侧内容区自适应。需确保最小宽度 `min-width` 不被破坏。 |

---

## 7. 测试策略

### 7.1 功能测试点

1. **树形展示**：首次进入书签面板，左侧树是否正确展示"全部书签"及其下 Chrome 文件夹层级。
2. **展开/收起**：点击展开图标，子文件夹是否正常显示；再次点击是否收起。
3. **选中联动**：点击不同文件夹，右侧是否仅展示该文件夹内书签；卡片样式、标签、排序是否正常。
4. **全部书签**：选中"全部书签"节点，是否回退到原有全局分页加载逻辑。
5. **子文件夹入口**：选中包含子文件夹的节点，右侧顶部是否出现子文件夹快捷入口；点击快捷入口是否联动树选中。
6. **搜索忽略树筛选**：输入搜索词后，是否展示全部匹配结果；清空搜索后是否回到之前选中的文件夹视图。
7. **排序一致性**：文件夹视图下，升序/降序切换是否生效。
8. **暗色主题**：切换暗色主题后，树组件文字、背景、选中态是否正常。

### 7.2 边界条件

- 空文件夹：选中空文件夹，右侧展示空白，无报错。
- 深层嵌套：Chrome 书签嵌套较深时，树是否能正常渲染（Ant Design Vue Tree 默认支持）。
- 快速切换：连续点击不同文件夹，异步加载是否因竞态导致内容错乱（需以最后一次选中为准）。

---

## 8. 文件修改清单

### 8.1 新增文件

| 文件 | 说明 |
|------|------|
| `view/BookmarkTree.vue` | 树形目录组件，封装 `a-tree` |

### 8.2 修改文件

| 文件 | 修改内容 |
|------|----------|
| `view/BookmarkPanel.vue` | 1. 引入 `BookmarkTree` 组件；2. 模板结构改为左右双栏；3. 增加树相关 data 字段与事件处理；4. `loadPage`/`onSearchSubmit` 增加搜索态与文件夹态分支；5. 暗色样式覆盖新增 `.bookmark-dark .ant-tree-*` 规则。 |
| `utils/ChromeKits.js` | 1. 新增 `getBookmarkTreeData()`；2. 新增 `getBookmarksByFolderId(folderId, sort)`；3. 新增 `getSubFolders(folderId)`。 |

---

## 9. 证据汇总

| 设计结论 | 证据类型 | 证据来源 |
|----------|----------|----------|
| 项目使用 Vue 3 + Ant Design Vue | 源码证据 | `entry/tabIndex.js:1-5` |
| 现有 `a-tree` 组件可用 | 文档证据 | [Ant Design Vue Tree 文档](https://www.antdv.com/components/tree-cn) |
| `filter.dirId` 已存在但未使用 | 源码证据 | `view/BookmarkPanel.vue:103` |
| `_explanTree` 仅收集 ID，不保留层级 | 源码证据 | `utils/ChromeKits.js:130-140` |
| 滚动分页逻辑基于全局 ID 列表 | 源码证据 | `utils/ChromeKits.js:25-45` |
| `BookmarkCard` 独立查询父级路径 | 源码证据 | `view/BookmarkCard.vue:130-145` |
| 暗色主题通过 `.bookmark-dark` 覆盖实现 | 源码证据 | `view/BookmarkPanel.vue:340-400` |
| 标签体系基于 IndexedDB（Dexie + 原生 API 混用） | 源码证据 | `utils/IndexedDbKits.js` + `view/BookmarkPanel.vue:245-265` |

---

## 10. 核心伪代码

### 10.1 registLoadPageEvent 改造逻辑

```javascript
function registLoadPageEvent() {
  const scrollTop = document.querySelector("#app").scrollTop;
  const clientHeight = document.documentElement.clientHeight;
  const scrlllHeight = document.querySelector("#app").scrollHeight;
  if (scrollTop + clientHeight + 200 >= scrlllHeight) {
    if (this.bookmarksPageList.length > 0 && this.canLoad) {
      // 改造点：增加 selectedTreeKeys[0] === 'all' 判定
      if (!this.searchText && !this.searchTextIsTag() && !this.searchTextIsNoTag()
          && this.selectedTreeKeys[0] === 'all') {
        this.loadPage();      // 仅全局全部书签视图允许滚动加载
        this.canLoad = false;
        setTimeout(() => { this.canLoad = true; }, 2000);
      }
      // 文件夹视图下：此处不执行任何加载，已一次性加载完毕
    }
  }
}
```

### 10.2 onSearchSubmit 与 onSortChange 分发逻辑

```javascript
function onSearchSubmit() {
  this.alert.show = false;
  const text = this.searchText;
  if (text === "") {
    this.isSearching = false;
    this.pageIndex = 0;
    this.bookmarksPageList = [];
    if (this.selectedTreeKeys[0] === 'all') {
      this.loadPage();                         // 回退到全局全部书签
    } else {
      this.loadFolderBookmarks(this.selectedTreeKeys[0]); // 回退到当前文件夹
    }
    return;
  }
  // ... 标签/无标签/名称搜索保持现有逻辑不变 ...
  this.isSearching = true;
}

function onSortChange(e) {
  this.sort = e.key;
  this.sortKeys[0] = e.key;
  if (this.isSearching || this.searchTextIsTag() || this.searchTextIsNoTag()) {
    this.onSearchSubmit();                     // 搜索态：按当前条件重查
  } else if (this.selectedTreeKeys[0] === 'all') {
    this.initPageInfo();
    this.loadPage();                           // 全局视图：重置分页重载
  } else {
    this.bookmarksPageList = [];
    this.loadFolderBookmarks(this.selectedTreeKeys[0]); // 文件夹视图：重排加载
  }
}
```

### 10.3 ChromeKits.getBookmarkTreeData

```javascript
function getBookmarkTreeData() {
  return chrome.bookmarks.getTree().then(tree => {
    // tree[0] 为 Chrome 虚拟根节点
    const rootChildren = tree[0].children || [];
    return [{
      title: '全部书签',
      key: 'all',
      children: rootChildren.map(child => transformDirNode(child))
    }];
  });
}

function transformDirNode(node) {
  if (node.url) return null; // 树中只保留文件夹
  const children = (node.children || [])
    .map(child => transformDirNode(child))
    .filter(Boolean);
  return {
    title: node.title,
    key: String(node.id),
    children: children.length > 0 ? children : undefined,
    isLeaf: children.length === 0
  };
}
```

### 10.3 ChromeKits.getBookmarksByFolderId

```javascript
function getBookmarksByFolderId(folderId, sort = 'asc') {
  return chrome.bookmarks.getChildren(folderId).then(children => {
    const bookmarks = children.filter(item => item.url);
    bookmarks.sort(sortFunc(sort));
    const tagPromises = bookmarks.map(item => IndexedDbKits.queryItemTags(item));
    return Promise.all(tagPromises).then(() => bookmarks);
  });
}
```

### 10.5 BookmarkPanel 加载决策

```javascript
function reloadContent() {
  if (isSearching()) {
    // 保持现有搜索逻辑，忽略树选中
    onSearchSubmit();
  } else if (selectedTreeKeys[0] === 'all') {
    initPageInfo();
    loadPage(); // 原有全局分页
  } else {
    loadFolderBookmarks(selectedTreeKeys[0]);
    updateSubFolders(selectedTreeKeys[0]);
  }
}
```

---

## 11. 产物

- 设计文档：`.fixer/design.md`
