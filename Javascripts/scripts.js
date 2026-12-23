/* Кернунн — скрипты страницы. Подключается в конце <body>, DOM уже готов. */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (n) => Math.min(1, Math.max(0, n));

  // ---------- Появление при прокрутке ----------
  const revealTargets = [...document.querySelectorAll('.reveal')];
  const onReveal = (el) => {
    el.classList.add('is-visible');
    // шкалы стадии зажигаются, когда стадия появилась
    el.querySelectorAll('.scale__bars').forEach((bars) => {
      const n = Number(bars.dataset.value) || 0;
      [...bars.children].forEach((bar, i) => bar.classList.toggle('is-on', i < n));
    });
  };

  // У трещины на камне гейса длина черты = 1, чтобы прочерчивать её через dashoffset
  document.querySelectorAll('.stele__crack path')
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

  // ---------- Футер: буквы поднимаются снизу, потом проступает Кернунн ----------
  // Каждую подпись режем на буквы (слова держим целиком, чтобы не рвались
  // при переносе). Задержка буквы — --i, общая для всех подписей по порядку.
  const footer = document.querySelector('.footer');
  if (footer && !reduce && 'IntersectionObserver' in window) {
    let n = 0;
    footer.querySelectorAll('p').forEach((p) => {
      const text = p.textContent;
      p.setAttribute('aria-label', text);
      p.textContent = '';
      text.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part) && !part.includes('\u00a0')) { p.append(' '); return; }
        const word = document.createElement('span');
        word.className = 'footer__word';
        word.setAttribute('aria-hidden', 'true');
        [...part].forEach((ch) => {
          const c = document.createElement('span');
          c.className = 'footer__char';
          c.textContent = ch;
          c.style.setProperty('--i', n++);
          word.append(c);
        });
        p.append(word);
      });
    });
    footer.style.setProperty('--chars', n);
    footer.classList.add('is-armed');
    const seeFooter = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      footer.classList.add('is-visible');
      seeFooter.disconnect();
    }, { threshold: 0.3 });
    seeFooter.observe(footer);
  }

  // ---------- 2. Ритуал: ролик играет, только пока виден ----------
  const ritual = document.querySelector('.ritual__video');
  if (ritual) {
    if (reduce) {
      ritual.removeAttribute('autoplay');
      ritual.pause();
    } else if ('IntersectionObserver' in window) {
      const watchRitual = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) ritual.play().catch(() => {});
        else ritual.pause();
      }, { threshold: 0.15 });
      watchRitual.observe(ritual);
    }
  }

  // ---------- 1. Касание рога ----------
  const horn = document.querySelector('.hero__horn');
  const touch = document.querySelector('.hero__touch');
  // Каждое касание проращивает узор на шаг: играет короткий отрезок гифки
  // эволюции (прозрачный WebP, проигрывается один раз и замирает на последнем кадре).
  // После шести касаний узор заполнен полностью.
  const hornImg = horn?.querySelector('img');
  const STEPS = [27, 27, 27, 30, 30, 31]; // кадров в каждом шаге, 40 мс на кадр
  const stepBlobs = []; // Promise<Blob> на каждый шаг, качаем один раз
  const loadStep = (i) => {
    if (!stepBlobs[i]) {
      stepBlobs[i] = fetch(`images/horn-step-${i + 1}.webp`)
        .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
        .catch(() => { stepBlobs[i] = null; return null; });
    }
    return stepBlobs[i];
  };
  let step = 0;     // сколько шагов уже показано
  let queued = 0;   // касания, накопленные во время проигрывания
  let busy = false;
  let stepUrl = '';
  const playNext = () => {
    if (busy || queued === 0) return;
    if (step >= STEPS.length) { queued = 0; return; }
    busy = true;
    queued--;
    const i = step;
    loadStep(i).then((blob) => {
      if (!blob) { busy = false; return; }
      // новый адрес — анимация каждого шага стартует с начала
      const url = URL.createObjectURL(blob);
      const pre = new Image();
      pre.src = url;
      (pre.decode ? pre.decode() : Promise.resolve()).catch(() => {}).then(() => {
        if (stepUrl) URL.revokeObjectURL(stepUrl);
        stepUrl = url;
        hornImg.src = url;
        step = i + 1;
        horn.setAttribute('aria-label', step < STEPS.length ? 'Коснуться рога' : 'Узор на роге заполнен');
        setTimeout(() => { busy = false; playNext(); }, STEPS[i] * 40);
      });
    });
  };
  if (horn && hornImg) {
    // подгружаем шаги заранее, когда страница освободится, чтобы касание срабатывало сразу
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    window.addEventListener('load', () => idle(() => STEPS.forEach((_, i) => loadStep(i))), { once: true });
  }

  if (horn && touch) {
    let timer = 0;
    horn.addEventListener('click', () => {
      horn.classList.remove('is-touched');
      void horn.offsetWidth; // перезапуск анимации при повторном касании
      horn.classList.add('is-touched');
      touch.textContent = 'гнев принят';
      touch.classList.add('is-angry');
      if (hornImg && step + queued < STEPS.length) { queued++; playNext(); }

      clearTimeout(timer);
      timer = setTimeout(() => {
        horn.classList.remove('is-touched');
        touch.textContent = 'коснитесь';
        touch.classList.remove('is-angry');
      }, 2200);
    });
  }

  // Касание камня — он дрожит, как рог на первом экране
  document.querySelectorAll('.exchange__stone').forEach((stone) => {
    stone.addEventListener('click', () => {
      stone.classList.remove('is-touched');
      void stone.offsetWidth; // перезапуск при повторном касании
      stone.classList.add('is-touched');
    });
    stone.addEventListener('animationend', (e) => {
      if (e.animationName === 'stone-take') stone.classList.remove('is-touched');
    });
  });

  // ---------- 4. Вкладки «куда перенаправить гнев» ----------
  // Перед каждым рельефом играет загрузка — змеи сплетаются в узел, держатся
  // и расплетаются (видео из гифки макета, 3,3 с). Рельеф проступает,
  // только когда ролик доиграл до конца: об этом сообщает событие ended.
  const tabs = [...document.querySelectorAll('.exchange__tab')];
  const art = document.querySelector('.exchange__art');
  const snake = art?.querySelector('.exchange__snake');
  let playId = 0;
  let safety = 0;

  const showStone = (id) => {
    if (id !== playId) return; // уже нажали другую вкладку
    if (art.classList.contains('is-ready')) return; // камень уже проступил — отсчёт 2 с не сбиваем
    clearTimeout(safety);
    art.classList.remove('is-snake');
    art.classList.add('is-ready');
    scheduleAuto();
  };

  // Автопереключение: камень держится DWELL мс, потом следующая вкладка.
  // Идёт, только пока блок на экране и курсор не над камнем или вкладками;
  // клик по вкладке просто перезапускает отсчёт с выбранного камня.
  const DWELL = 2000;
  let autoTimer = 0;
  let inView = false;
  let hovered = false;
  const scheduleAuto = () => {
    clearTimeout(autoTimer);
    if (reduce || !inView || hovered || !art?.classList.contains('is-ready')) return;
    autoTimer = setTimeout(() => {
      const cur = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
      select(tabs[(cur + 1) % tabs.length]);
    }, DWELL);
  };

  const playLoader = () => {
    if (!art || !snake) return;
    const id = ++playId;
    clearTimeout(safety);
    clearTimeout(autoTimer); // клик посреди показа — старый отсчёт больше не нужен
    art.classList.remove('is-ready');
    if (reduce) { showStone(id); return; }

    snake.onended = () => showStone(id);
    // камень проявляется, пока догорают последние обрывки змей,
    // а не после полностью пустого кадра — пауза вдвое короче
    const LEAD = 0.3;
    const watch = () => {
      if (id !== playId || art.classList.contains('is-ready')) return;
      const d = snake.duration;
      if (d && !snake.seeking && snake.currentTime > 0.5 && snake.currentTime >= d - LEAD) { showStone(id); return; }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    try { snake.currentTime = 0; } catch (e) { /* метаданные ещё не загружены */ }
    const p = snake.play();
    art.classList.add('is-snake');
    if (p && p.catch) p.catch(() => showStone(id)); // воспроизведение запрещено — сразу камень
    // страховка, если ended не придёт (вкладка в фоне, сеть)
    safety = setTimeout(() => showStone(id), 9000);
  };
  if (art) {
    art.classList.add('js-loader');
    // первая загрузка — когда блок доезжает до экрана
    if ('IntersectionObserver' in window) {
      const once = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        once.disconnect();
        playLoader();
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
  const exchange = document.querySelector('.exchange');
  if (exchange && 'IntersectionObserver' in window) {
    const seen = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) scheduleAuto(); else clearTimeout(autoTimer);
    }, { threshold: 0.5 });
    seen.observe(exchange);
  }
  // пауза, пока человек разглядывает камень или целится во вкладку
  [art, document.querySelector('.exchange__tabs')].forEach((zone) => {
    if (!zone) return;
    zone.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovered = true; clearTimeout(autoTimer); } });
    zone.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hovered = false; scheduleAuto(); } });
  });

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
    // мышь ушла — гейс снова цел; на касании «уход» приходит сразу после
    // нажатия, поэтому сбрасываем только для мыши
    stele.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      stele.classList.remove('is-broken');
      stele.setAttribute('aria-pressed', 'false');
    });
  });

  // ---------- 5б. Камни по прокрутке: один гейс на экране ----------
  // Прогресс по длинной секции делится на шесть отрезков. В своём отрезке
  // огам текущего камня открывается снизу вверх (--draw от 0 до 1),
  // затем камень уходит вверх и поднимается следующий.
  const geisScroll = document.querySelector('.geis__scroll');
  if (geisScroll) {
    const items = [...geisScroll.querySelectorAll('.geis__item')];
    const dots = [...geisScroll.querySelectorAll('.geis__dots li')];
    const oghams = items.map((li) => li.querySelector('.stele__ogham'));
    let current = -1;
    let ticking = false;
    const update = () => {
      ticking = false;
      const r = geisScroll.getBoundingClientRect();
      const total = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(Math.max(-r.top / total, 0), 0.9999);
      const f = p * items.length;
      const i = Math.floor(f);
      const draw = reduce ? 1 : Math.min(Math.max((f - i) / 0.6, 0), 1);
      if (i !== current) {
        items.forEach((li, k) => {
          li.classList.toggle('is-current', k === i);
          li.classList.toggle('is-past', k < i);
          if (k !== i) {
            const st = li.querySelector('.stele');
            st.classList.remove('is-broken');
            st.setAttribute('aria-pressed', 'false');
          }
        });
        dots.forEach((d, k) => {
          d.classList.toggle('is-current', k === i);
          d.querySelector('.geis__dot')?.setAttribute('aria-current', k === i ? 'step' : 'false');
        });
        current = i;
      }
      oghams.forEach((o, k) => o.style.setProperty('--draw', k < i ? 1 : k > i ? 0 : draw));
    };
    const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    // Клик по номеру — плавная прокрутка к его камню (к месту, где огам уже прорисован)
    dots.forEach((d, k) => {
      d.querySelector('.geis__dot')?.addEventListener('click', () => {
        const total = Math.max(1, geisScroll.offsetHeight - window.innerHeight);
        const top = geisScroll.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top + total * ((k + 0.7) / items.length), behavior: reduce ? 'auto' : 'smooth' });
      });
    });
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  }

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
