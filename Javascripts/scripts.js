/* Рог Демона — скрипты страницы.
   Подключается в конце <body>, поэтому DOM уже готов.
   Парение и покачивание рога — на CSS (Stylesheets/animation.css). */
(() => {
  // ---------- Слайды: следующий наезжает на предыдущий ----------
  // Прогресс считается от прокрутки, но к нему подтягивается плавно
  // (с инерцией), поэтому движение мягкое даже при рывках колёсика.
  const slides = [...document.querySelectorAll('.slide')];
  const reduceMotionSlides = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const smooth = (t) => t * t * (3 - 2 * t);           // плавный старт и финиш
  const SMOOTHING = 0.09;                               // меньше — плавнее и ленивее

  const state = slides.map(() => ({ target: 1, current: 1 }));
  let running = false;

  const readTargets = () => {
    const vh = window.innerHeight;
    slides.forEach((slide, i) => {
      if (i === 0) return;
      // 0 — верх слайда у нижнего края окна, 1 — слайд закрыл экран
      state[i].target = clamp01(1 - slide.getBoundingClientRect().top / vh);
    });
  };

  const render = () => {
    let moving = false;

    slides.forEach((slide, i) => {
      if (i === 0) return;
      const st = state[i];
      st.current += (st.target - st.current) * SMOOTHING;
      if (Math.abs(st.target - st.current) < 0.0005) st.current = st.target;
      else moving = true;

      const e = smooth(st.current);
      slide.style.setProperty('--enter', e.toFixed(4));
      slides[i - 1].style.setProperty('--cover', e.toFixed(4));

    });

    running = moving;
    if (moving) requestAnimationFrame(render);
    else hideRimSoon();
  };

  // Красная линия: видна, пока крутят колёсико и пока слайд догоняет прокрутку
  const container = document.querySelector('.slides');
  let rimTimer = 0;
  const hideRimSoon = () => {
    clearTimeout(rimTimer);
    rimTimer = setTimeout(() => {
      if (!running) container.classList.remove('is-scrolling');
    }, 120);
  };

  const kick = () => {
    container.classList.add('is-scrolling');
    clearTimeout(rimTimer);
    readTargets();
    if (!running) {
      running = true;
      requestAnimationFrame(render);
    }
  };

  if (reduceMotionSlides) {
    // без анимации: слайды просто наезжают ровно
    slides.forEach((slide) => slide.style.setProperty('--enter', '1'));
  } else {
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    readTargets();
    slides.forEach((_, i) => { state[i].current = state[i].target; });
    running = true;
    render();
  }


  // ---------- Слайд 3: гнев проявляется + линза pinch под курсором ----------
  (() => {
    const rage = document.querySelector('.rage');
    const tail = document.querySelector('.slides__tail');
    if (!rage || !tail) return;

    const slide = rage.closest('.slide');
    const canvas = rage.querySelector('.rage__canvas');
    const imgGrey = rage.querySelector('.rage__img--grey');
    const imgRed = rage.querySelector('.rage__img--red');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Положение фото в макете 1920×1080 (из Figma): x, y, ширина, высота
    const RECT_GREY = [-30, -61, 2000.5, 1202];
    const RECT_RED = [-192, -61, 2215, 1202];
    const LENS_RADIUS = 210; // радиус линзы в px макета

    // Прогресс проявления: 0 — слайд только встал, 1 — прокручен запас под ним
    const readReveal = () => {
      const vh = window.innerHeight;
      return Math.min(1, Math.max(0, 1 - tail.getBoundingClientRect().top / vh));
    };

    const s = {
      reveal: 0, revealT: 0,
      mx: -1e4, my: -1e4, mxT: -1e4, myT: -1e4,   // линза
      lens: 0, lensT: 0,
      pinch: 0.55, pinchT: 0.55,
      speed: 0,
    };

    // ---------- Ввод ----------
    const toLocal = (e) => {
      const r = rage.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    rage.addEventListener('pointermove', (e) => {
      const [x, y] = toLocal(e);
      s.speed = Math.min(1, s.speed + Math.hypot(x - s.mxT, y - s.myT) / 400);
      if (s.lensT === 0) { s.mx = x; s.my = y; } // без «прилёта» из угла
      s.mxT = x; s.myT = y;
      s.lensT = 1;
    });
    rage.addEventListener('pointerleave', () => {
      s.lensT = 0;
      s.pinchT = 0.55;
    });
    rage.addEventListener('pointerdown', () => { s.pinchT = 1; });
    window.addEventListener('pointerup', () => { s.pinchT = 0.55; });

    // ---------- WebGL ----------
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });

    const VERT = `
      attribute vec2 aPos;
      void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
    `;

    const FRAG = `
      precision highp float;
      uniform vec2 uRes;        // размер canvas, px
      uniform float uScale;     // px canvas на 1 px макета
      uniform vec2 uOffset;     // где на canvas начало макета
      uniform vec4 uRectGrey;
      uniform vec4 uRectRed;
      uniform sampler2D uGrey;
      uniform sampler2D uRed;
      uniform vec2 uMouse;      // px canvas, отсчёт сверху
      uniform float uRadius;    // px canvas
      uniform float uLens;      // 0..1 — линза видна
      uniform float uPinch;     // сила сжатия
      uniform float uReveal;    // 0..1 — проявление
      uniform float uTime;

      const vec3 BG = vec3(0.0824);  // #151515

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }

      vec3 sampleRect(sampler2D tex, vec4 rect, vec2 design) {
        vec2 uv = (design - rect.xy) / rect.zw;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return BG;
        return texture2D(tex, uv).rgb;
      }

      // Цвет точки макета: серое фото, поверх — проявившееся красное.
      // lensMix — насколько точка внутри линзы (там всё наоборот).
      vec3 shade(vec2 design, float lensMix) {
        vec3 grey = sampleRect(uGrey, uRectGrey, design);
        vec3 red = sampleRect(uRed, uRectRed, design);
        // Проявление: сначала тёмные места (глаза, волосы), неровными пятнами
        float lum = dot(red, vec3(0.299, 0.587, 0.114));
        float n = fbm(design / 160.0 + vec2(0.0, uTime * 0.04));
        float field = n * 0.65 + (1.0 - lum) * 0.35;
        float t = uReveal * 1.25 - 0.1;
        float m = smoothstep(field - 0.08, field + 0.08, t);
        // Линза показывает обратное: пока лицо спокойно — гнев, когда гнев проявился — спокойствие
        m = mix(m, 1.0 - m, lensMix);
        return mix(grey, red, m);
      }

      void main() {
        vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);

        // Pinch: внутри линзы картинка стягивается к центру курсора
        vec2 d = p - uMouse;
        float r = length(d);
        float R = uRadius * uLens;
        float f = R > 1.0 ? r / R : 9.0;
        vec2 q = p;
        if (f < 1.0) {
          float k = 1.0 - 0.62 * uPinch * uLens;        // показатель < 1 → сжатие
          q = uMouse + (r > 0.0 ? d / r : vec2(0.0)) * R * pow(f, k);
        }
        float lensMix = (1.0 - smoothstep(0.45, 1.05, f)) * uLens;
        vec2 design = (q - uOffset) / uScale;

        // Вместо обводки — мягкий блюр по краю линзы
        float band = exp(-pow((f - 0.85) / 0.22, 2.0)) * uLens;
        vec3 col;
        if (band > 0.02) {
          float br = 9.0 * band;                     // радиус размытия, px макета
          col = shade(design, lensMix) * 0.2;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7854;
            col += shade(design + vec2(cos(a), sin(a)) * br, lensMix) * 0.1;
          }
        } else {
          col = shade(design, lensMix);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };

    const loaded = (img) => (img.complete && img.naturalWidth
      ? Promise.resolve(img)
      : new Promise((res, rej) => { img.addEventListener('load', () => res(img), { once: true }); img.addEventListener('error', rej, { once: true }); }));

    let U = null;
    const setup = () => {
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const tex = (img, unit) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      };
      tex(imgGrey, 0);
      tex(imgRed, 1);

      U = {};
      ['uRes', 'uScale', 'uOffset', 'uRectGrey', 'uRectRed', 'uGrey', 'uRed', 'uMouse',
        'uRadius', 'uLens', 'uPinch', 'uReveal', 'uTime'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
      gl.uniform1i(U.uGrey, 0);
      gl.uniform1i(U.uRed, 1);
      gl.uniform4fv(U.uRectGrey, RECT_GREY);
      gl.uniform4fv(U.uRectRed, RECT_RED);
    };

    let dpr = 1, scaleCss = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = rage.clientWidth, h = rage.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      scaleCss = Math.max(w / 1920, h / 1080);   // как --cu в CSS
      if (!U) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uScale, scaleCss * dpr);
      gl.uniform2f(U.uOffset, (w - 1920 * scaleCss) / 2 * dpr, (h - 1080 * scaleCss) / 2 * dpr);
      gl.uniform1f(U.uRadius, LENS_RADIUS * scaleCss * dpr);
    };

    // ---------- Цикл: работает, только пока слайд на экране ----------
    let visible = false, raf = 0;
    const start = performance.now();
    const lerp = (a, b, k) => a + (b - a) * k;

    const frame = (now) => {
      raf = 0;
      s.revealT = readReveal();
      s.reveal = reduce ? s.revealT : lerp(s.reveal, s.revealT, 0.08);
      s.mx = lerp(s.mx, s.mxT, 0.22);
      s.my = lerp(s.my, s.myT, 0.22);
      s.lens = lerp(s.lens, s.lensT, 0.12);
      s.speed *= 0.9;
      s.pinch = lerp(s.pinch, Math.min(1.2, s.pinchT + s.speed * 0.35), 0.12);

      slide.style.setProperty('--reveal', s.reveal.toFixed(4));
      rage.style.setProperty('--reveal', s.reveal.toFixed(4));

      if (U) {
        gl.uniform2f(U.uMouse, s.mx * dpr, s.my * dpr);
        gl.uniform1f(U.uLens, s.lens);
        gl.uniform1f(U.uPinch, s.pinch);
        gl.uniform1f(U.uReveal, s.reveal);
        gl.uniform1f(U.uTime, reduce ? 0 : (now - start) / 1000);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (visible) raf = requestAnimationFrame(frame);
    };

    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) run();
    }).observe(rage);

    window.addEventListener('resize', resize);
    resize();

    if (gl) {
      Promise.all([loaded(imgGrey), loaded(imgRed)])
        .then(() => {
          setup();
          resize();
          rage.classList.add('is-gl');
          run();
        })
        .catch(() => { /* без WebGL остаётся CSS-проявление картинкой */ });
    }
  })();

  // ---------- Слайд 4: бесконечное поле отзывов, тянется мышью ----------
  (() => {
    const root = document.querySelector('.reviews');
    if (!root) return;

    const field = root.querySelector('.reviews__field');
    const cards = [...root.querySelectorAll('.reviews__source > li > .review')];
    const faces = [...root.querySelectorAll('.reviews__face')];
    if (!field || !cards.length || !faces.length) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Размеры из макета: окно 334.258, шаг сетки 380.85, отступ слева 31
    const TILE = 334.258, PITCH = 380.85, LEFT = 31;
    const FRICTION = 0.94;       // инерция после броска
    const DRIFT = 0.25;          // медленный дрейф, пока поле не трогают (px за кадр)

    const mod = (n, m) => ((n % m) + m) % m;

    let size = 0, pitch = 0, cols = 0, rows = 0;
    let offX = 0, offY = 0, vx = 0, vy = 0;
    let dragging = false, lastX = 0, lastY = 0, lastT = 0, idleSince = 0;
    let slots = [];

    // Содержимое клетки (cx, cy): чёрные клетки шахматки — отзывы, белые — фото
    const fill = (slot, cx, cy) => {
      const key = `${cx}:${cy}`;
      if (slot.key === key) return;
      slot.key = key;
      const el = slot.el;
      if (mod(cx + cy, 2) === 0) {
        // 11 отзывов и шаг 7/13 — соседние по диагонали окна не повторяются
        const card = cards[mod(cx * 7 + cy * 13, cards.length)];
        el.className = 'tile tile--text';
        el.replaceChildren(card.cloneNode(true));
      } else {
        const face = faces[mod(cx + Math.floor(cy / 2), faces.length)];
        el.className = 'tile tile--face';
        el.replaceChildren(face.cloneNode(true));
      }
    };

    const layout = () => {
      const w = root.clientWidth, h = root.clientHeight;
      const s = Math.min(w / 1920, h / 1080);
      size = Math.max(240, TILE * s);              // на телефоне окна не мельчают
      pitch = size * PITCH / TILE;
      root.style.setProperty('--tile', `${size}px`);

      cols = Math.ceil(w / pitch) + 2;
      rows = Math.ceil(h / pitch) + 2;
      const need = cols * rows;
      while (slots.length < need) {
        const el = document.createElement('div');
        field.appendChild(el);
        slots.push({ el, key: '' });
      }
      while (slots.length > need) slots.pop().el.remove();
    };

    const place = () => {
      const c0 = Math.floor(-offX / pitch) - 1;
      const r0 = Math.floor(-offY / pitch) - 1;
      let k = 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const cx = c0 + i, cy = r0 + j;
          const slot = slots[k++];
          fill(slot, cx, cy);
          slot.el.style.transform = `translate3d(${(cx * pitch + offX).toFixed(2)}px, ${(cy * pitch + offY).toFixed(2)}px, 0)`;
        }
      }
    };

    // ---------- Перетаскивание ----------
    root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      vx = vy = 0;
      lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      root.setPointerCapture(e.pointerId);
      root.classList.add('is-dragging');
      run();
    });

    root.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      const dt = Math.max(1, now - lastT);
      offX += dx; offY += dy;
      // скорость в px за кадр (~16 мс), сглаженная
      vx = vx * 0.6 + (dx / dt) * 16 * 0.4;
      vy = vy * 0.6 + (dy / dt) * 16 * 0.4;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
    });

    const release = () => {
      if (!dragging) return;
      dragging = false;
      if (performance.now() - lastT > 80) vx = vy = 0;  // отпустили без броска
      if (reduce) vx = vy = 0;
      idleSince = performance.now();
      root.classList.remove('is-dragging');
    };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    // Горизонтальная прокрутка тачпада тоже двигает поле
    root.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        offX -= e.deltaX;
        idleSince = performance.now();
        run();
      }
    }, { passive: false });

    // ---------- Цикл ----------
    let visible = false, raf = 0;
    const frame = (now) => {
      raf = 0;
      if (!dragging) {
        offX += vx; offY += vy;
        vx *= FRICTION; vy *= FRICTION;
        if (Math.abs(vx) < 0.01) vx = 0;
        if (Math.abs(vy) < 0.01) vy = 0;
        // через 1.5 с покоя поле плавно дрейфует по диагонали
        if (!reduce && !vx && !vy && now - idleSince > 1500) {
          const k = Math.min(1, (now - idleSince - 1500) / 1500);
          offX -= DRIFT * k; offY -= DRIFT * 0.6 * k;
        }
      }
      place();
      if (visible) raf = requestAnimationFrame(frame);
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) run();
    }).observe(root);

    window.addEventListener('resize', () => { layout(); place(); });

    layout();
    offX = LEFT * (pitch / PITCH);   // как в макете: первое окно в 31 px от края
    offY = -9 * (pitch / PITCH);
    place();
  })();

  // ---------- Слайд 5: серебряный рельеф, курсор — фонарь ----------
  // Из яркости картинки считается рельеф (нормали), и свет от курсора
  // скользит по выпуклостям: тени, блики на металле, снизу — красный отсвет.
  (() => {
    const root = document.querySelector('.relief');
    if (!root) return;

    const canvas = root.querySelector('.relief__canvas');
    const img = root.querySelector('.relief__img');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) return; // без WebGL остаётся обычная картинка

    const s = {
      lx: 0.5, ly: 0.35, tx: 0.5, ty: 0.35,   // свет, доли ширины/высоты
      power: 0, powerT: 0,                    // яркость фонаря
      lastMove: -1e9,
    };

    const VERT = `
      attribute vec2 aPos;
      void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
    `;

    const FRAG = `
      precision highp float;
      uniform vec2 uRes;          // размер canvas, px
      uniform vec2 uImg;          // размер картинки, px
      uniform sampler2D uTex;
      uniform vec2 uLight;        // свет, px canvas (отсчёт сверху)
      uniform float uPower;       // 0..1
      uniform float uTime;

      // cover: картинка заполняет слайд
      vec2 toUv(vec2 p) {
        float s = max(uRes.x / uImg.x, uRes.y / uImg.y);
        vec2 size = uImg * s;
        return (p - (uRes - size) * 0.5) / size;
      }

      float height(vec2 uv) {
        vec3 c = texture2D(uTex, uv).rgb;
        return dot(c, vec3(0.299, 0.587, 0.114));
      }

      void main() {
        vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
        vec2 uv = toUv(p);
        vec3 albedo = texture2D(uTex, uv).rgb;

        // Нормаль рельефа по Собелю
        vec2 t = 2.0 / uImg;
        float tl = height(uv + vec2(-t.x, -t.y)), tc = height(uv + vec2(0.0, -t.y)), tr = height(uv + vec2(t.x, -t.y));
        float ml = height(uv + vec2(-t.x, 0.0)),                                         mr = height(uv + vec2(t.x, 0.0));
        float bl = height(uv + vec2(-t.x, t.y)),  bc = height(uv + vec2(0.0, t.y)),  br = height(uv + vec2(t.x, t.y));
        float dx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
        float dy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
        vec3 n = normalize(vec3(-dx * 2.4, dy * 2.4, 1.0));   // y вверх

        float minDim = min(uRes.x, uRes.y);

        // Фонарь над рельефом
        vec3 L = vec3(uLight - p, minDim * 0.28);
        float dist = length(L.xy);
        vec3 l = normalize(vec3(L.x, -L.y, L.z));      // y вверх, как у нормали
        float diff = max(dot(n, l), 0.0);
        vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(dot(n, h), 0.0), 48.0);
        float att = 1.0 / (1.0 + pow(dist / (minDim * 0.42), 2.0));

        // Красный отсвет снизу, медленно дышит
        float pulse = 0.55 + 0.45 * sin(uTime * 1.3);
        vec3 R = vec3(uRes.x * 0.5 - p.x, -(uRes.y * 1.15 - p.y), minDim * 0.2);
        vec3 r = normalize(R);
        float rdiff = max(dot(n, r), 0.0);
        float ratt = smoothstep(uRes.y * 1.1, uRes.y * 0.2, length(vec2(uRes.x * 0.5, uRes.y * 1.15) - p));

        vec3 col = albedo * 0.16;                                         // почти темно
        col += albedo * diff * att * 1.55 * uPower;                       // свет фонаря
        col += vec3(1.0, 0.96, 0.88) * spec * att * 1.2 * uPower;         // блики на серебре
        col += albedo * vec3(0.95, 0.06, 0.04) * rdiff * ratt * pulse * 0.6;

        // виньетка
        vec2 q = p / uRes - 0.5;
        col *= 1.0 - dot(q, q) * 0.9;

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };

    let U = null;
    const setup = () => {
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);

      U = {};
      ['uRes', 'uImg', 'uTex', 'uLight', 'uPower', 'uTime'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
      gl.uniform1i(U.uTex, 0);
      gl.uniform2f(U.uImg, img.naturalWidth, img.naturalHeight);
    };

    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(root.clientWidth * dpr);
      canvas.height = Math.round(root.clientHeight * dpr);
      if (!U) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
    };

    root.addEventListener('pointermove', (e) => {
      const r = root.getBoundingClientRect();
      s.tx = (e.clientX - r.left) / r.width;
      s.ty = (e.clientY - r.top) / r.height;
      s.lastMove = performance.now();
    });

    let visible = false, raf = 0;
    const start = performance.now();
    const frame = (now) => {
      raf = 0;
      const t = (now - start) / 1000;

      // Без курсора фонарь сам медленно обходит рельеф
      if (!reduce && now - s.lastMove > 2500) {
        s.tx = 0.5 + 0.3 * Math.cos(t * 0.35);
        s.ty = 0.42 + 0.22 * Math.sin(t * 0.5);
      }
      const k = reduce ? 1 : 0.08;
      s.lx += (s.tx - s.lx) * k;
      s.ly += (s.ty - s.ly) * k;
      s.power += (s.powerT - s.power) * (reduce ? 1 : 0.03);

      if (U) {
        gl.uniform2f(U.uLight, s.lx * canvas.width, s.ly * canvas.height);
        gl.uniform1f(U.uPower, s.power);
        gl.uniform1f(U.uTime, reduce ? 0 : t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (visible) raf = requestAnimationFrame(frame);
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(frame); };

    // Фонарь «загорается», когда слайд появляется на экране
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      s.powerT = entry.intersectionRatio > 0.5 ? 1 : 0.25;
      if (visible) run();
    }, { threshold: [0, 0.5, 1] }).observe(root);

    window.addEventListener('resize', resize);
    resize();

    const ready = img.complete && img.naturalWidth
      ? Promise.resolve()
      : new Promise((res, rej) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', rej, { once: true }); });

    ready.then(() => {
      setup();
      resize();
      root.classList.add('is-gl');
      run();
    }).catch(() => { /* без WebGL остаётся обычная картинка */ });
  })();

  // ---------- Меню: переход к слайду ----------
  // Слайды «прилипают» к верху окна, поэтому обычный якорь может промахнуться:
  // считаем исходное место слайда в потоке страницы и прокручиваем туда.
  document.querySelectorAll('.nav__link').forEach((link) => {
    link.addEventListener('click', (e) => {
      const target = document.querySelector(link.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      let top = 0;
      for (const el of target.parentElement.children) {
        if (el === target) break;
        top += el.offsetHeight;
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    });
  });
})();
