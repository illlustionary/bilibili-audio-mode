import cssText from './style.css'
import { videoSvg, audioSvg } from './svg.js'
import { makeDraggable, loadPosition, keepInViewport, place } from './drag.js'
import {
  enterAudioMode,
  exitAudioMode,
  isAudioOnly,
  syncVideos,
  handleUrlChange,
  setModeListener,
} from './audio.js'
import { watchVideos } from './observer.js'
import { showToast } from './ui.js'
import { prefetchStream, getRoomId } from './stream.js'

const VIDEO_COLOR = '#00A1D6'
const AUDIO_COLOR = '#27ae60'
const ENGINE_CLASS = 'bili-audio-engine'
const SYNC_INTERVAL = 1000

/** 收集当前文档以及同源子 iframe 中的播放器 */
function getVideos(root = document, depth = 0, out = []) {
  out.push(...root.querySelectorAll(`video:not(.${ENGINE_CLASS})`))
  if (depth >= 3) return out

  for (const frame of root.querySelectorAll('iframe')) {
    let doc = null
    try {
      doc = frame.contentDocument
    } catch (error) {
      doc = null
    }
    if (doc) getVideos(doc, depth + 1, out)
  }
  return out
}

function parentIsReachable() {
  if (window.top === window.self) return false
  try {
    return Boolean(window.top.document)
  } catch (error) {
    return false
  }
}

/** 站内路由变化监听（B站直播间切换是 SPA 跳转） */
function onUrlChange(callback) {
  let last = location.href
  const fire = () => {
    if (location.href === last) return
    last = location.href
    callback()
  }

  for (const method of ['pushState', 'replaceState']) {
    const original = history[method]
    if (typeof original !== 'function') continue
    history[method] = function patched(...args) {
      const result = original.apply(this, args)
      fire()
      return result
    }
  }
  window.addEventListener('popstate', fire)
}

function init() {
  const style = document.createElement('style')
  style.textContent = cssText
  ;(document.head || document.documentElement).appendChild(style)

  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'bili-audio-btn'
  document.body.appendChild(btn)

  if (!loadPosition(btn)) {
    place(btn, window.innerWidth - 130, window.innerHeight - 130)
  }
  keepInViewport(btn)
  makeDraggable(btn)

  function paint(mode) {
    const color = mode === 'audio' ? AUDIO_COLOR : VIDEO_COLOR
    btn.dataset.mode = mode
    btn.classList.toggle('is-audio', mode === 'audio')
    btn.innerHTML = ''
    btn.appendChild(mode === 'audio' ? audioSvg(color) : videoSvg(color))

    const label =
      mode === 'audio' ? '切换回视频画面' : '切换纯音频模式（降低占用）'
    btn.title = label
    btn.setAttribute('aria-label', label)

    const icon = btn.querySelector('svg')
    if (icon && btn.matches(':hover')) icon.setAttribute('fill', '#FFFFFF')
  }
  paint('video')

  let syncTimer = 0
  setModeListener((mode) => {
    paint(mode)
    if (mode === 'audio') {
      if (!syncTimer) {
        syncTimer = window.setInterval(
          () => syncVideos(getVideos()),
          SYNC_INTERVAL
        )
      }
    } else if (syncTimer) {
      clearInterval(syncTimer)
      syncTimer = 0
    }
  })

  let busy = false
  btn.addEventListener('click', async () => {
    if (btn.dragged) {
      btn.dragged = false
      return
    }
    if (busy) return

    busy = true
    btn.classList.add('is-busy')
    try {
      if (isAudioOnly()) {
        exitAudioMode()
      } else {
        await enterAudioMode(() => getVideos())
      }
    } catch (error) {
      showToast((error && error.message) || '切换失败，请重试')
    } finally {
      busy = false
      btn.classList.remove('is-busy')
    }
  })

  btn.addEventListener('mouseenter', () => {
    const color = btn.dataset.mode === 'audio' ? AUDIO_COLOR : VIDEO_COLOR
    btn.style.background = color
    btn.style.boxShadow = '0 8px 16px rgba(0,0,0,0.4)'
    const icon = btn.querySelector('svg')
    if (icon) icon.setAttribute('fill', '#FFFFFF')
  })

  btn.addEventListener('mouseleave', () => {
    const color = btn.dataset.mode === 'audio' ? AUDIO_COLOR : VIDEO_COLOR
    btn.style.background = 'transparent'
    btn.style.boxShadow = '0 4px 8px rgba(0,0,0,0.3)'
    const icon = btn.querySelector('svg')
    if (icon) icon.setAttribute('fill', color)
  })

  watchVideos(() => {
    const videos = getVideos()
    if (isAudioOnly()) syncVideos(videos)
    else if (videos.length) prefetchStream()
  })

  onUrlChange(() => {
    if (isAudioOnly()) {
      handleUrlChange().catch((error) => {
        showToast((error && error.message) || '切换直播间失败')
      })
    } else {
      prefetchStream()
    }
  })

  prefetchStream()
}

const isTopFrame = window.top === window.self

if (!isTopFrame && parentIsReachable()) {
  // 同源子 iframe 由顶层脚本统一接管，避免注入两个按钮
} else if (!getRoomId()) {
  // 首页、分区页、普通视频播放器等非直播间页面不显示按钮
} else if (document.body) {
  init()
} else {
  window.addEventListener('DOMContentLoaded', init, { once: true })
}
