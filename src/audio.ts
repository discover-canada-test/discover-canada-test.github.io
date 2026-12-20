// Narrator audio (ElevenLabs, generated in advance by tools/tts): manifest data/audio.<lang>.json
// lists the voiced phrases; the mp3 files are in public/audio/<lang>/<id>.mp3.
// A manifest is loaded lazily, only when a brochure in that language is opened.
import { clipKey } from './audio-id';
import type { Lang } from './langs';
import type { Utt } from './text';

/** words: [startChar, endChar, startSec, endSec], chars in Utt.speech */
export interface Clip { dur: number; words: [number, number, number, number][] }
interface Manifest { voice: string; model: string; clips: Record<string, Clip> }

const files = import.meta.glob<{ default: Manifest }>('../data/audio.*.json');
const manifests: Record<Lang, Manifest> = {};
const pending: Record<Lang, Promise<void>> = {};
const ids = new Map<string, string>();

/** The language has a narrator manifest (maybe not loaded yet). */
export function hasAudio(lang: Lang): boolean {
  return !!files[`../data/audio.${lang}.json`];
}

export function audioReady(lang: Lang): boolean {
  return !!manifests[lang];
}

export function loadAudio(lang: Lang): Promise<void> {
  const f = files[`../data/audio.${lang}.json`];
  if (!f) return Promise.resolve();
  return (pending[lang] ??= f().then(
    (m) => {
      manifests[lang] = m.default;
    },
    () => {
      delete pending[lang]; // try again next time (e.g. offline before the chunk was cached)
    },
  ));
}

export function audioUrl(lang: Lang, id: string): string {
  return `${import.meta.env.BASE_URL}audio/${lang}/${id}.mp3`;
}

function idOf(m: Manifest, speech: string): string {
  const key = `${m.voice}|${m.model}|${speech}`;
  let id = ids.get(key);
  if (!id) {
    id = clipKey(m.voice, m.model, speech);
    ids.set(key, id);
  }
  return id;
}

/** utt: set when the clip is the legacy recording (its word times refer to utt.speech) */
export interface ClipRef { id: string; clip: Clip; utt?: Utt }

/**
 * Clips for a whole track, or null if any phrase is not voiced (then the block uses the device voice:
 * voices are never mixed inside a block). Phrases with empty speech are skipped by the player: null entries.
 */
export function clipsFor(lang: Lang, utts: Utt[]): (ClipRef | null)[] | null {
  const m = manifests[lang];
  if (!m || !utts.length) return null;
  const out: (ClipRef | null)[] = [];
  let any = false;
  for (const u of utts) {
    if (!u.speech.trim()) {
      out.push(null);
      continue;
    }
    const id = idOf(m, u.speech);
    const clip = m.clips[id];
    if (clip) {
      out.push({ id, clip });
    } else if (u.legacy && m.clips[idOf(m, u.legacy.speech)]) {
      // not re-voiced yet: the recording made before numbers were read as words
      const lid = idOf(m, u.legacy.speech);
      out.push({ id: lid, clip: m.clips[lid], utt: u.legacy });
    } else return null;
    any = true;
  }
  return any ? out : null;
}
