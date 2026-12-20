import { partials } from '../src/live/bell'

const rate = 44100
const rest = [[660, 0.16, 0.34], [990, 0.045, 0.24], [880, 0.12, 0.48, 0.145], [1320, 0.038, 0.29, 0.145]]

function wav(notes: number[][]) {
  const duration = Math.max(...notes.map(([, , length, start = 0]) => start + length))
  const samples = Math.ceil(duration * rate)
  const data = Buffer.alloc(44 + samples * 2)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    let value = 0
    for (const [frequency, level, length, start = 0] of notes) {
      const t = i / rate - start
      if (t < 0 || t >= length) continue
      const gain = t < 0.018 ? t / 0.018 : (0.00001 / level) ** ((t - 0.018) / (length - 0.018))
      value += level * gain * Math.sin(2 * Math.PI * frequency * t)
    }
    data.writeInt16LE(Math.round(value * 32767), 44 + i * 2)
  }
  return data
}

await Bun.write(process.argv[2] + '/bell.wav', wav(partials))
await Bun.write(process.argv[2] + '/rest.wav', wav(rest))
