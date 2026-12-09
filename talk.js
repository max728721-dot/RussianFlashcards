// Conversation and comprehension trainer.
// Uses globals from index.html: $, esc, S, save, shuffle, note, A, AUDIO_DIR, build, render.
const TALK = (() => {
  const modes = ['train', 'pick', 'chunks', 'passage', 'test', 'progress'];
  const SKILL = {pick: 'Hear a line, pick the reply', chunks: 'Build a reply', passage: 'Long-sentence listening'};
  const KINDS = {train: ['pick', 'chunks', 'passage'], pick: ['pick'], chunks: ['chunks'], passage: ['passage']};
  const LENGTH = {train: 10, pick: 10, chunks: 8, passage: 5};
  const TA = new Audio();
  let D = [], L = [], loaded = false, tq = [], ti = 0, sid = new Set(), sess = null, resetArmed = false;

  const on = () => modes.includes(S.mode);
  const sync = () => {
    document.body.classList.toggle('talk', on());
    document.body.classList.toggle('notopic', S.mode === 'test' || S.mode === 'progress');
  };
  function st() {
    const t = S.talk || (S.talk = {});
    if (t.lvl == null) Object.assign(t, {lvl: 1, placed: false, skip: false, seen: false, showText: false, hist: [], sk: {}, tp: {}, items: {}});
    return t;
  }
  const trOn = () => S.mode !== 'test' && !!st().showEn; // translation on: shown, but answers are not scored
  const acc = o => o ? (o.ok + 1) / (o.n + 2) : .5; // smoothed, so one answer does not swing it
  const bump = (m, k, ok) => { const o = m[k] || (m[k] = {n: 0, ok: 0}); o.n++; if (ok) o.ok++; };
  function wpick(arr, wf) {
    const ws = arr.map(wf);
    let r = Math.random() * ws.reduce((a, b) => a + b, 0);
    for (let k = 0; k < arr.length; k++) { r -= ws[k]; if (r <= 0) return arr[k]; }
    return arr[arr.length - 1];
  }

  // ---------- audio ----------
  function sayRu(text, slow) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU'; u.rate = slow ? .6 : .85;
      const v = speechSynthesis.getVoices().find(v => v.lang.startsWith('ru'));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  function hear(file, text, slow, quiet) {
    note('');
    try { speechSynthesis.cancel(); } catch (e) {}
    try { A.pause(); } catch (e) {}
    TA.src = AUDIO_DIR + file;
    TA.defaultPlaybackRate = slow ? .7 : 1; TA.playbackRate = slow ? .7 : 1;
    const p = TA.play();
    if (p) p.catch(err => {
      if (quiet) return;
      if (err.name === 'NotAllowedError') { note('The iPhone blocked playback. Tap the button again.'); return; }
      note('Audio for this line is not generated yet, so the phone’s built-in voice is used.');
      sayRu(text, slow);
    });
  }
  const audioOf = (ex, what) => ex.kind === 'passage' ? [`${ex.x.id}.mp3`, ex.x.ru]
    : what === 'q' ? [`${ex.x.id}-q.mp3`, ex.x.ru] : [`${ex.x.id}-r${what}.mp3`, ex.x.replies[what].ru];

  // ---------- picking what to practice ----------
  function make(kind, x) {
    if (kind === 'pick') return {kind, x, opts: shuffle(x.replies.map((r, k) => ({...r, k}))), picked: null};
    if (kind === 'chunks') {
      let pool = shuffle(x.chunks.map((c, k) => ({c, k})));
      for (let n = 0; n < 5 && pool.length > 1 && pool.every((p, j) => p.k === j); n++) pool = shuffle(pool);
      return {kind, x, pool, chosen: [], ok: null};
    }
    return {kind, x, qi: 0, picked: null, qo: shuffle(x.qs[0].opts.map((o, k) => ({o, k})))};
  }
  function choose(kinds) {
    const t = st();
    const kind = wpick(kinds, k => 1 + 2 * (1 - acc(t.sk[k]))); // weaker skills come up more often
    const target = Math.min(3, t.lvl + (Math.random() < .25 ? 1 : 0)); // sometimes stretch one level up
    const src = kind === 'passage' ? L : D;
    const inTopic = x => S.topic === 'all' || x.topic === S.topic;
    let pool = src.filter(x => x.lvl <= target && inTopic(x));
    if (!pool.length) pool = src.filter(inTopic);
    if (!pool.length) pool = src;
    const fresh = pool.filter(x => !sid.has(x.id));
    if (fresh.length) pool = fresh;
    const x = wpick(pool, x => {
      const it = t.items[x.id];
      let w = !it ? 2 : it.last === 0 ? 3 : it.streak >= 2 ? .3 : 1; // new and missed lines first, mastered ones rarely
      w *= 1 + (1 - acc(t.tp[x.topic]));                               // weaker topics first
      return w * (x.lvl === target ? 1.5 : 1);
    });
    sid.add(x.id);
    return make(kind, x);
  }
  function placementSet() {
    const pickLvl = (src, lvl, n) => shuffle(src.filter(x => x.lvl === lvl)).slice(0, n);
    const set = [];
    for (let l = 1; l <= 3; l++) {
      pickLvl(D, l, 3).forEach(x => set.push(make('pick', x)));
      pickLvl(L, l, l === 1 ? 0 : 1).forEach(x => set.push(make('passage', x)));
    }
    return set;
  }

  // ---------- recording ----------
  function rec(ex, ok, q) {
    SFX[ok ? 'good' : 'bad']();
    const t = st(), x = ex.x, skill = ex.kind;
    bump(t.sk, skill, ok); bump(t.tp, x.topic, ok);
    const it = t.items[x.id] || (t.items[x.id] = {n: 0, ok: 0, last: null, streak: 0});
    it.n++; if (ok) { it.ok++; it.streak++; } else it.streak = 0;
    it.last = ok ? 1 : 0;
    t.hist.push(ok ? 1 : 0); t.hist = t.hist.slice(-12);
    sess.n++; if (ok) sess.ok++;
    const b = sess.byLvl[x.lvl] || (sess.byLvl[x.lvl] = {n: 0, ok: 0}); b.n++; if (ok) b.ok++;
    if (!ok) sess.miss.push(ex.kind === 'passage' ? {st: x.st.split(/(?<=[.!?])\s/)[0], en: q} : {st: x.st, en: x.en, ans: x.replies[0].st});
    if (S.mode !== 'test') adapt();
    save();
  }
  function adapt() { // move the level up or down based on the last 8 to 12 answers
    const t = st();
    if (t.hist.length < 8) return;
    const a = t.hist.reduce((s, v) => s + v, 0) / t.hist.length;
    if (a >= .85 && t.lvl < 3) { t.lvl++; t.hist = []; sess.msg = `Level up: you are now at level ${t.lvl} of 3.`; }
    else if (a <= .4 && t.lvl > 1) { t.lvl--; t.hist = []; sess.msg = `Moving back to level ${t.lvl} of 3 so you can build confidence.`; }
  }

  // ---------- screens ----------
  function start() {
    sid = new Set(); ti = 0; resetArmed = false;
    sess = {n: 0, ok: 0, miss: [], byLvl: {}, lvl0: st().lvl, msg: '', done: false, unscored: 0};
    if (S.mode === 'test') tq = placementSet();
    else if (S.mode === 'progress') tq = [];
    else tq = new Array(LENGTH[S.mode] || 10).fill(null);
    draw();
  }
  function fillTopics() {
    const tp = $('#topic'), ts = [...new Set(D.map(x => x.topic))];
    if (S.topic !== 'all' && !ts.includes(S.topic)) S.topic = 'all';
    tp.innerHTML = '<option value="all">All topics</option>' + ts.map(x => `<option>${esc(x)}</option>`).join('');
    tp.value = S.topic;
  }
  function draw() {
    const m = $('#main'), r = $('#row'), t = st();
    sync(); fillTopics();
    $('#mode').value = S.mode;
    $('#stat').textContent = ''; r.innerHTML = '';
    m.onclick = null;
    if (!loaded) { m.innerHTML = '<div class="card tk">Loading…</div>'; return; }
    if (!D.length || !L.length) { m.innerHTML = '<div class="card tk">Could not load dialogues.json and passages.json. Check that they are in the same folder as index.html.</div>'; return; }
    if (!sess) return start();
    if (S.mode === 'progress') return progress();
    if (S.mode === 'train' && !t.placed && !t.skip && !tq[0]) return intro();
    if (ti >= tq.length) return finish();
    const ex = tq[ti] || (tq[ti] = choose(KINDS[S.mode] || KINDS.train));
    $('#stat').textContent = `Exercise ${ti + 1} of ${tq.length}${S.mode === 'test' ? ' (placement test)' : ', level ' + t.lvl}${trOn() ? ', translation on (not scored)' : ''}`;
    m.onclick = e => { const b = e.target.closest('[data-a]'); if (b) act(ex, b.dataset.a, +b.dataset.k); };
    VIEW[ex.kind](ex);
    if (!ex.played) { ex.played = true; const [f, tx] = audioOf(ex, 'q'); hear(f, tx, false, true); }
  }
  const ctl = t => `<div class="row"><button class="snd" data-a="play">Play</button><button class="snd" data-a="slow">Play slowly</button><button class="snd" data-a="txt">${t.showText ? 'Hide text' : 'Show text'}</button>${S.mode === 'test' ? '' : `<button class="snd" data-a="tr">${t.showEn ? 'Hide translation' : 'Translate'}</button>`}</div>`;

  function pickView(ex) {
    const x = ex.x, t = st(), done = ex.picked != null, tr = trOn();
    const opts = ex.opts.map((o, n) => {
      const cls = !done ? '' : o.k === 0 ? ' right' : n === ex.picked ? ' wrong' : '';
      const lab = !done ? '' : o.k === 0 ? 'Best reply' : n === ex.picked ? 'Your pick' : '';
      return `<div class="optrow"><button class="opt${cls}" data-a="pick" data-k="${n}"><span class="ruo">${esc(o.st)}</span>${done || tr ? `<span class="eno">${esc(o.en)}</span>` : ''}${lab ? `<span class="tagl">${lab}</span>` : ''}</button><button class="snd small" data-a="hear" data-k="${n}" aria-label="Hear this reply">Hear</button></div>`;
    }).join('');
    $('#main').innerHTML = `<div class="card tk">
      <div class="tag">${esc(x.topic)}, level ${x.lvl}</div>${ctl(t)}
      ${t.showText || done ? `<div class="ex">${esc(x.st)}</div>` : '<div class="hint">Listen first. Show the text only if you need it.</div>'}
      ${done || tr ? `<div class="exen">${esc(x.en)}</div>` : ''}${done ? '' : '<div class="hint">What is the best reply?</div>'}
      <div class="opts">${opts}</div>
      ${done ? `<div class="verdict">${ex.opts[ex.picked].k === 0 ? 'Correct' : 'Not quite'}</div>${ex.peek ? '<div class="hint">Translation was on, so this answer was not scored.</div>' : ''}<div class="hint">Say the best reply out loud, then tap Hear to compare.</div>` : ''}</div>`;
    $('#row').innerHTML = `<button class="nav" ${done ? '' : 'disabled'}>Next</button>`;
    $('#row').children[0].onclick = next;
  }

  function chunksView(ex) {
    const x = ex.x, t = st(), done = ex.ok != null, used = new Set(ex.chosen), tr = trOn();
    const slots = ex.chosen.map(i => `<button class="chip" data-a="unchunk" data-k="${i}" ${done ? 'disabled' : ''}>${esc(ex.pool[i].c.st)}</button>`).join('');
    const pool = ex.pool.map((p, i) => `<button class="chip" data-a="chunk" data-k="${i}" ${used.has(i) || done ? 'disabled' : ''}>${esc(p.c.st)}</button>`).join('');
    $('#main').innerHTML = `<div class="card tk">
      <div class="tag">${esc(x.topic)}, level ${x.lvl}</div>${ctl(t)}
      ${t.showText || done ? `<div class="ex">${esc(x.st)}</div>` : ''}${tr || done ? `<div class="exen">${esc(x.en)}</div>` : ''}
      <div class="hint">Listen, then reply in Russian. Put the pieces in order to say:</div>
      <div class="en">${esc(x.replies[0].en)}</div>
      <div class="slots${done ? (ex.ok ? ' ok' : ' bad') : ''}" aria-label="Your reply">${slots || '<span class="hint">Tap the pieces below</span>'}</div>
      <div class="pool">${pool}</div>
      ${done ? `<div class="verdict">${ex.ok ? 'Correct' : 'Not quite. The natural order is:'}</div>${ex.ok ? '' : `<div class="ex">${esc(x.replies[0].st)}</div>`}
        ${ex.peek ? '<div class="hint">Translation was on, so this answer was not scored.</div>' : ''}<button class="snd" data-a="hearans">Hear the reply</button><div class="hint">Say it out loud two or three times.</div>` : ''}</div>`;
    const r = $('#row');
    if (done) { r.innerHTML = '<button class="nav">Next</button>'; r.children[0].onclick = next; return; }
    r.innerHTML = `<button class="alt" ${ex.chosen.length ? '' : 'disabled'}>Undo</button><button class="nav" ${ex.chosen.length === ex.pool.length ? '' : 'disabled'}>Check</button>`;
    r.children[0].onclick = () => { ex.chosen.pop(); draw(); };
    r.children[1].onclick = () => {
      ex.ok = ex.chosen.map(i => ex.pool[i].c.ru).join(' ') === x.replies[0].ru;
      if (trOn()) { ex.peek = true; sess.unscored++; SFX[ex.ok ? 'good' : 'bad'](); } else rec(ex, ex.ok);
      draw();
    };
  }

  function passageView(ex) {
    const x = ex.x, t = st(), q = x.qs[ex.qi], done = ex.picked != null, last = ex.qi === x.qs.length - 1, all = done && last, tr = trOn();
    const opts = ex.qo.map((o, n) => {
      const cls = !done ? '' : o.k === 0 ? ' right' : n === ex.picked ? ' wrong' : '';
      const lab = !done ? '' : o.k === 0 ? 'Correct answer' : n === ex.picked ? 'Your pick' : '';
      return `<button class="opt${cls}" data-a="pick" data-k="${n}"><span>${esc(o.o)}</span>${lab ? `<span class="tagl">${lab}</span>` : ''}</button>`;
    }).join('');
    $('#main').innerHTML = `<div class="card tk">
      <div class="tag">${esc(x.topic)}, level ${x.lvl}</div>${ctl(t)}
      ${t.showText || all ? `<div class="ex" style="font-size:18px;text-align:left">${esc(x.st)}</div>` : '<div class="hint">Listen as many times as you need.</div>'}
      ${all || tr ? `<div class="exen" style="text-align:left">${esc(x.en)}</div>` : ''}
      <div class="tag">Question ${ex.qi + 1} of ${x.qs.length}</div><div class="en" style="font-size:20px">${esc(q.q)}</div>
      <div class="opts">${opts}</div>
      ${done ? `<div class="verdict">${ex.qo[ex.picked].k === 0 ? 'Correct' : 'Not quite'}</div>${ex.peek ? '<div class="hint">Translation was on, so this answer was not scored.</div>' : ''}` : ''}</div>`;
    $('#row').innerHTML = `<button class="nav" ${done ? '' : 'disabled'}>${last ? 'Next' : 'Next question'}</button>`;
    $('#row').children[0].onclick = () => {
      if (last) return next();
      ex.qi++; ex.picked = null; ex.peek = false; ex.qo = shuffle(x.qs[ex.qi].opts.map((o, k) => ({o, k}))); draw();
    };
  }
  const VIEW = {pick: pickView, chunks: chunksView, passage: passageView};

  function act(ex, a, k) {
    if (a === 'tr') { const t = st(); t.showEn = !t.showEn; save(); return draw(); }
    if (a === 'txt') { const t = st(); t.showText = !t.showText; save(); return draw(); }
    if (a === 'play' || a === 'slow') { const [f, tx] = audioOf(ex, 'q'); return hear(f, tx, a === 'slow'); }
    if (a === 'hear') { const [f, tx] = audioOf(ex, ex.opts[k].k); return hear(f, tx, false); }
    if (a === 'hearans') { const [f, tx] = audioOf(ex, 0); return hear(f, tx, false); }
    if (a === 'chunk') { if (ex.ok == null && !ex.chosen.includes(k)) { ex.chosen.push(k); draw(); } return; }
    if (a === 'unchunk') { if (ex.ok == null) { ex.chosen = ex.chosen.filter(i => i !== k); draw(); } return; }
    if (a === 'pick' && ex.picked == null) {
      ex.picked = k;
      if (trOn()) { ex.peek = true; sess.unscored++; SFX[(ex.kind === 'pick' ? ex.opts[k].k : ex.qo[k].k) === 0 ? 'good' : 'bad'](); }
      else if (ex.kind === 'pick') rec(ex, ex.opts[k].k === 0);
      else rec(ex, ex.qo[k].k === 0, ex.x.qs[ex.qi].q);
      draw();
    }
  }
  function next() { ti++; draw(); }

  function intro() {
    $('#main').innerHTML = `<div class="card tk"><div class="en">Find your starting level</div>
      <div class="exen">A short listening test, about five minutes. It sets your level and shows what to practice first. You can retake it any time from the menu.</div></div>`;
    $('#row').innerHTML = '<button class="nav">Start the test</button><button class="alt">Skip, start easy</button>';
    $('#row').children[0].onclick = () => { S.mode = 'test'; save(); build(); };
    $('#row').children[1].onclick = () => { st().skip = true; save(); start(); };
  }

  function finish() {
    const t = st(), m = $('#main'), r = $('#row');
    SFX.done();
    $('#stat').textContent = '';
    let head = '';
    if (S.mode === 'test') {
      const lv = [1, 2, 3].map(l => sess.byLvl[l] && sess.byLvl[l].n ? sess.byLvl[l].ok / sess.byLvl[l].n : 0);
      if (!sess.done) {
        let lvl = 1; while (lvl < 3 && lv[lvl - 1] >= .75) lvl++; // start at the first level that is still a stretch
        t.lvl = lvl; t.placed = true; t.hist = []; save(); sess.done = true; sess.placed = lvl;
      }
      head = `<div class="tag">${[1, 2, 3].map(l => `Level ${l}: ${sess.byLvl[l] ? sess.byLvl[l].ok + ' of ' + sess.byLvl[l].n : 'none'}`).join('; ')}</div>
        <div class="verdict">Your starting level is ${sess.placed} of 3.</div>`;
    } else if (sess.msg) head = `<div class="verdict">${esc(sess.msg)}</div>`;
    const seen = new Set(), miss = sess.miss.filter(x => !seen.has(x.st) && seen.add(x.st));
    const list = miss.length ? `<div class="hint">Worth hearing again</div>` + miss.slice(0, 6).map(x =>
      `<div class="mrow"><div class="ex" style="font-size:17px">${esc(x.st)}</div><div class="exen">${esc(x.en)}</div>${x.ans ? `<div class="exen">Best reply: ${esc(x.ans)}</div>` : ''}</div>`).join('') : '';
    const un = sess.unscored ? `<div class="hint">${sess.unscored} answer${sess.unscored > 1 ? 's were' : ' was'} not scored because translation was on.</div>` : '';
    m.innerHTML = `<div class="card tk"><div class="en">${sess.n ? `${sess.ok} of ${sess.n} correct` : 'Session finished'}</div>${un}${head}${list}</div>`;
    r.innerHTML = S.mode === 'test'
      ? '<button class="nav">Start training</button><button class="alt">My progress</button>'
      : '<button class="nav">Train again</button><button class="alt">My progress</button>';
    r.children[0].onclick = () => { if (S.mode === 'test') S.mode = 'train'; save(); build(); };
    r.children[1].onclick = () => { S.mode = 'progress'; save(); build(); };
  }

  function progress() {
    const t = st(), m = $('#main'), r = $('#row');
    const row = (name, o) => {
      const n = o ? o.n : 0, p = n ? Math.round(100 * o.ok / n) : 0;
      return `<div class="prow"><div><span>${esc(name)}</span><span>${n ? `${o.ok} of ${n} (${p}%)` : 'not tried yet'}</span></div><div class="bar"><i style="width:${p}%"></i></div></div>`;
    };
    const topics = [...new Set(D.map(x => x.topic))];
    const weak = topics.filter(k => t.tp[k] && t.tp[k].n >= 3).sort((a, b) => acc(t.tp[a]) - acc(t.tp[b]))[0];
    const items = Object.values(t.items), mastered = items.filter(i => i.streak >= 2).length;
    m.innerHTML = `<div class="card tk"><div class="en">Your progress</div>
      <div class="tag">Level ${t.lvl} of 3${t.placed ? '' : ' (placement test not taken yet)'}. ${mastered} of ${D.length + L.length} exercises mastered.</div>
      <div class="hint">Skills</div>${Object.keys(SKILL).map(k => row(SKILL[k], t.sk[k])).join('')}
      <div class="hint">Topics</div>${topics.map(k => row(k, t.tp[k])).join('')}
      ${weak ? `<div class="verdict">Focus next: ${esc(weak)}</div>` : '<div class="hint">Practice a few sessions and your weak spots will show up here.</div>'}</div>`;
    r.innerHTML = `<button class="nav">Train me</button><button class="alt" id="reset">${resetArmed ? 'Tap again to erase' : 'Reset progress'}</button>`;
    r.children[0].onclick = () => { S.mode = 'train'; save(); build(); };
    $('#reset').onclick = () => {
      if (!resetArmed) { resetArmed = true; return draw(); }
      const keep = t.showText; delete S.talk; st().seen = true; st().showText = keep; resetArmed = false; save(); sess = null; draw();
    };
  }

  function init() {
    const t = st();
    if (!t.seen) { t.seen = true; if (!on()) S.mode = 'train'; save(); } // send existing users to the new trainer once
    Promise.all([fetch('dialogues.json').then(r => r.json()), fetch('passages.json').then(r => r.json())])
      .then(([d, l]) => { D = d; L = l; loaded = true; if (on()) build(); })
      .catch(() => { loaded = true; if (on()) draw(); });
  }

  return {modes, on, sync, build: start, render: draw, init};
})();
