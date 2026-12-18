/* =========================================================
   سكينة | SAKINAH — app logic (vanilla JS, offline-first)
   ========================================================= */
(function () {
  'use strict';

  var D = window.SAKINAH_DATA;
  var KEY = 'sakinah.v1';
  var SECTIONS = ['morning', 'evening', 'prayer', 'sleep'];
  var SECTION_LABEL = {
    morning: 'أذكار الصباح',
    evening: 'أذكار المساء',
    prayer: 'أذكار بعد الصلاة',
    sleep: 'أذكار النوم'
  };
  var WEIGHTS = { morning: 30, evening: 30, prayer: 20, sleep: 10, tasbeeh: 10 };
  var TASBEEH_DAY_GOAL = 100;

  var DHIKR = [
    { id: 'subhan', t: 'سُبْحَانَ اللَّهِ' },
    { id: 'hamd', t: 'الْحَمْدُ لِلَّهِ' },
    { id: 'akbar', t: 'اللَّهُ أَكْبَرُ' },
    { id: 'tahlil', t: 'لَا إِلَهَ إِلَّا اللَّهُ' },
    { id: 'istighfar', t: 'أَسْتَغْفِرُ اللَّهَ' },
    { id: 'subhanhamd', t: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ' },
    { id: 'salawat', t: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ' },
    { id: 'hawqala', t: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ' }
  ];

  /* ---------------- utils ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  /* All numbers render as Western digits (0-9): unambiguous in every font,
     and never re-ordered into another numbering system by a locale. */
  function ar(n) { return String(n); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  /* Search must match the way people type: no diacritics, any alef/ya/ta-marbuta form. */
  function normAr(t) {
    return String(t)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u200C-\u200F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }

  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }

  /* ---------------- state ---------------- */
  var state;

  function freshDay() {
    return { date: todayKey(), done: { morning: [], evening: [], prayer: [], sleep: [] }, counts: {}, tasbeeh: {} };
  }

  function defaults() {
    return {
      v: 1,
      theme: 'light',
      verse: 0, verseDay: '',
      hadith: 0, hadithDay: '',
      day: freshDay(),
      tasbeeh: { dhikr: 0, goal: 33, counts: {} },
      favs: [],
      salawat: { on: false, every: 5, last: 0 },
      history: []
    };
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    var s = defaults();
    if (raw) {
      try {
        var p = JSON.parse(raw);
        for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) s[k] = p[k];
      } catch (e) {}
    }
    // make sure the shape is whole even after an older version
    s.day = s.day || freshDay();
    s.day.done = s.day.done || { morning: [], evening: [], prayer: [], sleep: [] };
    s.day.counts = s.day.counts || {};
    s.day.tasbeeh = s.day.tasbeeh || {};
    SECTIONS.forEach(function (k) { if (!Array.isArray(s.day.done[k])) s.day.done[k] = []; });
    s.tasbeeh = s.tasbeeh || { dhikr: 0, goal: 33, counts: {} };
    s.tasbeeh.counts = s.tasbeeh.counts || {};
    s.favs = s.favs || [];
    s.salawat = s.salawat || { on: false, every: 5, last: 0 };
    s.history = s.history || [];
    return s;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function rollDay() {
    if (state.day.date === todayKey()) return false;
    var prev = state.day;
    var pct = computeProgress(prev);
    state.history.push({ date: prev.date, pct: pct });
    if (state.history.length > 30) state.history = state.history.slice(-30);
    state.day = freshDay();
    save();
    return true;
  }

  /* ---------------- progress ---------------- */
  function doneCount(section, day) {
    var d = day || state.day;
    return (d.done[section] || []).length;
  }

  function tasbeehTotal(day) {
    var d = (day || state.day).tasbeeh || {};
    var t = 0;
    for (var k in d) t += d[k] || 0;
    return t;
  }

  function computeProgress(day) {
    var total = 0;
    SECTIONS.forEach(function (s) {
      var n = D.adhkar[s].length;
      total += WEIGHTS[s] * (Math.min(doneCount(s, day), n) / n);
    });
    total += WEIGHTS.tasbeeh * Math.min(tasbeehTotal(day) / TASBEEH_DAY_GOAL, 1);
    return Math.round(total);
  }

  function totals() {
    var items = 0, done = 0;
    SECTIONS.forEach(function (s) {
      items += D.adhkar[s].length;
      done += Math.min(doneCount(s), D.adhkar[s].length);
    });
    var tDone = tasbeehTotal() >= TASBEEH_DAY_GOAL ? 1 : 0;
    return { items: items + 1, done: done + tDone };
  }

  /* ---------------- theme ---------------- */
  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    var btn = $('#themeToggle');
    if (btn) btn.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
    var dark = $('#darkToggle');
    if (dark) dark.checked = t === 'dark';
    var m = document.querySelector('meta[name="theme-color"]:not([media])');
    if (m) m.setAttribute('content', t === 'dark' ? '#0b1a16' : '#0f2f27');
    var ic = document.getElementById('themeIcon');
    if (ic) ic.setAttribute('d', t === 'dark'
      ? 'M12 5V2M12 22v-3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z'
      : 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z');
    save();
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    buzz(6);
  }

  /* ---------------- hijri date ---------------- */
  function hijriToday() {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura-nu-latn', {
        day: 'numeric', month: 'long', year: 'numeric'
      }).format(new Date()) + ' هـ';
    } catch (e) {
      return '';
    }
  }

  function greet() {
    var h = new Date().getHours();
    if (h < 5) return 'طاب سحرك';
    if (h < 12) return 'صباح الخير';
    if (h < 17) return 'طاب نهارك';
    if (h < 20) return 'مساء الخير';
    return 'طاب مساؤك';
  }

  /* ---------------- verse + hadith ---------------- */
  function renderVerse() {
    var v = D.verses[state.verse % D.verses.length];
    $('#dailyVerse').textContent = v.text;
    var ref = 'سورة ' + surahName(v.s) + ' — الآية ' + ar(v.a) + (v.a2 ? ' و' + ar(v.a2) : '');
    $('#verseSource').textContent = ref;
  }

  function surahName(n) {
    var names = {
      1: 'الفاتحة', 2: 'البقرة', 3: 'آل عمران', 13: 'الرعد', 39: 'الزمر', 40: 'غافر',
      50: 'ق', 65: 'الطلاق', 93: 'الضحى', 94: 'الشرح'
    };
    return names[n] || ('رقم ' + ar(n));
  }

  function renderHadith() {
    var h = D.hadiths[state.hadith % D.hadiths.length];
    $('#dailyHadith').textContent = '«' + h.text + '»';
    $('#hadithSource').textContent = h.book + ' ' + h.num + ' • ' + h.chapter + ' • ' + h.grade;
  }

  function nextVerse() {
    state.verse = (state.verse + 1) % D.verses.length;
    state.verseDay = todayKey();
    save(); renderVerse(); buzz(6);
  }

  function nextHadith() {
    state.hadith = (state.hadith + 1) % D.hadiths.length;
    state.hadithDay = todayKey();
    save(); renderHadith(); buzz(6);
  }

  function rotateDaily() {
    var t = todayKey();
    if (state.verseDay !== t) { state.verse = (state.verse + 1) % D.verses.length; state.verseDay = t; }
    if (state.hadithDay !== t) { state.hadith = (state.hadith + 1) % D.hadiths.length; state.hadithDay = t; }
    save();
  }

  /* ---------------- salawat reminder ---------------- */
  var salawatTimer = null;

  function salawatTick() {
    var s = state.salawat;
    if (!s.on) return;
    var now = Date.now();
    if (now - (s.last || 0) >= s.every * 60000) {
      s.last = now; save();
      toast('اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ');
      buzz([12, 60, 12]);
      var b = $('#salawatBanner');
      if (b) { b.style.transform = 'scale(1.015)'; setTimeout(function () { b.style.transform = ''; }, 220); }
    }
  }

  function startSalawat() {
    stopSalawat();
    if (!state.salawat.on) return;
    salawatTimer = setInterval(salawatTick, 20000);
  }
  function stopSalawat() { if (salawatTimer) { clearInterval(salawatTimer); salawatTimer = null; } }

  function renderSalawat() {
    var s = state.salawat;
    var banner = $('#salawatBanner');
    if (!banner) return;
    banner.hidden = !s.on;
    $('#salawatHint').textContent = 'تذكير لطيف كل ' + (s.every === 1 ? 'دقيقة' : ar(s.every) + ' دقائق');
    var tg = $('#salawatToggle');
    if (tg) tg.checked = !!s.on;
    var sel = $('#salawatEvery');
    if (sel) sel.value = String(s.every);
  }

  /* ---------------- adhkar ---------------- */
  var currentTab = 'morning';
  var query = '';

  function allItems() {
    var out = [];
    SECTIONS.forEach(function (s) {
      D.adhkar[s].forEach(function (it) { out.push({ section: s, item: it }); });
    });
    return out;
  }

  function keyOf(section, id) { return section + ':' + id; }
  function isDone(section, id) { return (state.day.done[section] || []).indexOf(id) >= 0; }
  function countOf(section, id) { return state.day.counts[keyOf(section, id)] || 0; }

  function setDone(section, id, on) {
    var arr = state.day.done[section] || (state.day.done[section] = []);
    var i = arr.indexOf(id);
    if (on && i < 0) arr.push(id);
    if (!on && i >= 0) arr.splice(i, 1);
  }

  function renderAdhkar() {
    var list = $('#adhkarList');
    if (!list) return;
    list.innerHTML = '';

    var items;
    if (query) {
      var q = normAr(query);
      items = allItems().filter(function (x) { return normAr(x.item.text).indexOf(q) >= 0; });
    } else if (currentTab === 'favourites') {
      items = allItems().filter(function (x) { return state.favs.indexOf(keyOf(x.section, x.item.id)) >= 0; });
    } else {
      items = (D.adhkar[currentTab] || []).map(function (it) { return { section: currentTab, item: it }; });
    }

    var doneN = items.filter(function (x) { return isDone(x.section, x.item.id); }).length;
    var counterEl = $('#adhkarCount');
    if (counterEl) {
      counterEl.textContent = items.length
        ? ar(doneN) + ' من ' + ar(items.length) + ' مكتمل'
        : '';
    }
    var markAll = $('#markAll');
    if (markAll) markAll.style.display = (query || currentTab === 'favourites') ? 'none' : '';

    if (!items.length) {
      list.appendChild(el('p', 'no-results', query ? 'لا يوجد ذكر مطابق لبحثك.' : 'لا توجد أذكار في المفضلة بعد — اضغط ★ على أي ذكر.'));
      return;
    }

    items.forEach(function (x) {
      var it = x.item, sec = x.section;
      var card = el('article', 'dhikr-card');
      card.dataset.section = sec;
      card.dataset.id = it.id;
      if (isDone(sec, it.id)) card.classList.add('is-done');

      var top = el('div', 'dhikr-top');
      var tags = el('div', 'dhikr-tags');
      tags.appendChild(el('span', 'tag', '×' + ar(it.repeat)));
      if (query || currentTab === 'favourites') {
        tags.appendChild(el('span', 'tag ghost', SECTION_LABEL[sec]));
      }
      top.appendChild(tags);

      var fav = el('button', 'fav-btn' + (state.favs.indexOf(keyOf(sec, it.id)) >= 0 ? ' is-on' : ''), '★');
      fav.setAttribute('aria-label', 'إضافة إلى المفضلة');
      fav.setAttribute('aria-pressed', state.favs.indexOf(keyOf(sec, it.id)) >= 0 ? 'true' : 'false');
      fav.addEventListener('click', function () {
        var k = keyOf(sec, it.id), i = state.favs.indexOf(k);
        if (i >= 0) state.favs.splice(i, 1); else state.favs.push(k);
        save();
        if (currentTab === 'favourites' && !query) renderAdhkar();
        else {
          fav.classList.toggle('is-on', state.favs.indexOf(k) >= 0);
          fav.setAttribute('aria-pressed', state.favs.indexOf(k) >= 0 ? 'true' : 'false');
        }
        buzz(6);
      });
      top.appendChild(fav);
      card.appendChild(top);

      card.appendChild(el('p', 'dhikr-text', it.text));

      var foot = el('div', 'dhikr-foot');
      var refTxt = it.ref
        ? (it.ref.indexOf('القرآن') === 0 ? it.ref : 'رواه ' + it.ref)
        : 'حصن المسلم — أذكار الصباح والمساء';
      foot.appendChild(el('span', 'dhikr-ref', refTxt));

      var done = isDone(sec, it.id);

      if (it.repeat <= 1) {
        var pill = el('button', 'done-pill' + (done ? ' is-done' : ''), done ? '✓ تم' : 'تم');
        pill.setAttribute('aria-pressed', done ? 'true' : 'false');
        pill.addEventListener('click', function () {
          var on = !isDone(sec, it.id);
          setDone(sec, it.id, on);
          state.day.counts[keyOf(sec, it.id)] = on ? 1 : 0;
          save();
          if (on) { buzz([10, 40, 10]); toast('تمّ بحمد الله'); } else buzz(6);
          renderAdhkar(); refreshProgress();
        });
        foot.appendChild(pill);
      } else {
        var counter = el('div', 'counter' + (done ? ' done' : ''));
        var num = el('span', 'counter-num', done ? '✓' : ar(countOf(sec, it.id)) + '/' + ar(it.repeat));
        var btn = el('button', 'counter-btn', done ? '↺' : '+');
        btn.setAttribute('aria-label', done ? 'إلغاء الإتمام' : 'عدّ');
        btn.addEventListener('click', function () {
          var c = countOf(sec, it.id);
          if (isDone(sec, it.id)) {
            state.day.counts[keyOf(sec, it.id)] = 0;
            setDone(sec, it.id, false);
            buzz(6);
          } else {
            c += 1;
            state.day.counts[keyOf(sec, it.id)] = c;
            if (c >= it.repeat) {
              setDone(sec, it.id, true);
              buzz([10, 40, 10]);
              toast('تمّ بحمد الله');
            } else {
              buzz(6);
            }
          }
          save();
          renderAdhkar();
          refreshProgress();
        });
        counter.appendChild(num);
        counter.appendChild(btn);
        foot.appendChild(counter);
      }
      card.appendChild(foot);
      list.appendChild(card);
    });
  }

  function markAllDone() {
    if (currentTab === 'favourites' || query) return;
    var items = D.adhkar[currentTab] || [];
    var allDone = items.every(function (it) { return isDone(currentTab, it.id); });
    items.forEach(function (it) {
      setDone(currentTab, it.id, !allDone);
      state.day.counts[keyOf(currentTab, it.id)] = allDone ? 0 : it.repeat;
    });
    save(); renderAdhkar(); refreshProgress();
    toast(allDone ? 'تم إلغاء التعليم' : 'تم تعليم ' + ar(items.length) + ' ذكرًا');
  }

  function setTab(tab) {
    currentTab = tab;
    $$('.tab').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    renderAdhkar();
  }

  /* ---------------- tasbeeh ---------------- */
  function tasbeehCount() {
    var d = DHIKR[state.tasbeeh.dhikr] || DHIKR[0];
    return state.tasbeeh.counts[d.id] || 0;
  }

  function renderTasbeeh() {
    var chips = $('#dhikrChips');
    if (chips) {
      chips.innerHTML = '';
      DHIKR.forEach(function (d, i) {
        var b = el('button', 'dhikr-chip' + (i === state.tasbeeh.dhikr ? ' is-active' : ''), d.t);
        b.setAttribute('role', 'tab');
        b.addEventListener('click', function () {
          state.tasbeeh.dhikr = i; save(); renderTasbeeh(); buzz(6);
        });
        chips.appendChild(b);
      });
    }
    var d = DHIKR[state.tasbeeh.dhikr] || DHIKR[0];
    var c = tasbeehCount();
    var goal = state.tasbeeh.goal || 33;
    var label = $('#tasbeehLabel');
    if (label) label.textContent = d.t;
    var cnt = $('#tasbeehCount');
    if (cnt) cnt.textContent = ar(c);
    var gt = $('#tasbeehGoalText');
    if (gt) gt.textContent = 'من ' + ar(goal);
    var bar = $('#tasbeehBar');
    if (bar) bar.style.width = Math.min(100, (c / goal) * 100) + '%';
    var btn = $('#tasbeehTap');
    if (btn) btn.classList.toggle('is-goal', c >= goal && goal > 0);
    $$('#goalChips button').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.dataset.goal) === goal);
    });
    renderHistory();
  }

  function renderHistory() {
    var ul = $('#tasbeehHistory');
    if (!ul) return;
    ul.innerHTML = '';
    var rows = DHIKR.map(function (d) { return { d: d, n: state.day.tasbeeh[d.id] || 0 }; })
      .filter(function (r) { return r.n > 0; })
      .sort(function (a, b) { return b.n - a.n; });
    if (!rows.length) {
      ul.appendChild(el('li', 'empty', 'لم تسبّح اليوم بعد.'));
    } else {
      rows.forEach(function (r) {
        var li = el('li');
        li.appendChild(el('span', 'h-name', r.d.t));
        li.appendChild(el('span', 'h-count', ar(r.n)));
        ul.appendChild(li);
      });
    }
    var tot = $('#tasbeehTotal');
    if (tot) tot.textContent = 'إجمالي اليوم: ' + ar(tasbeehTotal()) + ' من ' + ar(TASBEEH_DAY_GOAL);
  }

  function tapTasbeeh() {
    var d = DHIKR[state.tasbeeh.dhikr] || DHIKR[0];
    var c = (state.tasbeeh.counts[d.id] || 0) + 1;
    state.tasbeeh.counts[d.id] = c;
    state.day.tasbeeh[d.id] = (state.day.tasbeeh[d.id] || 0) + 1;
    save();
    var cnt = $('#tasbeehCount');
    if (cnt) cnt.textContent = ar(c);
    var goal = state.tasbeeh.goal || 33;
    var bar = $('#tasbeehBar');
    if (bar) bar.style.width = Math.min(100, (c / goal) * 100) + '%';
    var btn = $('#tasbeehTap');
    if (btn) btn.classList.toggle('is-goal', c >= goal);
    if (c === goal) { toast('بلغت هدفك: ' + ar(goal) + ' — تقبّل الله'); buzz([14, 60, 14, 60, 14]); }
    else buzz(6);
    renderHistory();
    refreshProgress();
  }

  /* ---------------- quran ---------------- */
  function renderSurahs() {
    var list = $('#surahList');
    if (!list) return;
    list.innerHTML = '';
    D.surahs.forEach(function (s) {
      var b = el('button', 'surah-card');
      var right = el('div');
      right.appendChild(el('div', 's-name', 'سورة ' + s.name));
      right.appendChild(el('div', 's-meta', ar(s.ayat.length) + ' آيات'));
      b.appendChild(right);
      b.appendChild(el('span', 'surah-num', ar(s.n)));
      b.addEventListener('click', function () { openReader(s); });
      list.appendChild(b);
    });
  }

  function openReader(s) {
    var r = $('#reader');
    $('#readerTitle').textContent = 'سورة ' + s.name;
    var body = $('#readerBody');
    body.innerHTML = '';
    if (s.basmala) body.appendChild(el('div', 'reader-basmala', 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'));
    s.ayat.forEach(function (a) {
      var row = el('div', 'reader-ayah');
      row.appendChild(el('span', 'ayah-num', ar(a.n)));
      row.appendChild(el('span', '', a.text));
      body.appendChild(row);
    });
    r.hidden = false;
    body.scrollTop = 0;
  }

  function closeReader() { $('#reader').hidden = true; }

  /* ---------------- progress page ---------------- */
  function refreshProgress() {
    var pct = computeProgress();
    var t = totals();

    var hp = $('#homePercent'); if (hp) hp.textContent = ar(pct) + '٪';
    var hb = $('#homeBar'); if (hb) hb.style.width = pct + '%';
    var hr = $('#homeRingFg'); if (hr) hr.style.strokeDashoffset = String(113 - (113 * pct) / 100);
    var hd = $('#homeDone'); if (hd) hd.textContent = ar(t.done) + ' مكتمل';
    var hl = $('#homeLeft'); if (hl) hl.textContent = ar(t.items - t.done) + ' متبقٍ';
    var cap = $('#progressCaption');
    if (cap) cap.textContent = pct >= 100 ? 'أتممت وردك اليوم — تقبّل الله' : (pct >= 50 ? 'أحسنت، أكمل وردك' : 'كل خطوة صغيرة لها قيمة');

    var pp = $('#pagePercent'); if (pp) pp.textContent = ar(pct) + '٪';
    var pr = $('#pageRingFg'); if (pr) pr.style.strokeDashoffset = String(113 - (113 * pct) / 100);
    var st = $('#summaryTitle');
    if (st) st.textContent = pct >= 100 ? 'يوم كامل بإذن الله' : (pct === 0 ? 'لنبدأ' : 'أنت في الطريق');
    var sl = $('#summaryLine');
    if (sl) sl.textContent = ar(t.done) + ' من ' + ar(t.items) + ' خطوة اليوم';
    var pd = $('#progressDate');
    if (pd) pd.textContent = hijriToday();

    var bars = $('#sectionBars');
    if (bars) {
      bars.innerHTML = '';
      SECTIONS.forEach(function (s) {
        var n = D.adhkar[s].length, d = Math.min(doneCount(s), n);
        var wrap = el('div', 'section-bar');
        var top = el('div', 'sb-top');
        top.appendChild(el('b', '', SECTION_LABEL[s]));
        top.appendChild(el('span', 'sb-count', ar(d) + ' / ' + ar(n)));
        wrap.appendChild(top);
        var bar = el('div', 'bar');
        var i = el('i');
        i.style.width = (n ? (d / n) * 100 : 0) + '%';
        bar.appendChild(i);
        wrap.appendChild(bar);
        bars.appendChild(wrap);
      });
      var wrapT = el('div', 'section-bar');
      var topT = el('div', 'sb-top');
      topT.appendChild(el('b', '', 'المسبحة'));
      topT.appendChild(el('span', 'sb-count', ar(Math.min(tasbeehTotal(), TASBEEH_DAY_GOAL)) + ' / ' + ar(TASBEEH_DAY_GOAL)));
      wrapT.appendChild(topT);
      var barT = el('div', 'bar');
      var iT = el('i');
      iT.style.width = Math.min(100, (tasbeehTotal() / TASBEEH_DAY_GOAL) * 100) + '%';
      barT.appendChild(iT);
      wrapT.appendChild(barT);
      bars.appendChild(wrapT);
    }

    var qm = $('#qMorning'); if (qm) qm.textContent = ar(Math.min(doneCount('morning'), D.adhkar.morning.length)) + ' من ' + ar(D.adhkar.morning.length);
    var qe = $('#qEvening'); if (qe) qe.textContent = ar(Math.min(doneCount('evening'), D.adhkar.evening.length)) + ' من ' + ar(D.adhkar.evening.length);
    var qt = $('#qTasbeeh'); if (qt) qt.textContent = ar(tasbeehTotal()) + ' تسبيحة اليوم';
  }

  function renderSources() {
    var ul = $('#sourcesList');
    if (!ul) return;
    ul.innerHTML = '';
    D.sources.forEach(function (s) {
      var li = el('li');
      li.appendChild(el('b', '', s.name));
      li.appendChild(el('span', 'muted small', s.detail));
      var a = el('a', '', s.url.replace(/^https?:\/\//, ''));
      a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.appendChild(a);
      ul.appendChild(li);
    });
  }

  /* ---------------- ad slots (empty on purpose) ----------------
     Two slots exist: [data-ad-slot="home-banner"] and
     [data-ad-slot="adhkar-banner"]. They are 100px tall, full width,
     and reserve their space so switching ads on does not shift layout.
     Nothing is loaded today. To wire a route in later, set
     window.SAKINAH_ADS.mode to 'adsense' or 'admob' and fill in the
     branch below — no other file needs to change.
  ------------------------------------------------------------- */
  window.SAKINAH_ADS = window.SAKINAH_ADS || { mode: 'none' };

  function renderAdSlots() {
    var slots = $$('.ad-slot');
    slots.forEach(function (slot) {
      slot.innerHTML = '';
      slot.dataset.mode = window.SAKINAH_ADS.mode;
      if (window.SAKINAH_ADS.mode === 'none') {
        var ph = el('span', '', 'مساحة إعلان');
        slot.appendChild(ph);
        return;
      }
      if (window.SAKINAH_ADS.mode === 'adsense') {
        // web ads: insert the <ins class="adsbygoogle"> unit here once the
        // domain is approved; e.g. AdSense responsive unit per slot id.
        return;
      }
      if (window.SAKINAH_ADS.mode === 'admob') {
        // in-app ads: native bridge only exists in a store build.
        return;
      }
    });
  }

  /* ---------------- router ---------------- */
  var VIEWS = ['home', 'adhkar', 'tasbeeh', 'quran', 'progress'];

  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);
    var view = VIEWS.indexOf(parts[0]) >= 0 ? parts[0] : 'home';
    return { view: view, tab: parts[1] || '' };
  }

  function showView(view, tab) {
    if (VIEWS.indexOf(view) < 0) view = 'home';
    $$('.view').forEach(function (v) {
      v.classList.toggle('is-active', v.id === 'view-' + view);
    });
    $$('.tab-item').forEach(function (b) {
      var on = b.dataset.nav === view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (view === 'adhkar' && tab && tab !== currentTab) setTab(tab);
    window.scrollTo(0, 0);
    if (view === 'progress') refreshProgress();
  }

  function navigate(view, tab) {
    var hash = '#/' + view + (tab ? '/' + tab : '');
    if (location.hash === hash) showView(view, tab);
    else location.hash = hash;
  }

  /* ---------------- events ---------------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var nav = e.target.closest('[data-nav]');
      if (nav) {
        e.preventDefault();
        navigate(nav.dataset.nav, nav.dataset.tab || '');
        buzz(5);
      }
    });

    $('#themeToggle').addEventListener('click', toggleTheme);
    $('#nextVerse').addEventListener('click', nextVerse);
    $('#nextHadith').addEventListener('click', nextHadith);

    $('#salawatNow').addEventListener('click', function () {
      toast('اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ');
      buzz([10, 40, 10]);
    });
    $('#salawatStop').addEventListener('click', function () {
      state.salawat.on = false; save(); renderSalawat(); stopSalawat();
      toast('تم إيقاف التذكير');
    });
    $('#salawatToggle').addEventListener('change', function (e) {
      state.salawat.on = e.target.checked;
      state.salawat.last = Date.now();
      save(); renderSalawat();
      if (state.salawat.on) { startSalawat(); toast('تم تشغيل التذكير'); }
      else { stopSalawat(); toast('تم إيقاف التذكير'); }
    });
    $('#salawatEvery').addEventListener('change', function (e) {
      state.salawat.every = Number(e.target.value) || 5;
      state.salawat.last = Date.now();
      save(); renderSalawat();
    });
    $('#darkToggle').addEventListener('change', function (e) {
      applyTheme(e.target.checked ? 'dark' : 'light');
    });

    $('#resetDay').addEventListener('click', function () {
      state.day = freshDay();
      save();
      renderAdhkar(); renderTasbeeh(); refreshProgress();
      toast('بدأت يومًا جديدًا — وفقك الله');
      buzz(10);
    });

    var search = $('#adhkarSearch');
    search.addEventListener('input', function () {
      query = search.value;
      $('#searchClear').hidden = !query;
      renderAdhkar();
    });
    $('#searchClear').addEventListener('click', function () {
      query = ''; search.value = ''; $('#searchClear').hidden = true; renderAdhkar(); search.focus();
    });

    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); buzz(5); });
    });

    $('#markAll').addEventListener('click', markAllDone);
    $('#tasbeehTap').addEventListener('click', tapTasbeeh);

    $$('#goalChips button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.tasbeeh.goal = Number(b.dataset.goal);
        save(); renderTasbeeh(); buzz(6);
      });
    });

    $('#tasbeehReset').addEventListener('click', function () {
      var d = DHIKR[state.tasbeeh.dhikr] || DHIKR[0];
      state.tasbeeh.counts[d.id] = 0;
      save(); renderTasbeeh(); toast('تم تصفير العدّاد'); buzz(8);
    });

    $('#readerClose').addEventListener('click', closeReader);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeReader();
    });

    window.addEventListener('hashchange', function () {
      var p = parseHash();
      showView(p.view, p.tab);
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        if (rollDay()) { rotateDaily(); renderAdhkar(); renderTasbeeh(); }
        refreshProgress();
      }
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    state = load();
    rollDay();
    rotateDaily();
    applyTheme(state.theme || 'light');

    var hd = $('#hijriDate');
    if (hd) hd.textContent = hijriToday();

    var hero = $('#heroLine');
    var h = new Date().getHours();
    if (hero) {
      hero.textContent = h < 12
        ? 'ابدأ صباحك بذكر الله، واجعل قلبك مطمئنًا.'
        : (h < 18 ? 'خذ نفسًا، واذكر الله بين مشاغل يومك.' : 'اختم يومك بالأذكار، واهدأ قبل النوم.');
    }

    renderVerse();
    renderHadith();
    renderSalawat();
    renderAdhkar();
    renderTasbeeh();
    renderSurahs();
    renderSources();
    refreshProgress();
    renderAdSlots();
    bind();
    startSalawat();

    var p = parseHash();
    showView(p.view, p.tab);
    if (!location.hash) location.replace('#/home');

    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
