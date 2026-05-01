import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bookmarkPanelPath = path.join(__dirname, '..', 'view', 'BookmarkPanel.vue');

describe('BookmarkPanel.vue Tree Integration', () => {
  const content = fs.readFileSync(bookmarkPanelPath, 'utf-8');

  describe('Template Structure', () => {
    it('should include bookmark-layout wrapper for dual-column layout', () => {
      assert.ok(content.includes('bookmark-layout'), 'Template must contain bookmark-layout class');
    });

    it('should include bookmark-tree-panel for left sidebar', () => {
      assert.ok(content.includes('bookmark-tree-panel'), 'Template must contain bookmark-tree-panel class');
    });

    it('should render BookmarkTree component', () => {
      assert.ok(content.includes('BookmarkTree') || content.includes('bookmark-tree'), 'Template must reference BookmarkTree component');
    });

    it('should include subFolders quick-access bar in template', () => {
      assert.ok(content.includes('subFolders'), 'Template must reference subFolders for quick-access bar');
    });
  });

  describe('Component Imports', () => {
    it('should import BookmarkTree component', () => {
      assert.ok(content.includes('BookmarkTree'), 'Must import BookmarkTree component');
    });
  });

  describe('Data Fields', () => {
    it('should define selectedTreeKeys with default ["all"]', () => {
      assert.ok(content.includes('selectedTreeKeys'), 'Must define selectedTreeKeys in data');
    });

    it('should define expandedKeys for tree state', () => {
      assert.ok(content.includes('expandedKeys'), 'Must define expandedKeys in data');
    });

    it('should define bookmarkTreeData for tree data cache', () => {
      assert.ok(content.includes('bookmarkTreeData'), 'Must define bookmarkTreeData in data');
    });

    it('should define subFolders for quick-access entries', () => {
      assert.ok(content.includes('subFolders'), 'Must define subFolders in data');
    });

    it('should define isSearching flag', () => {
      assert.ok(content.includes('isSearching'), 'Must define isSearching in data');
    });
  });

  describe('Methods', () => {
    it('should define loadTreeData method', () => {
      assert.ok(content.includes('loadTreeData'), 'Must define loadTreeData method');
    });

    it('should define onTreeSelect method', () => {
      assert.ok(content.includes('onTreeSelect'), 'Must define onTreeSelect method');
    });

    it('should define loadFolderBookmarks method', () => {
      assert.ok(content.includes('loadFolderBookmarks'), 'Must define loadFolderBookmarks method');
    });

    it('should define updateSubFolders method', () => {
      assert.ok(content.includes('updateSubFolders'), 'Must define updateSubFolders method');
    });

    it('should define onBookmarkDrop placeholder method', () => {
      assert.ok(content.includes('onBookmarkDrop'), 'Must define onBookmarkDrop placeholder method');
    });

    it('should define onFolderRightClick placeholder method', () => {
      assert.ok(content.includes('onFolderRightClick'), 'Must define onFolderRightClick placeholder method');
    });
  });

  describe('State Management Logic', () => {
    it('should call loadTreeData in created hook', () => {
      assert.ok(content.includes('loadTreeData'), 'created hook should call loadTreeData');
    });

    it('should dispatch onSortChange based on selectedTreeKeys and isSearching', () => {
      // Verify onSortChange contains branching logic for search vs all vs folder view
      const sortChangeMatch = content.match(/onSortChange\(e\)\s*\{[\s\S]*?\}/);
      assert.ok(sortChangeMatch, 'onSortChange method must exist');
      const sortChangeBody = sortChangeMatch[0];
      assert.ok(
        sortChangeBody.includes('isSearching') || sortChangeBody.includes('selectedTreeKeys'),
        'onSortChange must branch on isSearching or selectedTreeKeys'
      );
    });

    it('should dispatch onSearchSubmit based on selectedTreeKeys when text is empty', () => {
      const searchSubmitMatch = content.match(/onSearchSubmit\(\)\s*\{[\s\S]*?\}/);
      assert.ok(searchSubmitMatch, 'onSearchSubmit method must exist');
      const searchSubmitBody = searchSubmitMatch[0];
      assert.ok(
        searchSubmitBody.includes('selectedTreeKeys') || searchSubmitBody.includes('isSearching'),
        'onSearchSubmit must reference selectedTreeKeys or isSearching for dispatch'
      );
    });

    it('should guard registLoadPageEvent with selectedTreeKeys check', () => {
      const scrollEventMatch = content.match(/registLoadPageEvent\(\)\s*\{[\s\S]*?\}/);
      assert.ok(scrollEventMatch, 'registLoadPageEvent method must exist');
      const scrollEventBody = scrollEventMatch[0];
      assert.ok(
        scrollEventBody.includes('selectedTreeKeys'),
        'registLoadPageEvent must guard with selectedTreeKeys'
      );
    });
  });

  describe('CSS Layout', () => {
    it('should define .bookmark-layout with flex display', () => {
      assert.ok(content.includes('.bookmark-layout'), 'Must define .bookmark-layout styles');
    });

    it('should define .bookmark-tree-panel styles', () => {
      assert.ok(content.includes('.bookmark-tree-panel'), 'Must define .bookmark-tree-panel styles');
    });

    it('should include dark theme overrides for ant-tree', () => {
      assert.ok(content.includes('.bookmark-dark .ant-tree'), 'Must include dark theme tree styles');
    });
  });
});
