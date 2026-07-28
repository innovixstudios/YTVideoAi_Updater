// Two-tone completion chime, synthesized with the Web Audio API — no bundled sound asset to
// track, and it works immediately since the audio context is only created in direct response
// to a user-triggered action finishing (not on page load, where autoplay policies would block
// it). Shared by every long-running process (audio/prompt/image generation, video export) so
// a user working in another window/tab hears when something they kicked off is done.
export function playCompletionSound() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    ;([[880, 0], [1320, 0.09]] as const).forEach(([freq, delay]) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.001, now + delay)
      gain.gain.exponentialRampToValueAtTime(0.16, now + delay + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.3)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + delay)
      osc.stop(now + delay + 0.32)
    })
    setTimeout(() => ctx.close(), 500)
  } catch {
    // No Web Audio support (or autoplay blocked) — fail silently, this is a nice-to-have.
  }
}
