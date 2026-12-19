import { sha1hex } from './sha1';

/** Id of a narrator clip: the first 16 hex digits of sha1("voice_id|model_id|<speech text>"). */
export function clipKey(voice: string, model: string, speech: string): string {
  return sha1hex(`${voice}|${model}|${speech}`).slice(0, 16);
}
