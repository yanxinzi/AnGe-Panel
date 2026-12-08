import type { Icon, IconGroup } from '@/utils/jsonImportExport'

export class BrowserBookmarkFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BrowserBookmarkFormatError'
  }
}

export interface BrowserBookmarkParseResult {
  /** 顶层分组（子目录在 IconGroup.groups 内递归） */
  groups: IconGroup[]
  /** 分组总数（含子目录） */
  totalGroups: number
  totalItems: number
  skippedNonWebLinks: number
  /** 同一目录内按完整链接去重所跳过的数量 */
  skippedDuplicateDomains: number
  sourceBrowser: 'safari' | 'chromium' | 'generic'
}

export interface BrowserBookmarkParseOptions {
  defaultGroupTitle: string
  readingListTitle: string
  groupType?: 'website' | 'webpage'
}

const MAX_INLINE_ICON_DATA_URI_BYTES = 48 * 1024
const SAFE_BITMAP_DATA_URI_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|x-icon|vnd\.microsoft\.icon|avif);base64,[a-z0-9+/=]+$/i
/** 书签目录保留的最大层数（与面板目录最大层数一致，更深的目录合并进最后一层） */
const MAX_BOOKMARK_FOLDER_DEPTH = 3

// 常见浏览器顶层容器目录（仅在其下方存在子文件夹时剥离前缀，直属书签仍保留该分组名）
const ROOT_CONTAINER_NAMES = new Set([
  'bookmarks bar',
  'bookmarks toolbar',
  'bookmarks menu',
  'bookmarksmenu',
  'other bookmarks',
  'mobile bookmarks',
  'favorites',
  'favorites bar',
  'other favorites',
  'mobile favorites',
  'bookmarks',
  '书签栏',
  '书签工具栏',
  '书签菜单',
  '其他书签',
  '移动设备书签',
  '书签',
  '收藏夹',
  '收藏夹栏',
  '其他收藏夹',
  '移动设备收藏夹',
  '个人收藏',
  '个人收藏栏',
  '常用个人收藏',
  '喜好项目',
  '書籤列',
  '書籤工具列',
  '書籤選單',
  '其他書籤',
  '行動裝置書籤',
  '書籤',
  '我的最愛',
  '我的最愛列',
  '其他我的最愛',
  '行動裝置我的最愛',
  '個人收藏',
  '個人收藏列',
  '喜好項目',
])

function stripUtf8Bom(raw: string): string {
  return raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw
}

function sanitizeBookmarkUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string')
    return null
  const trimmed = raw.trim()
  if (!trimmed)
    return null
  // 仅保留安全的 http:// 与 https:// 网页链接，自动过滤 javascript:、chrome://、edge://、about:、file:// 等
  if (!/^https?:\/\//i.test(trimmed))
    return null
  const encoded = trimmed.replace(/ /g, '%20')
  try {
    const parsed = new URL(encoded)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.host)
      return null
    return encoded.slice(0, 1000)
  }
  catch {
    return null
  }
}

function extractFallbackTitle(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.hostname.replace(/^www\./i, '') || url.slice(0, 60)
  }
  catch {
    return url.slice(0, 60)
  }
}

function buildFallbackTextIcon(title: string, url: string): Panel.ItemIcon {
  const cleaned = title.replace(/^[\s\p{P}\p{S}]+/u, '').trim()
  let text = ''
  if (cleaned) {
    const firstChar = Array.from(cleaned)[0] || ''
    if (/[\u3400-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/.test(firstChar))
      text = Array.from(cleaned).slice(0, 2).join('')
    else
      text = cleaned.replace(/\s+/g, '').slice(0, 2)
  }
  if (!text) {
    const host = extractFallbackTitle(url)
    text = host.replace(/[^a-zA-Z0-9\u3400-\u9FFF]/g, '').slice(0, 2) || 'BM'
  }
  return {
    itemType: 1,
    text,
  }
}

function buildBookmarkIcon(rawIconAttr: string | null | undefined, title: string, url: string): Panel.ItemIcon {
  if (rawIconAttr && typeof rawIconAttr === 'string') {
    const compact = rawIconAttr.replace(/\s+/g, '')
    if (compact.length <= MAX_INLINE_ICON_DATA_URI_BYTES && SAFE_BITMAP_DATA_URI_RE.test(compact)) {
      return {
        itemType: 2,
        src: compact,
      }
    }
  }
  return buildFallbackTextIcon(title, url)
}

function normalizeFolderSegment(raw: string, readingListTitle: string): string {
  const trimmed = raw.trim()
  if (!trimmed)
    return ''
  if (trimmed.toLowerCase() === 'com.apple.readinglist')
    return readingListTitle
  return trimmed
}

/** 规范化完整链接作为「同一目录内去重」的键：统一 scheme/host 大小写、去默认端口与末尾斜杠，保留路径与查询串 */
function extractBookmarkUrlKey(safeUrl: string): string {
  try {
    const parsed = new URL(safeUrl)
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
    if (!host)
      return ''
    const port = parsed.port
    const isDefaultPort = !port
      || (parsed.protocol === 'http:' && port === '80')
      || (parsed.protocol === 'https:' && port === '443')
    const authority = isDefaultPort ? host : (host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`)
    let path = parsed.pathname.replace(/\/+$/, '')
    if (path === '/')
      path = ''
    return `${parsed.protocol.toLowerCase()}//${authority}${path}${parsed.search}${parsed.hash}`
  }
  catch {
    return ''
  }
}

/** 书签目录树节点 */
interface BookmarkFolderNode {
  title: string
  children: Icon[]
  subFolders: Map<string, BookmarkFolderNode>
  seenUrlKeys: Set<string>
}

function createFolderNode(title: string): BookmarkFolderNode {
  return {
    title,
    children: [],
    subFolders: new Map(),
    seenUrlKeys: new Set(),
  }
}

function ensureSubFolder(parent: BookmarkFolderNode, title: string): BookmarkFolderNode {
  let node = parent.subFolders.get(title)
  if (!node) {
    node = createFolderNode(title)
    parent.subFolders.set(title, node)
  }
  return node
}

/**
 * 按原始文件夹路径解析出目标目录节点：
 * 仅剥离浏览器顶层容器（书签栏／其他书签／移动设备…），其余层级原样保留为多层级目录，
 * 超出最大层数的更深目录合并进最后一层。
 */
function resolveFolderNode(root: BookmarkFolderNode, folderPath: string[], options: BrowserBookmarkParseOptions): BookmarkFolderNode {
  const cleaned = folderPath
    .map(seg => normalizeFolderSegment(seg, options.readingListTitle))
    .filter(Boolean)

  if (cleaned.length === 0)
    return ensureSubFolder(root, options.defaultGroupTitle)

  let effective = cleaned
  while (effective.length > 1 && ROOT_CONTAINER_NAMES.has(effective[0].toLowerCase()))
    effective = effective.slice(1)

  let cursor = root
  for (const segment of effective.slice(0, MAX_BOOKMARK_FOLDER_DEPTH)) {
    const title = Array.from(segment.trim()).slice(0, 50).join('') || options.defaultGroupTitle
    cursor = ensureSubFolder(cursor, title)
  }
  return cursor
}

function createGroupCollector(options: BrowserBookmarkParseOptions) {
  const groupType = options.groupType || 'website'
  const root = createFolderNode('')
  let totalItems = 0
  let skippedNonWebLinks = 0
  let skippedDuplicateDomains = 0

  function addBookmark(folderPath: string[], rawUrl: string | null | undefined, rawTitle: string | null | undefined, rawIcon?: string | null) {
    const safeUrl = sanitizeBookmarkUrl(rawUrl)
    if (!safeUrl) {
      if ((rawUrl || '').trim())
        skippedNonWebLinks++
      return
    }
    const target = resolveFolderNode(root, folderPath, options)
    // 同一目录内按完整链接去重：同域名不同页面保留，完全相同的链接合并
    const urlKey = extractBookmarkUrlKey(safeUrl)
    if (urlKey) {
      if (target.seenUrlKeys.has(urlKey)) {
        skippedDuplicateDomains++
        return
      }
      target.seenUrlKeys.add(urlKey)
    }
    const title = Array.from(((rawTitle || '').trim() || extractFallbackTitle(safeUrl))).slice(0, 120).join('')
    target.children.push({
      title,
      sort: target.children.length + 1,
      icon: buildBookmarkIcon(rawIcon, title, safeUrl),
      url: safeUrl,
      urlTitle: '',
      lanUrl: '',
      description: '',
      note: '',
      openMethod: 2,
      pinned: false,
    })
    totalItems++
  }

  function toIconGroup(node: BookmarkFolderNode, sortValue: number): IconGroup {
    const subGroups: IconGroup[] = []
    let subIndex = 0
    for (const sub of node.subFolders.values()) {
      subIndex++
      subGroups.push(toIconGroup(sub, subIndex))
    }
    return {
      title: node.title || options.defaultGroupTitle,
      icon: 'lucide:folder',
      description: '',
      sort: sortValue,
      groupType,
      isPrivate: false,
      children: node.children,
      groups: subGroups,
    }
  }

  function countGroups(node: BookmarkFolderNode): number {
    let count = node.title ? 1 : 0
    for (const sub of node.subFolders.values())
      count += countGroups(sub)
    return count
  }

  function finalize(sourceBrowser: 'safari' | 'chromium' | 'generic'): BrowserBookmarkParseResult {
    const groups: IconGroup[] = []
    let index = 0
    for (const node of root.subFolders.values()) {
      index++
      // 既无条目也无子目录的空目录不生成分组
      if (node.children.length === 0 && node.subFolders.size === 0)
        continue
      groups.push(toIconGroup(node, index))
    }

    if (groups.length === 0 || totalItems === 0)
      throw new BrowserBookmarkFormatError('No valid bookmarks found')

    return {
      groups,
      totalGroups: countGroups(root),
      totalItems,
      skippedNonWebLinks,
      skippedDuplicateDomains,
      sourceBrowser,
    }
  }

  return { addBookmark, finalize }
}

/**
 * 解析 Safari / Chrome / Edge / Firefox 等浏览器导出的 Netscape HTML 书签文件。
 * 兼容：
 * - Chrome / Edge 外层 <DL> 嵌套与内嵌 ICON="data:image/..." Base64 图标
 * - Safari 无外层 <DL>、未闭合 <DT>/<P>、FOLDED 属性及 com.apple.ReadingList
 * - 多层级目录：按原始目录层级生成嵌套分组（超过 3 层合并进最后一层）
 */
export function parseBrowserBookmarksHtml(
  rawHtml: string,
  options: BrowserBookmarkParseOptions,
): BrowserBookmarkParseResult {
  const html = stripUtf8Bom(rawHtml || '')
  if (!html.trim())
    throw new BrowserBookmarkFormatError('Empty bookmark file')

  if (typeof DOMParser === 'undefined')
    throw new BrowserBookmarkFormatError('DOMParser unavailable')

  const doc = new DOMParser().parseFromString(html, 'text/html')
  const collector = createGroupCollector(options)

  const lowerHead = html.slice(0, 4096).toLowerCase()
  let sourceBrowser: 'safari' | 'chromium' | 'generic' = 'generic'
  if (lowerHead.includes('com.apple.readinglist') || /<h3[^>]*\bfolded\b/i.test(html))
    sourceBrowser = 'safari'
  else if (/personal_toolbar_folder/i.test(html) || /\bicon="data:image\//i.test(html))
    sourceBrowser = 'chromium'

  interface WalkState {
    pendingFolderTitle: string | null
  }

  function walkElement(container: Element, folderPath: string[], state: WalkState) {
    const children = container.children
    for (let i = 0; i < children.length; i++) {
      const el = children[i]
      const tag = el.tagName.toUpperCase()

      if (tag === 'H3') {
        const name = (el.textContent || '').trim()
        if (name)
          state.pendingFolderTitle = name
        continue
      }

      if (tag === 'A') {
        state.pendingFolderTitle = null
        const href = el.getAttribute('href')
        const title = (el.textContent || '').trim()
        const iconAttr = el.getAttribute('icon')
        collector.addBookmark(folderPath, href, title, iconAttr)
        continue
      }

      if (tag === 'DL') {
        const nextPath = state.pendingFolderTitle
          ? [...folderPath, state.pendingFolderTitle]
          : folderPath
        state.pendingFolderTitle = null
        walkElement(el, nextPath, { pendingFolderTitle: null })
        continue
      }

      // 透明穿透 <DT> / <DD> / <P> / <DIV> 等容器，保持同级 pendingFolderTitle 关联
      if (tag === 'DT' || tag === 'DD' || tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'MAIN')
        walkElement(el, folderPath, state)
    }
  }

  if (doc.body)
    walkElement(doc.body, [], { pendingFolderTitle: null })

  return collector.finalize(sourceBrowser)
}

/**
 * 识别并解析 Chrome / Edge 配置文件目录下的原生 Bookmarks JSON 结构（含 roots.bookmark_bar / other / synced）。
 */
export function isChromiumBookmarksJson(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return false
  const roots = (data as Record<string, unknown>).roots
  if (!roots || typeof roots !== 'object' || Array.isArray(roots))
    return false
  const r = roots as Record<string, unknown>
  return Boolean(r.bookmark_bar || r.other || r.synced)
}

export function parseChromiumBookmarksJson(
  data: unknown,
  options: BrowserBookmarkParseOptions,
): BrowserBookmarkParseResult {
  if (!isChromiumBookmarksJson(data))
    throw new BrowserBookmarkFormatError('Invalid Chromium bookmarks JSON')

  const collector = createGroupCollector(options)
  const roots = (data as { roots: Record<string, unknown> }).roots

  function walkNode(node: unknown, folderPath: string[]) {
    if (!node || typeof node !== 'object' || Array.isArray(node))
      return
    const obj = node as Record<string, unknown>
    const nodeType = typeof obj.type === 'string' ? obj.type.toLowerCase() : ''
    const name = typeof obj.name === 'string' ? obj.name.trim() : ''

    if (nodeType === 'url' && typeof obj.url === 'string') {
      collector.addBookmark(folderPath, obj.url, name, null)
      return
    }

    if (Array.isArray(obj.children)) {
      const nextPath = name ? [...folderPath, name] : folderPath
      for (const child of obj.children)
        walkNode(child, nextPath)
    }
  }

  for (const key of ['bookmark_bar', 'other', 'synced']) {
    if (roots[key])
      walkNode(roots[key], [])
  }

  return collector.finalize('chromium')
}
