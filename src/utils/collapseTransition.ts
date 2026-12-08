/**
 * 高度折叠 / 展开过渡（首页分组与子目录共用）
 *
 * 与首页「一级目录」原有折叠动画完全一致：height 0 ↔ scrollHeight，
 * 展开 220ms、收起 200ms，缓动 cubic-bezier(0.16, 1, 0.3, 1)，并叠加 opacity 渐变。
 * 用法：<Transition :css="false" v-bind="handlers">…</Transition>
 */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const collapseCleanupMap = new WeakMap<HTMLElement, () => void>()
const activeCollapseTimers = new Set<ReturnType<typeof setTimeout>>()

/** 清空所有进行中的折叠动画定时器（组件卸载时调用，避免残留回调） */
export function clearActiveCollapseTimers() {
  for (const timer of activeCollapseTimers)
    clearTimeout(timer)
  activeCollapseTimers.clear()
}

function clearCollapseWatcher(el: HTMLElement) {
  const cleanup = collapseCleanupMap.get(el)
  if (cleanup) {
    cleanup()
    collapseCleanupMap.delete(el)
  }
}

export function resetCollapseTransitionStyles(el: HTMLElement) {
  clearCollapseWatcher(el)
  el.style.height = ''
  el.style.opacity = ''
  el.style.transition = ''
  el.style.clipPath = ''
  el.style.willChange = ''
  const promoted = el.querySelector<HTMLElement>('[data-collapse-promote]')
  if (promoted)
    promoted.style.willChange = ''
}

/**
 * 动画期间把内部尺寸不变的内容块提升为独立合成层：
 * 父元素高度收缩时只需在合成阶段重新裁剪，避免每帧重新光栅化整块内容（掉帧主因）。
 */
function promoteCollapseContent(el: HTMLElement) {
  const promoted = el.querySelector<HTMLElement>('[data-collapse-promote]')
  if (promoted)
    promoted.style.willChange = 'transform, opacity'
}

function finishCollapseTransition(el: HTMLElement, done: () => void, fallbackMs: number) {
  clearCollapseWatcher(el)
  let finished = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const onEnd = (e: TransitionEvent) => {
    if (e.target === el && e.propertyName === 'height')
      complete()
  }

  function complete() {
    if (finished)
      return
    finished = true
    el.removeEventListener('transitionend', onEnd)
    if (timer !== null) {
      clearTimeout(timer)
      activeCollapseTimers.delete(timer)
      timer = null
    }
    collapseCleanupMap.delete(el)
    done()
  }

  el.addEventListener('transitionend', onEnd)
  timer = setTimeout(complete, fallbackMs)
  activeCollapseTimers.add(timer)
  collapseCleanupMap.set(el, () => {
    finished = true
    el.removeEventListener('transitionend', onEnd)
    if (timer !== null) {
      clearTimeout(timer)
      activeCollapseTimers.delete(timer)
      timer = null
    }
  })
}

export interface CollapseTransitionHandlers {
  beforeEnter: (el: Element) => void
  enter: (el: Element, done: () => void) => void
  afterEnter: (el: Element) => void
  beforeLeave: (el: Element) => void
  leave: (el: Element, done: () => void) => void
  afterLeave: (el: Element) => void
}

/**
 * 生成一套折叠过渡钩子；onSettled 在展开/收起动画结束后触发（用于重算依赖布局的元素）。
 */
export function createCollapseTransitionHandlers(onSettled?: () => void): CollapseTransitionHandlers {
  // 收尾重算（目录点位置等）会触发同步重排，放到下一帧执行，避免拖住动画最后一帧造成卡顿
  const settle = () => {
    if (!onSettled)
      return
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => onSettled())
    else
      onSettled()
  }

  return {
    beforeEnter(el: Element) {
      const target = el as HTMLElement
      clearCollapseWatcher(target)
      promoteCollapseContent(target)
      if (prefersReducedMotion())
        return
      target.style.height = '0px'
      target.style.opacity = '0'
      target.style.clipPath = 'inset(0 -32px 0 -32px)'
      target.style.willChange = 'height, opacity'
    },
    enter(el: Element, done: () => void) {
      const target = el as HTMLElement
      if (prefersReducedMotion()) {
        done()
        return
      }
      const endHeight = target.scrollHeight
      // 触发一次强制回流使初始高度 0 生效，确保展开过渡流畅
      target.getBoundingClientRect()
      target.style.transition = 'height 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms cubic-bezier(0.16, 1, 0.3, 1)'
      target.style.height = `${endHeight}px`
      target.style.opacity = '1'
      finishCollapseTransition(target, done, 260)
    },
    afterEnter(el: Element) {
      resetCollapseTransitionStyles(el as HTMLElement)
      settle()
    },
    beforeLeave(el: Element) {
      const target = el as HTMLElement
      clearCollapseWatcher(target)
      promoteCollapseContent(target)
      if (prefersReducedMotion())
        return
      target.style.height = `${target.scrollHeight}px`
      target.style.opacity = '1'
      target.style.clipPath = 'inset(0 -32px 0 -32px)'
      target.style.willChange = 'height, opacity'
    },
    leave(el: Element, done: () => void) {
      const target = el as HTMLElement
      if (prefersReducedMotion()) {
        done()
        return
      }
      // 触发一次强制回流使起始高度生效，确保收缩过渡流畅
      target.getBoundingClientRect()
      target.style.transition = 'height 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 140ms cubic-bezier(0.16, 1, 0.3, 1)'
      target.style.height = '0px'
      target.style.opacity = '0'
      finishCollapseTransition(target, done, 240)
    },
    afterLeave(el: Element) {
      resetCollapseTransitionStyles(el as HTMLElement)
      settle()
    },
  }
}
