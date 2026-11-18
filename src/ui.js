let hideTimer = 0

export function showToast(text, duration = 3200) {
  if (!document.body) return

  let toast = document.querySelector('.bili-audio-toast')
  if (!toast) {
    toast = document.createElement('div')
    toast.className = 'bili-audio-toast'
    toast.setAttribute('role', 'status')
    document.body.appendChild(toast)
  }

  toast.textContent = text
  toast.classList.add('bili-audio-toast--show')

  clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    toast.classList.remove('bili-audio-toast--show')
  }, duration)
}
