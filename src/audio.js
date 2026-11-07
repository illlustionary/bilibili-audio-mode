let audioOnly = false
let audioElement = null

function startAudio(src) {
  audioElement = document.createElement('audio')
  audioElement.autoplay = true
  audioElement.controls = false
  audioElement.style.display = 'none'
  document.body.appendChild(audioElement)
  audioElement.src = src
}

function stopAudio() {
  if (!audioElement) return
  audioElement.pause()
  audioElement.src = ''
  audioElement.remove()
  audioElement = null
}

export function toggle(videos, btn, onUpdate) {
  if (!audioOnly) {
    audioOnly = true
    onUpdate('audio')

    videos.forEach(v => (v.style.display = 'none'))

    const src =
      Array.from(videos).find(v => v.currentSrc || v.src)?.currentSrc ||
      Array.from(videos).find(v => v.src)?.src
    if (!src) return

    if (!audioElement) startAudio(src)
  } else {
    audioOnly = false
    onUpdate('video')

    videos.forEach(v => (v.style.display = ''))
    stopAudio()
  }
}

export function isAudioOnly() {
  return audioOnly
}
