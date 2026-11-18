const DEBOUNCE = 300

function hasVideo(node) {
  if (!node || node.nodeType !== 1) return false
  if (node.tagName === 'VIDEO') return true
  return Boolean(node.querySelector && node.querySelector('video'))
}

/**
 * 只在 video 增删或 src 变化时回调，避免B站弹幕/礼物导致的整页高频观察。
 */
export function watchVideos(onChange) {
  let timer = 0
  const schedule = () => {
    if (timer) return
    timer = window.setTimeout(() => {
      timer = 0
      onChange()
    }, DEBOUNCE)
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        // 只关心 <video src>，图片等其它资源的 src 变化一律忽略
        if (record.target && record.target.tagName === 'VIDEO') {
          schedule()
          return
        }
        continue
      }
      for (const node of record.addedNodes) {
        if (hasVideo(node)) {
          schedule()
          return
        }
      }
      for (const node of record.removedNodes) {
        if (hasVideo(node)) {
          schedule()
          return
        }
      }
    }
  })

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  })

  return observer
}
