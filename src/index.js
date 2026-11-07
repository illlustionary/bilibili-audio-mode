import cssText from './style.css'
import { videoSvg, audioSvg } from './svg.js'
import { makeDraggable, loadPosition } from './drag.js'
import { toggle } from './audio.js'
import { observeVideoChanges } from './observer.js'

function getVideos() {
  const videos = [...document.querySelectorAll('video')]
  const iframe = document.querySelector('iframe')
  if (iframe) {
    try {
      videos.push(...iframe.contentDocument.querySelectorAll('video'))
    } catch (e) {
      /* 跨域忽略 */
    }
  }
  return videos
}
const isIframe = window !== window.top
const hasIframe = document.querySelector('iframe')

if (isIframe || !hasIframe) {
  const videoColor = '#00A1D6'
  const audioColor = '#27ae60'

  const style = document.createElement('style')
  style.textContent = cssText
  document.head.appendChild(style)

  const btn = document.createElement('button')
  btn.className = 'bili-audio-btn'
  btn.appendChild(videoSvg(videoColor))

  document.body.appendChild(btn)

  const hasSaved = loadPosition(btn)
  if (!hasSaved) {
    const x = window.innerWidth - 80 - btn.offsetWidth
    const y = window.innerHeight - 80 - btn.offsetHeight
    btn.style.transform = `translate(${x}px, ${y}px)`
  }

  makeDraggable(btn)

  let currentMode = 'video'

  function updateUi(mode) {
    currentMode = mode
    btn.innerHTML = ''
    btn.appendChild(
      mode === 'audio' ? audioSvg(audioColor) : videoSvg(videoColor)
    )
  }

  btn.addEventListener('click', () => {
    if (btn.dragged) return
    toggle(getVideos(), btn, updateUi)
  })

  btn.addEventListener('mouseover', () => {
    btn.style.background = currentMode === 'audio' ? audioColor : videoColor
    btn.querySelector('svg').setAttribute('fill', '#FFFFFF')
    btn.style.boxShadow = '0 8px 16px rgba(0,0,0,0.4)'
  })

  btn.addEventListener('mouseout', () => {
    btn.style.background = 'transparent'
    btn
      .querySelector('svg')
      .setAttribute('fill', currentMode === 'audio' ? audioColor : videoColor)
    btn.style.boxShadow = '0 4px 8px rgba(0,0,0,0.3)'
  })

  observeVideoChanges(btn, updateUi, getVideos)

  if (window.top === window.self && document.querySelector('iframe')) {
    btn.remove()
  }
}
