/* Нуворишъ — «Судьба»: движок текстовой RPG
   Данные берутся из window.NOVORISH_STORY (assets/story.data.js),
   поэтому страница работает и с сервера, и по двойному клику (file://). */
(function () {
  'use strict';

  var STORE_PREFIX = 'nouvorish.sudba.';
  var SAVE_KEY = STORE_PREFIX + 'saves';
  var AUTO_KEY = STORE_PREFIX + 'autosave';
  var PREF_KEY = STORE_PREFIX + 'prefs';

  var data = window.NOVORISH_STORY;
  if (!data) {
    document.getElementById('stage').innerHTML =
      '<p class="stage__error">Не найден файл сюжета: assets/story.data.js</p>';
    return;
  }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- утилиты ---------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* лёгкая разметка: **жирный**, *курсив*, {courage} — подстановка */
  function inline(s, state) {
    var t = esc(s);
    t = t.replace(/\{([a-zA-Zа-яА-ЯёЁ_]+)\}/g, function (m, key) {
      if (key === 'money') return fmtMoney(state.money);
      if (state.stats && key in state.stats) return String(state.stats[key]);
      if (state.flags && key in state.flags) return String(state.flags[key]);
      return m;
    });
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    return t;
  }

  function fmtMoney(v) {
    var n = Math.round(v);
    var rub = Math.floor(Math.abs(n));
    var kop = Math.round((Math.abs(n) - rub) * 100);
    var sign = n < 0 ? '−' : '';
    var rubStr = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return sign + rubStr + ' р.';
  }

  function clampStat(id, value) {
    var def = statDef(id);
    var v = Math.round(value * 100) / 100;
    var lo = def && typeof def.min === 'number' ? def.min : 0;
    var hi = def && typeof def.max === 'number' ? def.max : 99;
    return Math.max(lo, Math.min(hi, v));
  }

  function statDef(id) {
    var list = data.stats || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function itemName(id) {
    var list = data.items || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label;
    return id;
  }

  function itemDef(id) {
    var list = data.items || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* формулировка мастерства навыка — какъ въ листѣ сыщика: безъ дробныхъ степеней */
  var TIERS = [
    { upTo: 24, text: 'не умеешь' },
    { upTo: 39, text: 'слабо' },
    { upTo: 54, text: 'посредственно' },
    { upTo: 69, text: 'хорошо' },
    { upTo: 84, text: 'отлично' },
    { upTo: 94, text: 'редкостно' },
    { upTo: 999, text: 'мастеръ' }
  ];

  function tierOf(v) {
    for (var i = 0; i < TIERS.length; i++) if (v <= TIERS[i].upTo) return TIERS[i].text;
    return '';
  }

  /* скрытая шкала: значеніе превращается въ ощущеніе міра, а не въ цифру */
  function scaleWord(def, v) {
    var w = def.words || [];
    for (var i = 0; i < w.length; i++) if (v <= w[i].upTo) return w[i].text;
    return w.length ? w[w.length - 1].text : '';
  }

  /* графа о лицѣ: сцена можетъ переопредѣлить черезъ flags['persona.званіе'] */
  function personaValue(key) {
    var over = state && state.flags ? state.flags['persona.' + key] : null;
    if (over != null && over !== '') return over;
    var p = data.persona || {};
    return p[key];
  }

  /* ---------- иллюстраціи ---------- */

  /* image: 'путь' | { src, alt, caption } */
  function figureHTML(img, isInline) {
    var src = typeof img === 'string' ? img : (img && img.src);
    if (!src) return '';
    var alt = (img && img.alt) || '';
    var cap = (img && img.caption) || '';
    return '<figure class="scene-figure' + (isInline ? ' scene-figure--inline' : '') +
      '" data-file="' + esc(src.split('/').pop()) + '">' +
      '<img src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" ' +
      'onerror="this.parentNode.classList.add(\'scene-figure--missing\')">' +
      (cap ? '<figcaption>' + esc(cap) + '</figcaption>' : '') +
      '</figure>';
  }

  /* текст сцен: строка = абзац, объект = врезка-рисунок или абзацъ,
     зависящій отъ обстоятельствъ:
       { if: {...}, text: '...', else: '...' } — виденъ, только если условіе
       выполнено; else показывается, когда не выполнено.
     Фон сцены задаётся отдельно через scene.bg — в тексте он не дублируется. */
  function buildBlocks(scene, st) {
    var out = [];
    (scene.text || []).forEach(function (item) {
      if (item == null) return;
      if (typeof item === 'string') { out.push({ kind: 'p', html: inline(item, st) }); return; }
      if (item.if) {
        var ok = blockedReason(item.if, st) === null;
        var txt = ok ? item.text : item['else'];
        if (txt) out.push({ kind: 'p', html: inline(txt, st) });
        return;
      }
      if (item.image) out.push({ kind: 'fig', html: figureHTML(item.image, true) });
      else if (item.text) out.push({ kind: 'p', html: inline(item.text, st) });
    });
    return out;
  }

  function stripTags(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent;
  }

  /* ---------- сравнение условий ---------- */

  /* значение условия: 3 | ">=3" | "<=2" | "=0" | "!=0" */
  function test(expected, actual) {
    if (typeof expected === 'number') return actual >= expected;
    var m = String(expected).match(/^(>=|<=|!=|=|>|<)?\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return true;
    var op = m[1] || '>=';
    var num = parseFloat(m[2]);
    switch (op) {
      case '>=': return actual >= num;
      case '<=': return actual <= num;
      case '>':  return actual > num;
      case '<':  return actual < num;
      case '!=': return actual !== num;
      default:   return actual === num;
    }
  }

  /* «>=55» → «не ниже 55»: подсказка должна читаться по-русски */
  function needText(expected) {
    var m = String(expected).match(/^(>=|<=|!=|=|>|<)?\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return String(expected);
    var op = m[1] || '>=';
    var num = m[2];
    switch (op) {
      case '>=': return 'не ниже ' + num;
      case '>':  return 'выше ' + num;
      case '<=': return 'не выше ' + num;
      case '<':  return 'ниже ' + num;
      case '!=': return 'не ' + num;
      default:   return 'ровно ' + num;
    }
  }

  /* возвращает null, если выбор доступен, иначе причину (строку) */
  function blockedReason(cond, state) {
    if (!cond) return null;
    if (cond.path && state.flags.path !== cond.path) return 'Другой путь';
    if (cond.stats) {
      for (var k in cond.stats) {
        if (!test(cond.stats[k], state.stats[k] || 0)) {
          var def = statDef(k);
          return 'Нужно: ' + (def ? def.label : k) + ' ' + needText(cond.stats[k]);
        }
      }
    }
    if (cond.money !== undefined && !test(cond.money, state.money)) {
      return 'Нужно ' + String(cond.money).replace(/[^\d>=<!-]/g, '') + ' р.';
    }
    if (cond.flags) {
      for (var f in cond.flags) {
        var want = cond.flags[f];
        var has = !!state.flags[f];
        if (want === false ? has : !has) return 'Обстоятельства не сложились';
      }
    }
    if (cond.notFlags) {
      for (var i = 0; i < cond.notFlags.length; i++) {
        if (state.flags[cond.notFlags[i]]) return 'Уже упущено';
      }
    }
    if (cond.items) {
      for (var j = 0; j < cond.items.length; j++) {
        if (state.items.indexOf(cond.items[j]) === -1) return 'Нет: ' + itemName(cond.items[j]);
      }
    }
    if (cond.notItems) {
      for (var n = 0; n < cond.notItems.length; n++) {
        if (state.items.indexOf(cond.notItems[n]) !== -1) return 'В деле есть: ' + itemName(cond.notItems[n]);
      }
    }
    /* any: достаточно, чтобы прошло хотя бы одно из условий;
       остальные условия выше уже проверены */
    if (cond.any) {
      var last = null;
      for (var a = 0; a < cond.any.length; a++) {
        var r = blockedReason(cond.any[a], state);
        if (r === null) return null;
        last = r;
      }
      return last || 'Условия не сложились';
    }
    return null;
  }

  function isAvailable(cond, state) {
    return blockedReason(cond, state) === null;
  }

  /* ---------- состояние ---------- */

  function newState() {
    var st = {
      scene: data.start,
      money: (data.meta && data.meta.money) || 0,
      stats: {},
      flags: {},
      items: [],
      log: [],
      seen: {},
      turns: 0,
      born: Date.now()
    };
    (data.stats || []).forEach(function (s) { st.stats[s.id] = s.start || 0; });
    if (data.meta && data.meta.flags) {
      for (var f in data.meta.flags) st.flags[f] = data.meta.flags[f];
    }
    if (data.meta && data.meta.items) st.items = data.meta.items.slice();
    return st;
  }

  /* доборъ полей, которыхъ нѣтъ въ старыхъ сохраненіяхъ (мягкая миграція) */
  function normalizeState(st) {
    if (!st || typeof st !== 'object') return newState();
    if (!st.stats || typeof st.stats !== 'object') st.stats = {};
    (data.stats || []).forEach(function (s) {
      if (typeof st.stats[s.id] !== 'number') st.stats[s.id] = s.start || 0;
    });
    if (!st.flags || typeof st.flags !== 'object') st.flags = {};
    if (data.meta && data.meta.flags) {
      for (var f in data.meta.flags) {
        if (!(f in st.flags)) st.flags[f] = data.meta.flags[f];
      }
    }
    if (!Array.isArray(st.items)) st.items = [];
    if (data.meta && data.meta.items) {
      data.meta.items.forEach(function (id) {
        if (itemDef(id) && st.items.indexOf(id) === -1) st.items.push(id);
      });
    }
    if (!Array.isArray(st.log)) st.log = [];
    if (!st.seen || typeof st.seen !== 'object') st.seen = {};
    if (typeof st.turns !== 'number') st.turns = 0;
    if (typeof st.money !== 'number') st.money = (data.meta && data.meta.money) || 0;
    if (!st.scene || !(data.scenes || {})[st.scene]) st.scene = data.start;
    return st;
  }

  function applyEffect(effect, state) {
    if (!effect) return;
    if (effect.stats) {
      for (var k in effect.stats) {
        state.stats[k] = clampStat(k, (state.stats[k] || 0) + effect.stats[k]);
      }
    }
    if (typeof effect.money === 'number') {
      state.money = Math.max(0, Math.round((state.money + effect.money) * 100) / 100);
    }
    if (effect.flags) {
      for (var f in effect.flags) state.flags[f] = effect.flags[f];
    }
    if (effect.items) {
      (effect.items.add || []).forEach(function (id) {
        if (state.items.indexOf(id) === -1) state.items.push(id);
      });
      (effect.items.remove || []).forEach(function (id) {
        var i = state.items.indexOf(id);
        if (i !== -1) state.items.splice(i, 1);
      });
    }
  }

  function pickRandom(list) {
    var total = 0;
    list.forEach(function (e) { total += (e.weight || 1); });
    var r = Math.random() * total;
    for (var i = 0; i < list.length; i++) {
      r -= (list[i].weight || 1);
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /* ---------- переходы ---------- */

  function gotoScene(id, state) {
    var scene = (data.scenes || {})[id];
    if (!scene) return;
    state.scene = id;
    state.seen[id] = (state.seen[id] || 0) + 1;
    state.turns += 1;
    applyEffect(scene.onEnter, state);
  }

  /* выборъ можетъ вести прямо въ финалу: { end: 'Заглавіе' } */
  function finish(title, st) {
    st.ended = title || null;
    renderEnding({ end: true, endTitle: title || 'Финалъ', text: [] });
  }

  function advance(choice, state) {
    state.log.push({ scene: state.scene, text: choice.text });
    applyEffect(choice.effect, state);

    if (choice.menu) { showMenu(); return false; }
    if (choice.end) { finish(choice.end, state); return; }

    var target = choice.to;
    if (!target && choice.random) target = pickRandom(choice.random).to;
    if (!target) { finish(null, state); return; }
    gotoScene(target, state);
  }

  /* ---------- дом ---------- */

  var el = {
    menu: document.getElementById('menuScreen'),
    branchGrid: document.getElementById('branchGrid'),
    stage: document.getElementById('stage'),
    art: document.getElementById('sceneArt'),
    chapter: document.getElementById('chapter'),
    title: document.getElementById('sceneTitle'),
    place: document.getElementById('place'),
    body: document.getElementById('prose'),
    choices: document.getElementById('choices'),
    toast: document.getElementById('toast'),
    credit: document.getElementById('sceneCredit'),
    modal: document.getElementById('modal'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody')
  };

  var state = null;
  var typing = false;
  var typeTimer = null;
  var prefs = loadPrefs();

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREF_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { }
    return { speed: 'mid' };
  }

  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { }
  }

  function typeSpeed() {
    if (reduceMotion || prefs.speed === 'off') return 0;
    return prefs.speed === 'fast' ? 6 : 16;
  }

  /* ---------- отрисовка ---------- */

  function pathLabel(path) {
    if (!path) return '';
    var list = data.paths || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === path) return list[i].label;
    return path;
  }

  /* шапка сверху может быть двухстрочной (особенно на узком экранѣ):
     замеряемъ ея настоящую высоту — сцена съ картиной ставится ровно подъ неё */
  function fitStage() {
    var bar = document.querySelector('.sudba-bar');
    if (!bar) return;
    var h = Math.round(bar.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--bar-real', h + 'px');
  }

  /* пропорціи картины: полоса подстраивается подъ ширину экрана,
     чтобы на телефонѣ и на большомъ мониторѣ картина не обрѣзалась */
  var artRatios = {};
  var artSrc = null;

  function setArtRatio(src) {
    artSrc = src || null;
    if (!el.art) return;
    if (!src) { el.art.style.removeProperty('--art-ratio'); return; }
    if (artRatios[src]) {
      el.art.style.setProperty('--art-ratio', artRatios[src]);
      return;
    }
    el.art.style.removeProperty('--art-ratio');
    var probe = new Image();
    probe.onload = function () {
      if (!probe.naturalWidth || !probe.naturalHeight) return;
      var ratio = probe.naturalWidth + ' / ' + probe.naturalHeight;
      artRatios[src] = ratio;
      if (artSrc === src) el.art.style.setProperty('--art-ratio', ratio);
    };
    probe.src = src;
  }

  /* ---------- главное меню ---------- */

  function renderMenu() {
    if (!el.branchGrid) return;
    var list = window.NOVORISH_BRANCHES || [];
    el.branchGrid.innerHTML = '';
    list.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'branch';
      btn.setAttribute('data-branch', b.id);
      var art = b.image
        ? '<span class="branch__art" style="background-image:url(\'' + b.image + '\')"></span>'
        : '<span class="branch__art branch__art--empty"><span class="branch__mark">' + (b.mark || '✦') + '</span></span>';
      btn.innerHTML = art +
        '<span class="branch__body">' +
          '<span class="branch__title">' + esc(b.title) + '</span>' +
          '<span class="branch__slogan">' + esc(b.slogan) + '</span>' +
        '</span>' +
        '<span class="branch__go">Выбрать →</span>';
      btn.addEventListener('click', function () { startBranch(b); });
      el.branchGrid.appendChild(btn);
    });
  }

  function showMenu() {
    renderMenu();
    if (el.menu) el.menu.hidden = false;
    if (el.stage) el.stage.hidden = true;
    document.body.classList.add('is-menu');
    fitStage();
    window.scrollTo(0, 0);
  }

  function startBranch(b) {
    if (!b || !b.prologue || !(data.scenes || {})[b.prologue]) return;
    state = newState();
    state.flags.path = b.path;
    state.flags.branch = b.id;
    gotoScene(b.prologue, state);
    if (el.menu) el.menu.hidden = true;
    if (el.stage) el.stage.hidden = false;
    document.body.classList.remove('is-menu');
    autoSave();
    renderScene();
    window.scrollTo(0, 0);
  }

  function renderScene() {
    if (el.menu) el.menu.hidden = true;
    if (el.stage) el.stage.hidden = false;
    document.body.classList.remove('is-menu');
    /* выборъ можетъ закончить исторію безъ отдѣльной сцены: { end: '…' } */
    if (state.ended) {
      el.chapter.textContent = 'Конец';
      el.chapter.hidden = false;
      el.title.textContent = state.ended;
      el.place.textContent = '';
      el.place.hidden = true;
      el.body.innerHTML = '';
      el.choices.innerHTML = '';
      renderEnding({ end: true, endTitle: state.ended });
      return;
    }
    var scene = (data.scenes || {})[state.scene];
    if (!scene) {
      el.body.innerHTML = '<p class="stage__error">Сцена «' + esc(state.scene) + '» не найдена.</p>';
      return;
    }

    el.chapter.textContent = scene.chapter || '';
    el.chapter.hidden = !scene.chapter;
    el.title.textContent = scene.title || '';
    el.place.textContent = scene.place || '';
    el.place.hidden = !scene.place;

    /* картина сцены: полоса во всю ширину страницы, текстъ подъ нею */
    var bg = scene.bg || scene.image;
    if (typeof bg === 'string') bg = { src: bg };
    var src = bg && bg.src;
    /* всѣ сцены — одно полотно: тёмная полоса во всю ширину,
       картина сверху (если есть), текстъ подъ нею */
    el.stage.classList.add('stage--painted');
    if (el.art) {
      el.art.style.backgroundImage = src ? 'url("' + src + '")' : '';
      el.art.hidden = !src;
      el.art.style.backgroundPosition = (bg && (bg.pos || bg.position)) || 'center';
      setArtRatio(src);
    } else {
      el.stage.style.backgroundImage = src ? 'url("' + src + '")' : '';
    }
    if (el.credit) {
      var credit = src ? ((bg.credit || bg.caption) || bg.alt || '') : '';
      el.credit.textContent = credit;
      el.credit.hidden = !credit;
    }

    fitStage();
    el.choices.innerHTML = '';

    var blocks = buildBlocks(scene, state);
    el.body.innerHTML = '';
    var nodes = blocks.map(function (b) {
      if (b.kind === 'fig') {
        var wrap = document.createElement('div');
        wrap.innerHTML = b.html;
        el.body.appendChild(wrap);
        return null;
      }
      var node = document.createElement('p');
      node.className = 'prose__p';
      el.body.appendChild(node);
      return { node: node, html: b.html };
    }).filter(Boolean);

    var speed = scene.instant ? 0 : typeSpeed();
    if (!speed) {
      nodes.forEach(function (n) { n.node.innerHTML = n.html; });
      showChoices(scene);
      return;
    }

    typing = true;
    var pi = 0;
    function nextPara() {
      if (pi >= nodes.length) { typing = false; showChoices(scene); return; }
      var current = nodes[pi];
      var full = stripTags(current.html);
      var ci = 0;
      current.node.innerHTML = '';
      (function tick() {
        if (!typing) return;
        ci++;
        if (ci >= full.length) {
          current.node.innerHTML = current.html;
          pi++;
          typeTimer = setTimeout(nextPara, 120);
          return;
        }
        current.node.textContent = full.slice(0, ci);
        typeTimer = setTimeout(tick, speed);
      })();
    }
    nextPara();
  }

  function skipTyping(scene) {
    typing = false;
    clearTimeout(typeTimer);
    buildBlocks(scene, state).forEach(function (b) {
      if (b.kind !== 'p') return;
      var next = Array.prototype.filter.call(
        el.body.children,
        function (n) { return n.classList.contains('prose__p') && !n.innerHTML; }
      )[0];
      if (next) next.innerHTML = b.html;
    });
    Array.prototype.forEach.call(el.body.querySelectorAll('.prose__p'), function (node) {
      if (!node.innerHTML) node.innerHTML = '<br>';
    });
    showChoices(scene);
  }

  function showChoices(scene) {
    if (scene.end) { renderEnding(scene); return; }

    var list = scene.choices || [];
    if (!list.length) { renderEnding(scene); return; }

    el.choices.innerHTML = '';
    list.forEach(function (choice, idx) {
      var reason = blockedReason(choice.if, state);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice' + (reason ? ' choice--locked' : '');
      btn.disabled = !!reason;
      btn.innerHTML =
        '<span class="choice__mark" aria-hidden="true">' + (reason ? '✕' : '❧') + '</span>' +
        '<span class="choice__text">' + inline(choice.text, state) + '</span>' +
        (choice.note ? '<span class="choice__note">' + inline(choice.note, state) + '</span>' : '') +
        (reason ? '<span class="choice__lock">' + esc(reason) + '</span>' : '');
      if (!reason) {
        btn.addEventListener('click', function () {
          var stay = advance(choice, state);
          autoSave();
          if (stay !== false) renderScene();
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        });
      }
      el.choices.appendChild(btn);
    });

    /* сцена может потребовать распределения листа героя (после пролога) */
    if (scene && scene.sheet && !state.flags.sheet_done) openSheetSetup();
  }

  function renderEnding(scene) {
    var title = scene.endTitle || scene.title || 'Финалъ';
    var pathName = pathLabel(state.flags.path) || 'судьба не избрана';
    el.choices.innerHTML =
      '<div class="ending">' +
      '<p class="ending__kicker">Конец истории</p>' +
      '<h3 class="ending__title">' + esc(title) + '</h3>' +
      '<p class="ending__path">Путь: ' + esc(pathName) + ' · шагов: ' + state.turns +
      ' · капитал: ' + fmtMoney(state.money) + '</p>' +
      '<div class="ending__actions">' +
      '<button type="button" class="stamp stamp--solid" data-act="restart">Начать заново</button>' +
      '<button type="button" class="stamp" data-act="dossier">Досье героя</button>' +
      '</div></div>';
    el.choices.querySelector('[data-act="restart"]').addEventListener('click', restart);
    el.choices.querySelector('[data-act="dossier"]').addEventListener('click', showDossier);
  }

  /* ---------- сохранения ---------- */

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { toast('Браузер отказался сохранять — используйте экспорт'); return false; }
  }

  function snapshot(name) {
    return {
      name: name || (pathLabel(state.flags.path) || 'Черновик'),
      scene: state.scene,
      sceneTitle: ((data.scenes || {})[state.scene] || {}).title || '',
      turns: state.turns,
      ts: Date.now(),
      state: state
    };
  }

  function autoSave() { writeJSON(AUTO_KEY, snapshot()); }

  function saves() { return readJSON(SAVE_KEY) || {}; }

  function writeSave(slot) {
    if (!state) { toast('Сначала выберите путь'); return; }
    var all = saves();
    all[slot] = snapshot('Слот ' + slot);
    writeJSON(SAVE_KEY, all);
    toast('Записано в слот ' + slot);
  }

  function loadSnap(snap) {
    state = normalizeState(snap && snap.state);
    renderScene();
  }

  function restart() {
    if (!state) { showMenu(); return; }
    openModal('Новая жизнь',
      '<p class="modal__lead">Вернуться в главное меню и выбрать другую ветку? Текущее прохождение будет перезаписано, черновик стёрт.</p>' +
      '<div class="modal__tools">' +
      '<button type="button" class="stamp stamp--solid" data-act="restart-ok">В главное меню</button>' +
      '<button type="button" class="stamp" data-close>Отмена</button>' +
      '</div>', false);
    el.modalBody.querySelector('[data-act="restart-ok"]').addEventListener('click', function () {
      closeModal();
      try { localStorage.removeItem(AUTO_KEY); } catch (e) { }
      state = null;
      showMenu();
    });
  }

  function exportSave() {
    if (!state) { toast('Сначала выберите путь'); return; }
    var blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sudba-' + (state.flags.path || 'draft') + '-' + state.turns + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Файл сохранён');
  }

  function importSave(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var snap = JSON.parse(reader.result);
        if (!snap || !snap.state) throw new Error('bad');
        loadSnap(snap);
        autoSave();
        closeModal();
        toast('Прохождение загружено');
      } catch (e) {
        toast('Файл повреждён или не подходит');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- модалки ---------- */

  function openModal(title, bodyHTML, wide) {
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = bodyHTML;
    var box = el.modal.querySelector('.modal__box');
    if (box) box.classList.toggle('modal__box--wide', !!wide);
    el.modal.hidden = false;
    document.body.classList.add('is-locked');
  }

  function closeModal() {
    el.modal.hidden = true;
    el.modalBody.innerHTML = '';
    document.body.classList.remove('is-locked');
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    function pad(n) { return n < 10 ? '0' + n : n; }
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function showSaves() {
    var all = saves();
    var auto = readJSON(AUTO_KEY);
    var rows = '';

    if (auto) {
      rows += '<button type="button" class="save-row" data-load="auto">' +
        '<b>Последний черновик</b><span>' + esc(auto.sceneTitle) + '</span>' +
        '<em>' + fmtDate(auto.ts) + ' · шагов ' + auto.turns + '</em></button>';
    }
    for (var i = 1; i <= 3; i++) {
      var s = all[i];
      if (s) {
        rows += '<div class="save-row__group">' +
          '<button type="button" class="save-row" data-load="' + i + '">' +
          '<b>Слот ' + i + '</b><span>' + esc(s.sceneTitle) + '</span>' +
          '<em>' + fmtDate(s.ts) + ' · шагов ' + s.turns + '</em></button>' +
          '<button type="button" class="save-row__del" data-del="' + i + '" title="Стереть">✕</button></div>';
      } else {
        rows += '<button type="button" class="save-row save-row--empty" data-save="' + i + '">' +
          '<b>Слот ' + i + '</b><span>пусто — записать сюда</span><em> </em></button>';
      }
    }

    openModal('Сохранения', rows +
      '<div class="modal__tools">' +
      '<button type="button" class="stamp" data-act="export">Экспорт в файл</button>' +
      '<label class="stamp" for="importFile">Импорт из файла</label>' +
      '<input id="importFile" type="file" accept="application/json,.json" hidden>' +
      '</div>');

    el.modalBody.querySelectorAll('[data-load]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-load');
        var snap = key === 'auto' ? readJSON(AUTO_KEY) : saves()[key];
        if (!snap) return;
        loadSnap(snap);
        closeModal();
        toast('Загружено');
      });
    });
    el.modalBody.querySelectorAll('[data-save]').forEach(function (b) {
      b.addEventListener('click', function () {
        writeSave(b.getAttribute('data-save'));
        closeModal();
      });
    });
    el.modalBody.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var all2 = saves();
        delete all2[b.getAttribute('data-del')];
        writeJSON(SAVE_KEY, all2);
        showSaves();
      });
    });
    el.modalBody.querySelector('[data-act="export"]').addEventListener('click', exportSave);
    el.modalBody.querySelector('#importFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importSave(e.target.files[0]);
    });
  }

  function pathRank(path) {
    var list = data.paths || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === path) return list[i].rank || '';
    return '';
  }

  /* ---------- досье: формулярный список ---------- */

  function showDossier() {
    if (!state) { toast('Сначала выберите путь'); return; }
    var st = state.stats || {};

    function norm(s) {
      var v = st[s.id] || 0;
      var lo = typeof s.min === 'number' ? s.min : 0;
      var hi = typeof s.max === 'number' ? s.max : 100;
      var pct = hi > lo ? Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100)) : 0;
      return { v: v, pct: pct };
    }

    function field(label, value) {
      var empty = value == null || value === '';
      return '<div class="sheet__field">' +
        '<span class="sheet__flabel">' + esc(label) + '</span>' +
        '<span class="sheet__fvalue' + (empty ? ' dim' : '') + '">' +
        (empty ? 'не указано в деле' : esc(value)) + '</span></div>';
    }

    var rank = pathRank(state.flags.path);
    var name = personaValue('name') || '';
    var head = '<div class="sheet__head">' +
      '<div class="sheet__nameRow">' +
      '<input class="sheet__name-input' + (name ? '' : ' dim') + '" id="sheetName" type="text"' +
      ' maxlength="64" autocomplete="off" spellcheck="false"' +
      ' placeholder="имя в деле не вписано"' +
      ' aria-label="Фамилія, имя, отчество въ формулярномъ спискѣ"' +
      ' value="' + esc(name) + '">' +
      '<button type="button" class="stamp sheet__nameBtn" data-act="write-name">Вписать</button>' +
      '</div>' +
      '<p class="sheet__rank">' + esc(rank || 'звания не имеет') + '</p>' +
      '</div>';

    var ledger = '<h4>Ведомость о лице</h4><div class="sheet__fields">' +
      field('происхождение', personaValue('estate')) +
      field('лета от роду', personaValue('age')) +
      field('исповедание', personaValue('faith')) +
      field('рождения', personaValue('born')) +
      field('где живёт', personaValue('home')) +
      field('воспитание', personaValue('educated')) +
      '</div>';

    var core = (data.stats || []).filter(function (s) {
      return !s.hidden && !s.skill && s.hud !== false;
    })
      .map(function (s) {
        var n = norm(s);
        return '<div class="sheet__core">' +
          '<span class="sheet__core-ico" aria-hidden="true">' + esc(s.icon || '•') + '</span>' +
          '<span class="sheet__core-label">' + esc(s.label) + '</span>' +
          '<span class="sheet__core-val">' + n.v + '</span>' +
          '<span class="sheet__bar"><i style="width:' + n.pct + '%"></i></span>' +
          '</div>';
      }).join('');

    var skills = (data.stats || []).filter(function (s) { return s.skill && !s.hidden; })
      .map(function (s) {
        var n = norm(s);
        return '<div class="sheet__row">' +
          '<span class="sheet__rlabel">' + esc(s.label) + '</span>' +
          '<span class="sheet__bar sheet__bar--wide"><i style="width:' + n.pct + '%"></i></span>' +
          '<span class="sheet__rval">' + n.v + '</span>' +
          '<span class="sheet__rtier">' + (s.noTier ? '' : esc(tierOf(n.v))) + '</span>' +
          '</div>';
      }).join('');

    var scales = (data.stats || []).filter(function (s) { return s.hidden; })
      .map(function (s) {
        var n = norm(s);
        return '<div class="sheet__row sheet__row--scale">' +
          '<span class="sheet__rlabel">' + esc(s.label) + '</span>' +
          '<span class="sheet__bar sheet__bar--wide"><i style="width:' + n.pct + '%"></i></span>' +
          '<span class="sheet__rword">' + esc(scaleWord(s, n.v)) + '</span>' +
          '</div>';
      }).join('');

    function section(kind, title, hint) {
      var list = (state.items || []).filter(function (id) {
        var d = itemDef(id);
        return (d && d.kind ? d.kind : 'asset') === kind;
      });
      var body = list.length
        ? '<ul class="sheet__list">' + list.map(function (id) {
            return '<li>' + esc(itemName(id)) + '</li>';
          }).join('') + '</ul>'
        : '<p class="sheet__empty">' + esc(hint) + '</p>';
      return '<h4>' + esc(title) + '</h4>' + body;
    }

    var log = state.log.slice(-12).reverse().map(function (L) {
      var sc = (data.scenes || {})[L.scene] || {};
      return '<li><b>' + esc(sc.title || L.scene) + '</b> — ' + esc(L.text) + '</li>';
    }).join('');

    openModal('Формулярный список',
      head +
      '<p class="modal__lead">' + esc(pathLabel(state.flags.path) || 'путь не избран') +
      ' · шагов ' + state.turns + ' · капитал ' + fmtMoney(state.money) + '</p>' +
      ledger +
      (core ? '<h4>Тело и дух</h4><div class="sheet__cores">' + core + '</div>' : '') +
      (skills ? '<h4>Навыки</h4><div class="sheet__rows">' + skills + '</div>' : '') +
      (scales ? '<h4>Что скрыто в сердце</h4><div class="sheet__rows">' + scales + '</div>' : '') +
      section('note', 'Записи на листе', 'чистый лист — записывать нечего') +
      section('place', 'Важные места', 'ты ещё не приметил никаких мест') +
      section('person', 'Значимые люди', 'вокруг пока нет никого близкого') +
      section('wound', 'Раны и шрамы', 'тело чисто') +
      section('asset', 'Активы', 'пока ничего') +
      '<h4>Последние решения</h4><ul class="modal__list modal__list--log">' +
      (log || '<li class="dim">пока ничего</li>') + '</ul>' +
      '<div class="modal__tools">' +
      '<button type="button" class="stamp" data-act="edit-sheet">Распределить лист героя</button>' +
      '</div>', true);

    /* графа объ имени: вписываетъ самъ игрокъ, правка уходитъ въ автосейвъ */
    var input = el.modalBody.querySelector('#sheetName');
    var btn = el.modalBody.querySelector('[data-act="write-name"]');
    function commitName() {
      var v = (input.value || '').replace(/\s+/g, ' ').trim().slice(0, 64);
      state.flags['persona.name'] = v;
      input.value = v;
      input.classList.toggle('dim', !v);
      autoSave();
      toast(v ? 'Вписано въ дѣло: ' + v : 'Имя вычеркнуто изъ дѣла');
    }
    btn.addEventListener('click', commitName);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commitName(); }
    });

    el.modalBody.querySelector('[data-act="edit-sheet"]').addEventListener('click', function () {
      openSheetSetup();
    });
  }

  /* ---------- листъ героя: сорокъ бонусныхъ пунктовъ ---------- */

  var SHEET_POOL = 40;   /* сколько пунктовъ даётся сверхъ базы */
  var SHEET_STEP = 5;    /* шагъ прибавки: попадаетъ въ пороги 50/55/60/70 */
  var SHEET_CAP = 40;    /* не больше сорока на одинъ навыкъ */

  function openSheetSetup() {
    var skills = (data.stats || []).filter(function (s) { return s.skill && !s.noTier; });
    var base = {};
    var draft = {};
    skills.forEach(function (s) {
      base[s.id] = typeof s.start === 'number' ? s.start : 40;
      var cur = state.stats[s.id];
      draft[s.id] = typeof cur === 'number' ? cur : base[s.id];
      if (draft[s.id] < base[s.id]) draft[s.id] = base[s.id];
      if (draft[s.id] > base[s.id] + SHEET_CAP) draft[s.id] = base[s.id] + SHEET_CAP;
    });

    function spent(id) { return draft[id] - base[id]; }
    function left() {
      var r = SHEET_POOL;
      skills.forEach(function (s) { r -= spent(s.id); });
      return r;
    }

    function paint() {
      var rows = skills.map(function (s) {
        return '<div class="sheet__pick">' +
          '<span class="sheet__pick-name">' + esc(s.label) + '</span>' +
          '<button type="button" class="sheet__step" data-id="' + s.id + '" data-step="-1"' +
          ' aria-label="Убавить: ' + esc(s.label) + '">−</button>' +
          '<span class="sheet__pick-val" data-val="' + s.id + '">' + draft[s.id] + '</span>' +
          '<button type="button" class="sheet__step" data-id="' + s.id + '" data-step="1"' +
          ' aria-label="Прибавить: ' + esc(s.label) + '">+</button>' +
          '</div>';
      }).join('');

      el.modalBody.innerHTML =
        '<p class="modal__lead">Каждый навык начинается с сорока. Распределите сорок бонусных пунктов — ' +
        'по пять за шаг, не более сорока на навык. Пороги в тексте: 45, 50, 55, 60, 70.</p>' +
        '<div class="sheet__pool">Осталось пунктов: <b data-left>0</b></div>' +
        '<div class="sheet__picks">' + rows + '</div>' +
        '<div class="modal__tools">' +
        '<button type="button" class="stamp stamp--solid" data-act="sheet-ok">Вписать в дело</button>' +
        '<button type="button" class="stamp" data-act="sheet-close">Позже</button>' +
        '</div>';

      var pool = el.modalBody.querySelector('.sheet__pool');
      var leftNode = el.modalBody.querySelector('[data-left]');
      var okBtn = el.modalBody.querySelector('[data-act="sheet-ok"]');

      function refresh() {
        var rest = left();
        leftNode.textContent = rest;
        pool.classList.toggle('is-done', !rest);
        okBtn.disabled = rest > 0;
        skills.forEach(function (s) {
          el.modalBody.querySelector('[data-val="' + s.id + '"]').textContent = draft[s.id];
          var pair = el.modalBody.querySelectorAll('[data-id="' + s.id + '"]');
          pair[0].disabled = spent(s.id) <= 0;
          pair[1].disabled = rest <= 0 || spent(s.id) >= SHEET_CAP;
        });
      }

      el.modalBody.querySelectorAll('[data-step]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-id');
          var step = parseInt(b.getAttribute('data-step'), 10) * SHEET_STEP;
          var next = draft[id] + step;
          if (next < base[id]) next = base[id];
          if (next > base[id] + SHEET_CAP) next = base[id] + SHEET_CAP;
          if (next - draft[id] > left()) next = draft[id] + left();
          draft[id] = next;
          refresh();
        });
      });

      el.modalBody.querySelector('[data-act="sheet-close"]').addEventListener('click', closeModal);
      okBtn.addEventListener('click', function () {
        skills.forEach(function (s) { state.stats[s.id] = draft[s.id]; });
        state.flags.sheet_done = true;
        autoSave();
        closeModal();
        renderScene();
        toast('Лист героя вписан в дело');
      });

      refresh();
    }

    openModal('Лист героя', '', false);
    paint();
  }

  function showHelp() {
    openModal('Как играть',
      '<p class="modal__lead">Выборы влияют на качества, капитал и дальнейшие дороги. ' +
      'Игра сохраняется автоматически; есть три слота и экспорт в файл.</p>' +
      '<ul class="modal__list">' +
      '<li><b>1–9</b> — выбрать вариант</li>' +
      '<li><b>Пробел</b> — пропустить печать</li>' +
      '<li><b>S</b> — сохранения, <b>D</b> — досье, <b>H</b> — помощь</li>' +
      '</ul>');
  }

  function showSettings() {
    var cur = prefs.speed;
    openModal('Настройки',
      '<p class="modal__lead">Печатная машина</p>' +
      '<div class="modal__tools">' +
      '<button type="button" class="stamp ' + (cur === 'off' ? 'is-on' : '') + '" data-speed="off">Без печати</button>' +
      '<button type="button" class="stamp ' + (cur === 'mid' ? 'is-on' : '') + '" data-speed="mid">Медленно</button>' +
      '<button type="button" class="stamp ' + (cur === 'fast' ? 'is-on' : '') + '" data-speed="fast">Быстро</button>' +
      '</div>');
    el.modalBody.querySelectorAll('[data-speed]').forEach(function (b) {
      b.addEventListener('click', function () {
        prefs.speed = b.getAttribute('data-speed');
        savePrefs();
        closeModal();
        renderScene();
      });
    });
  }

  /* ---------- извѣщенія ---------- */

  var toastTimer = null;
  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2200);
  }

  /* ---------- проверка сюжета (помощь автору) ---------- */

  function validate() {
    var scenes = data.scenes || {};
    var problems = [];
    Object.keys(scenes).forEach(function (id) {
      var sc = scenes[id];
      var targets = [];
      (sc.choices || []).forEach(function (c) {
        if (c.to) targets.push(c.to);
        (c.random || []).forEach(function (r) { targets.push(r.to); });
      });
      if (sc.next) targets.push(sc.next);
      var isEnd = !!sc.end || !targets.length;
      targets.forEach(function (t) {
        if (!scenes[t]) problems.push('Сцена «' + id + '» ведёт въ несуществующую «' + t + '»');
      });
      if (!isEnd && !sc.choices) problems.push('Сцена «' + id + '» никуда не ведёт');
    });
    if (!scenes[data.start]) problems.push('Стартовая сцена «' + data.start + '» не найдена');
    problems.forEach(function (p) { console.warn('[Судьба]', p); });
    if (problems.length) toast('Сюжет: замечаний — ' + problems.length + ' (консоль)');
  }

  /* ---------- связываніе ---------- */

  window.addEventListener('resize', fitStage);

  document.querySelectorAll('[data-menu]').forEach(function (b) {
    b.addEventListener('click', function () {
      var act = b.getAttribute('data-menu');
      if (act === 'saves') showSaves();
      if (act === 'dossier') showDossier();
      if (act === 'help') showHelp();
      if (act === 'settings') showSettings();
      if (act === 'restart') restart();
    });
  });

  el.stage.addEventListener('click', function (e) {
    if (!typing) return;
    if (e.target.closest('button')) return;
    skipTyping((data.scenes || {})[state.scene]);
  });

  el.modal.addEventListener('click', function (e) {
    if (e.target === el.modal || e.target.closest('[data-close]')) closeModal();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.modal.hidden) { closeModal(); return; }
    if (!el.modal.hidden) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = (e.key || '').toLowerCase();
    if (k === 's') { showSaves(); return; }
    if (k === 'd') { showDossier(); return; }
    if (k === 'h') { showHelp(); return; }
    if (e.key === 'Enter' && typing) {
      skipTyping((data.scenes || {})[state.scene]);
      return;
    }
    if (!typing && e.key >= '1' && e.key <= '9') {
      var btns = el.choices.querySelectorAll('.choice:not(:disabled)');
      var target = btns[parseInt(e.key, 10) - 1];
      if (target) target.click();
    }
  });

  /* ---------- старт ---------- */

  validate();

  var auto = readJSON(AUTO_KEY);
  if (auto && auto.state && auto.state.scene && (data.scenes || {})[auto.state.scene]) {
    state = normalizeState(auto.state);
    renderScene();
    toast('Черновик восстановлен: ' + ((data.scenes || {})[state.scene] || {}).title);
    /* если страницу обновили до распределения листа — вернуть его, иначе пролог непроходим */
    if (!state.flags.sheet_done && state.turns <= 1) openSheetSetup();
  } else {
    state = null;
    showMenu();
  }
})();
