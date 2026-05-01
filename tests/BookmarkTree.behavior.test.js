import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bookmarkTreePath = path.join(__dirname, '..', 'view', 'BookmarkTree.vue');

function extractVueComponent(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const scriptMatch = content.match(/\u003cscript\u003e([\s\S]*?)\u003c\/script\u003e/);
  if (!scriptMatch) return null;

  let script = scriptMatch[1];
  script = script.replace(/import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];?/g, '');
  script = script.replace(/import\s+\S+\s+from\s+['"][^'"]+['"];?/g, '');
  script = script.replace(/import\s+['"][^'"]+['"];?/g, '');
  script = script.split('\n').filter(line => !line.trim().startsWith('import ')).join('\n');
  script = script.replace(/components:\s*\{[\s\S]*?\n\s*\},/, 'components: {},');
  script = script.replace('export default', 'const __componentDefinition =');

  const code = `
    ${script}
    return { component: __componentDefinition };
  `;

  const fn = new Function(code);
  return fn();
}

function createMockInstance(comp) {
  const data = comp.component.data ? comp.component.data() : {};
  const methods = comp.component.methods || {};
  const computed = comp.component.computed || {};
  const props = comp.component.props || {};

  const instance = {
    ...data,
    $emit(event, ...args) {
      this._emitted = this._emitted || {};
      this._emitted[event] = args;
    },
    _emitted: {},
  };

  // Set default prop values
  for (const [name, def] of Object.entries(props)) {
    if (typeof def === 'object' && def.default !== undefined) {
      instance[name] = typeof def.default === 'function' ? def.default() : def.default;
    } else {
      instance[name] = undefined;
    }
  }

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

describe('BookmarkTree.vue Behavioral Tests', () => {
  const comp = extractVueComponent(bookmarkTreePath);

  it('component file should exist', () => {
    assert.ok(fs.existsSync(bookmarkTreePath), 'BookmarkTree.vue must exist');
  });

  it('component should be extractable', () => {
    assert.ok(comp, 'must be able to extract component from BookmarkTree.vue');
    assert.ok(comp.component, 'must have component definition');
  });

  describe('filterTreeNode search highlight logic', () => {
    it('should return true when node title contains search text (case-insensitive)', () => {
      const instance = createMockInstance(comp);
      
      // Look for filterTreeNode as method, computed, or direct prop function
      let filterFn = instance.filterTreeNode;
      if (!filterFn && comp.component.computed?.filterTreeNode) {
        filterFn = instance.filterTreeNode;
      }
      if (!filterFn && comp.component.methods?.filterTreeNode) {
        filterFn = instance.filterTreeNode;
      }
      // If filterTreeNode is not a method/computed, it might be derived from a searchText prop
      // We try to find any function on the instance that could serve as filterTreeNode
      if (!filterFn) {
        for (const key of Object.keys(instance)) {
          if (typeof instance[key] === 'function' && key.toLowerCase().includes('filter')) {
            filterFn = instance[key];
            break;
          }
        }
      }
      
      assert.ok(typeof filterFn === 'function', 'filterTreeNode must be a callable function');
      
      // Set search text if prop exists
      if ('searchText' in instance) instance.searchText = '测试';
      if ('searchValue' in instance) instance.searchValue = '测试';
      
      const node = { title: '这是一个测试文件夹' };
      const result = filterFn(node);
      assert.strictEqual(result, true, 'filterTreeNode must match when title contains search text');
    });

    it('should return false when node title does not contain search text', () => {
      const instance = createMockInstance(comp);
      
      let filterFn = instance.filterTreeNode;
      if (!filterFn) {
        for (const key of Object.keys(instance)) {
          if (typeof instance[key] === 'function' && key.toLowerCase().includes('filter')) {
            filterFn = instance[key];
            break;
          }
        }
      }
      
      assert.ok(typeof filterFn === 'function', 'filterTreeNode must be a callable function');
      
      if ('searchText' in instance) instance.searchText = '不存在';
      if ('searchValue' in instance) instance.searchValue = '不存在';
      
      const node = { title: '这是一个测试文件夹' };
      const result = filterFn(node);
      assert.strictEqual(result, false, 'filterTreeNode must not match when title does not contain search text');
    });
  });

  describe('drop event forwarding', () => {
    it('should emit drop event with { event, node, dragNode, dragNodesKeys } payload', () => {
      const instance = createMockInstance(comp);
      assert.ok(typeof instance.onDrop === 'function' || typeof instance.handleDrop === 'function', 
        'must have a drop handler method');
      
      const handler = instance.onDrop || instance.handleDrop;
      const mockEvent = { type: 'drop' };
      const mockNode = { key: 'folder-1' };
      const mockDragNode = { key: 'bookmark-1' };
      const mockDragNodesKeys = ['bookmark-1'];
      
      handler({ event: mockEvent, node: mockNode, dragNode: mockDragNode, dragNodesKeys: mockDragNodesKeys });
      
      assert.ok(instance._emitted.drop, 'drop event must be emitted');
      const payload = instance._emitted.drop[0];
      assert.ok(payload.event === mockEvent, 'payload must contain event');
      assert.ok(payload.node === mockNode, 'payload must contain node');
      assert.ok(payload.dragNode === mockDragNode, 'payload must contain dragNode');
      assert.deepStrictEqual(payload.dragNodesKeys, mockDragNodesKeys, 'payload must contain dragNodesKeys');
    });
  });

  describe('rightClick event forwarding', () => {
    it('should emit rightClick event with { event, node } payload', () => {
      const instance = createMockInstance(comp);
      assert.ok(typeof instance.onRightClick === 'function' || typeof instance.handleRightClick === 'function',
        'must have a rightClick handler method');
      
      const handler = instance.onRightClick || instance.handleRightClick;
      const mockEvent = { type: 'contextmenu' };
      const mockNode = { key: 'folder-1' };
      
      handler({ event: mockEvent, node: mockNode });
      
      assert.ok(instance._emitted.rightClick, 'rightClick event must be emitted');
      const payload = instance._emitted.rightClick[0];
      assert.ok(payload.event === mockEvent, 'payload must contain event');
      assert.ok(payload.node === mockNode, 'payload must contain node');
    });
  });
});
