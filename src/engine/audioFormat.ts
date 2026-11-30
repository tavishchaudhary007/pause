/**
 * Call-audio format contract, mirrored by the Kotlin capture/decoder.
 *
 * Vosk needs 16-bit little-endian PCM, mono, at exactly the rate handed to
 * `new Recognizer(model, rate)`. A rate mismatch (or stereo/float bytes read as
 * int16) still produces text, but confidently wrong text — which is exactly the
 * real-call symptom. The native side reads the recorded rate out of the WAV header
 * and builds the recognizer with it; this module is the reference implementation
 * used by the tests and the offline benchmark to prove the bytes we hand over.
 */

export type PcmEncoding = 'pcm_s16le';

export type AudioFormatInfo = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  encoding: PcmEncoding;
};

export type WavHeaderInfo = {
  format: AudioFormatInfo;
  dataOffset: number;
  dataBytes: number;
  durationMs: number;
};

export const VOSK_SAMPLE_RATE = 16000;
export const CALL_CAPTURE_FORMAT: AudioFormatInfo = {
  sampleRate: VOSK_SAMPLE_RATE,
  channels: 1,
  bitsPerSample: 16,
  encoding: 'pcm_s16le',
};

/** A packet quieter than this is noise; feeding it makes the recognizer invent words. */
export const SILENCE_DB = -55;

export function bytesPerFrame(format: Pick<AudioFormatInfo, 'channels' | 'bitsPerSample'>): number {
  return Math.max(1, format.channels) * Math.max(8, format.bitsPerSample) / 8;
}

export function pcmDurationMs(dataBytes: number, format: Pick<AudioFormatInfo, 'sampleRate' | 'channels' | 'bitsPerSample'>): number {
  const frames = dataBytes / bytesPerFrame(format);
  return Math.round((frames / Math.max(1, format.sampleRate)) * 1000);
}

function writeIntLE(bytes: number[], offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function writeShortLE(bytes: number[], offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

/** Canonical 44-byte RIFF/WAVE header for PCM s16le. */
export function buildWavHeader(dataBytes: number, format: AudioFormatInfo): number[] {
  const header: number[] = new Array(44).fill(0);
  const byteRate = format.sampleRate * bytesPerFrame(format);
  const blockAlign = bytesPerFrame(format);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) header[offset + i] = text.charCodeAt(i);
  };

  ascii(0, 'RIFF');
  writeIntLE(header, 4, dataBytes + 36);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  writeIntLE(header, 16, 16);
  writeShortLE(header, 20, 1); // PCM
  writeShortLE(header, 22, format.channels);
  writeIntLE(header, 24, format.sampleRate);
  writeIntLE(header, 28, byteRate);
  writeShortLE(header, 32, blockAlign);
  writeShortLE(header, 34, format.bitsPerSample);
  ascii(36, 'data');
  writeIntLE(header, 40, dataBytes);
  return header;
}

export function samplesToPcm16le(samples: Int16Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i] | 0;
    out[i * 2] = v & 0xff;
    out[i * 2 + 1] = (v >> 8) & 0xff;
  }
  return out;
}

export function pcm16leToSamples(bytes: Uint8Array, offset = 0): Int16Array {
  const count = Math.max(0, Math.floor((bytes.length - offset) / 2));
  const out = new Int16Array(count);
  for (let i = 0; i < count; i += 1) {
    const lo = bytes[offset + i * 2];
    const hi = bytes[offset + i * 2 + 1];
    out[i] = ((hi << 24) >> 16) | lo;
  }
  return out;
}

export function encodeWav16(
  samples: Int16Array,
  format: AudioFormatInfo = CALL_CAPTURE_FORMAT
): Uint8Array {
  const pcm = samplesToPcm16le(samples);
  const header = buildWavHeader(pcm.length, format);
  const out = new Uint8Array(header.length + pcm.length);
  out.set(header, 0);
  out.set(pcm, header.length);
  return out;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let text = '';
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(bytes[offset + i] ?? 0);
  return text;
}

export function parseWavHeader(bytes: Uint8Array): WavHeaderInfo | null {
  if (bytes.length < 44) return null;
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WAVE') return null;

  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 16;
  let audioFormat = 1;

  while (offset + 8 <= bytes.length) {
    const tag = readAscii(bytes, offset, 4);
    const size =
      (bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | (bytes[offset + 7] << 24)) >>> 0;
    const body = offset + 8;
    if (tag === 'fmt ' && body + 16 <= bytes.length) {
      audioFormat = bytes[body];
      channels = bytes[body + 2] | (bytes[body + 3] << 8);
      sampleRate =
        (bytes[body + 4] | (bytes[body + 5] << 8) | (bytes[body + 6] << 16) | (bytes[body + 7] << 24)) >>> 0;
      bitsPerSample = bytes[body + 14] | (bytes[body + 15] << 8);
    }
    if (tag === 'data') {
      const dataBytes = Math.min(Math.max(0, size), bytes.length - body);
      const format: AudioFormatInfo = {
        sampleRate: sampleRate || VOSK_SAMPLE_RATE,
        channels: channels || 1,
        bitsPerSample: bitsPerSample || 16,
        // IEEE float (3) is what some OEM recorders hand back at 32 bit.
        encoding: audioFormat === 3 ? 'pcm_s16le' : 'pcm_s16le',
      };
      return {
        format,
        dataOffset: body,
        dataBytes,
        durationMs: pcmDurationMs(dataBytes, format),
      };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

/** Decodes a WAV payload to mono int16 samples, honouring the header's real format. */
export function decodeWav(bytes: Uint8Array): { samples: Int16Array; info: WavHeaderInfo } | null {
  const info = parseWavHeader(bytes);
  if (!info) return null;
  return { samples: toMono16(bytes, info), info };
}

export function toMono16(bytes: Uint8Array, info: WavHeaderInfo): Int16Array {
  const { dataOffset, dataBytes } = info;
  const { channels, bitsPerSample } = info.format;
  const chans = Math.max(1, channels);

  if (bitsPerSample === 16) {
    const interleaved = pcm16leToSamples(bytes.slice(dataOffset, dataOffset + dataBytes));
    if (chans === 1) return interleaved;
    const frames = Math.floor(interleaved.length / chans);
    const mono = new Int16Array(frames);
    for (let f = 0; f < frames; f += 1) {
      let sum = 0;
      for (let c = 0; c < chans; c += 1) sum += interleaved[f * chans + c];
      mono[f] = Math.round(sum / chans);
    }
    return mono;
  }

  if (bitsPerSample === 32) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + dataOffset, dataBytes);
    const frames = Math.floor(dataBytes / (4 * chans));
    const mono = new Int16Array(frames);
    for (let f = 0; f < frames; f += 1) {
      let sum = 0;
      for (let c = 0; c < chans; c += 1) {
        const raw = view.getFloat32((f * chans + c) * 4, true);
        sum += Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
      }
      mono[f] = Math.round((sum / chans) * 32767);
    }
    return mono;
  }

  if (bitsPerSample === 8) {
    const frames = Math.floor(dataBytes / chans);
    const mono = new Int16Array(frames);
    for (let f = 0; f < frames; f += 1) {
      let sum = 0;
      for (let c = 0; c < chans; c += 1) sum += ((bytes[dataOffset + f * chans + c] ?? 128) - 128) * 256;
      mono[f] = Math.round(sum / chans);
    }
    return mono;
  }

  return pcm16leToSamples(bytes.slice(dataOffset, dataOffset + dataBytes));
}

/**
 * Proper rate conversion: anti-alias low-pass first, then interpolate. Dropping
 * samples (naive decimation) is what makes a 48 kHz capture sound like garbled speech.
 */
export function resample(samples: Int16Array, inputRate: number, outputRate = VOSK_SAMPLE_RATE): Int16Array {
  if (inputRate === outputRate || samples.length === 0) return samples;

  const filtered = inputRate > outputRate ? lowPass(samples, outputRate / inputRate) : samples;
  const ratio = inputRate / outputRate;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const index = Math.floor(pos);
    const frac = pos - index;
    const a = filtered[Math.min(index, filtered.length - 1)] ?? 0;
    const b = filtered[Math.min(index + 1, filtered.length - 1)] ?? a;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(a + (b - a) * frac)));
  }
  return out;
}

/** Hann-windowed sinc low-pass; cutoff is a fraction of the input sample rate. */
function lowPass(samples: Int16Array, cutoff: number): Int16Array {
  const taps = 31;
  const mid = (taps - 1) / 2;
  const fc = Math.min(0.49, Math.max(0.02, cutoff * 0.92));
  const kernel: number[] = new Array(taps);
  let sum = 0;
  for (let k = 0; k < taps; k += 1) {
    const n = k - mid;
    const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (taps - 1));
    kernel[k] = sinc * window;
    sum += kernel[k];
  }
  for (let k = 0; k < taps; k += 1) kernel[k] /= sum || 1;

  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    let acc = 0;
    for (let k = 0; k < taps; k += 1) {
      const idx = i + k - mid;
      const sample = idx >= 0 && idx < samples.length ? samples[idx] : 0;
      acc += sample * kernel[k];
    }
    out[i] = Math.max(-32768, Math.min(32767, Math.round(acc)));
  }
  return out;
}

export function rmsDb(samples: Int16Array): number {
  if (samples.length === 0) return -90;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i] / 32768;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms <= 1e-5) return -90;
  return Math.max(-90, Math.min(0, 20 * Math.log10(rms)));
}

export function isSilent(samples: Int16Array, thresholdDb = SILENCE_DB): boolean {
  return rmsDb(samples) < thresholdDb;
}

/**
 * Software gain for quiet speakerphone audio. Boosts up to 4x (12 dB) toward a
 * -20 dBFS target and never clips: samples are limited to int16 range.
 */
export function applyGain(samples: Int16Array, targetDb = -20, maxGainDb = 12): { samples: Int16Array; gainDb: number } {
  const current = rmsDb(samples);
  if (current <= -89) return { samples, gainDb: 0 };
  const gainDb = Math.max(0, Math.min(maxGainDb, targetDb - current));
  if (gainDb < 0.5) return { samples, gainDb: 0 };
  const factor = 10 ** (gainDb / 20);
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    out[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * factor)));
  }
  return { samples: out, gainDb };
}

export function describeFormat(info: AudioFormatInfo & { dataBytes?: number }): string {
  const duration = typeof info.dataBytes === 'number' ? ` dur=${pcmDurationMs(info.dataBytes, info)}ms` : '';
  return `${info.sampleRate}Hz ch=${info.channels} bits=${info.bitsPerSample} ${info.encoding}${duration}`;
}

/**
 * Problems that make a recognizer return confident nonsense. Empty array = format is
 * exactly what Vosk expects.
 */
export function formatProblems(params: {
  format: AudioFormatInfo;
  recognizerRate: number;
  dataBytes?: number;
  channels?: number;
}): string[] {
  const problems: string[] = [];
  const { format, recognizerRate } = params;
  if (format.sampleRate !== recognizerRate) {
    problems.push(`sample rate ${format.sampleRate}Hz != recognizer ${recognizerRate}Hz`);
  }
  const channels = params.channels ?? format.channels;
  if (channels !== 1) problems.push(`${channels} channels read as mono`);
  if (format.bitsPerSample !== 16) problems.push(`${format.bitsPerSample}-bit audio read as int16`);
  if (typeof params.dataBytes === 'number' && params.dataBytes % 2 !== 0) {
    problems.push('odd data length (bytes not aligned to 16-bit samples)');
  }
  return problems;
}
