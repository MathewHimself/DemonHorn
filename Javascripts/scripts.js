/* Кернунн — скрипты страницы. Подключается в конце <body>, DOM уже готов. */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (n) => Math.min(1, Math.max(0, n));

  // ---------- Появление при прокрутке ----------
  const revealTargets = [...document.querySelectorAll('.reveal, .concept__ogham')];
  const onReveal = (el) => {
    el.classList.add('is-visible');
    // шкалы стадии зажигаются, когда стадия появилась
    el.querySelectorAll('.scale__bars').forEach((bars) => {
      const n = Number(bars.dataset.value) || 0;
      [...bars.children].forEach((bar, i) => bar.classList.toggle('is-on', i < n));
    });
  };

  // У огама FERG длина каждой черты = 1, чтобы прочерчивать её через dashoffset
  document.querySelectorAll('.concept__ogham path, .stele__crack path')
    .forEach((p) => p.setAttribute('pathLength', '1'));

  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        onReveal(entry.target);
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach(onReveal);
  }

  // ---------- 1. Касание рога ----------
  const horn = document.querySelector('.hero__horn');
  const touch = document.querySelector('.hero__touch');
  if (horn && touch) {
    let timer = 0;
    horn.addEventListener('click', () => {
      horn.classList.remove('is-touched');
      void horn.offsetWidth; // перезапуск анимации при повторном касании
      horn.classList.add('is-touched');
      touch.textContent = 'гнев принят';
      touch.classList.add('is-angry');
      clearTimeout(timer);
      timer = setTimeout(() => {
        horn.classList.remove('is-touched');
        touch.textContent = 'коснитесь';
        touch.classList.remove('is-angry');
      }, 2200);
    });
  }

  // ---------- 4. Вкладки «куда перенаправить гнев» ----------
  // Перед каждым рельефом играет загрузка — гифка со змеёй целиком, от первого
  // кадра до последнего (3,3 с, ускорена в 1,5 раза). Когда она доиграла,
  // змея гаснет и проступает рельеф.
  // Чтобы гифка каждый раз шла с начала, картинка создаётся заново
  // с новым адресом: у одной и той же картинки браузер продолжает анимацию.
  const tabs = [...document.querySelectorAll('.exchange__tab')];
  const art = document.querySelector('.exchange__art');
  const SNAKE_MS = 3450; // длина гифки 3,32 с + запас, чтобы последний кадр точно успел

  let snakeEl = art?.querySelector('.exchange__snake') || null;
  const snakeSrc = snakeEl?.getAttribute('src') || '';
  let snakeBlob = null;
  let snakeUrl = '';
  let playId = 0;
  let timer = 0;

  const snakeReady = snakeSrc
    ? fetch(snakeSrc).then((r) => (r.ok ? r.blob() : null)).then((b) => { snakeBlob = b; }).catch(() => {})
    : Promise.resolve();

  const freshSnakeUrl = () => {
    if (snakeBlob) {
      const old = snakeUrl;
      snakeUrl = URL.createObjectURL(snakeBlob);
      if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
      return snakeUrl;
    }
    return `${snakeSrc}?play=${playId}`; // запасной путь: новый адрес — новая анимация
  };

  const playLoader = () => {
    if (!art || !snakeEl) return;
    clearTimeout(timer);
    art.classList.remove('is-ready');
    if (reduce) { art.classList.add('is-ready'); return; }

    const id = ++playId;
    art.classList.remove('is-snake');
    const img = new Image();
    img.className = 'exchange__snake';
    img.alt = '';
    img.src = freshSnakeUrl();
    const start = () => {
      if (id !== playId) return; // уже нажали другую вкладку
      snakeEl.replaceWith(img);
      snakeEl = img;
      // класс ставим в следующем кадре, чтобы змея плавно проявилась
      requestAnimationFrame(() => {
        art.classList.add('is-snake');
        timer = setTimeout(() => {
          art.classList.remove('is-snake');
          art.classList.add('is-ready');
        }, SNAKE_MS);
      });
    };
    (img.decode ? img.decode() : Promise.resolve()).then(start, start);
  };

  if (art) {
    art.classList.add('js-loader');
    // первая загрузка — когда блок доезжает до экрана
    if ('IntersectionObserver' in window) {
      const once = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        once.disconnect();
        snakeReady.then(playLoader);
      }, { threshold: 0.35 });
      once.observe(art);
    } else {
      art.classList.add('is-ready');
    }
  }

  const select = (tab, focus) => {
    const changed = tab.getAttribute('aria-selected') !== 'true';
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls'))?.classList.toggle('is-active', on);
    });
    if (focus) tab.focus();
    if (changed) playLoader();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      select(tabs[(i + step + tabs.length) % tabs.length], true);
    });
  });

  // ---------- 5. Гейсы: на телефоне камень «ломается» нажатием ----------
  document.querySelectorAll('.stele').forEach((stele) => {
    stele.addEventListener('click', () => {
      const broken = stele.classList.toggle('is-broken');
      stele.setAttribute('aria-pressed', String(broken));
    });
    stele.addEventListener('mouseleave', () => {
      stele.classList.remove('is-broken');
      stele.setAttribute('aria-pressed', 'false');
    });
  });

  // ---------- Видео, которое крутится прокруткой ----------
  // Кадр видео = прогресс прокрутки. Перематываем, только когда прошлая
  // перемотка закончилась, иначе браузер копит очередь и дёргается.
  // from/to — доля длины ролика, в которой идёт само превращение
  const scrubber = (video, from = 0, to = 1) => {
    let want = 0;
    let ready = false;
    const seek = () => {
      if (!ready || video.seeking || !video.duration) return;
      const t = (from + want * (to - from)) * (video.duration - 0.05);
      if (Math.abs(video.currentTime - t) > 0.02) video.currentTime = t;
    };
    const prime = () => {
      ready = true;
      seek();
    };
    if (video.readyState >= 1) prime();
    else video.addEventListener('loadedmetadata', prime, { once: true });
    video.addEventListener('seeked', seek);
    // iOS показывает кадры только после play(): запускаем и сразу ставим на паузу
    const p = video.play();
    if (p && p.then) p.then(() => video.pause()).catch(() => {});
    return (progress) => { want = clamp01(progress); seek(); };
  };

  // Прогресс элемента: 0 — верх элемента у верха окна, 1 — прокручен на (высота − окно)
  const stickyProgress = (el) => {
    const r = el.getBoundingClientRect();
    const run = r.height - window.innerHeight;
    return run > 0 ? clamp01(-r.top / run) : 0;
  };

  // ---------- 6. Эволюция рога ----------
  const evo = document.querySelector('.evo');
  const evoVideo = evo?.querySelector('.evo__video');
  const evoLeaves = evo?.querySelector('.evo__leaves');
  const evoPct = evo?.querySelector('.evo__pct-value');
  // в исходной гифке резьба растёт с 20-го по 210-й кадр из 243, потом ролик откатывается назад
  const evoSeek = evoVideo ? scrubber(evoVideo, 20 / 243, 210 / 243) : null;

  // ---------- 7. Змей растёт вместе со стадиями ----------
  const path = document.querySelector('.path');
  const serpent = path?.querySelector('.path__serpent');
  const serpentSeek = serpent ? scrubber(serpent) : null;

  let ticking = false;
  const update = () => {
    ticking = false;
    if (evo) {
      const p = stickyProgress(evo);
      evoSeek?.(p);
      evoLeaves?.style.setProperty('--p', p.toFixed(4));
      if (evoPct) evoPct.textContent = Math.round(p * 100);
    }
    if (serpent && path) {
      // змей начинает расти, когда видео въехало в окно, и заканчивает к третьей стадии
      const r = serpent.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = clamp01((vh * 0.75 - r.top) / (r.height * 0.85));
      serpentSeek?.(p);
    }
  };
  const kick = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  update();

  // ---------- 8. Вопросы и ответы ----------
  document.querySelectorAll('.faq__q').forEach((q) => {
    q.addEventListener('click', () => {
      const item = q.closest('.faq__item');
      const open = !item.classList.contains('is-open');
      item.classList.toggle('is-open', open);
      q.setAttribute('aria-expanded', String(open));
    });
  });
})();
