const STORAGE_KEY = 'bilibili_audio_btn_pos'
const DRAG_THRESHOLD = 4

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function readPosition() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return parsed
    }
  } catch (error) {
    /* 存储被写坏时忽略，用默认位置 */
  }
  return null
}

function writePosition(x, y) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ x, y }))
  } catch (error) {
    /* 隐私模式下可能写不进去 */
  }
}

/** 把按钮放到视口内 (x, y) 处 */
export function place(btn, x, y) {
  const maxX = Math.max(0, window.innerWidth - btn.offsetWidth)
  const maxY = Math.max(0, window.innerHeight - btn.offsetHeight)
  btn.style.transform = `translate(${clamp(x, 0, maxX)}px, ${clamp(
    y,
    0,
    maxY
  )}px)`
}

export function loadPosition(btn) {
  const saved = readPosition()
  if (!saved) return false
  place(btn, saved.x, saved.y)
  return true
}

/** 窗口尺寸变化后把按钮拉回可视区域 */
export function keepInViewport(btn) {
  const onResize = () => {
    const rect = btn.getBoundingClientRect()
    place(btn, rect.left, rect.top)
  }
  window.addEventListener('resize', onResize)
  return () => window.removeEventListener('resize', onResize)
}

export function makeDraggable(btn) {
  let pointerId = null
  let startX = 0
  let startY = 0
  let originX = 0
  let originY = 0
  let moved = false

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (pointerId !== null) return

    pointerId = event.pointerId
    const rect = btn.getBoundingClientRect()
    startX = event.clientX
    startY = event.clientY
    originX = rect.left
    originY = rect.top
    moved = false
    btn.dragged = false
    btn.classList.add('dragging')

    try {
      btn.setPointerCapture(event.pointerId)
    } catch (error) {
      /* ignore */
    }
    event.preventDefault()
  }

  function onPointerMove(event) {
    if (pointerId !== event.pointerId) return

    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return

    moved = true
    btn.dragged = true
    place(btn, originX + dx, originY + dy)
  }

  function finish(event) {
    if (pointerId !== event.pointerId) return
    try {
      if (btn.hasPointerCapture(event.pointerId)) {
        btn.releasePointerCapture(event.pointerId)
      }
    } catch (error) {
      /* ignore */
    }
    pointerId = null
    btn.classList.remove('dragging')

    if (moved) {
      const rect = btn.getBoundingClientRect()
      writePosition(rect.left, rect.top)
    }
  }

  btn.addEventListener('pointerdown', onPointerDown)
  btn.addEventListener('pointermove', onPointerMove)
  btn.addEventListener('pointerup', finish)
  btn.addEventListener('pointercancel', finish)
}
