/// <reference lib="webworker" />

interface LoadMessage {
  type: 'load'
  key: string
  url: string
  tier: 't' | 'm' | 'f'
  enqueuedAt: number
}

interface CancelMessage {
  type: 'cancel'
  key: string
}

type WorkerIn = LoadMessage | CancelMessage

const inflight = new Map<string, AbortController>()

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  const msg = ev.data
  if (msg.type === 'cancel') {
    const ctrl = inflight.get(msg.key)
    if (ctrl) {
      ctrl.abort()
      inflight.delete(msg.key)
    }
    return
  }

  if (msg.type === 'load') {
    const ctrl = new AbortController()
    inflight.set(msg.key, ctrl)
    const startedAt = performance.now()
    const queueWaitMs = Math.max(0, startedAt - msg.enqueuedAt)
    try {
      const res = await fetch(msg.url, { signal: ctrl.signal })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const blob = await res.blob()
      if (ctrl.signal.aborted) return
      const tDec = performance.now()
      const bitmap = await createImageBitmap(blob)
      const decodeMs = performance.now() - tDec
      if (ctrl.signal.aborted) {
        bitmap.close()
        return
      }
      inflight.delete(msg.key)
      self.postMessage(
        {
          type: 'loaded',
          key: msg.key,
          url: msg.url,
          tier: msg.tier,
          bitmap,
          queueWaitMs,
          decodeMs,
        },
        [bitmap],
      )
    } catch (err) {
      inflight.delete(msg.key)
      if (!ctrl.signal.aborted) {
        self.postMessage({
          type: 'error',
          key: msg.key,
          url: msg.url,
          tier: msg.tier,
          error: err instanceof Error ? err.message : 'fetch failed',
        })
      }
    }
  }
}
