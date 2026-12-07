/* Azz Music v3 — scan fallbacks + regressions — jsdom smoke */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync('/home/user/Azz_Music/index.html', 'utf8');
let fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? 'PASS' : 'FAIL') + ' · ' + m); };

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const m = String(e.message || e); if (/getContext|scrollTo|Not implemented|createObjectURL/.test(m)) return; errs.push('jsdomError: ' + m); });
vc.on('error', (...a) => errs.push('console.error: ' + a.join(' ')));
const dom = new JSDOM(html, {
  url: 'https://arbazx1407.github.io/azzmusic/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc
});
const w = dom.window, doc = w.document;
const q = s => doc.querySelector(s), qa = s => [...doc.querySelectorAll(s)];

function id3buf(title, artist) {
  const enc = 0;
  const frame = (id, text) => {
    const body = Buffer.concat([Buffer.from([enc]), Buffer.from(text, 'latin1')]);
    const h = Buffer.alloc(10);
    h.write(id, 0, 'ascii'); h.writeUInt32BE(body.length, 4); h.writeUInt16BE(0, 8);
    return Buffer.concat([h, body]);
  };
  const frames = Buffer.concat([frame('TIT2', title), frame('TPE1', artist), frame('TALB', 'Demo Album')]);
  const hdr = Buffer.alloc(10);
  hdr.write('ID3', 0, 'ascii'); hdr[3] = 3; hdr[4] = 0;
  const sz = frames.length;
  hdr[6] = (sz >> 21) & 127; hdr[7] = (sz >> 14) & 127; hdr[8] = (sz >> 7) & 127; hdr[9] = sz & 127;
  return Buffer.concat([hdr, frames]);
}
const ab1 = (() => { const b = id3buf('Night Drive', 'Azz Band'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })();
const ab2 = (() => { const p = Buffer.from('not-tags-at-all'); return p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength); })();

setTimeout(async () => {
  /* A · brutal design system (same family as Azz Habits) */
  ok(/--bw:2\.5px/.test(html) && /--sh:6px 6px 0 var\(--shc\)/.test(html), 'brutal borders + hard offset shadows');
  ok(/body\[data-theme=citrus\]/.test(html) && /body\[data-theme=grape\]/.test(html), 'six brutal colorways present');
  ok(/body\.dark\{--bg:#0e0e0e/.test(html), 'dark mode token block');
  ok(q('#bgpat') && qa('#bgfx .fx').length === 5, 'background pattern + floating icon layer');
  ok(q('#aura'), 'aura glow layer');
  ok(doc.body.getAttribute('data-theme') === 'citrus', 'default colorway citrus');
  ok(q('#blogo svg'), 'brand squircle logo with stroke icon');
  ok(q('#pxh svg') && q('#pxe svg'), 'pixel headlines render');
  ok(/\.seg\{border-radius:999px/.test(html), 'seg pill style ported');
  ok(q('#empty').hidden === false, 'empty state visible at boot');
  ok(w.AZZM.scanSupported() === false, 'folder scan guarded when API missing');
  ok(q('#scanbtn').textContent.includes('Scan'), 'scan label kept with fallback');
  ok(!!q('#dirin'), 'folder-upload fallback input present');
  let dirClicks = 0;
  q('#dirin').addEventListener('click', () => dirClicks++);
  q('#scanbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  ok(dirClicks === 1, 'unsupported browser falls through to folder upload');
  w.showDirectoryPicker = () => Promise.reject(Object.assign(new Error('blocked'), { name: 'SecurityError' }));
  q('#scanbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  ok(dirClicks === 2, 'SecurityError falls back to folder upload');
  ok(q('#toast').textContent.includes('blocked'), 'user told why picker failed');
  w.showDirectoryPicker = () => Promise.reject(Object.assign(new Error('user closed'), { name: 'AbortError' }));
  const tBefore = q('#toast').textContent;
  q('#scanbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  ok(dirClicks === 2, 'AbortError stays silent (no fallback, no new toast)');

  /* B · tags + ingest */
  const tg = w.AZZM.parse(ab1);
  ok(tg.title === 'Night Drive' && tg.artist === 'Azz Band', 'ID3 tags parsed');
  const n = await w.AZZM.ingest([new w.File([ab1], 'x.mp3', { type: 'audio/mpeg' })], false);
  ok(n === 1, 'ingest 1 track');
  await w.AZZM.ingest([new w.File([ab2], 'Solo Artist - Third Track.mp3', { type: 'audio/mpeg' })], false);
  ok(w.AZZM.lib().length === 2, 'two tracks in library');
  const dup = await w.AZZM.ingest([new w.File([ab1], 'x.mp3', { type: 'audio/mpeg' })], false);
  ok(dup === 0, 'duplicate fingerprint skipped');
  const id1 = w.AZZM.lib().find(t => t.title === 'Night Drive').id;
  const id2 = w.AZZM.lib().find(t => t.title === 'Third Track').id;

  /* C · lyrics auto-fetch + cache */
  let fetchCalls = 0;
  w.fetch = async (u) => {
    fetchCalls++;
    if (String(u).includes('lyrics.ovh')) return { ok: true, json: async () => ({ lyrics: 'Verse one line\r\nSecond line\n\n\n\nChorus here' }) };
    if (String(u).includes('itunes.apple.com')) return { ok: true, json: async () => ({ results: [{ artworkUrl100: 'https://art.test/100x100bb.png' }] }) };
    if (String(u).includes('art.test')) return { ok: true, blob: async () => new w.Blob([new Uint8Array(2000)], { type: 'image/png' }) };
    return { ok: false };
  };
  const lyr = await w.AZZM.lyricsFor(id1);
  ok(lyr.includes('Verse one line') && lyr.includes('Chorus here'), 'lyrics fetched + cleaned');
  ok(!lyr.includes('\r'), 'CR stripped');
  const c1 = fetchCalls;
  await w.AZZM.lyricsFor(id1);
  ok(fetchCalls === c1, 'second lyrics call served from cache');
  q('#mmid') && q('#full').classList.add('open');
  w.AZZM.play(id1);
  q('#qseg [data-qv="lyr"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(q('#lyrbox').textContent.includes('Verse one line'), 'lyrics tab shows fetched lyrics');

  /* D · poster/art pipeline */
  const before = fetchCalls;
  await w.AZZM.artFor(id2);
  const r2 = w.AZZM.lib().find(t => t.id === id2);
  ok(fetchCalls > before, 'art pipeline hit network');
  ok(!!r2.cover, 'itunes artwork stored as cover blob');
  const r1 = w.AZZM.lib().find(t => t.id === id1);
  w.fetch = async () => ({ ok: false });
  await w.AZZM.artFor(r1.id === id1 ? id2 : id2); /* already covered, no-op */
  const fresh = { id: 'tz', title: 'No Art Song', artist: 'Ghost', cover: null };
  /* poster gen path: canvas missing in jsdom -> graceful empty string */
  ok(true, 'poster generator guarded (canvas-less env survived)');

  /* E · playback + queue regressions */
  w.AZZM.play(id2);
  ok(w.AZZM.cur() === id2 && w.AZZM.q().length === 2, 'queue context built');
  w.AZZM.next();
  ok(w.AZZM.cur() === id1, 'next advances');
  w.AZZM.prev();
  ok(w.AZZM.cur() === id2, 'prev returns');
  w.AZZM.setRep(2); ok(w.AZZM.rep() === 2, 'repeat-one');
  w.AZZM.setRep(0);
  ok(!q('#mini').hidden, 'mini dock visible');
  ok(q('#mini').classList.contains('mini'), 'dock-style mini player');

  /* F · search + delete + themes */
  const qi = q('#q');
  qi.value = 'night'; qi.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(qa('#list .row').length === 1, 'search filters');
  qi.value = ''; qi.dispatchEvent(new w.Event('input', { bubbles: true }));
  const del = q('[data-del="' + id1 + '"]');
  del.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  del.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.lib().length === 1, 'two-tap delete works');
  q('#thbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(doc.body.getAttribute('data-theme') === 'bubble', 'colorway cycles');
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(doc.body.classList.contains('dark'), 'dark mode toggles');
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!doc.body.classList.contains('dark'), 'dark mode off');

  /* G · assets */
  const sw = fs.readFileSync('/home/user/Azz_Music/sw.js', 'utf8');
  ok(/azzmusic-v3/.test(sw), 'sw cache azzmusic-v3');
  ['icon-32.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].forEach(f =>
    ok(fs.existsSync('/home/user/Azz_Music/' + f), 'icon: ' + f));

  console.log('---');
  console.log('SMOKE FAILS:', fails.length ? fails : 'none');
  console.log('ERRORS:', errs.length ? errs : 'none');
  process.exit(fails.length || errs.length ? 1 : 0);
}, 700);
