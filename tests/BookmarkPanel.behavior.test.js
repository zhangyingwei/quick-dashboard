import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function extractVueComponent(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const scriptMatch = content.match(/<script>([\s\S]*?)<\/script>/);
  if (!scriptMatch) return null;

  let script = scriptMatch[1];
  script = script.replace(/import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];?/g, '');
  script = script.replace(/import\s+\S+\s+from\s+['"][^'"]+['"];?/g, '');
  script = script.replace(/import\s+['"][^'"]+['"];?/g, '');
  script = script.split('\n').filter(line => !line.trim().startsWith('import ')).join('\n');
  script = script.replace(/components:\s*\{[\s\S]*?\n\s*\},/, 'components: {},');
  script = script.replace('export default', 'const __componentDefinition =');

  const code = `
    const Logger = { debug() {}, error() {}, warn() {} };
    const NProgress = { start() {}, done() {} };
    const chromeKits = {};
    const IndexedDbKits = {};
    const ThemeKits = { isDarkTheme() { return false; } };
    ${script}
    return { component: __componentDefinition, mocks: { chromeKits, IndexedDbKits, NProgress, Logger } };
  `;

  const fn = new Function(code);
  return fn();
}

function createMockInstance(comp) {
  const data = comp.component.data ? comp.component.data() : {};
  const methods = comp.component.methods || {};
  const computed = comp.component.computed || {};

  const instance = {
    ...data,
    $emit() {},
    $notification: { open() {} },
    $refs: { newbookmarkdrawer: { onOpen() {} } },
    ...comp.mocks,
  };

  for (const [name, fn] of Object.entries(methods)) {
    instance[name] = fn.bind(instance);
  }

  for (const [name, getter] of Object.entries(computed)) {
    if (typeof getter === 'function') {
      Object.defineProperty(instance, name, { get: getter.bind(instance) });
    } else if (getter.get) {
      Object.defineProperty(instance, name, { get: getter.get.bind(instance) });
    }
  }

  return instance;
}

const comp = extractVueComponent(path.join(__dirname, '..', 'view', 'BookmarkPanel.vue'));

describe('BookmarkPanel Behavioral Tests', () => {
  it('component should exist and be extractable', () => {
    assert.ok(comp, 'BookmarkPanel.vue must exist and have a script block');
    assert.ok(comp.component, 'must have component definition');
    assert.ok(comp.component.methods, 'must have methods');
  });

  describe('onTreeSelect race condition protection', () => {
    it('should only write results from the final selected key after rapid switching', async () => {
      const instance = createMockInstance(comp);
      assert.ok(typeof instance.onTreeSelect === 'function', 'onTreeSelect must be defined');

      instance.mocks.chromeKits.getBookmarksByFolderId = (folderId, sort) =>
        new Promise(resolve => {
          setTimeout(() => {
            resolve([{ id: folderId, title: `Bookmark-${folderId}`, url: `https://${folderId}.com` }]);
          }, 30);
        });
      instance.mocks.chromeKits.getSubFolders = () => Promise.resolve([]);

      const p1 = instance.onTreeSelect(['1']);
      const p2 = instance.onTreeSelect(['2']);
      const p3 = instance.onTreeSelect(['3']);

      await Promise.all([p1, p2, p3]);

      assert.strictEqual(instance.selectedTreeKeys[0], '3', 'selectedTreeKeys must be the final selection');
      assert.ok(
        instance.bookmarksPageList.every(b => b.id === '3'),
        'bookmarksPageList must only contain results from the final selected folder'
      );
    });
  });

  describe('loadFolderBookmarks empty folder state', () => {
    it('should clear bookmarksPageList to empty array and not throw for empty folder', async () => {
      const instance = createMockInstance(comp);
      assert.ok(typeof instance.loadFolderBookmarks === 'function', 'loadFolderBookmarks must be defined');

      instance.bookmarksPageList = [{ id: 'old', title: 'Old' }];
      instance.mocks.chromeKits.getBookmarksByFolderId = () => Promise.resolve([]);

      await instance.loadFolderBookmarks('99');

      assert.ok(Array.isArray(instance.bookmarksPageList), 'bookmarksPageList must remain an array');
      assert.strictEqual(instance.bookmarksPageList.length, 0, 'bookmarksPageList must be empty');
    });
  });

  describe('registLoadPageEvent scroll behavior', () => {
    beforeEach(() => {
      global.document = {
        querySelector: (sel) => {
          if (sel === '#app') return { scrollTop: 1000, scrollHeight: 1200 };
          return null;
        },
        documentElement: { clientHeight: 500 }
      };
    });

    it('should NOT trigger loadPage when in folder view (selectedTreeKeys[0] !== "all")', () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['11'];
      instance.searchText = '';
      instance.bookmarksPageList = [{ id: '1' }];
      instance.canLoad = true;

      let loadPageCalled = false;
      instance.loadPage = function() { loadPageCalled = true; };

      instance.registLoadPageEvent();

      assert.strictEqual(loadPageCalled, false, 'loadPage must not be called in folder view');
    });

    it('should trigger loadPage when in all bookmarks view (selectedTreeKeys[0] === "all")', () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['all'];
      instance.searchText = '';
      instance.bookmarksPageList = [{ id: '1' }];
      instance.canLoad = true;

      let loadPageCalled = false;
      instance.loadPage = function() { loadPageCalled = true; };

      instance.registLoadPageEvent();

      assert.strictEqual(loadPageCalled, true, 'loadPage must be called in all bookmarks view');
    });

    it('should NOT trigger loadPage in search state regardless of selectedTreeKeys', () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['all'];
      instance.searchText = 'test query';
      instance.bookmarksPageList = [{ id: '1' }];
      instance.canLoad = true;

      let loadPageCalled = false;
      instance.loadPage = function() { loadPageCalled = true; };

      instance.registLoadPageEvent();

      assert.strictEqual(loadPageCalled, false, 'loadPage must not be called during search');
    });
  });

  describe('onSearchSubmit empty text dispatch', () => {
    it('should call loadPage when search is cleared in all bookmarks view', async () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['all'];
      instance.searchText = '';
      instance.isSearching = false;

      let loadPageCalled = false;
      let loadFolderCalled = false;
      instance.loadPage = function() { loadPageCalled = true; };
      instance.loadFolderBookmarks = function() { loadFolderCalled = true; };

      await instance.onSearchSubmit();

      assert.strictEqual(loadPageCalled, true, 'loadPage must be called for all bookmarks view');
      assert.strictEqual(loadFolderCalled, false, 'loadFolderBookmarks must not be called');
    });

    it('should call loadFolderBookmarks when search is cleared in folder view', async () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['11'];
      instance.searchText = '';
      instance.isSearching = false;

      let loadPageCalled = false;
      let loadFolderCalled = false;
      let loadFolderArg = null;
      instance.loadPage = function() { loadPageCalled = true; };
      instance.loadFolderBookmarks = function(id) { loadFolderCalled = true; loadFolderArg = id; };

      await instance.onSearchSubmit();

      assert.strictEqual(loadPageCalled, false, 'loadPage must not be called in folder view');
      assert.strictEqual(loadFolderCalled, true, 'loadFolderBookmarks must be called');
      assert.strictEqual(loadFolderArg, '11', 'loadFolderBookmarks must receive the selected folder id');
    });
  });

  describe('onSortChange dispatch across views', () => {
    it('should call onSearchSubmit when in search state', () => {
      const instance = createMockInstance(comp);
      instance.isSearching = true;
      instance.searchText = 'test';
      instance.selectedTreeKeys = ['all'];
      instance.sort = 'asc';
      instance.sortKeys = ['asc'];

      let onSearchCalled = false;
      instance.onSearchSubmit = function() { onSearchCalled = true; };

      instance.onSortChange({ key: 'desc' });

      assert.strictEqual(onSearchCalled, true, 'onSearchSubmit must be called in search state');
      assert.strictEqual(instance.sort, 'desc', 'sort must be updated');
    });

    it('should reset page and call loadPage when in all bookmarks view and not searching', () => {
      const instance = createMockInstance(comp);
      instance.isSearching = false;
      instance.searchText = '';
      instance.selectedTreeKeys = ['all'];
      instance.sort = 'asc';
      instance.sortKeys = ['asc'];
      instance.pageIndex = 3;
      instance.bookmarksPageList = [{ id: 'old' }];

      let initCalled = false;
      let loadPageCalled = false;
      instance.initPageInfo = function() { initCalled = true; this.pageIndex = 0; this.bookmarksPageList = []; };
      instance.loadPage = function() { loadPageCalled = true; };

      instance.onSortChange({ key: 'desc' });

      assert.strictEqual(initCalled, true, 'initPageInfo must be called');
      assert.strictEqual(loadPageCalled, true, 'loadPage must be called for all bookmarks view');
      assert.strictEqual(instance.sort, 'desc', 'sort must be updated');
    });

    it('should clear list and call loadFolderBookmarks when in folder view and not searching', () => {
      const instance = createMockInstance(comp);
      instance.isSearching = false;
      instance.searchText = '';
      instance.selectedTreeKeys = ['11'];
      instance.sort = 'asc';
      instance.sortKeys = ['asc'];
      instance.bookmarksPageList = [{ id: 'old' }];

      let loadFolderCalled = false;
      let loadFolderArg = null;
      instance.loadFolderBookmarks = function(id) { loadFolderCalled = true; loadFolderArg = id; };

      instance.onSortChange({ key: 'desc' });

      assert.strictEqual(instance.bookmarksPageList.length, 0, 'bookmarksPageList must be cleared');
      assert.strictEqual(loadFolderCalled, true, 'loadFolderBookmarks must be called');
      assert.strictEqual(loadFolderArg, '11', 'loadFolderBookmarks must receive the selected folder id');
      assert.strictEqual(instance.sort, 'desc', 'sort must be updated');
    });
  });

  describe('search clear returns to previous view', () => {
    it('should return to folder view after clearing search when a folder was selected', async () => {
      const instance = createMockInstance(comp);
      instance.selectedTreeKeys = ['11'];
      instance.searchText = '';
      instance.isSearching = false;

      let loadFolderCalled = false;
      let loadFolderArg = null;
      instance.loadFolderBookmarks = function(id) { loadFolderCalled = true; loadFolderArg = id; };
      instance.loadPage = function() { assert.fail('loadPage must not be called when returning to folder view'); };

      await instance.onSearchSubmit();

      assert.strictEqual(loadFolderCalled, true, 'must return to folder view after clearing search');
      assert.strictEqual(loadFolderArg, '11', 'must load the previously selected folder');
    });
  });

  describe('sub-folder quick entry linkage', () => {
    it('should select sub-folder key when onTreeSelect is called with sub-folder id', async () => {
      const instance = createMockInstance(comp);
      assert.ok(typeof instance.onTreeSelect === 'function', 'onTreeSelect must be defined');

      instance.mocks.chromeKits.getBookmarksByFolderId = () => Promise.resolve([]);
      instance.mocks.chromeKits.getSubFolders = () => Promise.resolve([]);

      await instance.onTreeSelect(['22']);

      assert.strictEqual(instance.selectedTreeKeys[0], '22', 'selectedTreeKeys must reflect the sub-folder selection');
    });
  });
});
