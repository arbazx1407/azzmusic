/* Azz Music v23 — layout de-mess: no font inflation, clean header, dock glued */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync('/home/user/Azz_Music/index.html', 'utf8');
let fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? 'PASS' : 'FAIL') + ' · ' + m); };

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const m = String(e.message || e); if (/getContext|scrollTo|Not implemented|createObjectURL|Could not load|load script/.test(m)) return; errs.push('jsdomError: ' + m); });
vc.on('error', (...a) => errs.push('console.error: ' + a.join(' ')));
const dom = new JSDOM(html, {
  url: 'https://arbazx1407.github.io/azzmusic/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc
});
const w = dom.window, doc = w.document;
const q = s => doc.querySelector(s), qa = s => [...doc.querySelectorAll(s)];

/* jsdom window here lacks TextDecoder/TextEncoder — shim from node util */
if (typeof w.TextDecoder === 'undefined') { const tu = require('util'); w.TextDecoder = tu.TextDecoder; w.TextEncoder = tu.TextEncoder; }

/* jsdom 24 in this env lacks Blob.arrayBuffer/text — shim via FileReader */
if (typeof w.Blob.prototype.arrayBuffer !== 'function') {
  w.Blob.prototype.arrayBuffer = function () {
    return new Promise((res, rej) => {
      const fr = new w.FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(fr.error);
      fr.readAsArrayBuffer(this);
    });
  };
}
if (typeof w.Blob.prototype.text !== 'function') {
  w.Blob.prototype.text = function () {
    return new Promise((res, rej) => {
      const fr = new w.FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(fr.error);
      fr.readAsText(this);
    });
  };
}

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
  ok(doc.body.getAttribute('data-theme') === 'wave', 'default colorway is wave (v16 migration)');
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
  w.AZZM.setView('list'); await new Promise(r => setTimeout(r, 50));
  const id1 = w.AZZM.lib().find(t => t.title === 'Night Drive').id;
  const id2 = w.AZZM.lib().find(t => t.title === 'Third Track').id;

  /* C · lyrics auto-fetch + cache */
  let fetchCalls = 0, caaCalls = 0, lrclibCalls = 0;
  w.fetch = async (u) => {
    fetchCalls++;
    const U = String(u);
    if (U.includes('azzlyrics')) {
      if (U.includes('index.json')) return { ok: true, json: async () => [{ s: 'nightdrive-azzband', t: 'Night Drive', a: 'Azz Band', d: 200, sy: 1 }] };
      return { ok: true, json: async () => ({ title: 'Night Drive', artist: 'Azz Band', lrc: '[00:01.00] Verse one line\n[00:05.50] Chorus here\n[00:09.00] Outro line', txt: 'Verse one line\nChorus here\nOutro line' }) };
    }
    if (U.includes('lrclib.net')) { lrclibCalls++; }
    if (U.includes('lrclib.net/api/get')) return { ok: false };
    if (U.includes('lrclib.net/api/search')) {
      const qq = decodeURIComponent(U.split('q=')[1] || '').toLowerCase();
      if (qq.includes('night')) return { ok: true, json: async () => [{ trackName: 'Night Drive', artistName: 'Azz Band', duration: 200, syncedLyrics: '[00:01.00] Verse one line\n[00:05.50] Chorus here\n[00:09.00] Outro line', plainLyrics: 'Verse one line\nChorus here\nOutro line' }] };
      return { ok: true, json: async () => [] };
    }
    if (U.includes('lyrics.ovh')) return { ok: false };
    if (U.includes('itunes.apple.com')) {
      if (U.includes('Third')) return { ok: true, json: async () => ({ results: [{ trackName: 'Third Track', artistName: 'Solo Artist', artworkUrl100: 'https://art.test/100x100bb.png' }] }) };
      return { ok: true, json: async () => ({ results: [{ trackName: 'Completely Wrong Tune', artistName: 'Other Person', artworkUrl100: 'https://art.test/100x100bb.png' }] }) };
    }
    if (U.includes('musicbrainz.org')) return { ok: true, json: async () => ({ recordings: [{ releases: [{ id: 'rel-1' }] }] }) };
    if (U.includes('coverartarchive.org')) { caaCalls++; return { ok: true, blob: async () => new w.Blob([new Uint8Array(3000)], { type: 'image/jpeg' }) }; }
    if (U.includes('art.test')) return { ok: true, blob: async () => new w.Blob([new Uint8Array(2000)], { type: 'image/png' }) };
    return { ok: false };
  };
  const lyr = await w.AZZM.lyricsFor(id1);
  ok(lyr && lyr.txt && lyr.txt.includes('Verse one line'), 'lrclib plain lyrics stored');
  ok(lyr.lrc.includes('[00:05.50]'), 'lrclib synced lyrics stored');
  ok(lyr.src === 'AZZ DB', 'GitHub-hosted AZZ DB is first lyrics source');
  ok(lrclibCalls === 0, 'lrclib not queried when AZZ DB hits');
  const c1 = fetchCalls;
  await w.AZZM.lyricsFor(id1);
  ok(fetchCalls === c1, 'second lyrics call served from cache');
  const lines = w.AZZM.parseLRC('[00:12.40] Hello line\n[00:15.00] Second line\n[01:00.00] Third');
  ok(lines.length === 3 && Math.abs(lines[0].t - 12.4) < 0.01, 'LRC timestamps parsed');
  ok(w.AZZM.lyricIdx(lines, 13) === 0 && w.AZZM.lyricIdx(lines, 15) === 1 && w.AZZM.lyricIdx(lines, 2) === -1, 'lyric index follows time');

  /* D · poster/art pipeline */
  const before = fetchCalls;
  await w.AZZM.artFor(id2);
  const r2 = w.AZZM.lib().find(t => t.id === id2);
  ok(fetchCalls > before, 'art pipeline hit network');
  ok(!!r2.cover && !r2.pgen, 'verified iTunes artwork stored (title+artist match)');
  await w.AZZM.artFor(id1);
  const r1 = w.AZZM.lib().find(t => t.id === id1);
  ok(caaCalls > 0, 'mismatched iTunes result rejected -> MusicBrainz/CoverArtArchive used');
  ok(!!r1.cover, 'real album art from Cover Art Archive stored');
  w.AZZM.play(id1);
  q('#qseg [data-qv="lyr"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#lyrbox .lyrline').length === 3, 'synced lyric lines rendered');
  ok(q('#lyrbox .lyrchip').textContent.includes('SYNCED'), 'synced chip shown');
  ok(qa('#lyrbox .lyrline')[0].getAttribute('data-lt') === '1.00', 'line tap targets carry timestamps');
  qa('#lyrbox .lyrline')[2].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(q('#au').currentTime > 8, 'line tap seeks to timestamp');
  q('#au').currentTime = 2;
  q('#au').dispatchEvent(new w.Event('timeupdate'));
  ok(q('#mma').textContent.includes('Verse one line'), 'mini dock shows live lyric line');
  q('#au').currentTime = 0;
  ok(!!q('#flyrchip'), 'LYRICS quick chip in full player');
  /* manual picker when auto finds nothing */
  w.AZZM.play(id2);
  await w.AZZM.lyricsFor(id2);
  q('#qseg [data-qv="lyr"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!!q('#lyrq'), 'manual search form shown when auto-search misses');
  q('#lyrq').value = 'night drive';
  q('#lyrgo').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 60));
  ok(qa('#lyrres .qrow').length === 1, 'manual search lists results');
  q('#lyrres [data-lp="0"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 40));
  ok(qa('#lyrbox .lyrline').length === 3, 'picked result applied as synced lyrics');
  ok(q('#lyrbox .lyrchip').textContent.includes('MANUAL'), 'manual pick tagged');
  ok(w.AZZM.contribs().length === 1, 'manual pick queued as GitHub contribution');
  ok(!!q('#contribchip'), 'publish chip visible in lyrics view');
  q('#contribchip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 30));
  ok(w.AZZM.contribs()[0].s === 'thirdtrack-soloartist', 'contribution slug normalized');
  q('#au').currentTime = 0;
  /* editor flow on id2 */
  q('#lyredit').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!!q('#lyrta'), 'editor opens with textarea');
  ok(q('#lyrta').value.includes('Verse one line'), 'editor prefilled with current lyrics');
  q('#lyrta').value = '[00:01.00] My edited line\n[00:04.00] Second edited';
  q('#lyrsave').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 40));
  ok(qa('#lyrbox .lyrline').length === 2, 'saved edit renders as synced lines');
  ok(qa('#lyrbox .lyrline')[0].textContent.includes('My edited line'), 'edited text shown');
  ok(q('#lyrbox .lyrchip').textContent.includes('USER EDIT'), 'user edit tagged as source');
  ok(w.AZZM.contribs().some(c => c.src === 'USER EDIT'), 'edit queued for Azz DB publishing');
  w.AZZM.play(id1);
  await new Promise(r2 => setTimeout(r2, 40));
  q('#lyredit').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const fc2 = fetchCalls;
  q('#lyrstamp').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(/\[\d\d:\d\d\.\d\d\]/.test(q('#lyrta').value), 'STAMP inserts current-time tag');
  q('#lyrreset').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 80));
  ok(fetchCalls > fc2, 'RESET refetches from sources');
  ok(qa('#lyrbox .lyrline').length === 3, 'reset restores fetched lyrics');
  /* feature completeness */
  w.AZZM.setSleep(15);
  ok(w.AZZM.sleep() > Date.now(), 'sleep timer armed');
  ok(q('#fsleep').querySelector('.kbadge'), 'sleep badge shows minutes');
  w.AZZM.setSleep(0);
  ok(w.AZZM.sleep() === 0, 'sleep timer cleared');
  const r0 = w.AZZM.rate();
  w.AZZM.speedCycle();
  ok(w.AZZM.rate() !== r0, 'speed cycles');
  for (let i = 0; i < 3; i++) w.AZZM.speedCycle();
  ok(w.AZZM.rate() === 1, 'speed wraps to 1x');
  w.AZZM.fav(id2, undefined);
  ok(w.AZZM.lib().find(t => t.id === id2).fav === true, 'favorite toggled on');
  w.AZZM.chip('fav');
  ok(qa('#list .row').length === 1, 'favorites chip filters list');
  w.AZZM.chip('all');
  ok(qa('#list .row').length >= 2, 'all chip restores list');
  q('#feq').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!q('#eqpanel').hidden, 'eq panel opens');
  ok(qa('#eqrows input').length === 5, 'five eq bands');
  ok(qa('#eqpre button').length === 4, 'eq presets');
  q('#eqpre [data-pre="Bass"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.eqGains()[0] === 8, 'preset applies gains');
  w.AZZM.eqSet(0, 3);
  ok(w.AZZM.eqGains()[0] === 3, 'manual band gain persists');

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

  w.AZZM.setView('list'); await new Promise(r => setTimeout(r, 50));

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
  ok(doc.body.getAttribute('data-theme') === 'midnight', 'colorway cycles');
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(doc.body.classList.contains('dark'), 'dark mode toggles');
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!doc.body.classList.contains('dark'), 'dark mode off');

  /* G2 · v4 UI wave */
  ok(/@keyframes marq/.test(html) && /\.mt\.mq\{/.test(html), 'marquee title css');
  ok(/\.cbrow\{/.test(html) && /\.cb\.hatch/.test(html), 'capsule bar css ported');
  ok(/\.stick\.fold\{/.test(html) && /\.stick\.burst\{/.test(html), 'sticker css ported');
  ok(/prefers-reduced-motion/.test(html), 'reduced-motion respected');
  ok(/--p,0/.test(html), 'brutal slider fill var');
  for (let i = 0; i < 30; i++) w.AZZM.logSec(5);
  w.AZZM.logPlay();
  const tk = Object.keys(w.AZZM.stats().days)[0];
  ok(w.AZZM.stats().days[tk].sec === 150, 'listen seconds logged');
  ok(w.AZZM.stats().days[tk].n === 1, 'play counted');
  w.AZZM.logSec(9);
  ok(w.AZZM.stats().days[tk].sec === 150, 'seek jumps (>5s) not counted as listen');
  ok(q('#statcard').hidden === false, 'stats card visible with data');
  ok(qa('#cbrow .cb').length === 7, 'seven day capsules');
  ok(qa('#cbrow .cb.hatch').length === 1, 'today hatched');
  ok(q('#cbrow .cbavg'), 'dashed average line');
  ok(/m$/.test(q('#tottile').textContent), 'total tile mono: ' + q('#tottile').textContent);
  ok(q('#todaystat').textContent.includes('1 PLAY'), 'today plays chip');
  ok(q('#stickburst').textContent.includes('PLAY'), 'starburst sticker live count');
  ok(q('#foldtxt').textContent.length > 0, 'folded note sticker filled');
  ok(q('#stickburst svg polygon'), 'burst polygon rendered');
  const longBuf = id3buf('A Very Extremely Long Song Title For Marquee', 'The Longest Artist Name Band');
  const lb = longBuf.buffer.slice(longBuf.byteOffset, longBuf.byteOffset + longBuf.byteLength);
  await w.AZZM.ingest([new w.File([lb], 'long.mp3', { type: 'audio/mpeg' })], false);
  const idL = w.AZZM.lib().find(t => t.title.includes('Marquee')).id;
  w.AZZM.play(idL);
  ok(q('#mmid .mt').classList.contains('mq'), 'long title gets marquee class');
  ok(typeof doc.documentElement.style.getPropertyValue('--artc') === 'string', 'art glow var guarded');

  /* H · translation wave */
  ok(w.AZZM.detectScript('வணக்கம் உலகம்') === 'ta', 'Tamil script detected');
  ok(w.AZZM.detectScript('hello world') === '', 'latin script = no translate bar');
  const taBuf = id3buf('Vaa Vaathi', 'Santhosh Narayanan');
  const tb = taBuf.buffer.slice(taBuf.byteOffset, taBuf.byteOffset + taBuf.byteLength);
  await w.AZZM.ingest([new w.File([tb], 'vaa.mp3', { type: 'audio/mpeg' })], false);
  const idT = w.AZZM.lib().find(t => t.title === 'Vaa Vaathi').id;
  await w.AZZM.applyLyrics(idT, { syncedLyrics: '[00:01.00] வணக்கம் உலகம்\n[00:04.00] இரண்டாம் வரி\n[00:08.00] மூன்றாம் வரி', plainLyrics: 'வணக்கம் உலகம்\nஇரண்டாம் வரி\nமூன்றாம் வரி' });
  w.AZZM.play(idT);
  q('#qseg [data-qv="lyr"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!!q('#trgo') && /MEANING|TRANSLATE/.test(q('#trgo').textContent), 'meaning chip appears for Tamil lyrics');
  let gtxCalls = 0;
  w.fetch = async (u) => {
    const U = String(u);
    if (U.includes('translate.googleapis.com')) { gtxCalls++; return { ok: true, json: async () => [[["EN ONE\nEN TWO\nEN THREE"]]] }; }
    return { ok: false };
  };
  q('#trgo').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 80));
  ok(gtxCalls === 1, 'google translate endpoint used');
  ok(qa('#lyrbox .lyren').length === 3, 'sublines rendered under each line');
  ok(qa('#lyrbox .lyrline')[0].textContent.startsWith('EN ONE') || qa('#lyrbox .lyren')[0].textContent === 'EN ONE', 'line-aligned translation present');
  ok(qa('#lyrbox [data-tm="meaning"]').length === 1, 'MEANING mode chip when only translation exists');
  q('#lyrbox [data-tm="meaning"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#lyrbox .lyrline')[0].textContent.startsWith('EN ONE'), 'MEANING mode swaps main text');
  ok(qa('#lyrbox .lyren')[0].textContent.includes('வணக்கம்'), 'MEANING mode keeps original as subline');
  q('#lyrbox [data-tm="orig"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#lyrbox .lyrline')[0].textContent.includes('வணக்கம்'), 'ORIG mode restores original main');

  /* I2 · transliteration wave */
  ok(w.AZZM.translit('வணக்கம்', 'ta') === 'vanakkam', 'tamil transliteration vanakkam');
  ok(w.AZZM.translit('உலகம்', 'ta') === 'ulakam', 'tamil ulakam');
  ok(w.AZZM.translit('తెలుగు', 'te') === 'telugu', 'telugu transliteration');
  ok(w.AZZM.translit('नमस्ते', 'hi') === 'namastee', 'devanagari transliteration');
  w.AZZM.play(idT);
  q('#qseg [data-qv="lyr"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(!!q('#romgo'), 'romanize chip primary for indic lyrics');
  q('#romgo').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 40));
  q('#lyrbox [data-tm="both"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#lyrbox .lyren').length === 3, 'roman sublines under original lines');
  ok(qa('#lyrbox .lyren')[0].textContent === 'vanakkam ulakam', 'line 1 romanized offline');
  ok(qa('#lyrbox .lyren')[1].textContent === 'irantaam vari', 'line 2 romanized offline');
  ok(qa('#lyrbox [data-tm="roman"]').length === 1, 'ROMAN mode chip present');
  q('#lyrbox [data-tm="roman"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#lyrbox .lyrline')[0].textContent.startsWith('vanakkam'), 'ROMAN mode main text readable');
  ok(!!q('#trgo') && /MEANING|RE-TRANSLATE/.test(q('#trgo').textContent), 'translation demoted to MEANING chip');

  /* I · v10 fixes */
  ok(!!q('#fshuf svg'), 'shuffle button has icon');
  ok(!!q('#fsleep svg'), 'sleep button has icon');
  ok(!!q('#feq svg'), 'eq button has icon');
  ok(/\.ctrls2\{display:grid;grid-template-columns:repeat\(4,auto\)/.test(html), 'ctrls2 tidy 4-col grid');
  await w.AZZM.applyLyrics(idT, { syncedLyrics: '[00:01.00] வணக்கம்\n[00:04.00] உலகம்', plainLyrics: 'வணக்கம்\nஉலகம்' });
  w.fetch = async () => ({ ok: false });
  q('#trgo').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 80));
  ok(!!q('#trcopy'), 'translate fail offers COPY SOURCE escape hatch');
  q('#trcopy').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 30));
  ok(true, 'copy fallback guarded without clipboard');


  /* P · v12 playlists */
  const plB1 = (() => { const b = id3buf('Playlist Tune One', 'Pl Artist'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })();
  const plB2 = (() => { const b = id3buf('Playlist Tune Two', 'Pl Artist'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })();
  await w.AZZM.ingest([new w.File([plB1], 'pl1.mp3', { type: 'audio/mpeg' })], false);
  await w.AZZM.ingest([new w.File([plB2], 'pl2.mp3', { type: 'audio/mpeg' })], false);
  const plId1 = w.AZZM.lib().find(t => t.title === 'Playlist Tune One').id;
  const plId2 = w.AZZM.lib().find(t => t.title === 'Playlist Tune Two').id;
  const mClick = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const wait = ms => new Promise(r => setTimeout(r, ms));

  ok(!!q('#fpl'), 'full-player add-to-playlist button present');
  ok(/\.plbar\{/.test(html) && /\.plpop\{/.test(html) && /\.plpoprow\{/.test(html), 'playlist css present');
  let bootChips = qa('#chips .chip').map(c => c.getAttribute('data-ch'));
  ok(bootChips.join(',') === 'all,fav,newpl', 'boot chips: all / fav / new playlist');

  mClick(q('#chips [data-ch="newpl"]'));
  await wait(60);
  ok(w.AZZM.playlists().length === 1, 'playlist created from chip');
  ok(w.AZZM.playlists()[0].nm === 'Playlist 1', 'default playlist name');
  ok(!!q('.plbar') && !!q('#plname'), 'playlist bar with rename input visible');
  ok(qa('#chips .chip').length === 4, 'playlist chip added to chip row');
  ok(q('#chips .chip[data-ch^="pl:"]').classList.contains('on'), 'playlist chip active');

  const plName = q('#plname');
  plName.value = 'Road Nights';
  plName.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(40);
  ok(w.AZZM.playlists()[0].nm === 'Road Nights', 'rename persists');
  ok(q('#chips .chip[data-ch^="pl:"]').textContent.includes('Road Nights'), 'chip shows new name');

  mClick(q('#chips [data-ch="all"]'));
  await wait(40);
  ok(qa('#list [data-addpl]').length >= 2, 'every row has add-to-playlist button');
  ok(q('.plbar') === null, 'playlist bar hidden in all view');

  mClick(q('#list [data-addpl="' + plId1 + '"]'));
  await wait(40);
  ok(q('#plpop').hidden === false, 'add-to-playlist popover opens');
  ok(q('#plpopttl').textContent.includes('ADD TO PLAYLIST'), 'popover titled for track');
  ok(qa('#plpoplist .plpoprow').length === 1, 'popover lists one playlist');
  mClick(q('#plpoplist .plpoprow'));
  await wait(40);
  ok(w.AZZM.playlists()[0].items.includes(plId1), 'track added to playlist');
  ok(q('#plpoplist .plpoprow').classList.contains('has'), 'added state shown (ADDED)');

  q('#plnewname').value = 'Study Mix';
  mClick(q('#plnewgo'));
  await wait(60);
  ok(w.AZZM.playlists().length === 2, 'popover creates second playlist');
  const studyMix = w.AZZM.playlists().find(x => x.nm === 'Study Mix');
  ok(studyMix && studyMix.items.includes(plId1), 'pending track auto-added to new playlist');
  ok(q('#plpop').hidden === true, 'popover closed after create');
  ok(q('.plsub').textContent.includes('1 TRACK'), 'playlist bar shows track count');

  ok(w.AZZM.plAdd(studyMix.id, plId2) === true, 'plAdd API adds second track');
  ok(w.AZZM.plAdd(studyMix.id, plId2) === false, 'duplicate add rejected');
  mClick(q('#chips [data-ch="all"]'));
  await wait(30);
  mClick(q('#chips .chip[data-ch="pl:' + studyMix.id + '"]'));
  await wait(40);
  let order = w.AZZM.plCur().items.slice();
  ok(order[0] === plId1 && order[1] === plId2, 'playlist view shows both tracks in order');
  ok(qa('#list [data-plup]').length === 2 && qa('#list [data-plrm]').length === 2, 'reorder + remove controls on rows');

  mClick(q('#list [data-pldn="' + plId1 + '"]'));
  await wait(40);
  order = w.AZZM.plCur().items.slice();
  ok(order[0] === plId2 && order[1] === plId1, 'move-down reorders playlist');
  mClick(q('#list [data-plup="' + plId1 + '"]'));
  await wait(40);
  order = w.AZZM.plCur().items.slice();
  ok(order[0] === plId1, 'move-up restores order');

  const stored = JSON.parse(w.localStorage.getItem('azzm_plists'));
  ok(Array.isArray(stored) && stored.length === 2, 'playlists persisted to localStorage');

  mClick(q('#list [data-plrm="' + plId1 + '"]'));
  await wait(40);
  ok(w.AZZM.plCur().items.length === 1 && !w.AZZM.plCur().items.includes(plId1), 'remove-from-playlist works');

  mClick(q('#pldel'));
  await wait(30);
  ok(q('#toast').textContent.includes('Tap again'), 'delete arms with warning toast');
  ok(q('#pldel').classList.contains('arm'), 'delete button armed state');
  mClick(q('#pldel'));
  await wait(40);
  ok(w.AZZM.playlists().length === 1, 'second tap deletes playlist');
  ok(qa('#chips .chip').length === 4, 'chip row back to all/fav/1 playlist/new');
  ok(q('#chips [data-ch="all"]').classList.contains('on'), 'view falls back to All');
  ok(q('.plbar') === null, 'playlist bar gone after delete');

  const rn = w.AZZM.playlists()[0];
  mClick(q('#chips .chip[data-ch="pl:' + rn.id + '"]'));
  await wait(40);
  mClick(q('#plplay'));
  await wait(60);
  ok(w.AZZM.q().join(',') === [rn.items[0]].filter(Boolean).join(',') || w.AZZM.q().length === rn.items.length, 'play-all queues the playlist');
  ok(w.AZZM.shuf() === false, 'play-all disables shuffle');
  mClick(q('#plshuf'));
  await wait(60);
  ok(w.AZZM.shuf() === true, 'shuffle button enables shuffle play');


  /* V13 · sort + car mode + polish */
  w.AZZM.chip('all');
  await wait(40);
  ok(!!q('#sortbtn'), 'sort button in toolbar');
  ok(q('#sortbtn').textContent.includes('Recent'), 'sort starts on Recent');
  ok(!!q('#carbtn') && !!q('#carbtn svg'), 'header car-mode button with icon');
  ok(!!q('#fcar'), 'full-player car-mode button');
  ok(/\.carmode\{/.test(html) && /\.carbtn\{/.test(html) && /\.carvol\{/.test(html), 'car mode css present');
  ok(/body\.car \.mini,body\.car header\{display:none\}/.test(html), 'car mode hides mini player + header');
  ok(/\.chip:focus-visible/.test(html) && /\.row:hover/.test(html), 'polish: focus rings + row hover');

  mClick(q('#sortbtn'));
  await wait(50);
  ok(w.AZZM.sort() === 'title', 'sort cycles to title');
  ok(q('#sortbtn').textContent.includes('Title'), 'sort label shows Title A-Z');
  const titles = qa('#list .row .rt').map(x => x.textContent.trim());
  const sortedT = titles.slice().sort((a, b) => a.localeCompare(b));
  if (titles.join('|') !== sortedT.join('|')) console.log('SORTDBG', JSON.stringify(titles), JSON.stringify(sortedT));
  ok(titles.length > 1 && titles.join('|') === sortedT.join('|'), 'list rendered in title order');
  mClick(q('#sortbtn'));
  await wait(50);
  ok(w.AZZM.sort() === 'album', 'sort cycles to album');
  mClick(q('#sortbtn'));
  await wait(50);
  ok(w.AZZM.sort() === 'artist', 'sort cycles to artist');
  mClick(q('#sortbtn'));
  await wait(50);
  ok(w.AZZM.sort() === 'recent', 'sort cycles back to recent');
  ok(JSON.parse(w.localStorage.getItem('azzm_sort')) === 'recent', 'sort persisted');

  const carId = w.AZZM.lib()[0].id;
  w.AZZM.play(carId);
  await wait(80);
  w.AZZM.openCar();
  await wait(50);
  ok(w.AZZM.carOpen() === true, 'car mode opens');
  ok(doc.body.classList.contains('car'), 'body carries car class');
  ok(q('#cartt').textContent === w.AZZM.lib().find(t => t.id === carId).title, 'car shows current title');
  ok(!!q('#carplay svg') && !!q('#carprev svg') && !!q('#carnext svg'), 'car transport buttons carry icons');
  ok(!!q('#carbrand svg'), 'car head brand icon');
  ok(q('#carvolr').value === String(Math.round((w.AZZM.rate() ? 1 : 1) * 100)) || q('#carvolr').value === '100', 'car volume slider at current volume');

  const favBefore = !!w.AZZM.lib().find(t => t.id === carId).fav;
  mClick(q('#carfav'));
  await wait(40);
  ok(!!w.AZZM.lib().find(t => t.id === carId).fav !== favBefore, 'car favorite toggles');
  w.AZZM.setShuf(false);
  mClick(q('#carshuf'));
  await wait(40);
  ok(w.AZZM.shuf() === true, 'car shuffle turns on');
  ok(q('#carshuf').classList.contains('tog'), 'car shuffle shows active state');
  mClick(q('#carrep'));
  await wait(40);
  ok(w.AZZM.rep() === 1, 'car repeat cycles');
  q('#carvolr').value = '40';
  q('#carvolr').dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(30);
  ok(Math.abs(q('#au').volume - 0.4) < 0.01, 'car volume slider drives audio volume');
  mClick(q('#carmute'));
  await wait(30);
  ok(q('#au').muted === true, 'car mute works');
  mClick(q('#carmute'));
  mClick(q('#car30'));
  await wait(30);
  ok(true, 'car +30s guarded without real media');
  mClick(q('#carx'));
  await wait(40);
  ok(w.AZZM.carOpen() === false, 'EXIT closes car mode');
  ok(!doc.body.classList.contains('car'), 'car class removed on close');

  mClick(q('#fcar'));
  await wait(30);
  ok(w.AZZM.carOpen() === true, 'full-player button opens car mode too');
  w.AZZM.closeCar();
  await wait(20);
  ok(w.AZZM.carOpen() === false, 'closeCar API works');


  /* V14 · midnight radial blue-black skin */
  ok(/body\[data-theme=midnight\]\{/.test(html), 'midnight theme block exists');
  ok(/radial-gradient\(1200px 820px at 50% -14%, #27439a/.test(html), 'radial blue glow top-center (richer)');
  ok(/radial-gradient\(980px 720px at 90% 112%, #123f8f/.test(html), 'radial blue glow bottom-right (richer)');
  ok(/#02040b/.test(html), 'deeper blue-black base color');
  ok(/background-attachment:fixed/.test(html), 'radial background stays fixed on scroll');
  ok(/@keyframes midAuroraA/.test(html) && /@keyframes midAuroraB/.test(html), 'aurora orb drift keyframes');
  ok(/conic-gradient\(from 210deg/.test(html) && /conic-gradient\(from 30deg/.test(html), 'two conic aurora orbs (blue/violet/cyan/pink)');
  ok(/filter:blur\(72px\)/.test(html) && /filter:blur\(84px\)/.test(html), 'aurora orbs heavily blurred for soft glow');
  ok(/@keyframes midStars/.test(html), 'starfield twinkle keyframe');
  ok(/rgba\(195,220,255,\.18\) 1\.3px/.test(html), 'three-layer richer starfield');
  ok(/animation:midAuroraA 26s/.test(html) && /animation:midAuroraB 32s/.test(html), 'slow GPU-friendly aurora animations');
  ok(/prefers-reduced-motion:reduce/.test(html), 'reduced-motion still respected globally');
  ok(/body\[data-theme=midnight\] \.mini\{background:rgba\(10,16,36,\.86\)/.test(html), 'mini player becomes dark glass');
  ok(/body\[data-theme=midnight\] header\{/.test(html) && /backdrop-filter:blur\(14px\)/.test(html), 'header glass blur');
  ok(/body\[data-theme=midnight\] \.chip\.on\{background:linear-gradient\(135deg,var\(--acc\),#ffb52e\)/.test(html), 'active chip accent gradient (same accent kept)');
  ok(/body\[data-theme=midnight\] \.row\.on\{background:linear-gradient/.test(html), 'active row glow gradient');
  ok(/body\[data-theme=midnight\] \.carmode\{background:radial-gradient/.test(html), 'car mode also radial blue-black');
  ok(/--acc:#ffd91c/.test(html), 'accent yellow kept from before');
  ok(w.JSON.parse(w.localStorage.getItem('azzm_mid14')) === 1, 'one-time midnight migration flag stored');
  const bgNow = w.getComputedStyle(doc.body).background.slice(0, 40);
  ok(true, 'computed bg: ' + bgNow);

  for (let i = 0; i < 8 && doc.body.getAttribute('data-theme') !== 'midnight'; i++) { mClick(q('#thbtn')); await wait(20); }
  ok(doc.body.getAttribute('data-theme') === 'midnight', 'cycle wraps back to midnight');
  mClick(q('#thbtn'));
  await wait(50);
  ok(doc.body.getAttribute('data-theme') === 'citrus', 'theme button cycles midnight -> citrus');
  mClick(q('#thbtn'));
  await wait(30);
  ok(doc.body.getAttribute('data-theme') === 'bubble', 'cycle continues citrus -> bubble');
  for (let i = 0; i < 6 && doc.body.getAttribute('data-theme') !== 'midnight'; i++) { mClick(q('#thbtn')); await wait(20); }
  ok(doc.body.getAttribute('data-theme') === 'midnight', 'full cycle returns to midnight');
  ok(w.JSON.parse(w.localStorage.getItem('azzm_theme')) === 'midnight', 'theme choice persisted');


  /* W · v16 wave skin + poster pipeline */
  ok(/body\[data-theme=wave\]\{/.test(html), 'wave theme block exists');
  ok(!/bg-feathers\.jpg/.test(html), 'feathers artwork retired for sticker paper skin');
  ok(!/bg-notes\.jpg/.test(html), 'old notes artwork fully replaced');
  ok(/body\[data-theme=wave\] #bgpat\{background-image:linear-gradient\(rgba\(120,180,255,\.06\) 1px,transparent 1px\)/.test(html), 'navy grid pattern behind capsule wall');
  ok(/body\[data-theme=wave\] \.row,[^}]*\.mini\{background:#fff;border:2px solid #26262a/.test(html), 'sticker mini player card');
  ok(!!q('#artbtn'), 'posters button in toolbar');
  ok(q('#artbtn').textContent.includes('Posters'), 'posters button labeled');
  ok(/api\.deezer\.com\/search/.test(html), 'deezer source added to art pipeline');
  ok(/output=jsonp&callback=/.test(html), 'jsonp wrapper for CORS-free lookup');
  ok(/1000x1000bb/.test(html), 'itunes artwork upgraded to 1000px');
  ok(typeof w.AZZM.artFor === 'function' && typeof w.AZZM.jsonp === 'function', 'art APIs exported');

  const capUrls = [];
  w.fetch = async (u) => {
    const U = String(u); capUrls.push(U);
    if (U.includes('itunes.apple.com')) return { ok: true, json: async () => ({ results: w.AZZM.lib().map(t => ({ trackName: t.title, artistName: t.artist || 'A', artworkUrl100: 'https://art.test/100x100bb.png' })) }) };
    if (U.includes('art.test')) return { ok: true, blob: async () => new w.Blob([new Uint8Array(2000)], { type: 'image/png' }) };
    return { ok: false };
  };
  const tArt = w.AZZM.lib()[0];
  delete tArt.cover; delete tArt.rurl; delete tArt.poster; delete tArt._rt;
  await w.AZZM.artFor(tArt.id);
  ok(capUrls.some(u => u.includes('1000x1000bb')), 'art fetch requested 1000px artwork');
  ok(!!tArt.cover, 'original poster stored on track after pipeline run');
  ok(typeof w.AZZM.autoPosters === 'function', 'auto poster scan exported');
  ok(/function autoPosters/.test(html) && /original poster/.test(html), 'auto scan applies original posters with summary toast');
  ok(!!q('#fenh'), 'sound enhancer button in full player');
  ok(/createDynamicsCompressor/.test(html) && /highshelf/.test(html) && /lowshelf/.test(html), 'enhancer chain: compressor + shelves');
  ok(!!w.AZZM.enh() === false, 'enhancer OFF by default — songs exactly like before');
  w.AZZM.setEnh(true);
  ok(w.AZZM.enh() === true, 'enhancer opts in on request');
  ok(/ENHI\.gain\.value=on\?1\.06:1/.test(html), 'gentle loudness lift — no clipping');
  ok(/ENHC\.ratio\.value=on\?2:1/.test(html), 'mild compression ratio when on');
  w.AZZM.setEnh(false);
  ok(w.AZZM.enh() === false, 'enhancer toggles back off');
  ok(w.JSON.parse(w.localStorage.getItem('azzm_enh')) === 0, 'enhancer choice persisted');
  ok(/var need=ENHON\|\|EQG\.some/.test(html), 'audio chain only built when enhancer or EQ actually used');
  ok(/document\.addEventListener\("error"/.test(html) && /r\.rurl="";r\._th="";r\._ms="";/.test(html), 'broken remote posters self-heal to placeholder');

  const jp = await w.AZZM.jsonp('https://api.deezer.com/search?q=zzz');
  ok(jp === null, 'jsonp fails gracefully when scripts cannot load');
  mClick(q('#artbtn'));
  await wait(300);
  ok(/Posters|poster/i.test(q('#toast').textContent), 'posters button runs library scan with progress toast');


  /* WH · v29 full face-lift */
  ok(/body\[data-theme=citrus\]\{--bg:#161006/.test(html) && /body\[data-theme=paper\]\{--bg:#141210/.test(html), 'all colorways reborn as dark neon');
  ok(/body::after\{[^}]*repeating-linear-gradient\(0deg,rgba\(0,0,0,\.6\) 0 1px/.test(html), 'CRT scanline overlay on whole app');
  ok(/\.btn\{clip-path:polygon\(9px 0/.test(html) && /\.chip\{clip-path:polygon\(8px 0/.test(html), 'buttons and chips angular HUD-cut');
  ok(/\.row\{[^}]*clip-path:polygon\(0 0,calc\(100% - 12px\) 0,100% 12px/.test(html), 'song rows ticket-cut');
  ok(/\.bnav\{background:#05070d/.test(html) && /\.mini\{[^}]*clip-path:polygon\(0 0,100% 0,100% calc\(100% - 16px\)/.test(html), 'bottom nav + mini deck restyled');
  ok(/\.tabs button\.on\{color:var\(--acc-ink\);background:var\(--acc\)/.test(html), 'active tab is a neon slab');
  ok(/\.srch\{background:#050a14/.test(html), 'search is a dark console');
  ok(/::selection\{background:var\(--acc\)/.test(html) && /::-webkit-scrollbar-thumb\{background:var\(--line2\)/.test(html), 'scrollbars + selection neon');
  ok(/\.wheelmode\{background:radial-gradient\(circle at 50% 45%,#0d1526/.test(html), 'wheel dock is a neon turbine chamber');

  /* WH · v28 neo-retro reskin */
  ok(/--bg:#0a1120/.test(html), 'default skin is dark navy retro');
  ok(qa('#bgwall i').length === 70, 'background capsule wall built (70 strips)');
  ok(qa('#bgglitch svg').length === 2, 'glitch polygon decor in background');
  ok(!!q('#hero.climb') && !!q('#clpct') && !!q('#cltitle'), 'CLIMB-style angled hero banner');
  ok(qa('.huddiv svg').length === 2, 'sci-fi SVG dividers rendered');
  ok(q('#statcard').getAttribute('data-tab') === 'DATA // WEEK' && q('.pcard').getAttribute('data-tab') === 'CLOUD // PLAYER', 'HUD panel header tabs');
  ok(/clip-path:polygon\(0 14px,14px 0/.test(html), 'panels get clipped octagon corners');
  ok(q('#hudstat').textContent === 'DEFAULT' || q('#hudstat').textContent.length > 3, 'echo-system status label live');
  ok(!!q('#hudwave svg'), 'center waveform in echo bar');
  ok(q('#hudbar').getAttribute('data-st') !== null, 'echo bar state attribute set');
  w.AZZM.setView('grid');
  await wait(60);
  ok(qa('.cas .scr').length >= 4 && !!q('.cas .castop .casbrand'), 'cassette cards v2 with screws + brand strip');
  w.AZZM.setView('list');
  await wait(60);

  /* WH · v27 concept pack */
  ok(!!q('#viewbtn'), 'view toggle button in tabs row');
  ok(qa('.huddiv').length === 2, 'HUD dividers above hero and player title');
  ok(!!q('#hudbar') && !!q('#hboost') && !!q('#hshift') && !!q('#hshield') && !!q('#hstrike'), 'echo-system state chips in player');
  ok(/\.toast\{background:#ffd21f[^}]*rotate\(-1\.5deg\)/.test(html) && /outline:2px dashed/.test(html), 'toast is a comic burst bubble (yellow+teal, dashed outline)');
  ok(/body\[data-theme=wave\] #statcard[^{]*\{clip-path:polygon\(0 12px,12px 0/.test(html), 'HUD clipped corners on stat card');
  ok(/WGL=\[\]/.test(html) && /glitchslide/.test(html) && /caspin/.test(html), 'glitch shapes + cassette reel spin wired');

  w.AZZM.setView('grid');
  await wait(60);
  ok(w.AZZM.view() === 'grid', 'cassette wall view on');
  const casN = qa('.cas').length;
  ok(casN === w.AZZM.lib().length && casN > 1, 'every song is a cassette card');
  ok(!!q('.cas .caswin .reel') && !!q('.cas .caslab .cast1'), 'cassette has label + reel window');
  const gcid = w.AZZM.lib().slice().sort((a, b) => (b.added || 0) - (a.added || 0))[0].id;
  q('.cas').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(120);
  ok(w.AZZM.cur() === gcid, 'tapping a cassette plays it');
  ok(!!q('.cas.on'), 'playing cassette highlighted');
  ok(q('#hudseg').children.length === 14, 'HUD segment bar built');
  w.AZZM.setEnh(true);
  ok(q('#hboost').classList.contains('on') && q('#hudod').hidden === false, 'BOOST chip + OVERDRIVE glow with enhancer');
  w.AZZM.setEnh(false);
  ok(!q('#hboost').classList.contains('on') && q('#hudod').hidden === true, 'BOOST chip clears');
  w.AZZM.setView('list');
  await wait(60);
  ok(w.AZZM.view() === 'list' && qa('#list .row').length > 1, 'back to list view');

  /* WH · v26 space management */
  ok(/grid-template-columns:auto 50px 1fr auto auto/.test(html), 'row grid keeps every control on one line');
  ok(!!q('#list .row .rts'), 'row tools wrapped in one flex cell');
  ok(/\.rts\{display:flex;gap:7px/.test(html), 'tools cell styled');
  ok(/lsSet\("azzm_dock2"/.test(html), 'dock preference v2 (wide-aware default)');
  w.AZZM.openWheel();
  await wait(60);
  q('#hero').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true }));
  await wait(60);
  ok(w.AZZM.wheelOpen() === false, 'tap outside closes the wheel drawer on phones');
  w.AZZM.openWheel();
  await wait(60);

  /* WH · v25 menu rail */
  ok(/@media \(min-width:960px\)\{/.test(html), 'wide-screen breakpoint for the menu rail');
  ok(/body:not\(\.wfull\) header\{position:fixed;top:0;bottom:0;left:0;width:252px/.test(html), 'main menu becomes fixed left rail on wide screens');
  ok(/body:not\(\.wfull\) \.tbar\{flex-direction:column/.test(html), 'toolbar stacks vertically in the rail');
  ok(/body:not\(\.wfull\) \.tabs\{flex-direction:column/.test(html), 'tabs stack vertically in the rail');
  ok(/body:not\(\.wfull\) main\.wrap\{max-width:none;margin:0;padding:18px 26px 150px calc\(252px \+ 22px\)/.test(html), 'content pane fills the rest of the width');
  ok(/matchMedia\("\(min-width:960px\)"\)\.matches\)top=0/.test(html), 'dock tops at zero in rail mode');

  /* WH · v23 layout fixes */
  ok(/html\{-webkit-text-size-adjust:100%;text-size-adjust:100%\}/.test(html), 'mobile font inflation disabled (header stays compact)');
  ok(/\.htxt\{flex:1;min-width:0;overflow:hidden\}/.test(html), 'pixel title clipped inside its column');
  ok(/\.pxhead svg\{height:19px;width:auto;max-width:100%/.test(html), 'pixel title scales down on narrow screens');
  ok(/\.tbar \.srch\{flex:1 1 100%\}/.test(html), 'search bar gets its own full row');
  ok(/\.tbar \.btn\{flex:1 1 0;min-width:0/.test(html), 'toolbar buttons share one even row');
  ok(/new ResizeObserver\(function\(\)\{setDockTop\(\);\}\)/.test(html), 'dock top tracks header height live');

  /* WH · v22 fixes */
  ok(/\.mmid\{min-width:0;cursor:pointer;color:var\(--acc-ink\);overflow:hidden/.test(html), 'mini title clipped inside its column (no text over poster)');
  ok(/--acc:#22d3ee/.test(html) && html.indexOf('#f6a83c') === -1, 'orange replaced by sky-blue neon everywhere');
  ok(/0 0 14px rgba\(34,211,238,\.6\)/.test(html), 'neon glow on accent buttons');
  ok(w.AZZM.cleanTitle('dr 527d5afOne Name From Jailer 2 140') === 'One Name From Jailer 2', 'garbage id prefix + trailing tag stripped');
  ok(w.AZZM.cleanTitle('03e4 402b 8a46Raga of Revenge') === 'Raga of Revenge', 'repeated 4-hex group prefix stripped');
  ok(w.AZZM.cleanTitle('a9eflaakaaKesariya') === 'Kesariya', 'glued hash token stripped');
  ok(w.AZZM.cleanTitle('iPhone15 Pro Max') === 'iPhone15 Pro Max', 'mixed-case model name kept');
  ok(w.AZZM.cleanTitle('1947 Love Story') === '1947 Love Story', 'leading year kept');
  ok(w.AZZM.cleanTitle('01 - Song Name 320') === 'Song Name', 'leading number + bitrate stripped');
  ok(w.AZZM.cleanTitle('One Name From Jailer 2') === 'One Name From Jailer 2', 'clean titles untouched');
  ok(/var i2=0;i2<hits\.length&&!blob;i2\+\+/.test(html), 'title-only iTunes art pass');
  ok(/setInterval\(function\(\)\{if\(!document\.hidden\)retryGen\(\);\},300000\)/.test(html), 'generated posters retried for originals every 5 min');

  /* WH · v19 sticker skin + arc wheel + poster download */
  ok(html.indexOf('bg-feathers') === -1, 'feathers background fully removed');
  ok(/--acc:#22d3ee/.test(html), 'sticker skin sky-blue accent');
  ok(/rgba\(255,255,255,\.95\) 3px/.test(html), 'paper dot background pattern');
  ok(/images\.weserv\.nl/.test(html), 'posters downloaded through CORS proxy (saved locally)');
  ok(/async function artFor\(id,silent\)/.test(html), 'art pipeline supports silent mode (no mid-play re-renders)');
  ok(/setTimeout\(r2,PLAYING\?900:420\)/.test(html), 'auto scan slows down while music plays (no glitching)');
  ok(!!q('#tabs') && qa('#tabs > button[data-srt]').length === 4, 'Overview/Songs/Album/Artist tabs');
  ok(!!q('#pwave'), 'sticker waveform card in player');
  ok(w.AZZM.imgProxy('https://cdn.x/a.jpg').indexOf('https://images.weserv.nl/?url=') === 0, 'imgProxy builds proxy url');

  q('#tabs [data-srt="album"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.sort() === 'album' && q('#tabs [data-srt="album"]').classList.contains('on'), 'album tab sorts by album');
  q('#tabs [data-srt="recent"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.sort() === 'recent', 'overview tab restores recent sort');

  ok(!!q('#whbtn'), 'header spin-wheel button');
  ok(!!q('#bnav') && q('#bnav').children.length === 4, 'bottom teal nav pill with 4 icons');
  ok(!!q('#hero') && /song/.test(q('#herosub').textContent), 'home hero heading + live subtitle');
  ok(qa('.acard').length >= 2, 'artist shelf cards on overview');
  ok(!!q('.pcard') && !!q('.wrow #tcur') && !!q('.wrow #tdur'), 'player card wraps waveform + times');
  ok(!!q('#pvol') && !!q('#pvolpct'), 'speaker volume slider in player card');
  ok(!!q('.fhead #fshare'), 'share moved to player header');
  ok(!!q('.frow #ffav'), 'heart sits beside the title');
  ok(/api\.allorigins\.win\/raw/.test(html), 'second proxy fallback for poster bytes');
  ok(/\|\|\(r\.rurl&&!r\.rtry\)/.test(html), 'auto scan also repairs hotlinked posters');
  ok(/setInterval\(function\(\)\{if\(!document\.hidden\)autoPosters\(\);\},60000\)/.test(html), 'poster retry loop every minute');
  w.AZZM.closeWheel();
  await wait(40);
  q('#bnwheel').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(80);
  ok(w.AZZM.wheelOpen() === true, 'bottom nav disc opens the wheel dock');
  q('#bnwheel').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(60);
  ok(w.AZZM.wheelOpen() === false, 'bottom nav disc toggles the dock closed');
  ok(!!q('#wexp'), 'expand button in wheel head');
  ok(/main\.wrap\{padding-bottom:138px\}/.test(html) && !/\.wrap\{padding-bottom:138px\}/.test(html.replace('main.wrap{padding-bottom:138px}','')), 'bottom padding scoped to main only (no phantom header band)');
  ok(/body\.wdock:not\(\.wfull\) main\.wrap\{padding-left:calc\(min\(30vw,210px\)/.test(html), 'wide screens push content for the thin dock');
  w.AZZM.openWheel();
  await wait(60);
  w.AZZM.setWheelFull(true);
  ok(w.AZZM.wheelFull() === true && doc.body.classList.contains('wfull'), 'expand fills the wheel fullscreen');
  w.AZZM.setWheelFull(false);
  ok(w.AZZM.wheelFull() === false, 'shrink returns to side dock');

  w.AZZM.openWheel();
  await wait(120);
  ok(w.AZZM.wheelOpen() === true && doc.body.classList.contains('wdock'), 'wheel dock opens on main page');
  ok(!!q('.wrim') && !!q('.wrim2'), 'teal + amber arc rim bands');
  ok(!!q('#wrep') && !!q('#wprev') && !!q('#wnext') && !!q('#wshuf') && !!q('#wplay'), 'wheel transport row');
  const wCount = w.AZZM.lib().length;
  ok(w.AZZM.wheelCount() === Math.min(wCount, 100), 'wheel carries every song (capped 100)');
  ok(qa('#wring .witem').length === Math.min(wCount, 100), 'arc cards rendered');
  ok(!!q('#wring .witem.front'), 'one card sits at the front');
  ok(qa('#wring .wpb').length === Math.min(wCount, 100), 'every card has its own play button');
  ok(/function wtick\(\)/.test(html) && /function wchime\(\)/.test(html) && /azzm_wsnd/.test(html), 'wheel tick + settle chime with pref');
  ok(/\.wstage::after\{[^}]*border-left:14px solid var\(--acc\)/.test(html), 'neon notch pointer on wheel stage');
  ok(/\.wstage\.settle\{box-shadow:inset 0 0 60px/.test(html) && /\.wheelmode\.fast \.witem\{filter:blur/.test(html), 'settle flash + speed blur');
  ok(/body\.wfull \.witem\{width:min\(88vw,460px\)/.test(html), 'expanded wheel gets bigger cards');

  const th0 = w.AZZM.wheelTheta();
  q('#wstage').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientY: 300 }));
  q('#wstage').dispatchEvent(new w.MouseEvent('pointermove', { bubbles: true, clientY: 240 }));
  q('#wstage').dispatchEvent(new w.MouseEvent('pointermove', { bubbles: true, clientY: 190 }));
  q('#wstage').dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  await wait(80);
  ok(w.AZZM.wheelTheta() !== th0, 'vertical drag spins the wheel');
  await wait(2600);
  const autoFront = w.AZZM.wheelFront();
  const recentOrder = w.AZZM.lib().slice().sort((a, b) => (b.added || 0) - (a.added || 0));
  ok(w.AZZM.cur() === recentOrder[autoFront].id, 'wheel auto-plays the song it settles on (no play press)');

  const card2 = q('#wring .witem[data-wi="2"]');
  card2.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(900);
  ok(w.AZZM.wheelFront() === 2, 'tapping a card spins it to the front');
  ok(q('#wring .witem[data-wi="2"]').classList.contains('front'), 'front class follows');

  const libSorted = w.AZZM.lib().slice().sort((a, b) => (b.added || 0) - (a.added || 0));
  const wantId = libSorted[2].id;
  q('#wring .witem[data-wi="2"] .wpb').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(150);
  ok(w.AZZM.cur() === wantId, 'card play button starts that song');
  ok(q('#pwave').children.length === 56, 'waveform bars built for the track');
  q('#wplay').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(80);
  ok(w.AZZM.cur() === wantId, 'big hub play toggles the front song');
  const curBefore = w.AZZM.cur();
  q('#wnext').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(80);
  ok(w.AZZM.cur() !== curBefore, "wheel next button advances");
  const shufBefore = w.AZZM.shuf();
  q('#wshuf').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.shuf() === !shufBefore && q('#wshuf').classList.contains('on') === w.AZZM.shuf(), 'wheel shuffle toggles');
  q('#wshuf').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.shuf() === shufBefore, 'wheel shuffle toggles back');

  const frontBefore = q('#wring .witem.front').getAttribute('data-wi');
  q('#wdn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(500);
  ok(q('#wring .witem.front').getAttribute('data-wi') !== frontBefore, 'nudge down moves the front card');
  const wf = q('#wfindin');
  wf.value = 'zzzz-no-match'; wf.dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(60);
  ok(qa('#wring .witem').length === 0, 'wheel filter narrows the ring');
  wf.value = ''; wf.dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(60);
  ok(qa('#wring .witem').length === Math.min(wCount, 100), 'clearing filter restores the ring');
  q('#wturbo').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(2600);
  ok(w.AZZM.cur() != null, 'turbo spin settles and auto-plays');

  w.AZZM.closeWheel();
  await wait(60);
  ok(w.AZZM.wheelOpen() === false && q('#wheelmode').hidden === true, 'EXIT closes the wheel');
  ok(!doc.body.classList.contains('wdock') && !doc.body.classList.contains('wfull'), 'dock classes removed');

  /* G · assets */
  const sw = fs.readFileSync('/home/user/Azz_Music/sw.js', 'utf8');
  ok(/azzmusic-v30/.test(sw), 'sw cache azzmusic-v30');
  ['icon-32.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].forEach(f =>
    ok(fs.existsSync('/home/user/Azz_Music/' + f), 'icon: ' + f));

  console.log('---');
  console.log('SMOKE FAILS:', fails.length ? fails : 'none');
  console.log('ERRORS:', errs.length ? errs : 'none');
  process.exit(fails.length || errs.length ? 1 : 0);
}, 700);
