// Service worker template: vite.config.ts fills in the version and the precache list at build time
// and writes the result to dist/sw.js.

const VERSION = '__VERSION__';
const CACHE = 'discover-canada-' + VERSION;
const PRECACHE = __PRECACHE__;
// Narrator clips (audio/<lang>/<id>.mp3): cached when first played, kept across app updates.
// A clip's name is a hash of its text and voice, so a cached file never goes stale.
const AUDIO = 'discover-canada-audio';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('discover-canada-') && k !== CACHE && k !== AUDIO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Narrator audio: own cache; answers Range requests from the cached file (Safari plays audio by ranges).
  if (/\/audio\/[^/]+\/[^/]+\.mp3$/.test(new URL(req.url).pathname)) {
    event.respondWith(audioResponse(req));
    return;
  }

  // Pages: network first (to get updates), the cached app shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
    );
    return;
  }

  // Everything else (scripts, styles, fonts, photos): cache first.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

async function audioResponse(req) {
  const url = req.url.split('#')[0].split('?')[0];
  const cache = await caches.open(AUDIO);
  let res = await cache.match(url);
  if (!res) {
    res = await fetch(url); // the whole file, without Range
    if (res.status === 200) await cache.put(url, res.clone());
  }
  const range = req.headers.get('range');
  if (!range || res.status !== 200) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : size - 1;
  if (m && !m[1] && m[2]) {
    start = Math.max(0, size - Number(m[2])); // suffix range: the last N bytes
    end = size - 1;
  }
  end = Math.min(end, size - 1);
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}
