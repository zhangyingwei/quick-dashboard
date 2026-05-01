import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

// Setup global chrome mock with deep nesting before importing ChromeKits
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
              {
                id: '11',
                title: 'Level2',
                children: [
                  {
                    id: '111',
                    title: 'Level3',
                    children: [
                      {
                        id: '1111',
                        title: 'Level4',
                        children: [
                          {
                            id: '11111',
                            title: 'Level5',
                            children: [
                              { id: 'b1', title: 'DeepBookmark', url: 'https://deep.example.com' }
                            ]
                          }
                        ]
                      }
                    ]
                  }
                ]
              },
              { id: '10', title: '书签1', url: 'https://example.com/1' }
            ]
          }
        ]
      }
    ],
    getChildren: async (folderId) => {
      const data = {
        '1': [
          { id: '11', title: 'Level2', children: [{ id: '111', title: 'Level3', children: [] }] },
          { id: '10', title: '书签1', url: 'https://example.com/1' }
        ],
        '11': [
          { id: '111', title: 'Level3', children: [{ id: '1111', title: 'Level4', children: [] }] }
        ],
        '111': [
          { id: '1111', title: 'Level4', children: [{ id: '11111', title: 'Level5', children: [] }] }
        ],
        '1111': [
          { id: '11111', title: 'Level5', children: [] }
        ],
        '11111': [
          { id: 'b1', title: 'DeepBookmark', url: 'https://deep.example.com' }
        ],
        '99': [], // empty folder
      };
      return data[folderId] || [];
    },
    get: async (ids) => {
      const allItems = [
        { id: '10', title: '书签1', url: 'https://example.com/1' },
        { id: 'b1', title: 'DeepBookmark', url: 'https://deep.example.com' },
      ];
      return allItems.filter(item => ids.includes(item.id));
    },
  },
  storage: {
    local: {
      get: (keys, callback) => callback({}),
      set: (items, callback) => callback && callback(),
    }
  }
};

const { default: chromeKits } = await import('../utils/ChromeKits.js');

describe('ChromeKits Deep Nesting & Edge Behavior', () => {
  describe('getBookmarkTreeData with 4+ levels', () => {
    it('should preserve hierarchy through 5 levels of folders', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      const root = tree[0];
      assert.strictEqual(root.key, 'all');
      const level1 = root.children.find(c => c.title === '书签栏');
      assert.ok(level1, 'Level1 书签栏 must exist');
      const level2 = level1.children.find(c => c.title === 'Level2');
      assert.ok(level2, 'Level2 must exist');
      const level3 = level2.children.find(c => c.title === 'Level3');
      assert.ok(level3, 'Level3 must exist');
      const level4 = level3.children.find(c => c.title === 'Level4');
      assert.ok(level4, 'Level4 must exist');
      const level5 = level4.children.find(c => c.title === 'Level5');
      assert.ok(level5, 'Level5 must exist');
    });

    it('should mark isLeaf=true only for folders with no sub-folders', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      const root = tree[0];
      const level1 = root.children.find(c => c.title === '书签栏');
      assert.strictEqual(level1.isLeaf, false, '书签栏 has sub-folders');
      const level2 = level1.children.find(c => c.title === 'Level2');
      assert.strictEqual(level2.isLeaf, false, 'Level2 has sub-folders');
      const level3 = level2.children.find(c => c.title === 'Level3');
      assert.strictEqual(level3.isLeaf, false, 'Level3 has sub-folders');
      const level4 = level3.children.find(c => c.title === 'Level4');
      assert.strictEqual(level4.isLeaf, false, 'Level4 has sub-folders');
      const level5 = level4.children.find(c => c.title === 'Level5');
      assert.strictEqual(level5.isLeaf, true, 'Level5 is a leaf folder');
    });

    it('should not contain any bookmark leaf nodes with url', async () => {
      const tree = await chromeKits.getBookmarkTreeData();
      const hasUrl = (nodes) => {
        for (const n of nodes || []) {
          if (n.url !== undefined) return true;
          if (n.children && hasUrl(n.children)) return true;
        }
        return false;
      };
      assert.strictEqual(hasUrl(tree), false, 'tree must not contain url nodes');
    });
  });

  describe('getBookmarksByFolderId empty state', () => {
    it('should return empty array for empty folder without throwing', async () => {
      const bookmarks = await chromeKits.getBookmarksByFolderId('99', 'asc');
      assert.ok(Array.isArray(bookmarks), 'result must be an array');
      assert.strictEqual(bookmarks.length, 0, 'empty folder must return 0 bookmarks');
    });

    it('should return empty array for leaf folder containing no bookmarks', async () => {
      // Folder 11111 only contains a bookmark according to mock, but if filtered out...
      // Actually getChildren for 11111 returns the bookmark
      // Let's test a truly empty folder
      const bookmarks = await chromeKits.getBookmarksByFolderId('1111', 'asc');
      assert.ok(Array.isArray(bookmarks));
      // 1111 has Level5 as child, which is a folder, so 0 bookmarks
      assert.strictEqual(bookmarks.length, 0, 'folder with only sub-folders returns 0 bookmarks');
    });
  });

  describe('_transformDirNode deep behavior', () => {
    it('should recursively transform 4+ nested levels', () => {
      const raw = {
        id: '1',
        title: 'Root',
        children: [
          {
            id: '2',
            title: 'Child',
            children: [
              {
                id: '3',
                title: 'GrandChild',
                children: [
                  { id: '4', title: 'GreatGrandChild', children: [] }
                ]
              }
            ]
          }
        ]
      };
      const result = chromeKits._transformDirNode(raw);
      assert.ok(result, 'must return a node');
      assert.strictEqual(result.children.length, 1);
      assert.strictEqual(result.children[0].children.length, 1);
      assert.strictEqual(result.children[0].children[0].children.length, 1);
      assert.strictEqual(result.children[0].children[0].children[0].title, 'GreatGrandChild');
      assert.strictEqual(result.children[0].children[0].children[0].isLeaf, true);
    });
  });
});
