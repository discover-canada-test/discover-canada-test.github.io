// Loaded by tts.mjs through Vite (runnerImport), so the phrases are built by exactly the same
// code as in the app: src/text.ts (splitSentences, speechOf, data/tts-fixes.<lang>.json).
import { paragraphPieces, simplePiece, wordLen } from '../../src/text';
import { sha1hex } from '../../src/sha1';
import { clipKey } from '../../src/audio-id';

export { wordLen, sha1hex, clipKey };

export interface Phrase { speech: string; kind: 'heading' | 'caption' | 'text'; legacy?: string }

interface BlockLike { id: string; heading: string; images: { caption: string }[]; paragraphs: string[] }

/**
 * The phrases of a block in the order the player reads them (src/views/reader.ts, BlockView.build):
 * heading, photo captions (always, whatever "Читать подписи" is), then the sentences of each paragraph.
 * Phrases with empty speech text are skipped by the player and are not voiced.
 */
export function blockPhrases(b: BlockLike, lang: string): Phrase[] {
  const out: Phrase[] = [];
  const add = (u: { speech: string; legacy?: { speech: string } }, kind: Phrase['kind']) => out.push({ speech: u.speech, kind, legacy: u.legacy?.speech });
  if (b.heading) add(simplePiece(b.heading, lang, 0).utt, 'heading');
  for (const img of b.images) if (img.caption) add(simplePiece(img.caption, lang, 0).utt, 'caption');
  for (const p of b.paragraphs) for (const pc of paragraphPieces(p, [], lang, 0)) add(pc.utt, 'text');
  return out.filter((x) => x.speech.trim());
}
