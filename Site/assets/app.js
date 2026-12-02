/* Нуворишъ — Ведомости Тихоокеанского края: поведение страницы */
(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. Тень у прилипающей шапки ---------- */
  var topbar = document.querySelector('.topbar');
  var ticking = false;

  function onScroll() {
    if (ticking || !topbar) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      topbar.classList.toggle('is-scrolled', window.scrollY > 24);
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- 2. Появление блоков ---------- */
  var revealItems = Array.prototype.slice.call(document.querySelectorAll('.reveal'));

  if (!('IntersectionObserver' in window) || reduceMotion) {
    revealItems.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.06 });

    revealItems.forEach(function (el) { io.observe(el); });
  }

  /* ---------- 3. Лестница чинов ---------- */
  var nodes = Array.prototype.slice.call(document.querySelectorAll('.ladder__node'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.ladder__panel'));

  function selectStep(index) {
    nodes.forEach(function (node, i) {
      var active = i === index;
      node.classList.toggle('is-active', active);
      node.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panels.forEach(function (panel, i) {
      var active = i === index;
      panel.classList.toggle('is-active', active);
      if (active) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', '');
      }
    });
  }

  nodes.forEach(function (node) {
    node.addEventListener('click', function () {
      selectStep(parseInt(node.dataset.step, 10));
    });
    node.addEventListener('keydown', function (event) {
      var current = parseInt(node.dataset.step, 10);
      var next = null;
      if (event.key === 'ArrowRight') next = Math.min(current + 1, nodes.length - 1);
      if (event.key === 'ArrowLeft') next = Math.max(current - 1, 0);
      if (next !== null) {
        event.preventDefault();
        selectStep(next);
        nodes[next].focus();
      }
    });
  });

  /* ---------- 4. Телеграф: лампа разряда ---------- */
  var lamp = document.querySelector('.wire__lamp');
  var wireTrack = document.querySelector('.wire__track');
  if (lamp && wireTrack && !reduceMotion) {
    wireTrack.addEventListener('animationiteration', function () {
      lamp.style.animation = 'none';
      void lamp.offsetWidth;
      lamp.style.animation = '';
    });
  }

  /* ---------- 5. Бланк подписки ---------- */
  var form = document.getElementById('joinForm');
  var note = document.getElementById('joinNote');

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var input = form.querySelector('input');
      var value = input.value.trim();
      var valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

      if (!valid) {
        note.textContent = 'Проверьте адрес — весть должна найти адресата.';
        note.classList.remove('is-ok');
        input.focus();
        return;
      }

      note.textContent = 'Записано. Весть придёт, когда откроется набор в первый сезон.';
      note.classList.add('is-ok');
      form.reset();
    });
  }

  /* ---------- 6. Плавная прокрутка с учётом прилипающей шапки ---------- */
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var id = link.getAttribute('href');
      if (id.length < 2) return;
      var target = document.querySelector(id);
      if (!target) return;

      event.preventDefault();
      var offset = topbar ? topbar.offsetHeight + 10 : 8;
      var top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(top, 0), behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });
})();
