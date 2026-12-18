/* إعلانات أدسنس — تحميل الوحدات وإخفاء المكان لو مفيش إعلان.
   لو مفيش رقم وحدة إعلانية في window.__ADS.slots (في الهيد)، الأماكن مخفية تمامًا وارتفاعها صفر.
   لفحص الشكل: زوّد ?ads=debug في اللينك. */
(function () {
  'use strict';
  var CFG = window.__ADS || { slots: {} };
  var slots = [].slice.call(document.querySelectorAll('.ad-slot'));
  var debug = /[?&]ads=debug/.test(location.search);

  function collapse(el) { el.classList.add('is-empty'); }

  slots.forEach(function (el) {
    var key = el.getAttribute('data-ad-slot');
    var unit = CFG.slots ? CFG.slots[key] : '';
    var ins = el.querySelector('ins.adsbygoogle');

    if (debug) return;
    if (!unit || !ins) { collapse(el); return; }

    ins.setAttribute('data-ad-slot', unit);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) { collapse(el); return; }

    var settled = false;
    var obs = new MutationObserver(function () {
      var st = ins.getAttribute('data-ad-status');
      if (st === 'filled') { settled = true; obs.disconnect(); }
      else if (st === 'unfilled') { settled = true; collapse(el); obs.disconnect(); }
    });
    obs.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });

    setTimeout(function () {
      if (settled) return;
      if (!ins.getAttribute('data-ad-status') && ins.offsetHeight === 0) collapse(el);
    }, 8000);
  });
})();
