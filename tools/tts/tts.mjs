// Narrator audio generator (ElevenLabs). Run: npm run tts -- --lang ru --plan
//
// The phrases come from the app's own code (src/text.ts, loaded through Vite), so every id the
// generator writes is the id the player looks up. See tools/tts/README.md.
//
//   --lang ru --plan                                 chapters: phrases, characters, done, credits needed
//   --lang ru --chapters oath,applying --dry-run     what would be voiced and what it costs
//   --lang ru --chapters oath,applying --budget N    voice the missing phrases, never more than N credits
//   --lang ru --block oath-01 --voice ID[,ID2]       sample one block (tools/tmp/tts/, not in the manifest)
//        [--phrases 1,4] [--model ID]                 only some phrases / another model
//   --lang ru --report                               coverage by chapter and block
//   --lang ru --prune                                drop stale clips from the manifest and unused mp3
//   --voices                                         list the voices of the account
//
// The API key is read only from ELEVENLABS_API_KEY (environment or the .env file) and is never printed.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { runnerImport } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = 'https://api.elevenlabs.io';
const CONCURRENCY = 2;
const RETRIES = 3;
/** Models that accept language_code (the others return an error if it is sent). */
const LANG_CODE_MODELS = /(flash|turbo)_v2_5/;
/** Models without request stitching (previous_text / next_text). */
const NO_CONTEXT_MODELS = /eleven_v3/;

// ---------- arguments ----------

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const s = argv[i];
    if (!s.startsWith('--')) continue;
    const key = s.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      a[key] = next;
      i++;
    } else a[key] = true;
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));

function die(msg) {
  console.error('\n✗ ' + msg);
  process.exit(1);
}

// ---------- files ----------

const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback);

/** Write through a temporary file and rename, so an interrupted run never leaves a broken file. */
function writeAtomic(p, data) {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, p);
}

function loadEnv() {
  if (process.env.ELEVENLABS_API_KEY) return;
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const manifestPath = (lang) => join(ROOT, 'data', `audio.${lang}.json`);
const audioDir = (lang) => join(ROOT, 'public', 'audio', lang);
const ledgerPath = join(ROOT, 'tools', 'tts', 'ledger.json');

/** One clip per line: readable diffs in git. */
function manifestText(m) {
  const ids = Object.keys(m.clips).sort();
  const lines = ids.map((id) => `    ${JSON.stringify(id)}: ${JSON.stringify(m.clips[id])}`);
  return `{\n  "voice": ${JSON.stringify(m.voice)},\n  "model": ${JSON.stringify(m.model)},\n  "clips": {\n${lines.join(',\n')}${lines.length ? '\n' : ''}  }\n}\n`;
}

// ---------- phrases (from the app's code) ----------

async function loadLib() {
  const { module } = await runnerImport('/tools/tts/lib.ts', { root: ROOT, configFile: false, logLevel: 'silent' });
  return module;
}

/**
 * Every chapter -> blocks -> phrases with their ids and neighbours (for previous_text / next_text).
 * The same text in several places is one clip (one id).
 */
function collect(lib, lang, voice, model) {
  const doc = readJson(join(ROOT, 'data', `blocks.${lang}.json`), null);
  if (!doc) die(`нет файла data/blocks.${lang}.json`);
  return doc.chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    blocks: ch.blocks.map((b) => {
      const ph = lib.blockPhrases(b, lang);
      return {
        id: b.id,
        phrases: ph.map((p, i) => ({
          id: lib.clipKey(voice, model, p.speech),
          legacyId: p.legacy ? lib.clipKey(voice, model, p.legacy) : null,
          speech: p.speech,
          kind: p.kind,
          prev: ph[i - 1]?.speech ?? '',
          next: ph[i + 1]?.speech ?? '',
          block: b.id,
          chapter: ch.id,
        })),
      };
    }),
  }));
}

const uniq = (phrases) => {
  const seen = new Set();
  return phrases.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
};

const chapterPhrases = (ch) => uniq(ch.blocks.flatMap((b) => b.phrases));
const cost = (chars, cfg) => Math.ceil(chars * cfg.credits_per_char);
const fmt = (n) => n.toLocaleString('ru-RU');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

// ---------- ElevenLabs ----------

function apiKey() {
  loadEnv();
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) die('нет ключа: впишите ELEVENLABS_API_KEY=... в файл .env в корне проекта');
  return k;
}

class Fatal extends Error {}

async function apiError(res) {
  let detail = '';
  try {
    const j = await res.json();
    detail = j?.detail?.message || j?.detail?.status || (typeof j?.detail === 'string' ? j.detail : JSON.stringify(j));
    if (j?.detail?.status) detail = `${j.detail.status}: ${j.detail.message ?? ''}`;
  } catch {
    /* not json */
  }
  return detail;
}

async function subscription(key) {
  try {
    const res = await fetch(`${API}/v1/user/subscription`, { headers: { 'xi-api-key': key } });
    if (!res.ok) return { error: `${res.status} ${await apiError(res)}` };
    const s = await res.json();
    return {
      used: s.character_count,
      limit: s.character_limit,
      left: s.character_limit - s.character_count,
      reset: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000) : null,
      tier: s.tier,
    };
  } catch (e) {
    return { error: String(e?.message ?? e) };
  }
}

function printSubscription(s) {
  if (s.error) {
    console.log(`Остаток кредитов узнать не удалось (${s.error}).`);
    return;
  }
  const reset = s.reset ? `, обновление ${s.reset.toLocaleDateString('ru-RU')}` : '';
  console.log(`Тариф ${s.tier}: использовано ${fmt(s.used)} из ${fmt(s.limit)}, осталось ${fmt(s.left)} кредитов${reset}.`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One request with timestamps; retries 429 / 5xx / network errors, stops on 401 / 402 / quota. */
async function synth(key, cfg, voice, phrase) {
  const body = { text: phrase.speech, model_id: cfg.model_id, voice_settings: cfg.voice_settings };
  if (!NO_CONTEXT_MODELS.test(cfg.model_id)) {
    if (phrase.prev) body.previous_text = phrase.prev;
    if (phrase.next) body.next_text = phrase.next;
  }
  if (cfg.language_code && LANG_CODE_MODELS.test(cfg.model_id)) body.language_code = cfg.language_code;
  const url = `${API}/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=${encodeURIComponent(cfg.output_format)}`;
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (attempt < RETRIES) {
        console.log(`  сеть: ${e?.message ?? e} — повтор через ${2 * (attempt + 1)} с`);
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw new Fatal(`сеть недоступна (${e?.message ?? e})`);
    }
    if (res.ok) {
      const j = await res.json();
      return { audio: Buffer.from(j.audio_base64, 'base64'), alignment: j.alignment };
    }
    const detail = await apiError(res);
    if (res.status === 401) throw new Fatal(`ключ не принят (401). ${detail}`);
    if (res.status === 402 || /quota/i.test(detail)) throw new Fatal(`кредиты закончились или тариф не позволяет (${res.status}). ${detail}`);
    if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
      const wait = res.status === 429 ? 5000 * (attempt + 1) : 2000 * (attempt + 1);
      console.log(`  ${res.status} — повтор через ${wait / 1000} с`);
      await sleep(wait);
      continue;
    }
    throw new Fatal(`ошибка ${res.status}. ${detail}`);
  }
}

/**
 * Words of the speech text with times: [startChar, endChar, startSec, endSec], built from
 * the per-character `alignment` (characters of the text that was sent).
 */
function wordsFrom(speech, al, wordLen) {
  const chars = al?.characters ?? [];
  const st = al?.character_start_times_seconds ?? [];
  const en = al?.character_end_times_seconds ?? [];
  // speech code-unit index -> alignment index
  const map = new Array(speech.length).fill(-1);
  const joined = chars.join('');
  if (joined === speech) {
    let pos = 0;
    chars.forEach((c, j) => {
      for (let u = 0; u < c.length; u++) map[pos + u] = j;
      pos += c.length;
    });
  } else {
    // Rare: the service changed some characters. Match greedily, skipping what differs.
    let j = 0;
    for (let i = 0; i < speech.length && j < chars.length; i++) {
      let f = -1;
      for (let d = 0; d < 4 && j + d < chars.length; d++) if (chars[j + d] === speech[i]) { f = j + d; break; }
      if (f >= 0) {
        map[i] = f;
        j = f + 1;
      }
    }
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  const words = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(speech))) {
    const off = m[0].search(/[\p{L}\p{N}]/u);
    if (off < 0) continue;
    const s = m.index + off;
    const e = s + wordLen(speech, s);
    let a = -1;
    let b = -1;
    for (let i = s; i < e; i++) if (map[i] >= 0) { if (a < 0) a = map[i]; b = map[i]; }
    if (a < 0) continue;
    words.push([s, e, r2(st[a]), r2(en[b])]);
  }
  const dur = r2(en.length ? Math.max(...en) : 0);
  return { dur, words };
}

async function confirm(q) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(q)).trim().toLowerCase();
  rl.close();
  return a === 'y' || a === 'yes' || a === 'д' || a === 'да';
}

function addLedger(entry) {
  const l = readJson(ledgerPath, []);
  l.push(entry);
  writeAtomic(ledgerPath, JSON.stringify(l, null, 2) + '\n');
}

// ---------- commands ----------

function cmdPlan(chs, manifest, cfg, lang, voiceSet) {
  console.log(`\nПлан озвучки: ${lang.toUpperCase()}, модель ${cfg.model_id}, ${cfg.credits_per_char} кредит(а) на символ`);
  if (!voiceSet) console.log('voice_id в tools/tts/config.json пока пустой: «озвучено» считается как 0.');
  console.log('');
  console.log(`${pad('Глава', 12)} ${lpad('блоков', 6)} ${lpad('фраз', 6)} ${lpad('символов', 9)} ${lpad('озвучено', 9)} ${lpad('кредитов на остаток', 20)}`);
  let T = { b: 0, n: 0, c: 0, d: 0, left: 0 };
  for (const ch of chs) {
    const ph = chapterPhrases(ch);
    const chars = ph.reduce((s, p) => s + p.speech.length, 0);
    const done = ph.filter((p) => manifest.clips[p.id]);
    const leftChars = ph.filter((p) => !manifest.clips[p.id]).reduce((s, p) => s + p.speech.length, 0);
    const left = cost(leftChars, cfg);
    console.log(`${pad(ch.id, 12)} ${lpad(ch.blocks.length, 6)} ${lpad(ph.length, 6)} ${lpad(fmt(chars), 9)} ${lpad(`${done.length}/${ph.length}`, 9)} ${lpad(fmt(left), 20)}`);
    T = { b: T.b + ch.blocks.length, n: T.n + ph.length, c: T.c + chars, d: T.d + done.length, left: T.left + left };
  }
  console.log(`${pad('ИТОГО', 12)} ${lpad(T.b, 6)} ${lpad(T.n, 6)} ${lpad(fmt(T.c), 9)} ${lpad(`${T.d}/${T.n}`, 9)} ${lpad(fmt(T.left), 20)}`);
  const caps = uniq(chs.flatMap(chapterPhrases)).filter((p) => p.kind === 'caption');
  console.log(`\nВ том числе подписи к фото: ${caps.length} фраз, ${fmt(caps.reduce((s, p) => s + p.speech.length, 0))} символов.`);
  console.log('Повторяющиеся фразы (одинаковый текст) считаются один раз.');
}

function pick(chs, list) {
  const want = String(list).split(',').map((s) => s.trim()).filter(Boolean);
  const bad = want.filter((w) => !chs.some((c) => c.id === w));
  if (bad.length) die(`нет таких глав: ${bad.join(', ')}. Есть: ${chs.map((c) => c.id).join(', ')}`);
  return want.map((w) => chs.find((c) => c.id === w));
}

/** Missing phrases of the chapters in reading order, cut so the total stays within the budget. */
function queue(chosen, manifest, cfg, budget) {
  const todo = uniq(chosen.flatMap(chapterPhrases)).filter((p) => !manifest.clips[p.id]);
  const take = [];
  let chars = 0;
  for (const p of todo) {
    if (budget != null && cost(chars + p.speech.length, cfg) > budget) break;
    chars += p.speech.length;
    take.push(p);
  }
  return { todo, take, chars, credits: cost(chars, cfg) };
}

function cmdDryRun(chosen, manifest, cfg, budget) {
  const { todo, take, chars, credits } = queue(chosen, manifest, cfg, budget);
  console.log('');
  for (const p of take) console.log(`${pad(p.block, 16)} ${lpad(p.speech.length, 4)}  ${p.speech.length > 90 ? p.speech.slice(0, 87) + '…' : p.speech}`);
  console.log(`\nБудет озвучено: ${take.length} фраз, ${fmt(chars)} символов ≈ ${fmt(credits)} кредитов (модель ${cfg.model_id}).`);
  if (take.length < todo.length) console.log(`Не войдёт в бюджет: ${todo.length - take.length} фраз — останутся на следующий запуск.`);
  console.log('Ничего не потрачено (--dry-run).');
}

async function runPool(items, worker, stopped) {
  let next = 0;
  const run = async () => {
    while (!stopped() && next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, run));
}

async function cmdGenerate(lib, chosen, manifest, cfg, lang, budget) {
  const key = apiKey();
  const sub = await subscription(key);
  printSubscription(sub);
  let limit = budget;
  if (!sub.error && sub.left < limit) {
    console.log(`Бюджет ${fmt(budget)} больше остатка — ограничиваю остатком ${fmt(sub.left)}.`);
    limit = sub.left;
  }
  const { todo, take, chars, credits } = queue(chosen, manifest, cfg, limit);
  if (!take.length) {
    console.log(todo.length ? 'Ни одна фраза не помещается в бюджет.' : 'Всё в этих главах уже озвучено.');
    return;
  }
  console.log(`\nГлавы: ${chosen.map((c) => c.id).join(', ')}. Голос ${manifest.voice}, модель ${cfg.model_id}.`);
  console.log(`К озвучке: ${take.length} из ${todo.length} неозвученных фраз, ${fmt(chars)} символов ≈ ${fmt(credits)} кредитов (бюджет ${fmt(budget)}).`);
  if (!(await confirm('Начать? (y/N) '))) {
    console.log('Отменено.');
    return;
  }

  let stop = false;
  let fatal = null;
  const onSig = () => {
    if (stop) process.exit(130);
    stop = true;
    console.log('\nОстанавливаюсь: дожидаюсь текущих запросов (Ctrl+C ещё раз — выйти сразу)…');
  };
  process.on('SIGINT', onSig);

  const dir = audioDir(lang);
  mkdirSync(dir, { recursive: true });
  let done = 0;
  let doneChars = 0;
  const t0 = Date.now();
  await runPool(
    take,
    async (p) => {
      try {
        const r = await synth(key, cfg, manifest.voice, p);
        if (fatal) return;
        writeAtomic(join(dir, `${p.id}.mp3`), r.audio);
        manifest.clips[p.id] = wordsFrom(p.speech, r.alignment, lib.wordLen);
        writeAtomic(manifestPath(lang), manifestText(manifest));
        done++;
        doneChars += p.speech.length;
        console.log(`${lpad(done, 4)}/${take.length}  ${pad(p.block, 16)} ${lpad(p.speech.length, 4)} симв.  ${p.speech.slice(0, 60)}${p.speech.length > 60 ? '…' : ''}`);
      } catch (e) {
        if (e instanceof Fatal) {
          fatal = e.message;
          stop = true;
        } else throw e;
      }
    },
    () => stop,
  );
  process.off('SIGINT', onSig);

  const after = await subscription(key);
  const entry = {
    date: new Date().toISOString(),
    lang,
    chapters: chosen.map((c) => c.id),
    phrases: done,
    chars: doneChars,
    credits: cost(doneChars, cfg),
    credits_by_account: !sub.error && !after.error ? after.used - sub.used : null,
    model: cfg.model_id,
    voice: manifest.voice,
    minutes: Math.round((Date.now() - t0) / 600) / 100,
  };
  if (done) addLedger(entry);
  console.log(`\nГотово: ${done} фраз, ${fmt(doneChars)} символов ≈ ${fmt(entry.credits)} кредитов${entry.credits_by_account != null ? ` (по счётчику аккаунта: ${fmt(entry.credits_by_account)})` : ''}.`);
  if (!after.error) printSubscription(after);
  if (fatal) die(`остановлено: ${fatal}`);
  if (stop) console.log('Прервано. Сделанное сохранено; следующий запуск продолжит с того же места.');
}

async function cmdSample(lib, chs, cfg, lang, blockId, voices) {
  const found = chs.flatMap((c) => c.blocks).find((x) => x.id === blockId);
  if (!found) die(`нет блока ${blockId}`);
  // --phrases 1,4: only these phrases of the block (1-based), to spend fewer credits
  const sel = args.phrases && args.phrases !== true ? String(args.phrases).split(',').map((x) => Number(x) - 1) : null;
  const b = sel ? { ...found, phrases: found.phrases.filter((_, i) => sel.includes(i)) } : found;
  if (!b.phrases.length) die('нет таких фраз в блоке');
  const chars = b.phrases.reduce((s, p) => s + p.speech.length, 0);
  const key = apiKey();
  printSubscription(await subscription(key));
  console.log(`\nПроба блока ${blockId}: ${b.phrases.length} фраз, ${fmt(chars)} символов × ${voices.length} голос(а) ≈ ${fmt(cost(chars, cfg) * voices.length)} кредитов.`);
  if (!(await confirm('Начать? (y/N) '))) return;
  const names = {};
  try {
    const res = await fetch(`${API}/v1/voices`, { headers: { 'xi-api-key': key } });
    if (res.ok) for (const v of (await res.json()).voices ?? []) names[v.voice_id] = v.name;
  } catch {
    /* names are optional */
  }
  let total = 0;
  for (const voice of voices) {
    let name = (names[voice] ?? voice).replace(/[^\p{L}\p{N}_-]+/gu, '_');
    name = `${name}_${cfg.model_id}`;
    const dir = join(ROOT, 'tools', 'tmp', 'tts', `${blockId}_${name}`);
    mkdirSync(dir, { recursive: true });
    const parts = [];
    for (const [i, p] of b.phrases.entries()) {
      try {
        const r = await synth(key, cfg, voice, p);
        writeAtomic(join(dir, `${String(i + 1).padStart(2, '0')}.mp3`), r.audio);
        parts.push(r.audio);
        total += p.speech.length;
      } catch (e) {
        if (e instanceof Fatal) die(e.message);
        throw e;
      }
    }
    // MP3 frames of one format can simply be joined: one file per voice to compare by ear.
    const whole = join(ROOT, 'tools', 'tmp', 'tts', `${blockId}_${name}.mp3`);
    writeAtomic(whole, Buffer.concat(parts));
    console.log(`✓ ${names[voice] ?? voice}: ${whole}`);
  }
  addLedger({ date: new Date().toISOString(), lang, sample: blockId, voices, phrases: b.phrases.length * voices.length, chars: total, credits: cost(total, cfg), model: cfg.model_id });
  console.log(`Потрачено ≈ ${fmt(cost(total, cfg))} кредитов. В манифест ничего не записано.`);
}

function cmdReport(chs, manifest, lang) {
  console.log(`\nПокрытие озвучкой: ${lang.toUpperCase()}${manifest.voice ? `, голос ${manifest.voice}, модель ${manifest.model}` : ''}\n`);
  let all = 0;
  let got = 0;
  for (const ch of chs) {
    const ph = chapterPhrases(ch);
    const n = ph.filter((p) => manifest.clips[p.id]).length;
    all += ph.length;
    got += n;
    const full = ch.blocks.filter((b) => b.phrases.every((p) => manifest.clips[p.id]));
    const textOnly = ch.blocks.filter((b) => b.phrases.filter((p) => p.kind !== 'caption').every((p) => manifest.clips[p.id]));
    const mark = n === ph.length ? '✓' : n ? '…' : ' ';
    console.log(`${mark} ${pad(ch.id, 12)} фраз ${lpad(`${n}/${ph.length}`, 9)}   блоков полностью ${lpad(`${full.length}/${ch.blocks.length}`, 7)}${textOnly.length !== full.length ? `  (без подписей: ${textOnly.length})` : ''}`);
    for (const b of ch.blocks) {
      const k = b.phrases.filter((p) => manifest.clips[p.id]).length;
      if (k && k < b.phrases.length) console.log(`    ⚠ ${b.id}: озвучено ${k} из ${b.phrases.length} — блок читает голос устройства`);
    }
  }
  console.log(`\nИтого фраз: ${got}/${all} (${all ? Math.round((got / all) * 100) : 0}%). Неозвученные блоки читает голос устройства — это не ошибка.`);
  const missing = Object.keys(manifest.clips).filter((id) => !existsSync(join(audioDir(lang), `${id}.mp3`)));
  if (missing.length) console.log(`✗ В манифесте ${missing.length} id без mp3-файла (см. python tools/validate.py).`);
}

async function cmdPrune(chs, manifest, lang) {
  // recordings made before numbers were read as words stay while the phrase is not re-voiced
  const live = new Set(chs.flatMap((c) => c.blocks.flatMap((b) => b.phrases.flatMap((p) => (p.legacyId && !manifest.clips[p.id] ? [p.id, p.legacyId] : [p.id])))));
  const stale = Object.keys(manifest.clips).filter((id) => !live.has(id));
  const keep = new Set(Object.keys(manifest.clips).filter((id) => live.has(id)));
  const dir = audioDir(lang);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mp3') && !keep.has(f.slice(0, -4))) : [];
  console.log(`Устаревших записей в манифесте (текст изменился): ${stale.length}. Лишних mp3: ${files.length}.`);
  if (!stale.length && !files.length) return;
  if (!(await confirm('Удалить? (y/N) '))) return;
  for (const id of stale) delete manifest.clips[id];
  writeAtomic(manifestPath(lang), manifestText(manifest));
  for (const f of files) unlinkSync(join(dir, f));
  console.log('Удалено.');
}

async function cmdVoices() {
  const key = apiKey();
  const res = await fetch(`${API}/v1/voices`, { headers: { 'xi-api-key': key } });
  if (!res.ok) die(`ошибка ${res.status}. ${await apiError(res)}`);
  const { voices } = await res.json();
  for (const v of voices) {
    const l = v.labels ?? {};
    console.log(`${pad(v.voice_id, 22)} ${pad(v.name, 28)} ${[l.gender, l.age, l.accent, l.language, l.use_case].filter(Boolean).join(', ')}`);
  }
}

// ---------- main ----------

async function main() {
  if (args.voices) return cmdVoices();
  const lang = args.lang;
  if (!lang || lang === true) die('укажите язык: --lang ru');
  const config = readJson(join(ROOT, 'tools', 'tts', 'config.json'), {});
  const cfg = config[lang];
  if (!cfg) die(`в tools/tts/config.json нет настроек для «${lang}»`);
  const lib = await loadLib();

  if (args.block) {
    const voices = String(args.voice === true || !args.voice ? cfg.voice_id : args.voice).split(',').map((s) => s.trim()).filter(Boolean);
    if (!voices.length) die('укажите голос: --voice <voice_id>[,<voice_id2>]');
    // --model: try another model in a sample only (the manifest always uses config.json)
    const scfg = args.model && args.model !== true ? { ...cfg, model_id: String(args.model) } : cfg;
    return cmdSample(lib, collect(lib, lang, voices[0], scfg.model_id), scfg, lang, args.block, voices);
  }

  const voice = cfg.voice_id || '';
  const manifest = readJson(manifestPath(lang), { voice, model: cfg.model_id, clips: {} });
  const clipCount = Object.keys(manifest.clips).length;
  if (clipCount && (manifest.voice !== voice || manifest.model !== cfg.model_id)) {
    const msg = `data/audio.${lang}.json озвучен голосом ${manifest.voice} / ${manifest.model}, а в config.json: ${voice || '(пусто)'} / ${cfg.model_id}. Весь язык — одним голосом и моделью: чтобы начать заново, удалите data/audio.${lang}.json и public/audio/${lang}/.`;
    if (args.budget || args.prune) die(msg);
    console.log('⚠ ' + msg);
  }
  const chs = collect(lib, lang, clipCount ? manifest.voice : voice, clipCount ? manifest.model : cfg.model_id);

  if (args.plan) return cmdPlan(chs, manifest, cfg, lang, !!voice);
  if (args.report) return cmdReport(chs, manifest, lang);
  if (args.prune) return cmdPrune(chs, manifest, lang);
  if (args.chapters) {
    const chosen = pick(chs, args.chapters);
    const budget = args.budget != null && args.budget !== true ? Number(args.budget) : null;
    if (args['dry-run']) return cmdDryRun(chosen, manifest, cfg, budget);
    if (budget == null || !(budget > 0)) die('укажите бюджет в кредитах: --budget 35000 (или --dry-run)');
    if (!voice) die('в tools/tts/config.json пустой voice_id: сначала выберите голос пробой (--block … --voice …)');
    manifest.voice = voice;
    manifest.model = cfg.model_id;
    return cmdGenerate(lib, chosen, manifest, cfg, lang, budget);
  }
  die('не понял команду. Примеры: --lang ru --plan | --lang ru --chapters oath --dry-run | --lang ru --report');
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
