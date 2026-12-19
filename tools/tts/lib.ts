// Loaded by tts.mjs through Vite (runnerImport), so the phrases are built by exactly the same
// code as in the app: src/text.ts (splitSentences, speechOf, data/tts-fixes.<lang>.json).
import { paragraphPieces, simplePiece, wordLen } from '../../src/text';
import { sha1hex } from '../../src/sha1';
import { clipKey } from '../../src/audio-id';

export { wordLen, sha1hex, clipKey };

export interface Phrase { speech: string; kind: 'heading' | 'caption' | 'text' }

interface BlockLike { id: string; heading: string; images: { caption: string }[]; paragraphs: string[] }

/**
 * The phrases of a block in the order the player reads them (src/views/reader.ts, BlockView.build):
 * heading, photo captions (always, whatever "Читать подписи" is), then the sentences of each paragraph.
 * Phrases with empty speech text are skipped by the player and are not voiced.
 */
export function blockPhrases(b: BlockLike, lang: string): Phrase[] {
  const out: Phrase[] = [];
  if (b.heading) out.push({ speech: simplePiece(b.heading, lang, 0).utt.speech, kind: 'heading' });
  for (const img of b.images) if (img.caption) out.push({ speech: simplePiece(img.caption, lang, 0).utt.speech, kind: 'caption' });
  for (const p of b.paragraphs) for (const pc of paragraphPieces(p, [], lang, 0)) out.push({ speech: pc.utt.speech, kind: 'text' });
  return out.filter((x) => x.speech.trim());
}
