import type { InjectionKey } from 'vue'

/** 目录（分组）数据：分组本体 + 其直属条目 */
export interface FolderGroupData extends Panel.ItemIconGroup {
  items?: Panel.ItemInfo[]
}

/** 渲染子目录内容时需要的界面快照（每次取值实时读取，保证响应式） */
export interface FolderUiSnapshot {
  itemSize: number
  isLoggedIn: boolean
  cleanMode: boolean
  infoStyle: boolean
  hideItemTitle: boolean
  hideItemDescription: boolean
  iconTextColor?: string
}

/** 条目交互与链接解析：直接复用首页现有实现，避免子目录内条目行为不一致 */
export interface FolderItemHandlers {
  href: (item: Panel.ItemInfo) => string
  safeHref: (url?: string) => string | undefined
  click: (e: MouseEvent, groupIndex: number, item: Panel.ItemInfo) => void
  dblclick: (e: MouseEvent, item: Panel.ItemInfo) => void
  keydown: (e: KeyboardEvent, groupIndex: number, item: Panel.ItemInfo) => void
  contextmenu: (e: MouseEvent, groupIndex: number, item: Panel.ItemInfo) => void
  touchstart: (e: TouchEvent, item: Panel.ItemInfo) => void
  touchmove: (e: TouchEvent) => void
  touchend: (e: TouchEvent) => void
}

/** 子目录（文件夹图块）自身的操作入口：与首页条目右键菜单同源 */
export interface FolderGroupHandlers {
  contextmenu: (e: MouseEvent, group: Panel.ItemIconGroup, groupIndex: number) => void
}

/** 首页向子目录组件注入的上下文 */
export interface FolderContext {
  ui: () => FolderUiSnapshot
  item: FolderItemHandlers
  group: FolderGroupHandlers
  isExpanded: (groupId: number) => boolean
  toggle: (groupId: number) => void
  itemsOf: (groupId: number) => Panel.ItemInfo[]
  groupsOf: (groupId: number) => FolderGroupData[]
  /** 搜索态下该目录的祖先路径（面包屑），非搜索态返回空数组 */
  pathOf: (groupId: number) => string[]
  /** 展开/收起动画结束后触发，用于重算依赖布局的元素 */
  onLayoutSettled: () => void
}

export const FOLDER_CONTEXT_KEY: InjectionKey<FolderContext> = Symbol('panelFolderContext')
