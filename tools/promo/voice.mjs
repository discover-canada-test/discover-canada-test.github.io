// Voice-over for the promo video (ElevenLabs, the narrator voice of tools/tts/config.json).
// Run: node tools/promo/voice.mjs   -> tools/promo/out/voice.mp3 + voice.json (scenes with word times)
//      node tools/promo/voice.mjs --scene 5   -> re-voice only scene 5 (1-based) and splice it in
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync as copyFile } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'tools', 'promo', 'out');

/** One line = one scene of the video. Numbers are written in words (the voice reads digits badly).
 *  U+0301 after a vowel marks the stress for the voice; the subtitles hide it. */
export const SCENES = [
  'Готовитесь к экзамену на гражданство Канады?',
  'Вся брошюра — на русском языке.',
  'Диктор читает каждую главу, а текст подсвечивается вместе с голосом.',
  'Ключевые факты выделены цветом.',
  'Сотни вопросов и пробный экзамен с таймером.',
  'Работает на телефоне, даже без интернета.',
  'Откройте для себя Кана́ду — ссылка в профиле.',
];

function key() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  const p = join(ROOT, '.env');
  const m = existsSync(p) && /ELEVENLABS_API_KEY\s*=\s*(\S+)/.exec(readFileSync(p, 'utf8'));
  if (!m) throw new Error('нет ELEVENLABS_API_KEY в .env');
  return m[1];
}

const sceneArg = process.argv.indexOf('--scene');
const ONLY = sceneArg > 0 ? Number(process.argv[sceneArg + 1]) - 1 : -1;

/** words of `line` found at offset `at` of the voiced text, with times */
function wordTimes(line, at, st, en, shift = 0) {
  const words = [];
  for (const m of line.matchAll(/\S+/g)) {
    if (!/[\p{L}\p{N}]/u.test(m[0])) continue;
    const a = at + m.index, b = a + m[0].length - 1;
    words.push({ w: m[0], t0: +(st[a] + shift).toFixed(3), t1: +(en[b] + shift).toFixed(3) });
  }
  return { text: line, t0: words[0].t0, t1: words[words.length - 1].t1, words };
}
const FF = () => execFileSync('python', ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())']).toString().trim();
const wavSec = (f) => (readFileSync(f).length - 44) / (44100 * 2);

const cfg = JSON.parse(readFileSync(join(ROOT, 'tools', 'tts', 'config.json'), 'utf8')).ru;
const text = ONLY >= 0 ? SCENES[ONLY] : SCENES.join(' ');
const k = key();
const sub = await (await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': k } })).json();
console.log(`Осталось ${sub.character_limit - sub.character_count} кредитов. Текст: ${text.length} символов ≈ ${Math.ceil(text.length * cfg.credits_per_char)} кредитов.`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ok = (await rl.question('Озвучить? (y/N) ')).trim().toLowerCase() === 'y';
rl.close();
if (!ok) process.exit(0);

const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voice_id}/with-timestamps?output_format=mp3_44100_128`, {
  method: 'POST',
  headers: { 'xi-api-key': k, 'content-type': 'application/json' },
  // a little livelier than the brochure narration: it is an ad
  body: JSON.stringify({ text, model_id: cfg.model_id, voice_settings: { ...cfg.voice_settings, stability: 0.4, style: 0.25 },
    ...(ONLY >= 0 ? { previous_text: SCENES.slice(0, ONLY).join(' ') || undefined, next_text: SCENES.slice(ONLY + 1).join(' ') || undefined } : {}) }),
});
if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
const j = await res.json();
mkdirSync(OUT, { recursive: true });
if (ONLY >= 0) {
  // splice: old voice up to the middle of the pause before the scene + new clip + old voice from the middle of the pause after it
  const old = JSON.parse(readFileSync(join(OUT, 'voice.json'), 'utf8'));
  const ff = FF(); const o = (n) => join(OUT, n);
  writeFileSync(o('scene.mp3'), Buffer.from(j.audio_base64, 'base64'));
  const wav = (src, dst, from, to) => execFileSync(ff, ['-y', '-loglevel', 'error', '-i', src, ...(from != null ? ['-ss', String(from)] : []), ...(to != null ? ['-to', String(to)] : []), '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', dst]);
  copyFile(o('voice.mp3'), o('voice-prev.mp3'));
  const prev = old.scenes[ONLY - 1], cur = old.scenes[ONLY], next = old.scenes[ONLY + 1];
  const cutA = prev ? (prev.t1 + cur.t0) / 2 : 0;
  const cutB = next ? (cur.t1 + next.t0) / 2 : old.dur;
  wav(o('voice-prev.mp3'), o('_a.wav'), 0, cutA);
  wav(o('scene.mp3'), o('_n0.wav'));
  const PAD = 0.12; // the clip comes with almost no silence: keep the pauses as long as in the rest of the voice
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', o('_n0.wav'), '-af', `adelay=${PAD * 1000},apad=pad_dur=${PAD}`, '-c:a', 'pcm_s16le', o('_n.wav')]);
  wav(o('voice-prev.mp3'), o('_b.wav'), cutB, null);
  const lenA = cutA ? wavSec(o('_a.wav')) : 0, lenN = wavSec(o('_n.wav'));
  const parts = [...(cutA ? ['_a.wav'] : []), '_n.wav', ...(next ? ['_b.wav'] : [])];
  writeFileSync(o('_list.txt'), parts.map((p) => `file '${p}'`).join('\n'));
  execFileSync(ff, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', o('_list.txt'), '-c:a', 'libmp3lame', '-b:a', '192k', o('voice.mp3')]);
  const al = j.alignment;
  const delta = lenA + lenN - cutB;
  const scenes = old.scenes.map((sc, i) => {
    if (i < ONLY) return sc;
    if (i === ONLY) return wordTimes(SCENES[ONLY], 0, al.character_start_times_seconds, al.character_end_times_seconds, lenA + PAD);
    const sh = (x) => +(x + delta).toFixed(3);
    return { ...sc, t0: sh(sc.t0), t1: sh(sc.t1), words: sc.words.map((w) => ({ ...w, t0: sh(w.t0), t1: sh(w.t1) })) };
  });
  const dur = scenes[scenes.length - 1].t1;
  writeFileSync(o('voice.json'), JSON.stringify({ dur: +dur.toFixed(3), chars: old.chars, scenes }, null, 1));
  console.log(`Сцена ${ONLY + 1} заменена, длина ${dur.toFixed(1)} с`);
  process.exit(0);
}
writeFileSync(join(OUT, 'voice.mp3'), Buffer.from(j.audio_base64, 'base64'));

// words with times, grouped by scene
const al = j.alignment;
const chars = al.characters;
const st = al.character_start_times_seconds;
const en = al.character_end_times_seconds;
const scenes = [];
let pos = 0;
for (const line of SCENES) {
  const at = text.indexOf(line, pos);
  const words = [];
  for (const m of line.matchAll(/\S+/g)) {
    if (!/[\p{L}\p{N}]/u.test(m[0])) continue;
    const a = at + m.index;
    const b = a + m[0].length - 1;
    words.push({ w: m[0], t0: +st[a].toFixed(3), t1: +en[b].toFixed(3) });
  }
  scenes.push({ text: line, t0: words[0].t0, t1: words[words.length - 1].t1, words });
  pos = at + line.length;
}
const dur = Math.max(...en);
writeFileSync(join(OUT, 'voice.json'), JSON.stringify({ dur: +dur.toFixed(3), chars: chars.length, scenes }, null, 1));
console.log(`Готово: ${dur.toFixed(1)} с, ${join(OUT, 'voice.mp3')}`);
