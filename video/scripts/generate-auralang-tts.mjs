import {execFileSync} from 'node:child_process';
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import WebSocket from 'ws';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const audioDir = join(root, 'public', 'audio');
mkdirSync(audioDir, {recursive: true});

const endpoint = process.env.CLOSEAI_TTS_ENDPOINT;
const token = process.env.CLOSEAI_TTS_TOKEN;
if (!endpoint || !token) {
  throw new Error('Set CLOSEAI_TTS_ENDPOINT and CLOSEAI_TTS_TOKEN to use your speech service.');
}
if (new URL(endpoint).protocol !== 'wss:') {
  throw new Error('CLOSEAI_TTS_ENDPOINT must use wss://.');
}
const model = 'cosyvoice-v3-flash';
const voice = 'longze_v3';
const lines = [
  ['01-launch', '地表最强大模型，正式发布。'],
  ['02-capabilities', '无限 Token，最强多模态。流式输出，想到哪发到哪。首字响应，三秒到十分钟。'],
  ['04-reveal', '因为最强大模型，就是你。'],
  ['05-deploy', 'I am L L M 开源、自托管。任何人都能把自己部署成标准模型 A P I。'],
  ['06-protocols', '兼容 Open A I、Anthropic、Gemini。换个地址和 Key，客户端直接接入。'],
  ['07-tour', '从 Playground 发问，请求立刻进入后台会话。'],
  ['08-workflow', '网页或手机都能接手。逐段回复，答案实时流回客户端。'],
  ['09-management', '自动回复、工具调用、密钥限额、设备管理。一台服务器就能运行。'],
  ['10-finale', '持续更新，欢迎参与。最强大模型，就是你。'],
];

const wavFromPcm = (pcm, sampleRate = 24000) => {
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
};

const synthesize = (text) =>
  new Promise((resolve, reject) => {
    const taskId = randomUUID().replaceAll('-', '');
    const chunks = [];
    let settled = false;
    const socket = new WebSocket(endpoint, {
      headers: {Authorization: `Bearer ${token}`},
    });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.terminate();
        reject(new Error('AuraLang TTS WebSocket 超时。'));
      }
    }, 60000);

    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(Buffer.concat(chunks));
    };

    socket.on('open', () => {
      socket.send(
        JSON.stringify({
          header: {action: 'run-task', task_id: taskId, streaming: 'duplex'},
          payload: {
            task_group: 'audio',
            task: 'tts',
            function: 'SpeechSynthesizer',
            model,
            parameters: {
              text_type: 'PlainText',
              voice,
              format: 'pcm',
              sample_rate: 24000,
              volume: 50,
              rate: 1.0,
              pitch: 1,
              enable_ssml: false,
              language_hints: ['zh'],
            },
            input: {},
          },
        }),
      );
    });

    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        chunks.push(Buffer.from(data));
        return;
      }
      const message = JSON.parse(data.toString('utf8'));
      const event = message.header?.event;
      if (event === 'task-started') {
        socket.send(
          JSON.stringify({
            header: {action: 'continue-task', task_id: taskId, streaming: 'duplex'},
            payload: {input: {text}},
          }),
        );
        socket.send(
          JSON.stringify({
            header: {action: 'finish-task', task_id: taskId, streaming: 'duplex'},
            payload: {input: {}},
          }),
        );
      } else if (event === 'task-finished') {
        finish();
      } else if (event === 'task-failed') {
        finish(new Error(message.header?.error_message ?? 'AuraLang TTS task failed.'));
      }
    });
    socket.on('error', finish);
    socket.on('close', () => {
      if (!settled) finish(new Error('AuraLang TTS WebSocket 在完成前关闭。'));
    });
  });

console.log(`Using ${model} / ${voice}`);

for (const [name, text] of lines) {
  const rawWav = join(audioDir, `${name}.auralang.wav`);
  const output = join(audioDir, `${name}.m4a`);
  const pcm = await synthesize(text);
  if (pcm.length === 0) throw new Error(`${name} 没有收到音频数据。`);
  writeFileSync(rawWav, wavFromPcm(pcm));
  execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      rawWav,
      '-af',
      'highpass=f=60,lowpass=f=13500,loudnorm=I=-17:TP=-1.8:LRA=7',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      output,
    ],
    {stdio: 'inherit'},
  );
  rmSync(rawWav);
  console.log(`${name}: ${pcm.length} PCM bytes`);
}

console.log(`Saved AuraLang narration to ${audioDir}`);
