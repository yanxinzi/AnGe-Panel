<script setup lang="ts">
import { computed, inject } from 'vue'
import { NEllipsis } from 'naive-ui'
import { FOLDER_CONTEXT_KEY, type FolderGroupData } from './folderContext'
import { SvgIconOnline } from '@/components/common'
import AppIcon from '@/views/home/components/AppIcon/index.vue'
import { PanelPanelConfigStyleEnum } from '@/enums'
import { t } from '@/locales'
import { createCollapseTransitionHandlers } from '@/utils/collapseTransition'

/**
 * 多层级目录：子目录图块（可递归）
 *
 * - 图块与站点图标同尺寸，图标区按子项数量显示 1 / 4 / 9 缩略预览，超过 9 个右上角显示总数
 * - 图块自身是所在宫格的一个格子，展开区作为整行（grid-column: 1 / -1）紧随其后，
 *   因此上级目录处在行首 / 中间 / 行尾时，展开内容都出现在它下方，观感一致
 * - 展开/收起复用首页一级目录同一套高度过渡动画
 */
const props = defineProps<{
  group: FolderGroupData
  groupIndex: number
  /** 祖先目录标题（搜索态用于面包屑） */
  path: string[]
  infoStyle?: boolean
}>()

const injected = inject(FOLDER_CONTEXT_KEY)
if (!injected)
  throw new Error('FolderGroup 必须在首页面板上下文内使用')
const ctx = injected

const ui = computed(() => ctx.ui())
const groupId = computed(() => Number(props.group.id || 0))
const items = computed(() => ctx.itemsOf(groupId.value))
const childGroups = computed(() => ctx.groupsOf(groupId.value))
const total = computed(() => items.value.length + childGroups.value.length)
const expanded = computed(() => ctx.isExpanded(groupId.value))
const cleanClass = computed(() => (ui.value.cleanMode ? 'is-clean' : 'is-wallpaper'))
const breadcrumb = computed(() => ctx.pathOf(groupId.value))

/** 预览条目顺序：子目录在前，站点条目在后（与展开区顺序一致） */
const previewEntries = computed(() => [
  ...childGroups.value.map(g => ({ kind: 'folder' as const, icon: (g.icon || 'lucide:folder') as string, item: null as Panel.ItemIcon | null })),
  ...items.value.map(i => ({ kind: 'item' as const, icon: '', item: (i.icon || null) as Panel.ItemIcon | null })),
])

/** 1 个 → 单图放大；2–4 个 → 2×2；5 个以上 → 3×3（最多 9 个） */
const previewMode = computed(() => (total.value <= 1 ? 1 : total.value <= 4 ? 4 : 9))
const previewCells = computed(() => previewEntries.value.slice(0, previewMode.value))
const childPath = computed(() => [...props.path, props.group.title || ''])

const transitionHandlers = createCollapseTransitionHandlers(() => ctx.onLayoutSettled())
const infoStyle = computed(() => props.infoStyle === true)

function handleToggle() {
  ctx.toggle(groupId.value)
}
</script>

<template>
  <button
    type="button"
    class="sp-folder-tile"
    :class="[infoStyle ? 'is-info' : 'is-compact', { 'is-expanded': expanded }]"
    :aria-expanded="expanded"
    :aria-label="group.title"
    :title="group.title"
    @click.stop="handleToggle"
    @contextmenu="(e: MouseEvent) => ctx.group.contextmenu(e, group, groupIndex)"
  >
    <!-- 紧凑宫格：1 / 4 / 9 缩略预览 -->
    <span v-if="!infoStyle" class="sp-folder-box" :class="[cleanClass, `is-count-${previewMode}`]">
      <span class="sp-folder-preview">
        <span v-for="(entry, idx) in previewCells" :key="idx" class="sp-folder-cell">
          <SvgIconOnline
            v-if="entry.kind === 'folder'"
            :icon="entry.icon"
            class="sp-folder-cell-glyph"
          />
          <span
            v-else-if="entry.item && entry.item.itemType === 1"
            class="sp-folder-cell-text"
          >{{ entry.item.text }}</span>
          <img
            v-else-if="entry.item && entry.item.itemType === 2 && entry.item.src"
            :src="entry.item.src"
            class="sp-folder-cell-img"
            alt=""
          >
          <SvgIconOnline
            v-else-if="entry.item && entry.item.text"
            :icon="entry.item.text"
            class="sp-folder-cell-glyph"
          />
        </span>
      </span>
      <span class="sp-folder-mark"><SvgIconOnline icon="lucide:folder" /></span>
      <span v-if="total > 9" class="sp-folder-badge">{{ total }}</span>
    </span>

    <span v-if="!infoStyle && !ui.hideItemTitle" class="sp-folder-title" :class="cleanClass">
      <NEllipsis :tooltip="false">{{ group.title }}</NEllipsis>
    </span>

    <!-- 详情卡片：整行目录卡片 -->
    <span v-if="infoStyle" class="sp-folder-card" :class="cleanClass">
      <span class="sp-folder-card-icon">
        <SvgIconOnline :icon="group.icon || 'lucide:folder'" />
      </span>
      <span class="sp-folder-card-text">
        <span class="sp-folder-card-title">
          <NEllipsis :tooltip="false">{{ group.title }}</NEllipsis>
        </span>
        <span class="sp-folder-card-desc">{{ t('panelHome.folderItemCount', { count: total }) }}</span>
      </span>
      <span class="sp-folder-card-arrow">
        <SvgIconOnline :icon="expanded ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
      </span>
    </span>
  </button>

  <Transition
    :css="false"
    @before-enter="transitionHandlers.beforeEnter"
    @enter="transitionHandlers.enter"
    @after-enter="transitionHandlers.afterEnter"
    @enter-cancelled="transitionHandlers.afterEnter"
    @before-leave="transitionHandlers.beforeLeave"
    @leave="transitionHandlers.leave"
    @after-leave="transitionHandlers.afterLeave"
    @leave-cancelled="transitionHandlers.afterLeave"
  >
    <div v-show="expanded" class="sp-folder-children" :class="{ 'is-info': infoStyle }">
      <div v-if="breadcrumb.length" class="sp-folder-breadcrumb">
        <span class="sp-folder-breadcrumb-text">{{ breadcrumb.join(' › ') }}</span>
      </div>

      <div class="sp-folder-children-grid" :class="{ 'is-info': infoStyle }" data-collapse-promote>
        <a
          v-for="item in items"
          :key="item.id"
          :href="ctx.item.href(item)"
          :tabindex="ctx.item.safeHref(ctx.item.href(item)) ? undefined : 0"
          :target="item.openMethod === 2 ? '_blank' : undefined"
          :rel="item.openMethod === 2 ? 'noopener noreferrer' : undefined"
          draggable="false"
          :aria-label="item.title"
          class="sp-item-focus-target sp-item-anchor"
          @click="(e: MouseEvent) => ctx.item.click(e, groupIndex, item)"
          @dblclick="(e: MouseEvent) => ctx.item.dblclick(e, item)"
          @keydown="(e: KeyboardEvent) => ctx.item.keydown(e, groupIndex, item)"
          @contextmenu="(e: MouseEvent) => ctx.item.contextmenu(e, groupIndex, item)"
          @touchstart.passive="(e: TouchEvent) => ctx.item.touchstart(e, item)"
          @touchmove.passive="(e: TouchEvent) => ctx.item.touchmove(e)"
          @touchend="(e: TouchEvent) => ctx.item.touchend(e)"
          @touchcancel="(e: TouchEvent) => ctx.item.touchend(e)"
        >
          <AppIcon
            class="cursor-pointer"
            :item-info="item"
            :size="ui.itemSize"
            :icon-text-color="ui.iconTextColor"
            :icon-text-info-hide-description="ui.hideItemDescription"
            :icon-text-icon-hide-title="ui.hideItemTitle"
            :clean-mode="ui.cleanMode"
            :card-style="infoStyle ? PanelPanelConfigStyleEnum.info : PanelPanelConfigStyleEnum.icon"
          />
        </a>

        <FolderGroup
          v-for="child in childGroups"
          :key="`folder-${child.id}`"
          :group="child"
          :group-index="groupIndex"
          :path="childPath"
          :info-style="infoStyle"
        />
      </div>

      <div v-if="total === 0" class="sp-folder-empty">
        {{ t('panelHome.folderEmpty') }}
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.sp-folder-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  appearance: none;
}

.sp-folder-tile.is-info {
  width: 100%;
}

.sp-folder-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--sp-compact-box-w, 60px);
  height: var(--sp-compact-box-w, 60px);
  padding: 6px;
  box-sizing: border-box;
  border-radius: var(--sp-ui-radius);
  background-color: var(--sp-icon-surface-bg);
  box-shadow: var(--sp-control-rest-shadow, none);
  transition: box-shadow var(--sp-dur-fast) var(--sp-ease),
              background-color var(--sp-dur-fast) var(--sp-ease);
}

.sp-folder-tile:hover .sp-folder-box,
.sp-folder-tile:focus-visible .sp-folder-box {
  background-color: var(--sp-icon-surface-bg-hover);
  box-shadow: var(--sp-control-hover-glow);
}

.sp-folder-tile.is-expanded .sp-folder-box {
  box-shadow: var(--sp-control-hover-glow);
}

.sp-folder-preview {
  display: grid;
  width: 100%;
  height: 100%;
  align-items: center;
  justify-items: center;
  gap: 2px;
}

.sp-folder-box.is-count-1 .sp-folder-preview {
  grid-template-columns: 1fr;
  grid-template-rows: 1fr;
}

.sp-folder-box.is-count-4 .sp-folder-preview {
  grid-template-columns: repeat(2, 1fr);
  grid-template-rows: repeat(2, 1fr);
}

.sp-folder-box.is-count-9 .sp-folder-preview {
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
}

.sp-folder-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  overflow: hidden;
}

.sp-folder-box.is-count-1 .sp-folder-cell-glyph {
  font-size: 30px;
}

.sp-folder-box.is-count-4 .sp-folder-cell-glyph {
  font-size: 19px;
}

.sp-folder-box.is-count-9 .sp-folder-cell-glyph {
  font-size: 13px;
}

.sp-folder-cell-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.sp-folder-cell-text {
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  color: var(--sp-icon-surface-ink);
  white-space: nowrap;
}

.sp-folder-box.is-count-1 .sp-folder-cell-text {
  font-size: 20px;
}

.sp-folder-box.is-count-4 .sp-folder-cell-text {
  font-size: 13px;
}

/* 文件夹标记：与普通站点图标区分（普通图标点了会打开链接，目录点了会展开） */
.sp-folder-mark {
  position: absolute;
  right: 3px;
  bottom: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  line-height: 1;
  color: var(--sp-icon-surface-ink-secondary, var(--sp-icon-surface-ink));
  opacity: 0.65;
  pointer-events: none;
}

.sp-folder-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  min-width: 20px;
  height: 18px;
  padding: 0 5px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background-color: var(--sp-accent);
  color: var(--sp-on-accent, #fff);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  pointer-events: none;
}

.sp-folder-title {
  width: 100%;
  text-align: center;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0 2px;
}

.sp-folder-title.is-clean {
  color: var(--sp-ink);
}

.sp-folder-title.is-wallpaper {
  color: var(--sp-bg-text);
}

.sp-folder-tile:hover .sp-folder-title {
  color: var(--sp-hover-text-on-bg) !important;
  text-shadow: var(--sp-hover-text-glow);
}

/* 展开区：整行跨列，紧随其图块所在行下方 */
.sp-folder-children {
  /* 与一级目录 .sp-group-body 一致：不加 contain / overflow，高度动画期间的裁剪靠动画期 clip-path */
  position: relative;
  grid-column: 1 / -1;
  width: 100%;
  margin-left: calc((var(--sp-compact-tile-w, 84px) - var(--sp-compact-box-w, 60px)) / 2);
  margin-right: calc((var(--sp-compact-tile-w, 84px) - var(--sp-compact-box-w, 60px)) / 2);
  margin-bottom: 4px;
  padding: 10px 12px;
  box-sizing: border-box;
  border-radius: var(--sp-ui-radius);
  background-color: var(--sp-icon-slot-bg, transparent);
}

.sp-folder-children.is-info {
  margin-left: 0;
  margin-right: 0;
  padding: 8px 0 0;
  background-color: transparent;
}

/* 与首页 .sp-icon-compact-grid 的列宽/间距保持一致（移动端另有覆盖） */
.sp-folder-children-grid {
  /* 与首页 .sp-icon-compact-grid 的列宽/间距保持一致（移动端另有覆盖） */
  /* 动画期间由 collapseTransition 临时挂 will-change（data-collapse-promote），避免缩小裁剪时每帧重新光栅化整块内容 */
  --sp-compact-tile-w: 84px;
  --sp-compact-box-w: 60px;
  display: grid;
  grid-template-columns: repeat(auto-fill, var(--sp-compact-tile-w));
  justify-content: space-between;
  row-gap: var(--sp-icon-row-gap, 15px);
  column-gap: var(--sp-icon-col-gap, 15px);
}

.sp-folder-children-grid.is-info {
  grid-template-columns: repeat(auto-fill, minmax(218px, 1fr));
  justify-content: stretch;
}

.sp-folder-breadcrumb {
  margin-bottom: 8px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--sp-icon-surface-ink-secondary, var(--sp-icon-surface-ink));
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sp-folder-empty {
  font-size: 12.5px;
  color: var(--sp-icon-surface-ink-secondary, var(--sp-icon-surface-ink));
  opacity: 0.8;
  text-align: center;
  padding: 6px 0;
}

/* 条目链接样式与首页保持一致（scoped 样式不会跨组件生效，这里等价复刻） */
.sp-item-focus-target {
  border-radius: var(--sp-ui-radius);
}

.sp-item-anchor {
  display: block;
  color: inherit;
  text-decoration: none;
}

/* 详情卡片样式下的目录卡片 */
.sp-folder-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 70px;
  padding: 11px 13px;
  box-sizing: border-box;
  border-radius: var(--sp-ui-radius);
  background-color: var(--sp-icon-surface-bg);
  color: var(--sp-icon-surface-ink);
  box-shadow: var(--sp-control-rest-shadow, none);
  transition: background-color var(--sp-dur-fast) var(--sp-ease),
              box-shadow var(--sp-dur-fast) var(--sp-ease);
}

.sp-folder-tile:hover .sp-folder-card {
  background-color: var(--sp-icon-surface-bg-hover);
  box-shadow: var(--sp-control-hover-glow);
}

.sp-folder-card-icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: var(--sp-ui-radius-sm, 10px);
  background-color: var(--sp-icon-slot-bg, transparent);
  font-size: 22px;
}

.sp-folder-card-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
}

.sp-folder-card-title {
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.35;
}

.sp-folder-card-desc {
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--sp-icon-surface-ink-secondary, var(--sp-icon-surface-ink));
}

.sp-folder-card-arrow {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  font-size: 16px;
  opacity: 0.7;
}

@media (hover: none) {
  .sp-folder-tile:hover .sp-folder-box,
  .sp-folder-tile:focus-visible .sp-folder-box {
    background-color: var(--sp-icon-surface-bg);
    box-shadow: var(--sp-control-rest-shadow, none);
  }

  .sp-folder-tile:hover .sp-folder-card {
    background-color: var(--sp-icon-surface-bg);
    box-shadow: var(--sp-control-rest-shadow, none);
  }

  .sp-folder-tile:hover .sp-folder-title {
    text-shadow: none;
  }
}

@media (max-width: 640px) {
  .sp-folder-tile {
    gap: 7px;
  }

  .sp-folder-children-grid {
    --sp-compact-tile-w: 80px;
    --sp-compact-box-w: 64px;
    grid-template-columns: repeat(4, var(--sp-compact-tile-w));
    column-gap: 0;
    row-gap: var(--sp-icon-row-gap, 12px);
  }
}

@media (max-width: 360px) {
  .sp-folder-children-grid {
    --sp-compact-tile-w: 72px;
  }
}
</style>
