/** Local energy/speech-band detector, not speaker recognition or ASR.
 * Conservative bounds for a supervised acoustic interruption pilot. */
export type AcousticFrame = { now: number; rms: number; speechFraction: number; playing: boolean }
export function createAcousticGate() {
  let floor = .012, calibratedAt: number | null = null, candidateAt: number | null = null
  let previous: number | null = null, frames = 0, triggered = false
  return (frame: AcousticFrame): number | null => {
    const { now, rms, speechFraction, playing } = frame
    if (triggered) return null
    if (!playing || !Number.isFinite(now) || !Number.isFinite(rms) || rms < 0 ||
        !Number.isFinite(speechFraction) || speechFraction < 0 || speechFraction > 1) {
      calibratedAt = candidateAt = previous = null; frames = 0; floor = .012; return null
    }
    if (previous !== null && (now <= previous || now - previous > 75)) {
      calibratedAt = candidateAt = null; frames = 0; floor = .012
    }
    previous = now
    if (calibratedAt === null) calibratedAt = now
    // Calibrate residual echo while the teacher is actually audible.
    if (now - calibratedAt < 400) {
      floor = Math.min(.15, Math.max(floor, rms)); return null
    }
    const positive = rms >= Math.max(.035, floor * 2.8) && speechFraction >= .65
    if (!positive) { candidateAt = null; frames = 0; return null }
    if (candidateAt === null) candidateAt = now
    frames++
    if (frames >= 10 && now - candidateAt >= 180) { triggered = true; return candidateAt }
    return null
  }
}

export type AcousticMonitor = { stop: () => void }
export function startAcousticMonitor(input: {
  isCurrent: () => boolean; isPlaying: () => boolean
  onReady: () => void; onTrigger: (candidateAt: number) => void; onUnavailable: () => void; onStopped?: () => void
}): AcousticMonitor {
  let stopped = false, media: MediaStream | null = null, context: AudioContext | null = null
  let source: MediaStreamAudioSourceNode | null = null, timer: number | undefined, deadline: number | undefined
  const onHidden = () => { if (document.visibilityState !== 'visible') unavailable() }
  const onPageHide = () => stop()
  const onEnded = () => unavailable()
  function stop() {
    if (stopped) return
    stopped = true
    if (timer !== undefined) window.clearInterval(timer)
    if (deadline !== undefined) window.clearTimeout(deadline)
    document.removeEventListener('visibilitychange', onHidden)
    window.removeEventListener('pagehide', onPageHide)
    media?.getTracks().forEach(t => { t.removeEventListener('ended', onEnded); t.stop() })
    try { source?.disconnect() } catch { /* already disconnected */ }
    if (context) void context.close().catch(() => undefined)
  }
  function unavailable() {
    if (stopped) return
    const current = input.isCurrent()
    stop()
    if (current) input.onUnavailable()
  }
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', onPageHide)
  deadline = window.setTimeout(unavailable, 12_000)
  void (async () => {
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioContext ||
          document.visibilityState !== 'visible' || !input.isCurrent()) { unavailable(); return }
      if (!input.isPlaying()) { stop(); input.onStopped?.(); return }
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: { exact: true }, noiseSuppression: true, autoGainControl: false }, video: false,
      })
      if (stopped || !input.isCurrent() || !input.isPlaying() || document.visibilityState !== 'visible') {
        acquired.getTracks().forEach(t => t.stop()); stop(); return
      }
      media = acquired
      const track = media.getAudioTracks()[0]
      // No detection when the browser cannot confirm echo cancellation.
      if (!track || track.readyState !== 'live' || track.getSettings().echoCancellation !== true) { unavailable(); return }
      track.addEventListener('ended', onEnded)
      context = new window.AudioContext()
      await context.resume()
      if (stopped || !input.isCurrent()) { stop(); return }
      if (!input.isPlaying()) { stop(); input.onStopped?.(); return }
      if (context.state !== 'running') { unavailable(); return }
      source = context.createMediaStreamSource(media)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0
      source.connect(analyser) // deliberately never connect to speakers
      const pcm = new Float32Array(analyser.fftSize), spectrum = new Float32Array(analyser.frequencyBinCount)
      const gate = createAcousticGate()
      input.onReady()
      timer = window.setInterval(() => {
        if (stopped) return
        if (!input.isCurrent() || document.visibilityState !== 'visible') { stop(); return }
        if (!input.isPlaying()) { stop(); input.onStopped?.(); return }
        if (context?.state !== 'running' || track.readyState !== 'live' || track.muted) { unavailable(); return }
        analyser.getFloatTimeDomainData(pcm)
        analyser.getFloatFrequencyData(spectrum)
        let energy = 0, total = 0, band = 0
        for (const sample of pcm) energy += sample * sample
        for (let i=1; i<spectrum.length; i++) {
          const power = Number.isFinite(spectrum[i]) ? Math.pow(10, spectrum[i]/10) : 0
          const hz = i * context.sampleRate / analyser.fftSize
          total += power
          if (hz >= 150 && hz <= 3500) band += power
        }
        const candidate = gate({ now: performance.now(), rms: Math.sqrt(energy/pcm.length),
          speechFraction: total > 0 ? band/total : 0, playing: input.isPlaying() })
        if (candidate !== null) {
          const current = input.isCurrent() && input.isPlaying()
          stop() // local detection samples are discarded; no recorder or provider here
          if (current) input.onTrigger(candidate)
        }
      }, 20)
    } catch { unavailable() }
  })()
  return { stop }
}
