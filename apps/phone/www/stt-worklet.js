/**
 * AudioWorkletProcessor streaming 16 kHz mono Float32 LE PCM frames (sherpa-onnx online WS standard,
 * ~100 ms / 1,600 samples) plus RMS/peak clipping telemetry off the main thread (STT-02, STT-08).
 */
class IrisSttProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 1600;
    this.bufF32 = new Float32Array(this.chunkSamples);
    this.pos = 0;
    this.acc = 0;
    this.accCount = 0;
    this.step = sampleRate / this.targetRate;
    this.nextAt = 0;
    this.sumSq = 0;
    this.peak = 0;
    this.rawCount = 0;
  }

  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch || !ch.length) return true;
    for (let i = 0; i < ch.length; i += 1) {
      const s = ch[i];
      const abs = s < 0 ? -s : s;
      if (abs > this.peak) this.peak = abs;
      this.sumSq += s * s;
      this.rawCount += 1;
      this.acc += s;
      this.accCount += 1;
      if (i + 1 >= this.nextAt) {
        const avg = Math.max(-1, Math.min(1, this.acc / Math.max(1, this.accCount)));
        this.bufF32[this.pos++] = avg;
        this.acc = 0;
        this.accCount = 0;
        this.nextAt += this.step;
        if (this.pos >= this.chunkSamples) {
          const rms = Math.sqrt(this.sumSq / Math.max(1, this.rawCount));
          const copyF32 = this.bufF32.slice(0);
          this.port.postMessage(
            { pcmF32: copyF32.buffer, rms, peak: this.peak, clipping: this.peak >= 0.98 },
            [copyF32.buffer],
          );
          this.pos = 0;
          this.sumSq = 0;
          this.peak = 0;
          this.rawCount = 0;
        }
      }
    }
    this.nextAt -= ch.length;
    if (this.nextAt < 0) this.nextAt = 0;
    return true;
  }
}

registerProcessor("iris-stt-processor", IrisSttProcessor);
