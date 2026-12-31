import { Embed } from './yapper.js';
import * as rtc from '@livekit/rtc-node';
import { EdgeTTS } from 'node-edge-tts';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const uploadedFfmpegPath = resolve(process.cwd(), 'ffmpeg');
const bundledFfmpegPath = ffmpegInstaller?.path;
const ffmpegExecutable = existsSync(uploadedFfmpegPath)
  ? uploadedFfmpegPath
  : bundledFfmpegPath;

if (!ffmpegExecutable || !existsSync(ffmpegExecutable)) {
  throw new Error(
    'FFmpeg is missing. The bundled @ffmpeg-installer/ffmpeg binary was not installed. ' +
    'Reinstall project dependencies so the Linux FFmpeg package is included.'
  );
}

export function registerCatVoice(bot) {
const voiceSessions = new Map();
const SAMPLE_RATE = 48000;
const CHANNELS = 2;

function sendCard(channelId, title, description, color = '#f08a24', fields = []) {
  const embed = new Embed()
    .author("My Yapin' Cat")
    .title(title)
    .description(description)
    .color(color)
    .footer('A little kitty assistant • Yapin')
    .timestamp();
  for (const field of fields) embed.field(field.name, field.value, field.inline ?? false);
  return bot.send(channelId, '', { embeds: [embed] });
}

function makeCatSound(kind, duration, volume = 0.55) {
  const sampleCount = Math.floor(SAMPLE_RATE * duration);
  const buffer = Buffer.alloc(sampleCount * CHANNELS * 2);
  let phase = 0;
  let breathNoise = 0;
  let previousNoise = 0;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / SAMPLE_RATE;
    const progress = t / duration;
    let sample = 0;

    if (kind === 'meow') {
      // Less like a clean alarm: softer pitch movement, breath, and uneven feline phrasing.
      const contour = progress < 0.28
        ? 355 + (progress / 0.28) * 205
        : 560 - ((progress - 0.28) / 0.72) * 175;
      const wobble = Math.sin(2 * Math.PI * 4.1 * t) * 5 +
        Math.sin(2 * Math.PI * 2.3 * t + 0.7) * 3;
      const tinyPitchDrift = Math.sin(2 * Math.PI * 0.8 * t) * 7;
      const frequency = contour + wobble + tinyPitchDrift;
      phase += (2 * Math.PI * frequency) / SAMPLE_RATE;

      const vowel = 0.5 + 0.5 * Math.sin(progress * Math.PI * 1.25 - 0.35);
      const voice =
        Math.sin(phase) * 0.62 +
        Math.sin(phase * 2) * (0.18 + vowel * 0.08) +
        Math.sin(phase * 3.03) * 0.065 +
        Math.sin(phase * 4.01) * 0.025;

      // Soft, filtered breath noise gives the cry a less synthetic edge.
      const whiteNoise = Math.random() * 2 - 1;
      breathNoise += (whiteNoise - breathNoise) * 0.075;
      previousNoise += (breathNoise - previousNoise) * 0.22;
      const airyTexture = (breathNoise - previousNoise) * 1.8;

      const attack = Math.min(1, t / 0.085);
      const release = Math.min(1, (duration - t) / 0.2);
      const swell = progress < 0.32
        ? 0.55 + 0.45 * (progress / 0.32)
        : 1 - 0.28 * ((progress - 0.32) / 0.68);
      const littleBreak = 1 - 0.12 * Math.max(0, Math.sin(progress * Math.PI * 5));
      const envelope = Math.max(0, attack * release * swell * littleBreak);
      sample = (voice * 0.78 + airyTexture * 0.2) * envelope * volume;
    } else {
      // Rounded, low, gently fluttering purr rather than a steady electronic buzz.
      const flutter = 0.5 + 0.5 * Math.sin(2 * Math.PI * 24 * t + Math.sin(t * 3) * 0.4);
      const lowRumble = Math.sin(2 * Math.PI * 48 * t) * 0.48 +
        Math.sin(2 * Math.PI * 73 * t) * 0.16;
      const noise = Math.random() * 2 - 1;
      breathNoise += (noise - breathNoise) * 0.025;
      const fade = Math.min(1, t / 0.12, (duration - t) / 0.14);
      sample = (lowRumble * (0.35 + flutter * 0.65) + breathNoise * 0.055) *
        Math.max(0, fade) * volume;
    }

    const value = Math.max(-1, Math.min(1, sample));
    const pcmValue = Math.round(value * 32767);
    const offset = i * CHANNELS * 2;
    buffer.writeInt16LE(pcmValue, offset);
    buffer.writeInt16LE(pcmValue, offset + 2);
  }

  return buffer;
}
function makeSilence(duration) {
  return Buffer.alloc(Math.floor(SAMPLE_RATE * duration) * CHANNELS * 2);
}

function addCatSounds(speechPcm) {
  const intro = Buffer.concat([
    makeCatSound('purr', 0.22, 0.34),
    makeCatSound('meow', 0.62, 0.62),
    makeSilence(0.08)
  ]);
  const outro = Buffer.concat([
    makeSilence(0.1),
    makeCatSound('meow', 0.58, 0.52),
    makeCatSound('purr', 0.3, 0.3)
  ]);
  return Buffer.concat([intro, speechPcm, outro]);
}

async function makeSpeech(text) {
  const tts = new EdgeTTS({
    voice: process.env.TTS_VOICE || 'ja-JP-NanamiNeural',
    lang: process.env.TTS_LANGUAGE || 'ja-JP',
    outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
    pitch: process.env.TTS_PITCH || '+60%',
    rate: process.env.TTS_RATE || '+3%',
    timeout: 20000
  });

  const chunks = [];
  for await (const chunk of tts.streamAudio(text)) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
  }
  if (!chunks.length) throw new Error('The speech service returned no audio.');
  return Buffer.concat(chunks);
}

function decodeMp3(mp3) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegExecutable, [
      '-hide_banner', '-loglevel', 'error',
      '-i', 'pipe:0',
      '-f', 's16le', '-acodec', 'pcm_s16le',
      '-ar', '48000', '-ac', '2',
      'pipe:1'
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    const output = [];
    const errors = [];
    let outputBytes = 0;

    ffmpeg.stdout.on('data', (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > 18 * 1024 * 1024) {
        ffmpeg.kill('SIGKILL');
        reject(new Error('Generated audio exceeded the safety limit.'));
        return;
      }
      output.push(chunk);
    });
    ffmpeg.stderr.on('data', (chunk) => errors.push(chunk));
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(Buffer.concat(errors).toString() || `FFmpeg exited with code ${code}`));
      } else {
        resolve(Buffer.concat(output));
      }
    });
    ffmpeg.stdin.on('error', reject);
    ffmpeg.stdin.end(mp3);
  });
}

async function playPcm(call, pcm) {
  const frameBytes = 480 * 2 * 2;
  const completeBytes = pcm.length - (pcm.length % 2);

  for (let offset = 0; offset < completeBytes; offset += frameBytes) {
    const remaining = Math.min(frameBytes, completeBytes - offset);
    const frameBuffer = Buffer.alloc(frameBytes);
    pcm.copy(frameBuffer, 0, offset, offset + remaining);
    const samples = new Int16Array(
      frameBuffer.buffer,
      frameBuffer.byteOffset,
      frameBytes / 2
    );
    await call.source.captureFrame(new rtc.AudioFrame(samples, 48000, 2, 480));
  }
}

async function speakInCurrentVoice(msg, spokenText, successMessage) {
  if (!msg.server_id) {
    await sendCard(msg.channel_id, 'Server only', '🐾 Meow~! Use me inside a server, please.', '#e0a04b');
    return;
  }

  let session = voiceSessions.get(msg.server_id);
  if (session?.busy) {
    await sendCard(msg.channel_id, 'One kitty at a time!', '🐾 I am already speaking in this server. Try again in a moment.', '#e0a04b');
    return;
  }

  try {
    if (session) {
      clearTimeout(session.idleTimer);
      session.busy = true;
    } else {
      const voiceChannels = await bot.voice(msg.server_id);
      const currentChannel = voiceChannels.find((channel) =>
        Array.isArray(channel.user_ids) && channel.user_ids.includes(msg.author_id)
      );

      if (!currentChannel) {
        await sendCard(msg.channel_id, 'Where are you?', '🐾 Join a voice channel first, then try /say again.', '#e0a04b');
        return;
      }

      const call = await bot.connectVoice(rtc, msg.server_id, currentChannel.channel_id, {
        sampleRate: 48000,
        channels: 2
      });
      session = { call, busy: true, idleTimer: null };
      voiceSessions.set(msg.server_id, session);
    }

    const pcm = addCatSounds(await decodeMp3(await makeSpeech(spokenText)));
    await playPcm(session.call, pcm);
    await session.call.source.waitForPlayout();
    await sendCard(msg.channel_id, 'Meow~ all done!', successMessage);
  } catch (error) {
    console.error('[My Yapin Cat] voice speech failed:', error);
    await sendCard(msg.channel_id, 'A little hiccup!', '🐾 I could not speak just now. Please try again in a moment.', '#d97757');
    if (session) {
      clearTimeout(session.idleTimer);
      voiceSessions.delete(msg.server_id);
      try { await session.call.leave(); } catch {}
      try { await bot.leaveVoice(msg.server_id); } catch {}
      session = null;
    }
  } finally {
    if (session) {
      session.busy = false;
      session.idleTimer = setTimeout(async () => {
        if (voiceSessions.get(msg.server_id) !== session || session.busy) return;
        voiceSessions.delete(msg.server_id);
        try { await session.call.leave(); } catch (error) {
          console.error('[My Yapin Cat] voice disconnect failed:', error);
        }
        try { await bot.leaveVoice(msg.server_id); } catch (error) {
          console.error('[My Yapin Cat] voice leave cleanup failed:', error);
        }
      }, 5000);
    }
  }
}

bot.command(
  'say',
  'Speak a message with cat-like meows before and after it.',
  async (msg) => {
    await msg.ack();
    const suppliedText = String(msg.options?.text || '').trim();

    if (!suppliedText) {
      await sendCard(msg.channel_id, 'What should I say?', '🐾 Give me some text after /say, meow~!');
      return;
    }
    if (suppliedText.length > 240) {
      await sendCard(msg.channel_id, 'That is a big message!', '🐾 My tiny voice has a 240-character limit. Please shorten it a little.', '#e0a04b');
      return;
    }

    await speakInCurrentVoice(
      msg,
      suppliedText,
      '🐾 Meow~! I said it! Nyaa~!'
    );
  },
  {
    options: [
      {
        name: 'text',
        description: 'Text for the cat to say (up to 240 characters).',
        required: true
      }
    ],
    cooldown: 1
  }
);

bot.command(
  'leave',
  'Disconnect My Yapin\' Cat from your voice channel.',
  async (msg) => {
    await msg.ack();
    if (!msg.server_id) {
      await sendCard(msg.channel_id, 'Disconnected', '🐾 Meow~ I have left the voice channel.');
      return;
    }
    try {
      const session = voiceSessions.get(msg.server_id);
      if (session) {
        clearTimeout(session.idleTimer);
        voiceSessions.delete(msg.server_id);
        try { await session.call.leave(); } catch {}
      }
      await bot.leaveVoice(msg.server_id);
      await sendCard(msg.channel_id, 'Disconnected', '🐾 Meow~ I have left the voice channel.');
    } catch (error) {
      console.error('[My Yapin Cat] /leave failed:', error);
      await sendCard(msg.channel_id, 'Could not disconnect', '🐾 I could not leave the voice channel just now. Please try again.', '#d97757');
    }
  },
  { cooldown: 3 }
);

bot.command(
  'help',
  'Show My Yapin\' Cat commands.',
  async (msg) => {
    await msg.ack();
    await sendCard(
      msg.channel_id,
      "My Yapin' Cat — Help",
      'Your little voice companion, ready to meow~!',
      '#f08a24',
      [
        { name: '/say text', value: 'Speak your message with Japanese NanamiNeural voice and cat-like sounds.' },
        { name: '/leave', value: 'Disconnect from the voice channel immediately.' },
        { name: '/help', value: 'Show this command guide.' },
        { name: 'Voice & idle time', value: 'I stay in voice for 5 seconds after speaking so you can give me another /say.' }
      ]
    );
  },
  { cooldown: 3 }
);


}
