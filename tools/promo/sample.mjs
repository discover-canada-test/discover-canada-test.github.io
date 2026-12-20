// Short voice samples of one phrase: node tools/promo/sample.mjs "name=текст" ...  -> promo/samples/<name>.mp3
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const key = process.env.ELEVENLABS_API_KEY ?? /ELEVENLABS_API_KEY\s*=\s*(\S+)/.exec(readFileSync(join(ROOT, '.env'), 'utf8'))[1];
const cfg = JSON.parse(readFileSync(join(ROOT, 'tools', 'tts', 'config.json'), 'utf8')).ru;
mkdirSync(join(ROOT, 'promo', 'samples'), { recursive: true });
for (const arg of process.argv.slice(2)) {
  const [name, text] = arg.split(/=(.*)/s);
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voice_id}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: cfg.model_id, voice_settings: { ...cfg.voice_settings, stability: 0.4, style: 0.25 }, next_text: 'Вся брошюра — на русском языке.' }),
  });
  if (!r.ok) { console.log(name, r.status, await r.text()); continue; }
  writeFileSync(join(ROOT, 'promo', 'samples', name + '.mp3'), Buffer.from(await r.arrayBuffer()));
  console.log('ok', name, text.length, 'симв.');
}
