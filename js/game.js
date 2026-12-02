/* ============================================================
   干员颜值大赏 — game logic
   素材来源：PRTS Wiki（CC BY-NC-SA 4.0），仅作非商业同人娱乐。
   ============================================================ */
(() => {
  'use strict';

  /* ---------------- data ---------------- */
  const OPS = Array.isArray(window.OPERATORS)
    ? window.OPERATORS.filter((o) => o && o.id && o.name && o.file)
    : [];
  const BY_ID = new Map(OPS.map((o) => [o.id, o]));
  const SAVE_KEY = 'ark-beauty-save-v2';
  const SOUND_KEY = 'ark-beauty-sound';
  const SAVE_VERSION = 2;

  const CLASS_COLOR = {
    先锋: '#ff7a59',
    近卫: '#f2a03d',
    重装: '#6ea8ff',
    狙击: '#7ed48a',
    术师: '#c08cff',
    医疗: '#66d9c4',
    辅助: '#63d9e8',
    特种: '#e6cf6a',
  };

  const VIEW_NAMES = {
    audition: '海选',
    'audition-summary': '海选结算',
    'main-match': '正赛',
    'main-summary': '正赛结算',
    'revival-draw': '复活赛抽签',
    'revival-match': '复活赛',
    'revival-summary': '复活赛结算',
    final: '总决赛',
    result: '已完赛',
  };

  const CROWN_SVG = `<svg viewBox="0 0 100 72" aria-hidden="true">
    <path d="M9 58 L18 19 L37 38 L50 7 L63 38 L82 19 L91 58 Z" fill="currentColor"/>
    <rect x="7" y="58" width="86" height="7" fill="currentColor"/>
    <circle cx="18" cy="17" r="3.6" fill="currentColor"/>
    <circle cx="50" cy="5" r="3.6" fill="currentColor"/>
    <circle cx="82" cy="17" r="3.6" fill="currentColor"/>
  </svg>`;

  const PREFERS_REDUCED =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- tiny helpers ---------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });

  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  const op = (id) => BY_ID.get(id) || null;
  const opsOf = (ids) => ids.map(op).filter(Boolean);
  const classColor = (prof) => CLASS_COLOR[prof] || '#888';
  const smallStars = (r) => '★'.repeat(Math.max(0, Math.min(6, Number(r) || 0)));
  const starsHTML = (r) => {
    const n = Math.max(0, Math.min(6, Number(r) || 0));
    return `<span class="on">${'★'.repeat(n)}</span><span class="off">${'☆'.repeat(6 - n)}</span>`;
  };

  function avatarHTML(opObj, extraClass = '', eager = false) {
    if (!opObj) return '';
    const initial = (opObj.name || '?').slice(0, 1);
    return `<div class="avatar-frame ${extraClass}" data-initial="${esc(initial)}">
      <img src="${opObj.file}" alt="${esc(opObj.name)}" loading="${eager ? 'eager' : 'lazy'}" draggable="false"
        onerror="this.style.display='none';this.parentElement.classList.add('img-missing')">
    </div>`;
  }

  function classTag(opObj) {
    return `<span class="class-tag" style="--class-color:${classColor(opObj.prof)}">${esc(opObj.prof)}</span>`;
  }

  function preloadOps(list) {
    list.filter(Boolean).forEach((opObj) => {
      const img = new Image();
      img.src = opObj.file;
    });
  }

  /* ---------------- sound ---------------- */
  const Sound = {
    muted: false,
    ctx: null,
    ensure() {
      if (this.muted) return null;
      try {
        if (!this.ctx) {
          const Ctor = window.AudioContext || window.webkitAudioContext;
          if (!Ctor) return null;
          this.ctx = new Ctor();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (error) {
        return null;
      }
    },
    tone(freq, duration = 0.06, type = 'sine', volume = 0.03, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const start = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(volume, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.03);
      } catch (error) {
        /* ignore */
      }
    },
    click() { this.tone(420, 0.035, 'square', 0.014); },
    vote() {
      this.tone(520, 0.05, 'triangle', 0.026);
      this.tone(780, 0.07, 'triangle', 0.022, 0.035);
    },
    tick() { this.tone(1180, 0.025, 'square', 0.01); },
    fanfare() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
        this.tone(freq, 0.22, 'triangle', 0.035, index * 0.115);
      });
    },
  };

  /* ---------------- persistence ---------------- */
  function readSoundPref() {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch (error) {
      return true;
    }
  }

  let soundOn = readSoundPref();
  Sound.muted = !soundOn;

  function saveState() {
    if (!state) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (error) {
      /* localStorage unavailable (file:// in some browsers) */
    }
  }

  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) {
      /* ignore */
    }
  }

  function loadSaved() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved || saved.v !== SAVE_VERSION || !saved.view) return null;
      if (!Array.isArray(saved.roster) || !saved.roster.every((id) => BY_ID.has(id))) return null;
      if (!saved.audition || !Array.isArray(saved.audition.pairs)) return null;
      return saved;
    } catch (error) {
      return null;
    }
  }

  /* ---------------- dom / state ---------------- */
  const screenEls = {
    intro: document.getElementById('screen-intro'),
    audition: document.getElementById('screen-audition'),
    summary: document.getElementById('screen-summary'),
    match: document.getElementById('screen-match'),
    draw: document.getElementById('screen-draw'),
    result: document.getElementById('screen-result'),
  };
  const topbar = document.getElementById('topbar');

  let state = null;
  let currentView = 'intro';
  let busy = false;
  let introSize = 64;
  let resultShown = false;
  let toastTimer = 0;
  let pendingTransition = 0;
  let drawGeneration = 0;

  /* ---------------- toast ---------------- */
  function toast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('show'), 2300);
  }

  /* ---------------- view routing ---------------- */
  function screenKeyFor(view) {
    if (view === 'intro') return 'intro';
    if (view === 'audition') return 'audition';
    if (view === 'audition-summary' || view === 'main-summary' || view === 'revival-summary') return 'summary';
    if (view === 'main-match' || view === 'revival-match' || view === 'final') return 'match';
    if (view === 'revival-draw') return 'draw';
    if (view === 'result') return 'result';
    return 'intro';
  }

  function show(view) {
    currentView = view;
    const key = screenKeyFor(view);
    Object.entries(screenEls).forEach(([name, el]) => {
      el.hidden = name !== key;
    });
    topbar.hidden = view === 'intro';
    document.body.dataset.view = view;
    document.body.classList.toggle('theme-revival', view === 'revival-draw' || view === 'revival-match' || view === 'revival-summary');
    document.body.classList.toggle('theme-final', view === 'final');
    document.body.classList.toggle('theme-result', view === 'result');
    window.scrollTo(0, 0);
    updateTopbar();
  }

  function renderView() {
    if (!state) {
      renderIntro();
      show('intro');
      return;
    }
    busy = false;
    show(state.view);
    switch (state.view) {
      case 'audition':
        renderAudition();
        break;
      case 'audition-summary':
        renderAuditionSummary();
        break;
      case 'main-match':
        renderMainMatch();
        break;
      case 'main-summary':
        renderMainSummary();
        break;
      case 'revival-draw':
        renderDraw();
        break;
      case 'revival-match':
        renderRevivalMatch();
        break;
      case 'revival-summary':
        renderRevivalSummary();
        break;
      case 'final':
        renderFinal();
        break;
      case 'result':
        renderResult();
        break;
      default:
        renderIntro();
        show('intro');
    }
  }

  /* ---------------- topbar ---------------- */
  function mainAliveCount() {
    if (!state || !state.main) return 0;
    const bracket = state.main;
    if (bracket.champion) return 1;
    const round = bracket.rounds[bracket.currentIndex];
    if (!round) return bracket.participants.length;
    if (round.done) return (round.winners || []).length;
    return round.participants.length;
  }

  function revivalAliveCount() {
    if (!state || !state.revival) return 0;
    const revival = state.revival;
    if (revival.champion) return 1;
    if (revival.bracket) {
      const bracket = revival.bracket;
      const round = bracket.rounds[bracket.currentIndex];
      if (!round) return bracket.participants.length;
      if (round.done) return (round.winners || []).length;
      return round.participants.length;
    }
    return (revival.field || []).length;
  }

  function updateTopbar() {
    if (!state || state.view === 'intro' || currentView === 'intro') {
      topbar.hidden = true;
      const soundBtn = document.getElementById('btn-sound');
      if (soundBtn) soundBtn.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
      return;
    }
    topbar.hidden = false;
    const view = state.view;
    let stage = '海选';
    let progress = '';
    if (view === 'audition') {
      stage = '海选';
      const counted = auditionProgress();
      progress = `${counted.picked} / ${counted.total} 场`;
    } else if (view === 'audition-summary') {
      stage = '海选';
      progress = `${auditionWinners().length} 人晋级`;
    } else if (view === 'main-match' || view === 'main-summary') {
      stage = '正赛';
      progress = `剩余 ${mainAliveCount()} 人`;
    } else if (view === 'revival-draw' || view === 'revival-match' || view === 'revival-summary') {
      stage = '复活赛';
      progress = `剩余 ${revivalAliveCount()} 人`;
    } else if (view === 'final') {
      stage = '总决赛';
      progress = 'BO1';
    } else if (view === 'result') {
      stage = '完赛';
      progress = 'CHAMPION';
    }
    const stageEl = document.getElementById('top-stage');
    const progressEl = document.getElementById('top-progress');
    if (stageEl) stageEl.textContent = stage;
    if (progressEl) progressEl.textContent = progress;
    const soundBtn = document.getElementById('btn-sound');
    if (soundBtn) soundBtn.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  }

  /* ============================================================
     INTRO
     ============================================================ */
  function cancelPendingTransition() {
    if (pendingTransition) {
      window.clearTimeout(pendingTransition);
      pendingTransition = 0;
    }
  }

  function scheduleTransition() {
    cancelPendingTransition();
    pendingTransition = window.setTimeout(() => {
      pendingTransition = 0;
      renderView();
    }, voteDelay());
  }

  function renderIntro() {
    cancelPendingTransition();
    if (!OPS.length) {
      screenEls.intro.innerHTML = `
        <div class="intro">
          <div class="summary-head">
            <span class="kicker">DATA ERROR</span>
            <h2>没有找到干员数据</h2>
            <p>请确认 <span class="mono">js/operators.js</span> 与 <span class="mono">assets/avatars/</span> 完整存在。</p>
          </div>
        </div>`;
      show('intro');
      return;
    }

    const saved = state || loadSaved();
    const availableSizes = [32, 64, 128, OPS.length].filter((n, i, arr) => n > 0 && n <= OPS.length && arr.indexOf(n) === i);
    if (!availableSizes.includes(introSize)) introSize = availableSizes.includes(64) ? 64 : availableSizes[availableSizes.length - 1];

    const sizeMeta = {
      32: ['快速赛', '约 5 分钟'],
      64: ['标准赛', '约 10 分钟'],
      128: ['长赛', '约 20 分钟'],
    };
    const heroSource = shuffle(OPS.filter((o) => o.rarity >= 5));
    const heroOps = (heroSource.length >= 6 ? heroSource : shuffle(OPS)).slice(0, 6);

    const heroCards = heroOps
      .map((opObj) => `<div class="hero-card"><img src="${opObj.file}" alt="${esc(opObj.name)}" loading="eager" draggable="false"><span>${esc(opObj.name)}</span></div>`)
      .join('');

    const rosterOptions = availableSizes
      .map((n) => {
        const isAll = n === OPS.length;
        const label = isAll ? '全员海选' : sizeMeta[n] ? sizeMeta[n][0] : '自定义';
        const note = isAll ? '耐力挑战' : sizeMeta[n] ? sizeMeta[n][1] : '';
        return `<button class="roster-option ${n === introSize ? 'active' : ''}" data-size="${n}">
          <b>${n}</b><span>${label}</span><small>${note}</small>
        </button>`;
      })
      .join('');

    const resumeHtml = saved
      ? `<div class="resume-banner">
          <div class="resume-copy">
            <span class="kicker">SAVED MATCH</span>
            <b>上次比赛：${saved.rosterSize || saved.roster.length} 人 · ${VIEW_NAMES[saved.view] || '比赛中'}</b>
          </div>
          <button class="btn primary" id="btn-resume">${saved.view === 'result' ? '查看上局结果' : '继续比赛'}</button>
          <button class="btn ghost" id="btn-discard">放弃</button>
        </div>`
      : '';

    screenEls.intro.innerHTML = `
      <div class="intro">
        <div class="intro-hero">
          <div class="hero-copy">
            <span class="kicker">RHODES ISLAND · FAN-MADE EVENT</span>
            <h1 class="hero-title">干员<em>颜值</em>大赏<span class="title-en">OPERATOR BEAUTY CONTEST</span></h1>
            <p class="hero-sub">不看强度，只看第一眼。<b>海选、正赛、复活赛</b>，最后只有一位干员能戴上后冠。</p>
            <div class="hero-stats">
              <div class="hero-stat"><b>${fmt(OPS.length)}</b><span>OPERATORS</span></div>
              <div class="hero-stat"><b>4</b><span>STAGES</span></div>
              <div class="hero-stat"><b>1</b><span>CHAMPION</span></div>
            </div>
          </div>
          <div class="hero-collage" aria-hidden="true">${heroCards}</div>
        </div>

        <div class="rules-grid">
          <div class="rule-card" data-no="01"><b>海选</b><p>随机两两配对，2 选 1。胜者进入正赛，败者落入败者池。</p></div>
          <div class="rule-card" data-no="02"><b>正赛</b><p>单败淘汰，一路决出胜者组冠军。</p></div>
          <div class="rule-card" data-no="03"><b>复活赛</b><p>从败者池随机抽签，杀出最后一位挑战者。</p></div>
          <div class="rule-card" data-no="04"><b>总决赛</b><p>胜者组冠军 vs 复活赛冠军，一局定胜负。</p></div>
        </div>

        <div class="panel setup-panel">
          <div>
            <div class="setup-label"><b>参赛规模</b><span>ROSTER SIZE</span></div>
            <div class="roster-grid" id="roster-grid">${rosterOptions}</div>
            <p class="setup-hint" id="setup-hint"></p>
          </div>
          <div class="setup-action">
            <button class="btn primary big" id="btn-start">开始海选 · ${introSize} 人 <span class="arrow">→</span></button>
            <p>随机抽签 · 2 选 1<br>头像素材来自 PRTS Wiki</p>
          </div>
        </div>
        ${resumeHtml}
      </div>`;

    const hint = document.getElementById('setup-hint');
    const startBtn = document.getElementById('btn-start');
    const updateIntroChoice = (n) => {
      introSize = n;
      $$('.roster-option', screenEls.intro).forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.size) === n);
      });
      const isAll = n === OPS.length;
      hint.textContent = isAll
        ? `全部 ${OPS.length} 名干员参战，海选场次会比较多。`
        : `从 ${OPS.length} 名干员中随机抽取 ${n} 人参赛。`;
      startBtn.innerHTML = `开始海选 · ${n} 人 <span class="arrow">→</span>`;
    };
    updateIntroChoice(introSize);

    $$('.roster-option', screenEls.intro).forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound.click();
        updateIntroChoice(Number(btn.dataset.size));
      });
    });

    startBtn.addEventListener('click', () => {
      Sound.click();
      startNewGame(introSize);
    });

    if (saved) {
      const resumeBtn = document.getElementById('btn-resume');
      const discardBtn = document.getElementById('btn-discard');
      if (resumeBtn) {
        resumeBtn.addEventListener('click', () => {
          Sound.click();
          resumeGame();
        });
      }
      if (discardBtn) {
        discardBtn.addEventListener('click', () => {
          Sound.click();
          clearSave();
          state = null;
          renderIntro();
          show('intro');
          toast('已放弃上次比赛');
        });
      }
    }

    show('intro');
  }

  function startNewGame(size) {
    cancelPendingTransition();
    const pool = shuffle(OPS.slice());
    const chosen = size >= OPS.length ? pool : pool.slice(0, size);
    state = {
      v: SAVE_VERSION,
      createdAt: Date.now(),
      rosterSize: chosen.length,
      roster: chosen.map((o) => o.id),
      view: 'audition',
      audition: createAudition(chosen),
      main: null,
      revival: null,
      final: null,
      stats: { votes: 0, defeated: {} },
    };
    resultShown = false;
    busy = false;
    saveState();
    renderView();
  }

  function resumeGame() {
    const saved = state || loadSaved();
    if (!saved) {
      toast('没有可继续的比赛');
      renderIntro();
      show('intro');
      return;
    }
    state = saved;
    busy = false;
    renderView();
  }

  /* ============================================================
     AUDITION
     ============================================================ */
  function createAudition(roster) {
    const shuffled = shuffle(roster);
    const pairs = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      pairs.push([shuffled[i].id, shuffled[i + 1] ? shuffled[i + 1].id : null]);
    }
    const picks = pairs.map((pair) => (pair[1] ? null : pair[0]));
    return {
      pairs,
      picks,
      batchIndex: 0,
      batchSize: roster.length >= 180 ? 9 : 6,
      done: false,
    };
  }

  function auditionProgress() {
    const { pairs, picks } = state.audition;
    let total = 0;
    let picked = 0;
    pairs.forEach((pair, index) => {
      if (!pair[1]) return;
      total += 1;
      if (picks[index]) picked += 1;
    });
    return { picked, total };
  }

  function auditionWinners() {
    const { pairs, picks } = state.audition;
    return pairs
      .map((pair, index) => (pair[1] ? picks[index] || pair[0] : pair[0]))
      .filter(Boolean);
  }

  function auditionLosers() {
    const { pairs, picks } = state.audition;
    const losers = [];
    pairs.forEach((pair, index) => {
      if (!pair[1]) return;
      const winner = picks[index] || pair[0];
      losers.push(winner === pair[0] ? pair[1] : pair[0]);
    });
    return losers;
  }

  function pairHTML(pair, globalIndex, audition) {
    const matchNo = String(globalIndex + 1).padStart(2, '0');
    const [aId, bId] = pair;
    const opA = op(aId);
    if (!bId) {
      return `<div class="pair-card bye" data-index="${globalIndex}">
        <div class="pair-head"><span class="match-no">MATCH ${matchNo}</span><span class="bye-badge">轮空</span></div>
        <div class="bye-row">
          ${avatarHTML(opA)}
          <div class="bye-copy"><b>${esc(opA ? opA.name : '未知干员')}</b><span>没有对手，自动晋级</span></div>
        </div>
      </div>`;
    }
    const opB = op(bId);
    const pick = audition.picks[globalIndex];
    const aPicked = pick === aId;
    const bPicked = pick === bId;
    const aClass = pick ? (aPicked ? 'picked' : 'dimmed') : '';
    const bClass = pick ? (bPicked ? 'picked' : 'dimmed') : '';
    return `<div class="pair-card ${pick ? 'picked-card' : ''}" data-index="${globalIndex}">
      <div class="pair-head">
        <span class="match-no">MATCH ${matchNo}</span>
        <span class="pair-state">${pick ? esc((op(pick) || {}).name || '已选') : '待选择'}</span>
      </div>
      <div class="duel-row">
        <button class="audition-op ${aClass}" data-side="a" aria-pressed="${aPicked}">
          ${avatarHTML(opA)}
          <span class="op-name">${esc(opA ? opA.name : '')}</span>
          <span class="op-meta"><span class="op-stars">${smallStars(opA ? opA.rarity : 0)}</span>${opA ? classTag(opA) : ''}</span>
        </button>
        <span class="vs-small">VS</span>
        <button class="audition-op ${bClass}" data-side="b" aria-pressed="${bPicked}">
          ${avatarHTML(opB)}
          <span class="op-name">${esc(opB ? opB.name : '')}</span>
          <span class="op-meta"><span class="op-stars">${smallStars(opB ? opB.rarity : 0)}</span>${opB ? classTag(opB) : ''}</span>
        </button>
      </div>
    </div>`;
  }

  function renderAudition() {
    const audition = state.audition;
    if (audition.done) {
      state.view = 'audition-summary';
      saveState();
      renderView();
      return;
    }
    const totalPages = Math.max(1, Math.ceil(audition.pairs.length / audition.batchSize));
    const start = audition.batchIndex * audition.batchSize;
    const page = audition.pairs.slice(start, start + audition.batchSize);
    const progress = auditionProgress();

    screenEls.audition.innerHTML = `
      <div class="stage-head">
        <div class="stage-title">
          <span class="kicker">STAGE 01 · QUALIFIERS</span>
          <h2>海选 <small>2 选 1 · 随机配对</small></h2>
        </div>
        <div class="progress-wrap">
          <div class="progress-label">
            <span>已判 <b>${progress.picked}</b> / ${progress.total} 场</span>
            <span>第 ${audition.batchIndex + 1} / ${totalPages} 页</span>
          </div>
          <div class="progress-bar"><i style="width:${progress.total ? (progress.picked / progress.total) * 100 : 0}%"></i></div>
        </div>
      </div>
      <div class="pair-grid ${audition.batchSize > 6 ? 'dense' : ''}" id="pair-grid">
        ${page.map((pair, index) => pairHTML(pair, start + index, audition)).join('')}
      </div>
      <div class="action-bar">
        <div class="bar-hint" id="audition-hint"></div>
        <button class="btn ghost" id="btn-random-page">随机补全本页</button>
        <button class="btn primary" id="btn-audition-next">${audition.batchIndex + 1 >= totalPages ? '完成海选' : '本页完成'} <span class="arrow">→</span></button>
      </div>`;

    const grid = document.getElementById('pair-grid');
    if (grid) grid.addEventListener('click', onAuditionClick);
    const randomBtn = document.getElementById('btn-random-page');
    if (randomBtn) randomBtn.addEventListener('click', randomAuditionPage);
    const nextBtn = document.getElementById('btn-audition-next');
    if (nextBtn) nextBtn.addEventListener('click', nextAuditionPage);

    updateAuditionProgress();
    updateTopbar();
  }

  function onAuditionClick(event) {
    const btn = event.target.closest('.audition-op');
    if (!btn) return;
    const card = btn.closest('.pair-card');
    if (!card || card.classList.contains('bye')) return;
    const globalIndex = Number(card.dataset.index);
    const side = btn.dataset.side;
    const pair = state.audition.pairs[globalIndex];
    if (!pair || !pair[1]) return;
    const winner = side === 'a' ? pair[0] : pair[1];
    if (state.audition.picks[globalIndex] === winner) return;

    state.audition.picks[globalIndex] = winner;
    saveState();
    Sound.vote();

    card.classList.add('picked-card');
    $$('.audition-op', card).forEach((el) => {
      const isPick = el.dataset.side === side;
      el.classList.toggle('picked', isPick);
      el.classList.toggle('dimmed', !isPick);
      el.setAttribute('aria-pressed', String(isPick));
    });
    const stateEl = $('.pair-state', card);
    if (stateEl) stateEl.textContent = (op(winner) || {}).name || '已选';

    updateAuditionProgress();
    updateTopbar();
  }

  function updateAuditionProgress() {
    if (!state || state.view !== 'audition') return;
    const audition = state.audition;
    const totalPages = Math.max(1, Math.ceil(audition.pairs.length / audition.batchSize));
    const start = audition.batchIndex * audition.batchSize;
    const page = audition.pairs.slice(start, start + audition.batchSize);
    const progress = auditionProgress();
    const left = page.filter((pair, index) => !audition.picks[start + index]).length;

    const label = $('.progress-label', screenEls.audition);
    if (label) {
      label.innerHTML = `<span>已判 <b>${progress.picked}</b> / ${progress.total} 场</span><span>第 ${audition.batchIndex + 1} / ${totalPages} 页</span>`;
    }
    const bar = $('.progress-bar i', screenEls.audition);
    if (bar) bar.style.width = `${progress.total ? (progress.picked / progress.total) * 100 : 0}%`;
    const hint = document.getElementById('audition-hint');
    if (hint) hint.textContent = left ? `本页还有 ${left} 组未选。` : '本页已完成，继续。';
    const nextBtn = document.getElementById('btn-audition-next');
    if (nextBtn) nextBtn.classList.toggle('ready', left === 0);
  }

  function randomAuditionPage() {
    const audition = state.audition;
    const start = audition.batchIndex * audition.batchSize;
    const page = audition.pairs.slice(start, start + audition.batchSize);
    let changed = 0;
    page.forEach((pair, index) => {
      if (!pair[1] || audition.picks[start + index]) return;
      audition.picks[start + index] = Math.random() < 0.5 ? pair[0] : pair[1];
      changed += 1;
    });
    if (!changed) {
      toast('本页已经全部选好了');
      return;
    }
    Sound.vote();
    saveState();
    renderAudition();
    toast(`已随机补全 ${changed} 组`);
  }

  function nextAuditionPage() {
    const audition = state.audition;
    const start = audition.batchIndex * audition.batchSize;
    const page = audition.pairs.slice(start, start + audition.batchSize);
    const remaining = page.filter((pair, index) => !audition.picks[start + index]).length;
    if (remaining > 0) {
      toast(`还有 ${remaining} 组没有选择`);
      return;
    }
    const totalPages = Math.max(1, Math.ceil(audition.pairs.length / audition.batchSize));
    if (audition.batchIndex + 1 < totalPages) {
      audition.batchIndex += 1;
      saveState();
      renderAudition();
      window.scrollTo({ top: 0, behavior: PREFERS_REDUCED ? 'auto' : 'smooth' });
      return;
    }
    finishAudition();
  }

  function finishAudition() {
    const audition = state.audition;
    if (audition.done) return;
    audition.done = true;

    audition.pairs.forEach((pair, index) => {
      if (!pair[1]) return;
      if (!audition.picks[index]) {
        audition.picks[index] = Math.random() < 0.5 ? pair[0] : pair[1];
      }
      const winner = audition.picks[index];
      const loser = winner === pair[0] ? pair[1] : pair[0];
      recordWin(winner, loser, '海选');
    });

    state.view = 'audition-summary';
    saveState();
    renderView();
  }

  function renderAuditionSummary() {
    const winners = auditionWinners();
    const losers = auditionLosers();
    const byeCount = state.audition.pairs.filter((pair) => !pair[1]).length;
    const count = winners.length;
    screenEls.summary.innerHTML = `
      <div class="summary-head">
        <span class="kicker">STAGE 01 · COMPLETE</span>
        <h2>海选结束</h2>
        <p>${count} 人晋级正赛，${losers.length} 人落入败者池${byeCount ? `，${byeCount} 人轮空晋级` : ''}。真正的厮杀才刚开始。</p>
        <div class="summary-count"><b>${count}</b> QUALIFIED</div>
      </div>
      <div class="summary-grid">
        ${winners.map((id, index) => summaryOpHTML(op(id), index)).join('')}
      </div>
      <div class="summary-actions">
        <button class="btn primary" id="summary-next">进入正赛 <span class="arrow">→</span></button>
      </div>`;
    const next = document.getElementById('summary-next');
    if (next) {
      next.addEventListener('click', () => {
        Sound.click();
        startMain();
      });
    }
    updateTopbar();
  }

  function summaryOpHTML(opObj, index) {
    if (!opObj) return '';
    return `<div class="summary-op" style="--i:${Math.min(index, 40)}">
      ${avatarHTML(opObj)}
      <span class="sum-name">${esc(opObj.name)}</span>
      <span class="sum-stars">${smallStars(opObj.rarity)}</span>
      <span class="sum-class">${esc(opObj.prof)}</span>
    </div>`;
  }

  function soloChampionHTML(opObj, label) {
    if (!opObj) return '';
    return `<div class="solo-champion panel">
      ${avatarHTML(opObj, '', true)}
      <div class="solo-copy">
        <span class="kicker">${esc(label)}</span>
        <h3>${esc(opObj.name)}</h3>
        <span class="stars">${smallStars(opObj.rarity)}</span>
        <span class="meta">${esc(opObj.prof)} · ${esc(opObj.nation || '罗德岛')}${opObj.en ? ` · ${esc(opObj.en)}` : ''}</span>
      </div>
    </div>`;
  }

  /* ============================================================
     BRACKET CORE
     ============================================================ */
  function recordWin(winnerId, loserId, stageName) {
    if (!winnerId || !loserId) return;
    if (!state.stats) state.stats = { votes: 0, defeated: {} };
    if (!state.stats.defeated) state.stats.defeated = {};
    state.stats.votes += 1;
    if (!state.stats.defeated[winnerId]) state.stats.defeated[winnerId] = [];
    state.stats.defeated[winnerId].push({ id: loserId, stage: stageName });
  }

  function getBracket(kind) {
    return kind === 'main' ? state.main : state.revival ? state.revival.bracket : null;
  }

  function mainRoundName(n) {
    if (n === 2) return '胜者组决赛';
    if (n === 4) return '胜者组半决赛';
    if (n >= 8 && (n & (n - 1)) === 0) return `${n} 强赛`;
    return `${n} 进 ${Math.ceil(n / 2)}`;
  }

  function revivalRoundName(n) {
    if (n === 2) return '复活赛决赛';
    if (n === 4) return '复活赛半决赛';
    return `${n} 进 ${Math.ceil(n / 2)}`;
  }

  function mainKicker(n) {
    if (n === 2) return 'WINNERS FINAL';
    if (n === 4) return 'WINNERS SEMIFINALS';
    if (n === 8) return 'QUARTERFINALS';
    if (n >= 16 && (n & (n - 1)) === 0) return `ROUND OF ${n}`;
    return `ROUND · ${n} PLAYERS`;
  }

  function createBracket(ids) {
    return {
      participants: shuffle(ids),
      rounds: [],
      currentIndex: 0,
      matchIndex: 0,
      champion: null,
    };
  }

  function beginRound(kind) {
    const bracket = getBracket(kind);
    if (!bracket) return;
    const previous = bracket.rounds[bracket.currentIndex - 1];
    const source = bracket.currentIndex === 0
      ? bracket.participants.slice()
      : previous ? previous.winners.slice() : [];
    const shuffled = shuffle(source);
    const matches = [];
    const byes = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      if (i + 1 < shuffled.length) {
        matches.push({ a: shuffled[i], b: shuffled[i + 1], winner: null });
      } else {
        byes.push(shuffled[i]);
      }
    }
    const round = { participants: shuffled, matches, byes, winners: null, done: false };
    bracket.rounds.push(round);
    bracket.matchIndex = 0;

    if (matches.length === 0) {
      round.winners = byes.slice();
      round.done = true;
      bracket.champion = round.winners[0] || null;
      if (kind === 'revival' && state.revival) state.revival.champion = bracket.champion;
    }

    if (kind === 'main') {
      state.view = bracket.champion ? 'main-summary' : 'main-match';
    } else {
      state.view = bracket.champion ? 'revival-summary' : 'revival-match';
    }
    saveState();
  }

  function finalizeRound(kind) {
    const bracket = getBracket(kind);
    if (!bracket) return;
    const round = bracket.rounds[bracket.currentIndex];
    if (!round || round.done) return;
    round.done = true;
    round.winners = round.matches.map((match) => match.winner).filter(Boolean).concat(round.byes);
    if (round.winners.length === 1) {
      bracket.champion = round.winners[0];
      if (kind === 'revival' && state.revival) state.revival.champion = bracket.champion;
    }
    state.view = kind === 'main' ? 'main-summary' : 'revival-summary';
    saveState();
  }

  function advanceRound(kind) {
    const bracket = getBracket(kind);
    if (!bracket || bracket.champion) return;
    bracket.currentIndex += 1;
    beginRound(kind);
    saveState();
    renderView();
  }

  /* ============================================================
     MAIN BRACKET
     ============================================================ */
  function startMain() {
    const winners = auditionWinners();
    if (!winners.length) {
      toast('没有干员晋级正赛');
      return;
    }
    state.main = createBracket(winners);
    beginRound('main');
    saveState();
    renderView();
  }

  function renderMainMatch() {
    const bracket = state.main;
    if (!bracket) {
      state.view = 'audition-summary';
      saveState();
      renderView();
      return;
    }
    const round = bracket.rounds[bracket.currentIndex];
    if (!round) {
      beginRound('main');
      saveState();
      renderView();
      return;
    }
    if (round.done) {
      state.view = 'main-summary';
      saveState();
      renderView();
      return;
    }
    if (bracket.matchIndex >= round.matches.length) {
      finalizeRound('main');
      renderView();
      return;
    }
    const match = round.matches[bracket.matchIndex];
    const opA = op(match.a);
    const opB = op(match.b);
    if (!opA || !opB) {
      finalizeRound('main');
      renderView();
      return;
    }
    const n = round.participants.length;
    renderMatch({
      kind: 'main',
      a: opA,
      b: opB,
      kicker: `WINNERS BRACKET · ${mainKicker(n)}`,
      stage: `正赛 · ${mainRoundName(n)}`,
      matchNo: bracket.matchIndex + 1,
      matchTotal: round.matches.length,
      remaining: round.matches.length - bracket.matchIndex,
      byes: opsOf(round.byes),
      note: `剩余 ${n} 人 · 单败淘汰`,
    });
  }

  function renderMainSummary() {
    const bracket = state.main;
    const round = bracket && bracket.rounds[bracket.currentIndex];
    if (!bracket || !round) {
      state.view = 'main-match';
      saveState();
      renderView();
      return;
    }
    if (!round.done) {
      state.view = 'main-match';
      saveState();
      renderView();
      return;
    }
    const winners = round.winners || [];
    const n = round.participants.length;
    if (winners.length === 1) {
      const champ = op(winners[0]);
      screenEls.summary.innerHTML = `
        <div class="summary-head">
          <span class="kicker">STAGE 02 · WINNERS BRACKET</span>
          <h2>胜者组冠军诞生</h2>
          <p>${esc(champ ? champ.name : '这位干员')} 一路杀出胜者组。接下来，败者池里的干员还有最后一次机会。</p>
          <div class="summary-count"><b>1</b> WINNER</div>
        </div>
        ${soloChampionHTML(champ, 'WINNERS BRACKET CHAMPION')}
        <div class="summary-actions">
          <button class="btn primary" id="summary-next">开启复活赛 <span class="arrow">→</span></button>
        </div>`;
      const next = document.getElementById('summary-next');
      if (next) {
        next.addEventListener('click', () => {
          Sound.click();
          startRevival();
        });
      }
    } else {
      screenEls.summary.innerHTML = `
        <div class="summary-head">
          <span class="kicker">STAGE 02 · WINNERS BRACKET</span>
          <h2>${esc(mainRoundName(n))} · 结束</h2>
          <p>${winners.length} 人晋级下一轮。落败的干员进入败者池，仍有机会在复活赛归来。</p>
          <div class="summary-count"><b>${winners.length}</b> ADVANCE</div>
        </div>
        <div class="summary-grid">
          ${winners.map((id, index) => summaryOpHTML(op(id), index)).join('')}
        </div>
        <div class="summary-actions">
          <button class="btn primary" id="summary-next">下一轮 <span class="arrow">→</span></button>
        </div>`;
      const next = document.getElementById('summary-next');
      if (next) {
        next.addEventListener('click', () => {
          Sound.click();
          advanceRound('main');
        });
      }
    }
    updateTopbar();
  }

  /* ============================================================
     REVIVAL
     ============================================================ */
  function buildRevivalPool() {
    const pool = [];
    const seen = new Set();
    const mainChampion = state.main ? state.main.champion : null;
    const add = (id) => {
      if (!id || id === mainChampion || seen.has(id) || !op(id)) return;
      seen.add(id);
      pool.push(id);
    };

    state.audition.pairs.forEach((pair, index) => {
      if (!pair[1]) return;
      const winner = state.audition.picks[index] || pair[0];
      add(winner === pair[0] ? pair[1] : pair[0]);
    });

    if (state.main) {
      state.main.rounds.forEach((round) => {
        round.matches.forEach((match) => {
          if (!match.winner) return;
          add(match.winner === match.a ? match.b : match.a);
        });
      });
    }
    return pool;
  }

  function startRevival() {
    const mainChampion = state.main ? state.main.champion : null;
    if (!mainChampion) {
      toast('正赛还没有结束');
      return;
    }
    const pool = buildRevivalPool();
    if (pool.length < 2) {
      state.revival = { pool, field: [], bracket: null, champion: null, skipped: true, drawAnimated: true };
      state.final = { a: mainChampion, b: null, winner: mainChampion };
      state.view = 'result';
      saveState();
      renderView();
      return;
    }
    const fieldSize = Math.min(pool.length, state.rosterSize >= 128 ? 16 : 8);
    const field = shuffle(pool).slice(0, fieldSize);
    state.revival = {
      pool,
      field,
      bracket: null,
      champion: null,
      skipped: false,
      drawAnimated: false,
    };
    state.view = 'revival-draw';
    saveState();
    renderView();
  }

  function renderDraw() {
    const revival = state.revival;
    if (!revival) {
      state.view = 'result';
      saveState();
      renderView();
      return;
    }
    const fieldOps = opsOf(revival.field || []);
    if (!fieldOps.length) {
      state.view = 'result';
      saveState();
      renderView();
      return;
    }

    const generation = ++drawGeneration;
    const settled = Boolean(revival.drawAnimated);
    const slots = fieldOps.map((opObj, index) => {
      if (settled) {
        return `<div class="draw-slot settled" data-slot="${index}">
          <div class="slot-face">${avatarHTML(opObj, '', true)}</div>
          <span class="slot-name">${esc(opObj.name)}</span>
        </div>`;
      }
      return `<div class="draw-slot" data-slot="${index}">
        <div class="slot-face"><div class="draw-placeholder">?</div></div>
        <span class="slot-name">等待抽签</span>
      </div>`;
    }).join('');

    screenEls.draw.innerHTML = `
      <div class="draw-head">
        <span class="kicker">STAGE 03 · LAST CHANCE</span>
        <h2>复活赛抽签</h2>
        <p>败者池共 <b>${revival.pool.length}</b> 名干员。随机抽取 <b>${fieldOps.length}</b> 人，单败淘汰，冠军获得最后一张总决赛门票。</p>
      </div>
      <div class="draw-grid" id="draw-grid">${slots}</div>
      <div class="draw-status" id="draw-status">
        ${settled ? '<span class="dot" style="animation:none"></span> 抽签完成 · 胜者进入复活赛' : '<span class="dot"></span> 正在从败者池抽取…'}
      </div>
      <div class="draw-actions">
        <button class="btn primary" id="btn-draw-start" ${settled ? '' : 'disabled'}>开始复活赛 <span class="arrow">→</span></button>
      </div>`;

    const startBtn = document.getElementById('btn-draw-start');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        Sound.click();
        startRevivalBracket();
      });
    }

    if (!settled) {
      const stamp = state.createdAt;
      const grid = document.getElementById('draw-grid');
      const slotEls = grid ? $$('.draw-slot', grid) : [];
      const baseDelay = PREFERS_REDUCED ? 0 : 700;
      const gap = PREFERS_REDUCED ? 0 : 135;
      slotEls.forEach((slot, index) => {
        window.setTimeout(() => {
          if (!state || state.createdAt !== stamp || generation !== drawGeneration || !state.revival) return;
          const opObj = op(state.revival.field[index]);
          if (!opObj) return;
          slot.innerHTML = `<div class="slot-face">${avatarHTML(opObj, '', true)}</div><span class="slot-name">${esc(opObj.name)}</span>`;
          slot.classList.add('settled');
          Sound.tick();
          if (index === slotEls.length - 1) {
            state.revival.drawAnimated = true;
            saveState();
            const status = document.getElementById('draw-status');
            if (status) status.innerHTML = '<span class="dot" style="animation:none"></span> 抽签完成 · 胜者进入复活赛';
            const btn = document.getElementById('btn-draw-start');
            if (btn) btn.disabled = false;
          }
        }, baseDelay + index * gap);
      });
    }

    updateTopbar();
  }

  function startRevivalBracket() {
    const revival = state.revival;
    if (!revival || !revival.field || !revival.field.length) {
      toast('复活赛名单为空');
      return;
    }
    revival.bracket = createBracket(revival.field);
    beginRound('revival');
    saveState();
    renderView();
  }

  function renderRevivalMatch() {
    const revival = state.revival;
    if (!revival || !revival.bracket) {
      state.view = 'revival-draw';
      saveState();
      renderView();
      return;
    }
    const bracket = revival.bracket;
    const round = bracket.rounds[bracket.currentIndex];
    if (!round) {
      beginRound('revival');
      saveState();
      renderView();
      return;
    }
    if (round.done) {
      state.view = 'revival-summary';
      saveState();
      renderView();
      return;
    }
    if (bracket.matchIndex >= round.matches.length) {
      finalizeRound('revival');
      renderView();
      return;
    }
    const match = round.matches[bracket.matchIndex];
    const opA = op(match.a);
    const opB = op(match.b);
    if (!opA || !opB) {
      finalizeRound('revival');
      renderView();
      return;
    }
    const n = round.participants.length;
    renderMatch({
      kind: 'revival',
      a: opA,
      b: opB,
      kicker: `LAST CHANCE · ${revivalRoundName(n).toUpperCase()}`,
      stage: `复活赛 · ${revivalRoundName(n)}`,
      matchNo: bracket.matchIndex + 1,
      matchTotal: round.matches.length,
      remaining: round.matches.length - bracket.matchIndex,
      byes: opsOf(round.byes),
      note: `剩余 ${n} 人 · 最后一张门票`,
    });
  }

  function renderRevivalSummary() {
    const revival = state.revival;
    const bracket = revival ? revival.bracket : null;
    const round = bracket && bracket.rounds[bracket.currentIndex];
    if (!bracket || !round) {
      state.view = 'revival-draw';
      saveState();
      renderView();
      return;
    }
    if (!round.done) {
      state.view = 'revival-match';
      saveState();
      renderView();
      return;
    }
    const winners = round.winners || [];
    const n = round.participants.length;
    if (winners.length === 1) {
      const champ = op(winners[0]);
      screenEls.summary.innerHTML = `
        <div class="summary-head">
          <span class="kicker">STAGE 03 · LAST CHANCE</span>
          <h2>复活赛冠军诞生</h2>
          <p>${esc(champ ? champ.name : '这位干员')} 从败者池一路杀回，拿到了最后一张总决赛门票。</p>
          <div class="summary-count"><b>1</b> SURVIVOR</div>
        </div>
        ${soloChampionHTML(champ, 'LAST CHANCE CHAMPION')}
        <div class="summary-actions">
          <button class="btn primary" id="summary-next">进入总决赛 <span class="arrow">→</span></button>
        </div>`;
      const next = document.getElementById('summary-next');
      if (next) {
        next.addEventListener('click', () => {
          Sound.click();
          startFinal();
        });
      }
    } else {
      screenEls.summary.innerHTML = `
        <div class="summary-head">
          <span class="kicker">STAGE 03 · LAST CHANCE</span>
          <h2>${esc(revivalRoundName(n))} · 结束</h2>
          <p>${winners.length} 人继续前进。败者池不相信眼泪。</p>
          <div class="summary-count"><b>${winners.length}</b> ADVANCE</div>
        </div>
        <div class="summary-grid">
          ${winners.map((id, index) => summaryOpHTML(op(id), index)).join('')}
        </div>
        <div class="summary-actions">
          <button class="btn primary" id="summary-next">下一轮 <span class="arrow">→</span></button>
        </div>`;
      const next = document.getElementById('summary-next');
      if (next) {
        next.addEventListener('click', () => {
          Sound.click();
          advanceRound('revival');
        });
      }
    }
    updateTopbar();
  }

  /* ============================================================
     GRAND FINAL
     ============================================================ */
  function startFinal() {
    const mainChampion = state.main ? state.main.champion : null;
    const revivalChampion = state.revival ? state.revival.champion : null;
    if (!mainChampion) {
      toast('正赛还没有结束');
      return;
    }
    if (!revivalChampion) {
      state.final = { a: mainChampion, b: null, winner: mainChampion };
      state.view = 'result';
      saveState();
      renderView();
      return;
    }
    state.final = { a: mainChampion, b: revivalChampion, winner: null };
    state.view = 'final';
    saveState();
    renderView();
  }

  function renderFinal() {
    const final = state.final;
    if (!final || !final.a || !final.b) {
      state.view = 'result';
      saveState();
      renderView();
      return;
    }
    const opA = op(final.a);
    const opB = op(final.b);
    if (!opA || !opB) {
      state.view = 'result';
      saveState();
      renderView();
      return;
    }
    renderMatch({
      kind: 'final',
      a: opA,
      b: opB,
      kicker: 'GRAND FINAL · BO1',
      stage: '总决赛',
      matchNo: 1,
      matchTotal: 1,
      remaining: 1,
      byes: [],
      note: '一局定胜负',
      tags: { left: '胜者组冠军', right: '复活赛冠军' },
      final: true,
    });
  }

  /* ============================================================
     MATCH VIEW
     ============================================================ */
  function fighterHTML(opObj, side, tag) {
    const sub = [opObj.nation, opObj.race].filter(Boolean).join(' · ') || opObj.pos || '罗德岛';
    return `<button class="fighter ${side}" id="fighter-${side}" data-side="${side}" aria-label="选择 ${esc(opObj.name)}">
      <span class="fighter-index">${side === 'left' ? '01' : '02'}</span>
      ${avatarHTML(opObj, 'fighter-avatar', true)}
      <div class="fighter-info">
        ${tag ? `<span class="fighter-tag">${esc(tag)}</span>` : ''}
        <span class="fighter-class">${classTag(opObj)}</span>
        <h3 class="fighter-name">${esc(opObj.name)}</h3>
        <div class="fighter-stars" aria-label="${opObj.rarity} 星">${starsHTML(opObj.rarity)}</div>
        <div class="fighter-sub">${esc(sub)}</div>
        <div class="fighter-en">${esc(opObj.en || '')}</div>
      </div>
      <span class="winner-stamp">WIN</span>
    </button>`;
  }

  function renderMatch(config) {
    preloadOps([config.a, config.b]);
    const byes = (config.byes || []).filter(Boolean);
    const byeLine = byes.length
      ? `<span class="match-byes">轮空晋级：<b>${byes.map((o) => esc(o.name)).join('、')}</b></span>`
      : '';
    const remainingText = config.remaining <= 1 ? '本轮最后一场' : `本轮还剩 ${config.remaining} 场`;
    const finalNote = config.final
      ? `<div class="final-note"><b>胜者组冠军</b> 对战 <b>复活赛冠军</b> · 一局定胜负</div>`
      : '';

    screenEls.match.innerHTML = `
      <div class="match-head">
        <div class="stage-title">
          <span class="kicker">${esc(config.kicker)}</span>
          <h2>${esc(config.stage)}</h2>
        </div>
        <div class="match-progress"><b>${String(config.matchNo).padStart(2, '0')}</b><span>/ ${String(config.matchTotal).padStart(2, '0')}</span></div>
      </div>
      ${finalNote}
      <div class="duel-stage">
        ${fighterHTML(config.a, 'left', config.tags ? config.tags.left : '')}
        <div class="vs-badge"><span>VS</span></div>
        ${fighterHTML(config.b, 'right', config.tags ? config.tags.right : '')}
      </div>
      <div class="match-foot">
        <span class="key-hint"><kbd>←</kbd> / <kbd>A</kbd> 选左　<kbd>→</kbd> / <kbd>D</kbd> 选右</span>
        ${byeLine}
        <span>${esc(remainingText)} · ${esc(config.note)}</span>
      </div>`;

    const left = document.getElementById('fighter-left');
    const right = document.getElementById('fighter-right');
    if (left) left.addEventListener('click', () => chooseFighter('left'));
    if (right) right.addEventListener('click', () => chooseFighter('right'));

    if (byes.length && config.matchNo === 1) {
      window.setTimeout(() => toast(`轮空晋级：${byes.map((o) => o.name).join('、')}`), 350);
    }

    // preload the next match of the same round when possible
    if (config.kind !== 'final') {
      const bracket = getBracket(config.kind === 'main' ? 'main' : 'revival');
      if (bracket) {
        const round = bracket.rounds[bracket.currentIndex];
        const next = round && round.matches[bracket.matchIndex + 1];
        if (next) preloadOps([op(next.a), op(next.b)]);
      }
    }
    updateTopbar();
  }

  function currentMatchData(view) {
    if (view === 'final') {
      return state.final ? { a: state.final.a, b: state.final.b } : null;
    }
    const kind = view === 'main-match' ? 'main' : 'revival';
    const bracket = getBracket(kind);
    if (!bracket) return null;
    const round = bracket.rounds[bracket.currentIndex];
    if (!round) return null;
    return round.matches[bracket.matchIndex] || null;
  }

  function chooseFighter(side) {
    if (busy || !state) return;
    const view = state.view;
    if (view !== 'main-match' && view !== 'revival-match' && view !== 'final') return;
    const match = currentMatchData(view);
    if (!match || !match.a || !match.b) return;
    const winnerId = side === 'left' ? match.a : match.b;
    const loserId = side === 'left' ? match.b : match.a;
    const winnerOp = op(winnerId);
    const loserOp = op(loserId);
    if (!winnerOp || !loserOp) return;

    busy = true;
    Sound.vote();

    const winEl = document.getElementById(side === 'left' ? 'fighter-left' : 'fighter-right');
    const loseEl = document.getElementById(side === 'left' ? 'fighter-right' : 'fighter-left');
    if (winEl) winEl.classList.add('winner');
    if (loseEl) loseEl.classList.add('loser');
    const stamp = winEl ? $('.winner-stamp', winEl) : null;
    if (stamp) stamp.textContent = 'WIN';

    if (view === 'final') {
      state.final.winner = winnerId;
      recordWin(winnerId, loserId, '总决赛');
      state.view = 'result';
      saveState();
      scheduleTransition();
      return;
    }

    const kind = view === 'main-match' ? 'main' : 'revival';
    const bracket = getBracket(kind);
    const round = bracket.rounds[bracket.currentIndex];
    if (!round) {
      busy = false;
      renderView();
      return;
    }
    const liveMatch = round.matches[bracket.matchIndex];
    if (!liveMatch || liveMatch.winner) {
      busy = false;
      renderView();
      return;
    }
    liveMatch.winner = winnerId;
    const stageName = kind === 'main'
      ? mainRoundName(round.participants.length)
      : `复活赛 · ${revivalRoundName(round.participants.length)}`;
    recordWin(winnerId, loserId, stageName);
    bracket.matchIndex += 1;
    if (bracket.matchIndex >= round.matches.length) {
      finalizeRound(kind);
    } else {
      saveState();
    }
    scheduleTransition();
  }

  function voteDelay() {
    return PREFERS_REDUCED ? 220 : 1050;
  }

  /* ============================================================
     RESULT
     ============================================================ */
  function renderResult() {
    const final = state.final || {};
    const mainChampion = state.main ? state.main.champion : null;
    const championId = final.winner || mainChampion;
    const champion = op(championId);
    if (!champion) {
      toast('比赛结果缺失');
      renderIntro();
      show('intro');
      return;
    }
    let runner = null;
    if (final.a && final.b) {
      runner = op(championId === final.a ? final.b : final.a);
    }
    const isMainChampion = championId === mainChampion;
    const pathLabel = isMainChampion ? '胜者组冠军' : '复活赛冠军';
    const story = isMainChampion
      ? '从海选到胜者组决赛，一路守住后冠。'
      : '从败者池杀回，在总决赛完成最后一击。';
    const path = (state.stats && state.stats.defeated && state.stats.defeated[championId]) || [];
    const pathEntries = path
      .map((entry) => {
        const opponent = op(entry.id);
        return opponent ? { opponent, stage: entry.stage } : null;
      })
      .filter(Boolean);

    const pathHTML = pathEntries.length
      ? pathEntries.map((entry) => `<div class="path-op">
          ${avatarHTML(entry.opponent)}
          <span class="path-name">${esc(entry.opponent.name)}</span>
          <span class="path-stage">${esc(entry.stage)}</span>
        </div>`).join('')
      : '<span class="muted" style="font-size:12px">暂无记录</span>';

    const runnerHTML = runner
      ? `<div class="runner-card">
          ${avatarHTML(runner)}
          <div class="runner-copy">
            <b>${esc(runner.name)}</b>
            <span class="runner-stars">${smallStars(runner.rarity)}</span>
            <span>${esc(runner.prof)}${runner.nation ? ` · ${esc(runner.nation)}` : ''}</span>
          </div>
        </div>`
      : '<p class="muted" style="font-size:12px;line-height:1.7">本局没有开启复活赛挑战，胜者组冠军直接加冕。</p>';

    screenEls.result.innerHTML = `
      <div class="result-hero">
        <div class="champion-side">
          <div class="crown">${CROWN_SVG}</div>
          <div class="champion-frame">${avatarHTML(champion, '', true)}</div>
          <span class="champ-label">${isMainChampion ? 'WINNERS BRACKET CHAMPION' : 'LAST CHANCE CHAMPION'}</span>
        </div>
        <div class="champion-info">
          <span class="kicker">THE BEAUTY OF RHODES ISLAND</span>
          <h1 class="champion-title">罗德岛<em>第一美人</em></h1>
          <div class="champion-name">
            <span>${esc(champion.name)}</span>
            <span class="en">${esc(champion.en || '')}</span>
          </div>
          <div class="champion-meta">
            <span class="path-badge">${esc(pathLabel)}</span>
            ${classTag(champion)}
            <span style="color:var(--gold);letter-spacing:2px;font-size:12px">${smallStars(champion.rarity)}</span>
            <span>${esc(champion.pos || '')}</span>
          </div>
          <p class="champion-story">${esc(story)}</p>
          <div class="result-stats">
            <div class="stat-box"><b>${fmt(state.rosterSize)}</b><span>参赛人数</span></div>
            <div class="stat-box"><b>${fmt(state.stats ? state.stats.votes : 0)}</b><span>总投票</span></div>
            <div class="stat-box"><b>${fmt(pathEntries.length)}</b><span>冠军胜场</span></div>
          </div>
        </div>
      </div>

      <div class="result-lower">
        <div class="panel path-panel">
          <h3>冠军之路 · ${pathEntries.length} 胜</h3>
          <div class="path-list">${pathHTML}</div>
        </div>
        <div class="panel runner-panel">
          <h3>亚军 · RUNNER-UP</h3>
          ${runnerHTML}
        </div>
      </div>

      <div class="result-actions">
        <button class="btn primary" id="btn-copy-report">复制战报</button>
        <button class="btn" id="btn-play-again">再来一局</button>
        <button class="btn ghost" id="btn-home">返回首页</button>
      </div>`;

    const copyBtn = document.getElementById('btn-copy-report');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        Sound.click();
        copyReport(champion, runner, pathEntries, pathLabel);
      });
    }
    const againBtn = document.getElementById('btn-play-again');
    if (againBtn) {
      againBtn.addEventListener('click', () => {
        Sound.click();
        startNewGame(state.rosterSize);
      });
    }
    const homeBtn = document.getElementById('btn-home');
    if (homeBtn) {
      homeBtn.addEventListener('click', () => {
        Sound.click();
        renderIntro();
        show('intro');
      });
    }

    if (!resultShown) {
      resultShown = true;
      launchConfetti();
      Sound.fanfare();
    }
    updateTopbar();
  }

  function launchConfetti() {
    const root = document.getElementById('confetti');
    if (!root) return;
    root.innerHTML = '';
    const colors = ['#f5a623', '#ffc95c', '#63d9e8', '#ffffff', '#ff6159', '#9b8cff', '#7ed48a'];
    for (let i = 0; i < 90; i += 1) {
      const piece = document.createElement('i');
      piece.className = 'confetti-piece';
      const duration = 2.8 + Math.random() * 2.2;
      const delay = Math.random() * 0.7;
      const drift = (Math.random() * 2 - 1) * 180;
      const spin = 360 + Math.random() * 900;
      piece.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % colors.length]};`
        + `width:${5 + Math.random() * 5}px;height:${8 + Math.random() * 8}px;`
        + `animation-duration:${duration}s;animation-delay:${delay}s;`
        + `--drift:${drift}px;--spin:${spin}deg;border-radius:${Math.random() < 0.3 ? '50%' : '0'};`;
      root.appendChild(piece);
    }
    window.setTimeout(() => {
      root.innerHTML = '';
    }, 6500);
  }

  async function copyReport(champion, runner, pathEntries, pathLabel) {
    const lines = [
      '【明日方舟 · 干员颜值大赏】',
      `冠军：${champion.name}（${smallStars(champion.rarity)} · ${champion.prof}）`,
      `身份：${pathLabel}`,
      `赛制：${state.rosterSize} 人 · 海选 → 正赛 → 复活赛 → 总决赛`,
      `冠军之路（${pathEntries.length} 胜）：`,
      ...pathEntries.map((entry, index) => `${index + 1}. ${entry.opponent.name}（${entry.stage}）`),
      runner ? `亚军：${runner.name}` : '亚军：无（未开启复活赛）',
      `总投票：${state.stats ? state.stats.votes : 0}`,
      '素材：PRTS Wiki（CC BY-NC-SA 4.0）',
    ];
    const text = lines.join('\n');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('clipboard unavailable');
      }
      toast('战报已复制到剪贴板');
    } catch (error) {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (!ok) throw new Error('copy failed');
        toast('战报已复制到剪贴板');
      } catch (fallbackError) {
        window.prompt('复制战报：', text);
      }
    }
  }

  /* ============================================================
     CHROME / KEYBOARD / INIT
     ============================================================ */
  function toggleSound() {
    soundOn = !soundOn;
    Sound.muted = !soundOn;
    try {
      localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
    } catch (error) {
      /* ignore */
    }
    if (soundOn) Sound.click();
    updateTopbar();
    toast(soundOn ? '音效已开启' : '音效已关闭');
  }

  function restartGame() {
    if (!state) return;
    if (!window.confirm('确定重新开始？当前比赛进度会被清空。')) return;
    cancelPendingTransition();
    clearSave();
    state = null;
    busy = false;
    resultShown = false;
    renderIntro();
    show('intro');
  }

  function bindChrome() {
    const brand = document.getElementById('btn-brand');
    if (brand) {
      brand.addEventListener('click', () => {
        Sound.click();
        renderIntro();
        show('intro');
      });
    }
    const soundBtn = document.getElementById('btn-sound');
    if (soundBtn) soundBtn.addEventListener('click', toggleSound);
    const restartBtn = document.getElementById('btn-restart');
    if (restartBtn) restartBtn.addEventListener('click', restartGame);

    document.addEventListener('keydown', (event) => {
      if (!state) return;
      if (state.view !== 'main-match' && state.view !== 'revival-match' && state.view !== 'final') return;
      const key = event.key;
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        event.preventDefault();
        chooseFighter('left');
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        event.preventDefault();
        chooseFighter('right');
      }
    });
  }

  function init() {
    bindChrome();
    renderIntro();
    show('intro');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
