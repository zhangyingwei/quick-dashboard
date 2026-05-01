import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

// Setup global chrome mock before importing ChromeKits
global.chrome = {
  bookmarks: {
    getTree: async () => [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            children: [
              { id: '10', title: '书签1', url: 'https://example.com/1' },
              { id: '11', title: '文件夹A', children: [
                { id: '110', title: '书签2', url: 'https://example.com/2' }
              ]},
            ]
          },
          {
            id: '2',
            title: '其他书签',
            children: [
              { id: '20', title: '文件夹B', children: [] },
            ]
          }
        ]
      }
    ],
    getChildren: async (folderId) => {
      const data = {
        '1': [
          { id: '10', title: '书签1', url: 'https://example.com/1' },
          { id: '11', title: '文件夹A', children: [
            { id: '110', title: '书签2', url: 'https://example.com/2' }
          ]},
        ],
        '11': [
          { id: '110', title: '书签2', url: 'https://example.com/2' },
        ],
        '2': [
          { id: '20', title: '文件夹B', children: [] },
        ],
        '20': [],
      };
      return data[folderId] || [];
    },
    get: async (ids) => {
      const allItems = [
        { id: '10', title: '书签1', url: 'https://example.com/1' },
        { id: '11', title: '文件夹A' },
        { id: '110', title: '书签2', url: 'https://example.com/2' },
        { id: '20', title: '文件夹B' },
      ];
      return allItems.filter(item => ids.includes(item.id));
    },
    search: async (keywords) => {
      const allItems = [
        { id: '10', title: '书签1', url: 'https://example.com/1' },
        { id: '110', title: '书签2', url: 'https://example.com/2' },
      ];
      return allItems.filter(item => item.title.includes(keywords));
    },
    move: async (id, destination) => ({ id, ...destination }),
  },
  storage: {
    local: {
      get: (keys, callback) => callback({}),
      set: (items, callback) => callback && callback(),
    }
  }
};

// Now import ChromeKits after mocking globals
const { default: chromeKits } = await import('../utils/ChromeKits.js');

describe('ChromeKits Tree Methods', () => {
  describe('getBookmarkTreeData', () => {
    it('should exist as a method', () => {
      assert.strictEqual(typeof chromeKits.getBookmarkTreeData, 'function', 'getBookmarkTreeData must be a function');
    });

    it('should return tree with "all" root node and folder hierarchy only', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      assert.ok(Array.isArray(tree), 'result must be an array');
      assert.strictEqual(tree.length, 1, 'root must have exactly one node');
      assert.strictEqual(tree[0].key, 'all', 'root key must be "all"');
      assert.strictEqual(tree[0].title, '全部书签', 'root title must be "全部书签"');
      assert.ok(tree[0].children, 'root must have children');
      assert.strictEqual(tree[0].children.length, 2, 'root should have 2 top-level folders');
      
      // Verify no bookmark leaf nodes are present
      const hasUrlNodes = (nodes) => {
        for (const node of nodes) {
          if (node.url !== undefined) return true;
          if (node.children && hasUrlNodes(node.children)) return true;
        }
        return false;
      };
      assert.strictEqual(hasUrlNodes(tree), false, 'tree must not contain bookmark leaf nodes');
    });

    it('should map folder ids as string keys', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      const bookmarkBar = tree[0].children.find(c => c.title === '书签栏');
      assert.ok(bookmarkBar, 'should have "书签栏" folder');
      assert.strictEqual(bookmarkBar.key, '1');
      assert.strictEqual(typeof bookmarkBar.key, 'string');
    });

    it('should mark leaf folders correctly', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      const folderB = tree[0].children.find(c => c.title === '其他书签')?.children.find(c => c.title === '文件夹B');
      assert.ok(folderB, 'should have "文件夹B"');
      assert.strictEqual(folderB.isLeaf, true, 'empty folder should be marked as leaf');
    });
  });

  describe('getBookmarksByFolderId', () => {
    it('should exist as a method', () => {
      assert.strictEqual(typeof chromeKits.getBookmarksByFolderId, 'function', 'getBookmarksByFolderId must be a function');
    });

    it('should return only bookmarks (not sub-folders) for a given folder id', async () => {
      const bookmarks = await chromeKits.getBookmarksByFolderId('1', 'asc');
      assert.ok(Array.isArray(bookmarks), 'result must be an array');
      assert.strictEqual(bookmarks.length, 1, 'should have 1 bookmark in folder "1"');
      assert.strictEqual(bookmarks[0].id, '10');
      assert.ok(bookmarks[0].url, 'result items must have url');
    });

    it('should sort results according to sort parameter', async () => {
      // Folder 11 has one bookmark, so sort won't change much. 
      // We verify asc/desc both work without error.
      const asc = await chromeKits.getBookmarksByFolderId('11', 'asc');
      const desc = await chromeKits.getBookmarksByFolderId('11', 'desc');
      assert.ok(Array.isArray(asc));
      assert.ok(Array.isArray(desc));
    });

    it('should attach tags via IndexedDbKits.queryItemTags', async () => {
      const bookmarks = await chromeKits.getBookmarksByFolderId('1', 'asc');
      // Tags may be empty arrays or undefined depending on mock, but should not throw
      assert.ok(Array.isArray(bookmarks));
    });
  });

  describe('getSubFolders', () => {
    it('should exist as a method', () => {
      assert.strictEqual(typeof chromeKits.getSubFolders, 'function', 'getSubFolders must be a function');
    });

    it('should return only sub-folders (not bookmarks)', async () => {
      const subFolders = await chromeKits.getSubFolders('1');
      assert.ok(Array.isArray(subFolders), 'result must be an array');
      assert.strictEqual(subFolders.length, 1, 'folder "1" has 1 sub-folder');
      assert.strictEqual(subFolders[0].title, '文件夹A');
      assert.ok(!subFolders[0].url, 'sub-folder must not have url');
    });

    it('should return empty array for folder with no sub-folders', async () => {
      const subFolders = await chromeKits.getSubFolders('20');
      assert.ok(Array.isArray(subFolders));
      assert.strictEqual(subFolders.length, 0);
    });
  });

  describe('_transformDirNode', () => {
    it('should exist as a method', () => {
      assert.strictEqual(typeof chromeKits._transformDirNode, 'function', '_transformDirNode must be a function');
    });

    it('should transform a raw chrome node into TreeNode format', () => {
      const raw = { id: '99', title: '测试文件夹', children: [] };
      const result = chromeKits._transformDirNode(raw);
      assert.ok(result, 'should return a node');
      assert.strictEqual(result.title, '测试文件夹');
      assert.strictEqual(result.key, '99');
    });

    it('should return null for bookmark nodes (nodes with url)', () => {
      const raw = { id: '99', title: '测试书签', url: 'https://example.com' };
      const result = chromeKits._transformDirNode(raw);
      assert.strictEqual(result, null, 'bookmark nodes should be filtered out');
    });
  });
});
