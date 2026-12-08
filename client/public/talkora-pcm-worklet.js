// Mono 16 kHz PCM; no playback or persistence. Flush a final short frame on stop.
class TalkoraPcmCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new ArrayBuffer(3200)
    this.view = new DataView(this.buffer)
    this.count = 0
    this.stopped = false
    this.port.onmessage = (event) => {
      if (event.data === 'flush' && !this.stopped) {
        this.stopped = true
        this.emit()
        this.port.postMessage('flushed')
      }
    }
  }
  emit() {
    if (!this.count) return
    const frame = this.buffer.slice(0, this.count * 2)
    this.port.postMessage(frame, [frame])
    this.count = 0
  }
  process(inputs) {
    if (this.stopped) return true
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      const bounded = Math.max(-1, Math.min(1, sample))
      this.view.setInt16(this.count++ * 2, bounded < 0 ? bounded * 32768 : bounded * 32767, true)
      if (this.count === 1600) this.emit()
    }
    return true
  }
}
registerProcessor('talkora-pcm-capture', TalkoraPcmCapture)
