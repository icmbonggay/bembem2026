'use strict';

/* ---------- Settings ---------- */
const NEW_YEAR = new Date(2027, 0, 1).getTime(); // midnight in the visitor's own time zone
const SPIN_SPEED = 1;         // photo orbit speed, 0 stops it
const OPEN_SECONDS = 1.9;     // time to open the letter
const FOLD_SECONDS = 1.3;     // time to fold it again
const FIREWORK_EVERY = 2.8;   // seconds between fireworks
const SMALL_SCREEN = 760;     // keep in sync with the media query in style.css

/* ---------- Elements ---------- */
const byId = (id) => document.getElementById(id);

const stage = byId('stage');
const daylight = byId('daylight');
const greeting = byId('greeting');
const countdown = byId('countdown');
const clock = byId('clock');
const arrived = byId('arrived');
const photos = Array.from(document.querySelectorAll('.photo'));
const envelope = byId('envelope');
const flap = byId('flap');
const seal = byId('seal');
const cta = byId('cta');
const letter = byId('letter');

/* ---------- Helpers ---------- */
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const easeInOut = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

/* ---------- State ---------- */
let isOpen = false;
let progress = 0;   // 0 = envelope closed, 1 = letter fully open
let intro = 0;      // 0 to 1 while the photos fan out on load
let angle = 0;      // rotation of the photo orbit
let velocity = 0;   // leftover spin after a drag
let drag = null;
let wasDragged = false;
let lastFrame = 0;

/* ---------- Countdown ---------- */
const secondsLeft = () => Math.max(0, Math.floor((NEW_YEAR - Date.now()) / 1000));
let remaining = secondsLeft();

function showCountdown() {
  const two = (n) => String(n).padStart(2, '0');
  clock.textContent = [
    Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ].map(two).join(':');
  countdown.hidden = remaining <= 0;
  arrived.hidden = remaining > 0;
}

function updateCountdown() {
  const before = remaining;
  remaining = secondsLeft();
  showCountdown();

  // Midnight just struck
  if (before > 0 && remaining <= 0) {
    [0, 1.6, 3.2].forEach((delay) => fireworks.volley(delay));
  }
}

/* ---------- Heart fireworks ---------- */
const fireworks = (() => {
  const canvas = byId('fireworks');
  const ctx = canvas.getContext('2d');
  const heart = heartPoints(54);

  // Launched in mirrored pairs: distance from the side edge, height, size
  const SPOTS = [
    { x: 0.17, y: 0.33, size: 0.85 },
    { x: 0.10, y: 0.78, size: 0.6 },
  ];
  const RISE_SECONDS = 0.7;
  const LIFE_SECONDS = 4;

  let shells = [];
  let time = 0;
  let nextLaunch = 0.2;
  let launches = 0;

  // Evenly spaced points along a heart curve, scaled to about -1..1
  function heartPoints(count) {
    const steps = 720;
    const curve = [];
    const length = [0];

    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const x = Math.sin(t) ** 3;
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 - 0.12;
      curve.push([x, y]);
      if (i) length.push(length[i - 1] + Math.hypot(x - curve[i - 1][0], y - curve[i - 1][1]));
    }

    const points = [];
    for (let k = 0, i = 0; k < count; k++) {
      while (length[i] < (k / count) * length[steps]) i++;
      points.push(curve[i]);
    }
    return points;
  }

  function launchPair(spot, delay = 0, boost = 1) {
    launches++;
    [spot.x, 1 - spot.x].forEach((x) => {
      shells.push({ x, y: spot.y, size: spot.size * boost, start: time + delay });
    });
  }

  function volley(delay) {
    SPOTS.forEach((spot, i) => launchPair(spot, delay + i * 0.28, 1.15));
  }

  function resize(width, height) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function drawTrail(x, targetY, height, age, color) {
    const ground = height + 20;
    const heightAt = (t) => {
      const k = clamp(t / RISE_SECONDS, 0, 1);
      return ground + (targetY - ground) * (1 - (1 - k) ** 3);
    };
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, heightAt(age - 0.09));
    ctx.lineTo(x, heightAt(age));
    ctx.stroke();
  }

  function drawBurst(cx, cy, radius, age, colors) {
    const grow = 1 - Math.exp(-4.2 * age);
    const fade = clamp((3 - age) / 1.6, 0, 1);
    const thickness = Math.max(1.3, radius * 0.018) * Math.min(1, fade * 1.5);
    if (thickness < 0.15) return;

    const tail = Math.max(0.02, 0.16 * Math.exp(-0.9 * age));
    const drop = 9 * age * age * (radius / 100);
    const layers = [
      { scale: 1, color: colors.outer, every: 1 },
      { scale: 0.62, color: colors.inner, every: 2 },
    ];

    ctx.globalAlpha = 1;
    layers.forEach(({ scale, color, every }) => {
      const reach = radius * scale * grow;
      ctx.strokeStyle = color;
      heart.forEach(([x, y], i) => {
        if (i % every) return;
        const twinkle = age > 1 ? 0.72 + 0.28 * Math.sin(age * 20 + i * 2.4) : 1;
        ctx.lineWidth = thickness * twinkle;
        ctx.beginPath();
        ctx.moveTo(cx + x * reach * (1 - tail), cy + y * reach * (1 - tail) + drop * 0.8);
        ctx.lineTo(cx + x * reach, cy + y * reach + drop);
        ctx.stroke();
      });
    });
  }

  function draw(dt) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    resize(width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';

    // Red reads better than pink once the background turns aqua
    const colors = { outer: '#FFFFFF', inner: progress > 0.5 ? '#C8102E' : '#FFB9C4' };
    const baseSize = clamp(width * 0.092, 50, 150);

    // Still hearts for visitors who prefer less motion
    if (reducedMotion.matches) {
      SPOTS.forEach((spot) => {
        [spot.x, 1 - spot.x].forEach((x) => {
          drawBurst(x * width, spot.y * height, spot.size * baseSize, 0.75, colors);
        });
      });
      return;
    }

    time += dt;
    if (time > nextLaunch) {
      launchPair(SPOTS[launches % SPOTS.length]);
      nextLaunch = time + FIREWORK_EVERY;
    }

    shells = shells.filter((shell) => time - shell.start < LIFE_SECONDS);
    shells.forEach((shell) => {
      const age = time - shell.start;
      if (age < 0) return;
      const x = shell.x * width;
      const y = shell.y * height;
      if (age < RISE_SECONDS) drawTrail(x, y, height, age, colors.outer);
      else drawBurst(x, y, shell.size * baseSize, age - RISE_SECONDS, colors);
    });
    ctx.globalAlpha = 1;
  }

  return { draw, volley };
})();

/* ---------- Opening and folding the letter ---------- */
function setOpen(open) {
  isOpen = open;
  envelope.setAttribute('aria-expanded', String(open));
  if (!open) return;

  const fits = window.innerHeight > letter.offsetHeight + 40;
  stage.scrollIntoView({
    behavior: reducedMotion.matches ? 'auto' : 'smooth',
    block: fits ? 'center' : 'start',
  });
  fireworks.volley(0.5);
  setTimeout(() => letter.focus({ preventScroll: true }), 1500);
}

// Ignore the click that ends a drag. Keyboard clicks (detail 0) always count.
function handleOpenClick(event) {
  if (!wasDragged || event.detail === 0) setOpen(true);
}

envelope.addEventListener('click', handleOpenClick);
byId('open-letter').addEventListener('click', handleOpenClick);
byId('fold-letter').addEventListener('click', () => setOpen(false));

/* ---------- Dragging the photos around ---------- */
stage.addEventListener('pointerdown', (event) => {
  wasDragged = false;
  if (event.target.closest('.letter, .btn')) return;
  drag = { x: event.clientX, id: event.pointerId, distance: 0 };
});

stage.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x;
  drag.x = event.clientX;
  drag.distance += Math.abs(dx);

  if (drag.distance > 8 && !wasDragged) {
    wasDragged = true;
    stage.setPointerCapture(drag.id);
  }

  velocity = -dx / Math.max(220, stage.clientWidth * 0.42);
  angle += velocity;
});

const endDrag = () => { drag = null; };
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

/* ---------- Animation ---------- */
// Eased 0 to 1 for the slice of the opening between start and end
const phase = (start, end) => easeInOut(clamp((progress - start) / (end - start), 0, 1));

function updateMotion(dt) {
  if (reducedMotion.matches) {
    progress = isOpen ? 1 : 0;
    intro = 1;
  } else {
    progress = clamp(progress + (isOpen ? dt / OPEN_SECONDS : -dt / FOLD_SECONDS), 0, 1);
    intro = Math.min(1, intro + dt / 1.5);
  }

  if (!drag) {
    if (!reducedMotion.matches) angle += 0.12 * SPIN_SPEED * dt;
    angle += velocity;
    velocity *= Math.exp(-3.2 * dt);
  }
}

function placePhotos(width, height, small, fit) {
  const open = phase(0.12, 0.92);
  const arrive = 1 - (1 - intro) ** 4;
  const spread = 0.25 + 0.75 * arrive;

  // The orbit starts as a flat ring and becomes a frame around the letter
  const radiusX = spread * (small
    ? mix(width * 0.62, width * 0.46, open)
    : mix(Math.min(width * 0.41, 640), Math.min(width * 0.385, 610), open));
  const radiusY = spread * mix(height * 0.17, height * (small ? 0.455 : 0.385), open);
  const centerY = mix(height * 0.54, height * 0.5, open);
  const baseScale = small ? 0.58 : clamp(width / 1440, 0.76, 1.04) * fit;
  const turn = angle - (1 - arrive) * 1.6;

  photos.forEach((photo, i) => {
    const even = turn + (i / photos.length) * Math.PI * 2 + 0.31;
    const a = even + mix(0.2, small ? -0.12 : 0.05, open) * Math.sin(2 * even);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const near = (sin + 1) / 2; // 0 = far side of the ring, 1 = closest

    const x = width / 2 + radiusX * cos;
    const y = centerY + radiusY * sin;
    const scale = baseScale * mix(0.54 + 0.46 * near, small ? 0.92 : 0.98, open);
    const tilt = mix(cos * 4, cos * 8 * (sin > 0 ? -1 : 1), open);

    photo.style.transform =
      `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) ` +
      `rotate(${tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`;

    // Near photos pass in front of the envelope (z-index 20) until it opens
    const layer = sin > 0 && progress < 0.4 ? 22 : 2;
    photo.style.zIndex = String(layer + Math.round(near * 10));
  });
}

function placeEnvelopeAndLetter(height, small, fit) {
  daylight.style.opacity = phase(0.08, 0.7).toFixed(3);

  // Greeting and button leave first
  const hide = phase(0, 0.28);
  [greeting, cta].forEach((element) => {
    element.style.opacity = String(1 - hide);
    element.style.visibility = hide > 0.98 ? 'hidden' : 'visible';
  });
  greeting.style.transform = `translateY(${(-40 * hide).toFixed(1)}px)`;

  // The bow shrinks, the flap lifts, then the envelope drops away
  seal.style.transform = `scale(${(1 - phase(0, 0.2)).toFixed(3)})`;
  flap.style.transform = `rotateX(${(phase(0.1, 0.45) * 178).toFixed(1)}deg)`;

  const gone = phase(0.42, 0.78);
  const envelopeScale = (small ? 0.7 : fit) * (1 - gone * 0.3);
  envelope.style.transform = `translateY(${(gone * height * 0.32).toFixed(1)}px) scale(${envelopeScale.toFixed(3)})`;
  envelope.style.opacity = String(1 - gone);
  envelope.style.visibility = gone > 0.98 ? 'hidden' : 'visible';

  // The letter rises into place
  const rise = phase(0.38, 0.95);
  letter.style.visibility = rise < 0.02 ? 'hidden' : 'visible';
  letter.style.opacity = String(Math.min(1, rise * 3));
  letter.style.transform =
    `translate(-50%, -50%) translateY(${((1 - rise) * 90).toFixed(1)}px) scale(${(0.6 + 0.4 * rise).toFixed(3)})`;
}

function animate(now) {
  const dt = Math.min(50, now - (lastFrame || now)) / 1000;
  lastFrame = now;

  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const small = width < SMALL_SCREEN;
  const fit = Math.min(1, height / 800);

  updateMotion(dt);
  fireworks.draw(dt);
  placePhotos(width, height, small, fit);
  placeEnvelopeAndLetter(height, small, fit);

  requestAnimationFrame(animate);
}

/* ---------- Start ---------- */
showCountdown();
setInterval(updateCountdown, 1000);
requestAnimationFrame(animate);
