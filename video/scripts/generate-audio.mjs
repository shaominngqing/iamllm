import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import QRCode from 'qrcode';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const audioDir = join(publicDir, 'audio');
mkdirSync(audioDir, {recursive: true});

const sampleRate = 48000;
const seconds = 1695 / 30;
const frameCount = sampleRate * seconds;
const channels = 2;
const bytesPerSample = 2;
const dataSize = frameCount * channels * bytesPerSample;
const wav = Buffer.alloc(44 + dataSize);

wav.write('RIFF', 0);
wav.writeUInt32LE(36 + dataSize, 4);
wav.write('WAVE', 8);
wav.write('fmt ', 12);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(channels, 22);
wav.writeUInt32LE(sampleRate, 24);
wav.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
wav.writeUInt16LE(channels * bytesPerSample, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(dataSize, 40);

const notes = [55, 65.406, 49, 73.416];
const arpRatios = [1, 1.5, 2, 1.25, 1.5, 2, 2.5, 1.5];
const cuts = [0, 4.167, 12.167, 16, 23, 31, 36, 42.833, 50.167];

const fract = (x) => x - Math.floor(x);
const noise = (i) => fract(Math.sin(i * 12.9898) * 43758.5453) * 2 - 1;

for (let i = 0; i < frameCount; i++) {
  const t = i / sampleRate;
  const base = notes[Math.floor(t / 8) % notes.length];
  const slow = 0.5 - 0.5 * Math.cos(Math.min(1, (t % 8) / 1.5) * Math.PI);
  const pad =
    (Math.sin(2 * Math.PI * base * t) * 0.032 +
      Math.sin(2 * Math.PI * base * 1.5 * t + 0.7) * 0.019 +
      Math.sin(2 * Math.PI * base * 2 * t + 1.3) * 0.012) *
    (0.6 + slow * 0.4);

  const beatLength = 60 / 104;
  const beatPhase = (t % beatLength) / beatLength;
  const kickFreq = 46 + 62 * Math.exp(-beatPhase * 12);
  const kick = Math.sin(2 * Math.PI * kickFreq * t) * Math.exp(-beatPhase * 11) * 0.13;
  const hatPhase = ((t + beatLength / 2) % beatLength) / beatLength;
  const hat = noise(i) * Math.exp(-hatPhase * 46) * 0.023;

  const arpStep = Math.floor(t / (beatLength / 2));
  const arpPhase = (t % (beatLength / 2)) / (beatLength / 2);
  const arpFreq = base * 4 * arpRatios[arpStep % arpRatios.length];
  const arp = Math.sin(2 * Math.PI * arpFreq * t) * Math.exp(-arpPhase * 7) * 0.018;

  let chime = 0;
  for (const cut of cuts) {
    const dt = t - cut;
    if (dt >= 0 && dt < 1.15) {
      chime +=
        (Math.sin(2 * Math.PI * 660 * dt) + Math.sin(2 * Math.PI * 990 * dt) * 0.55) *
        Math.exp(-dt * 4.5) *
        0.028;
    }
  }

  const intro = Math.min(1, t / 1.4);
  const outro = Math.min(1, (seconds - t) / 2.2);
  const value = Math.max(-0.96, Math.min(0.96, (pad + kick + hat + arp + chime) * intro * outro));
  const left = Math.round(value * 32767);
  const right = Math.round((value * 0.96 + Math.sin(2 * Math.PI * base * 2.01 * t) * 0.004) * 32767);
  const offset = 44 + i * 4;
  wav.writeInt16LE(left, offset);
  wav.writeInt16LE(right, offset + 2);
}

writeFileSync(join(audioDir, 'soundtrack.wav'), wav);

const qrPath = join(publicDir, 'github-qr.png');
if (existsSync(qrPath)) rmSync(qrPath);
await QRCode.toFile(qrPath, 'https://github.com/shaominngqing/iamllm', {
  width: 700,
  margin: 1,
  color: {dark: '#111A16', light: '#F7F8F3'},
  errorCorrectionLevel: 'H',
});

console.log(`Generated soundtrack and QR assets in ${publicDir}`);
