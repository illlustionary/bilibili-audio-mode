const STORAGE_KEY = 'bilibili_audio_btn_pos'

export function loadPosition(btn) {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  if (saved.x != null && saved.y != null) {
    btn.style.transform = `translate(${saved.x}px, ${saved.y}px)`
    return true
  }
  return false
}

export function makeDraggable(btn) {
  let startX = 0, startY = 0
  let originX = 0, originY = 0

  function onPointerDown(e) {
    btn.setPointerCapture(e.pointerId)
    const r = btn.getBoundingClientRect()
    startX = e.clientX
    startY = e.clientY
    originX = r.left
    originY = r.top
    btn.dragged = false
    btn.style.cursor = 'grabbing'
    e.preventDefault()
  }

  function onPointerMove(e) {
    if (!btn.hasPointerCapture(e.pointerId)) return
    btn.dragged = true
    const x = Math.max(0, Math.min(
      originX + (e.clientX - startX),
      window.innerWidth - btn.offsetWidth
    ))
    const y = Math.max(0, Math.min(
      originY + (e.clientY - startY),
      window.innerHeight - btn.offsetHeight
    ))
    btn.style.transform = `translate(${x}px, ${y}px)`
  }

  function onPointerUp(e) {
    if (!btn.hasPointerCapture(e.pointerId)) return
    btn.releasePointerCapture(e.pointerId)
    btn.style.cursor = ''
    if (btn.dragged) {
      const r = btn.getBoundingClientRect()
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ x: r.left, y: r.top }))
    }
  }

  btn.addEventListener('pointerdown', onPointerDown)
  btn.addEventListener('pointermove', onPointerMove)
  btn.addEventListener('pointerup', onPointerUp)
}
