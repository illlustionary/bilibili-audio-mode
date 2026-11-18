const PLAY_INFO_API =
  'https://api.live.bilibili.com/xlive/web-room/v2/index/getRoomPlayInfo'
// 缓存 10 分钟，落后于签名过期时间，避免用到失效地址
const CACHE_TTL = 10 * 60 * 1000

/** @type {null | { url: string, qn: string | number, roomId: string | null, at: number }} */
let cache = null

function matchRoomId(pathname) {
  const matched = pathname.match(/\/(?:blanc\/|h5\/|blackboard\/)?(\d+)(?:\/|$)/)
  return matched ? matched[1] : null
}

export function getRoomId() {
  const fromQuery = new URLSearchParams(location.search).get('room_id')
  if (fromQuery && /^\d+$/.test(fromQuery)) return fromQuery

  const own = matchRoomId(location.pathname)
  if (own) return own

  if (window !== window.top) {
    try {
      const topRoomId = matchRoomId(window.top.location.pathname)
      if (topRoomId) return topRoomId
      const topQuery = new URLSearchParams(window.top.location.search).get(
        'room_id'
      )
      if (topQuery && /^\d+$/.test(topQuery)) return topQuery
    } catch (error) {
      /* 跨域 iframe 读不到顶层地址，忽略 */
    }
  }
  return null
}

function isExpired(url) {
  try {
    const expires = new URL(url, location.href).searchParams.get('expires')
    if (!expires) return false
    return Number(expires) * 1000 < Date.now() + 60 * 1000
  } catch (error) {
    return false
  }
}

function save(picked, roomId) {
  cache = {
    url: picked.url,
    qn: picked.qn || '',
    roomId: roomId || null,
    at: Date.now(),
  }
  return cache
}

/** 同步读取当前可用缓存，没有则返回 null */
export function peekStream() {
  if (!cache) return null
  if (Date.now() - cache.at > CACHE_TTL) return null
  if (isExpired(cache.url)) return null
  const currentRoom = getRoomId()
  if (currentRoom && cache.roomId && currentRoom !== cache.roomId) return null
  return cache
}

function pickFlv(playurlInfo) {
  const streams =
    (playurlInfo && playurlInfo.playurl && playurlInfo.playurl.stream) || []
  for (const stream of streams) {
    if (stream.protocol_name && stream.protocol_name !== 'http_stream') continue
    const formats = stream.format || []
    const flv =
      formats.find((item) => item.format_name === 'flv') || formats[0]
    if (!flv) continue
    const codecs = flv.codec || []
    const codec = codecs.find((item) => item.codec_name === 'avc') || codecs[0]
    if (!codec || !codec.base_url) continue
    const urlInfo = (codec.url_info || [])[0]
    if (!urlInfo || !urlInfo.host) continue
    return {
      url: `${urlInfo.host}${codec.base_url}${urlInfo.extra || ''}`,
      qn: codec.current_qn,
    }
  }
  return null
}

async function fetchPlayInfo(roomId) {
  const params = new URLSearchParams({
    room_id: String(roomId),
    protocol: '0',
    format: '0',
    codec: '0',
    // 音频模式下画面不看，取低清晰度可以显著降低带宽占用
    qn: '150',
    platform: 'web',
    ptype: '8',
  })
  const response = await fetch(`${PLAY_INFO_API}?${params.toString()}`, {
    credentials: 'omit',
  })
  if (!response.ok) throw new Error(`取流接口返回 HTTP ${response.status}`)

  const json = await response.json()
  if (json.code !== 0) {
    const error = new Error(
      `取流接口返回 ${json.code}${json.message ? `（${json.message}）` : ''}`
    )
    error.fatal = json.code === -400 || json.code === -404
    throw error
  }
  if (json.data && json.data.live_status === 0) {
    const error = new Error('当前直播间未开播')
    error.fatal = true
    throw error
  }
  const playurlInfo = json.data && json.data.playurl_info
  if (!playurlInfo) {
    // 轮播/无权限等情况接口可能不给地址，交给页面数据与资源记录兜底
    const error = new Error('取流接口没有返回播放地址')
    error.notLive = true
    throw error
  }
  return playurlInfo
}

function findPlayurlInfo(node, depth, seen) {
  if (!node || typeof node !== 'object' || depth > 6 || seen.has(node)) {
    return null
  }
  seen.add(node)

  if (node.playurl && Array.isArray(node.playurl.stream)) {
    return { playurl: node.playurl }
  }
  if (node.playurl_info && node.playurl_info.playurl) {
    return node.playurl_info
  }
  if (node.data && node.data.playurl_info) {
    return node.data.playurl_info
  }

  const keys = Object.keys(node)
  for (let i = 0; i < keys.length; i += 1) {
    const value = node[keys[i]]
    if (value && typeof value === 'object') {
      const hit = findPlayurlInfo(value, depth + 1, seen)
      if (hit) return hit
    }
  }
  return null
}

/** 页面自身已经拿到过播放信息，兜底用 */
function readPageGlobal() {
  try {
    return findPlayurlInfo(window.__NEPTUNE_IS_MY_WAIFU__, 0, new Set())
  } catch (error) {
    return null
  }
}

/** 页面已经请求过的 FLV 地址，最后兜底 */
function findFlvInPerformance() {
  let entries = []
  try {
    entries = performance.getEntriesByType('resource')
  } catch (error) {
    return null
  }
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const url = entries[i].name || ''
    if (!/\.flv(\?|$)/i.test(url)) continue
    if (!/(bilivideo\.com|live-bvc|live\.bilibili\.com)/i.test(url)) continue
    if (isExpired(url)) continue
    return url
  }
  return null
}

/**
 * 获取可独立播放的 HTTP-FLV 地址。
 * 优先走取流接口（可控清晰度），失败再依次尝试页面数据与资源记录。
 */
export async function resolveStreamUrl({ refresh = false } = {}) {
  if (!refresh) {
    const cached = peekStream()
    if (cached) return cached
  }

  const roomId = getRoomId()
  const problems = []
  let notLive = false

  if (roomId) {
    try {
      const info = await fetchPlayInfo(roomId)
      const picked = pickFlv(info)
      if (picked) return save(picked, roomId)
      problems.push('取流接口没有返回 FLV 地址')
    } catch (error) {
      if (error && error.fatal) throw error
      if (error && error.notLive) notLive = true
      problems.push((error && error.message) || String(error))
    }
  }

  const fromGlobal = pickFlv(readPageGlobal())
  if (fromGlobal) return save(fromGlobal, roomId)

  const fromPerformance = findFlvInPerformance()
  if (fromPerformance) {
    return save({ url: fromPerformance, qn: '' }, roomId)
  }

  const error = new Error(
    notLive
      ? '当前直播间未开播'
      : problems.length
        ? '获取直播流失败，请稍后重试'
        : '没有找到可用的直播流地址，可能尚未开播'
  )
  error.fatal = true
  throw error
}

/** 预取地址，点击按钮时可以直接同步开播，避免丢用户手势 */
export function prefetchStream() {
  resolveStreamUrl().catch(() => {
    /* 预取失败不打扰用户，真正切换时再提示 */
  })
}
