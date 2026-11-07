import { toggle, isAudioOnly } from './audio.js'

export function observeVideoChanges(btn, updateUi, getVideos) {
  const observer = new MutationObserver(() => {
    if (!isAudioOnly()) return
    const videos = getVideos()
    if (videos.some(v => v.style.display !== 'none')) toggle(videos, btn, updateUi)
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return observer
}
