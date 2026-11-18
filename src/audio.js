import mpegts from 'mpegts.js'
import { peekStream, resolveStreamUrl } from './stream.js'
import { showToast } from './ui.js'

const ENGINE_CLASS = 'bili-audio-engine'
const MAX_RETRY = 3

let audioOnly = false
/** @type {null | { player: any, el: HTMLVideoElement, videos: Map<HTMLVideoElement, { display: string, muted: boolean, paused: boolean }>, pageKey: string, attempts: number, timer: number }} */
let session = null
let modeListener = () => {}

export function setModeListener(listener) {
  modeListener = listener
}

export function isAudioOnly() {
  return audioOnly
}

function pageKey() {
  return `${location.pathname}${location.search}`
}

function pickPrimary(videos) {
  let best = null
  let bestArea = -1
  for (const video of videos) {
    let area = 0
    try {
      const rect = video.getBoundingClientRect()
      area = Math.max(0, rect.width) * Math.max(0, rect.height)
    } catch (error) {
      area = 0
    }
    if (area > bestArea) {
      best = video
      bestArea = area
    }
  }
  if (bestArea > 0) return best
  return videos.find((video) => !video.paused) || videos[0] || null
}

function createEngine(source) {
  const el = document.createElement('video')
  el.className = ENGINE_CLASS
  el.setAttribute('playsinline', '')
  el.autoplay = true
  el.preload = 'auto'
  el.volume = source && Number.isFinite(source.volume) ? source.volume : 1
  // 用户点“音频模式”就是为了听声音，这里强制取消静音
  el.muted = false
  el.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1;'
  document.body.appendChild(el)
  return el
}

function stopPlayer() {
  if (!session || !session.player) return
  const player = session.player
  session.player = null
  try {
    player.pause()
  } catch (error) {
    /* 销毁阶段的异常不影响后续清理 */
  }
  try {
    player.unload()
  } catch (error) {
    /* ignore */
  }
  try {
    player.detachMediaElement()
  } catch (error) {
    /* ignore */
  }
  try {
    player.destroy()
  } catch (error) {
    /* ignore */
  }
}

function startPlayer(url) {
  if (!session || !audioOnly) return
  stopPlayer()

  const player = mpegts.createPlayer(
    {
      type: 'flv',
      isLive: true,
      hasAudio: true,
      // 关键：声明没有视频轨，mpegts 会跳过视频解析，才真正省下解码开销
      hasVideo: false,
      cors: true,
      url,
    },
    {
      enableStashBuffer: false,
      stashInitialSize: 128,
      liveBufferLatencyChasing: true,
      autoCleanupSourceBuffer: true,
      autoCleanupMaxBackwardDuration: 30,
      autoCleanupMinBackwardDuration: 15,
    }
  )

  session.player = player
  player.attachMediaElement(session.el)

  player.on(mpegts.Events.ERROR, (type, detail, info) => {
    console.warn('[bili-audio] 音频流错误', type, detail, info)
    scheduleReconnect()
  })
  player.on(mpegts.Events.LOADING_COMPLETE, () => {
    // 直播流被服务端断开时的常规表现，重新拉流即可
    scheduleReconnect()
  })

  player.load()

  const playing = player.play()
  if (playing && typeof playing.catch === 'function') {
    playing.catch((error) => {
      if (error && error.name === 'NotAllowedError') {
        fail('浏览器阻止了音频自动播放，请再点一次按钮')
      }
    })
  }
}

function scheduleReconnect() {
  if (!audioOnly || !session || session.timer) return
  if (session.attempts >= MAX_RETRY) {
    fail('音频流连续连接失败，已切回视频')
    return
  }

  session.attempts += 1
  const delay = 1000 * session.attempts
  session.timer = window.setTimeout(() => {
    if (!audioOnly || !session) return
    session.timer = 0
    resolveStreamUrl({ refresh: true })
      .then((stream) => {
        if (!audioOnly || !session) return
        startPlayer(stream.url)
      })
      .catch((error) => {
        fail((error && error.message) || '音频流连接失败，已切回视频')
      })
  }, delay)
}

function fail(message) {
  if (!audioOnly) return
  showToast(message, 4200)
  exitAudioMode()
}

function restoreVideo(video, state) {
  try {
    video.style.display = state.display
  } catch (error) {
    /* ignore */
  }
  try {
    video.muted = state.muted
  } catch (error) {
    /* ignore */
  }
  if (state.paused || !video.isConnected) return

  try {
    // 直播被暂停过一段时间后，恢复到最新进度
    const seekable = video.seekable
    if (seekable && seekable.length) {
      const end = seekable.end(seekable.length - 1)
      if (end - video.currentTime > 2) video.currentTime = end
    }
    const playing = video.play()
    if (playing && typeof playing.catch === 'function') {
      playing.catch(() => {
        /* 浏览器可能要求用户手动恢复，静默忽略 */
      })
    }
  } catch (error) {
    /* ignore */
  }
}

function waitForVideos(collect, timeout = 2000) {
  const found = collect()
  if (found.length) return Promise.resolve(found)

  return new Promise((resolve) => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      const videos = collect()
      if (videos.length || Date.now() - started >= timeout) {
        clearInterval(timer)
        resolve(videos)
      }
    }, 250)
  })
}

export async function enterAudioMode(collectVideos) {
  if (audioOnly) return

  const videos = await waitForVideos(collectVideos)
  if (audioOnly) return

  const targets = videos.filter(
    (video) => video && !video.classList.contains(ENGINE_CLASS)
  )
  // 播放器可能还没创建 <video>，但音频流本身已经可以播放；
  // 后续出现的 video 由 syncVideos 负责隐藏并暂停。

  const features = mpegts.getFeatureList()
  if (!features || !features.mseLivePlayback) {
    throw new Error('当前浏览器不支持纯音频播放')
  }

  const cached = peekStream()
  const stream = cached || (await resolveStreamUrl())
  if (audioOnly) return

  const primary = pickPrimary(targets)
  const el = createEngine(primary)

  const saved = new Map()
  for (const video of targets) {
    saved.set(video, {
      display: video.style.display,
      muted: video.muted,
      paused: video.paused,
    })
    video.style.display = 'none'
    video.muted = true
    try {
      video.pause()
    } catch (error) {
      /* ignore */
    }
  }

  session = {
    player: null,
    el,
    videos: saved,
    pageKey: pageKey(),
    attempts: 0,
    timer: 0,
  }
  audioOnly = true
  modeListener('audio')

  try {
    startPlayer(stream.url)
  } catch (error) {
    fail((error && error.message) || '音频流初始化失败，已切回视频')
  }
}

export function exitAudioMode() {
  if (!session) {
    audioOnly = false
    return
  }

  if (session.timer) {
    clearTimeout(session.timer)
    session.timer = 0
  }

  const { videos, el } = session
  stopPlayer()
  try {
    el.remove()
  } catch (error) {
    /* ignore */
  }

  for (const [video, state] of videos) {
    restoreVideo(video, state)
  }

  session = null
  audioOnly = false
  modeListener('video')
}

/** 音频模式期间，把后来出现/被页面重新显示的视频重新隐藏并暂停 */
export function syncVideos(videos) {
  if (!audioOnly || !session) return

  for (const video of videos) {
    if (!video || video.classList.contains(ENGINE_CLASS)) continue
    if (!session.videos.has(video)) {
      session.videos.set(video, {
        display: video.style.display,
        muted: video.muted,
        paused: video.paused,
      })
    }
    if (video.style.display !== 'none') video.style.display = 'none'
    if (!video.paused) {
      video.muted = true
      try {
        video.pause()
      } catch (error) {
        /* ignore */
      }
    }
  }
}

/** 站内切换直播间后，重新拉取新房间的音频流 */
export async function handleUrlChange() {
  if (!audioOnly || !session) return
  if (pageKey() === session.pageKey) return

  session.pageKey = pageKey()
  session.attempts = 0

  try {
    const stream = await resolveStreamUrl({ refresh: true })
    if (!audioOnly || !session) return
    startPlayer(stream.url)
  } catch (error) {
    fail((error && error.message) || '切换直播间后获取音频失败')
  }
}
