<template>
  <div class="bookmark-tree" :class="{ 'bookmark-tree-dark': isDarkModel }">
    <a-tree
      :tree-data="treeData"
      :selected-keys="selectedKeys"
      :expanded-keys="expandedKeys"
      :draggable="draggable"
      :allow-drop="allowDrop"
      :filter-tree-node="filterTreeNode"
      @select="onSelect"
      @expand="onExpand"
      @drop="onDrop"
      @rightClick="onRightClick"
    >
      <template #title="{ title, key }">
        <span class="tree-node-title">
          <FolderOpenOutlined v-if="expandedKeys.includes(key)" />
          <FolderOutlined v-else />
          {{ title }}
        </span>
      </template>
    </a-tree>
  </div>
</template>

<script>
import { Tree } from 'ant-design-vue';
import { FolderOutlined, FolderOpenOutlined } from '@ant-design/icons-vue';

export default {
  name: 'BookmarkTree',
  components: {
    ATree: Tree,
    FolderOutlined,
    FolderOpenOutlined,
  },
  props: {
    treeData: {
      type: Array,
      default: () => [],
    },
    selectedKeys: {
      type: Array,
      default: () => [],
    },
    expandedKeys: {
      type: Array,
      default: () => [],
    },
    isDarkModel: {
      type: Boolean,
      default: false,
    },
    draggable: {
      type: Boolean,
      default: false,
    },
    allowDrop: {
      type: Function,
      default: () => true,
    },
    searchText: {
      type: String,
      default: '',
    },
  },
  computed: {
    filterTreeNode() {
      return (node) => {
        if (!this.searchText) return false;
        return node.title && node.title.toLowerCase().includes(this.searchText.toLowerCase());
      };
    },
  },
  methods: {
    onSelect(selectedKeys, info) {
      this.$emit('select', selectedKeys, info);
    },
    onExpand(expandedKeys) {
      this.$emit('expand', expandedKeys);
    },
    onDrop({ event, node, dragNode, dragNodesKeys }) {
      this.$emit('drop', { event, node, dragNode, dragNodesKeys });
    },
    onRightClick({ event, node }) {
      this.$emit('rightClick', { event, node });
    },
  },
};
</script>

<style scoped>
.bookmark-tree {
  height: 100%;
  overflow-y: auto;
}
</style>
