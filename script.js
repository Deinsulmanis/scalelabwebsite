/* ============================
   SCALELAB AI — JAVASCRIPT
   ============================ */

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ANALYTICS — GA4 via the gtag snippet in <head>. Events carry no personal data.
function trackAnalyticsEvent(eventName, eventParameters = {}) {
  if (typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, eventParameters);
  } catch {
    // Analytics must never break the page.
  }
}

const sentOnce = new Set();
function trackOnce(key, eventName, eventParameters) {
  if (sentOnce.has(key)) return;
  sentOnce.add(key);
  trackAnalyticsEvent(eventName, eventParameters);
}

// Runs `callback` once, after `element` has been at least half visible for one second.
function whenSeen(element, callback) {
  if (!('IntersectionObserver' in window)) return;
  let timer;
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      timer = setTimeout(() => { observer.disconnect(); callback(); }, 1000);
    } else {
      clearTimeout(timer);
    }
  }, { threshold: 0.5 });
  observer.observe(element);
}

// NAV SCROLL STATE
const nav = document.getElementById('nav');
function updateNav() { nav.classList.toggle('scrolled', window.scrollY > 20); }
window.addEventListener('scroll', updateNav, { passive: true });
updateNav();

// MOBILE MENU
const navToggle = document.getElementById('navToggle');
const navLinks  = document.getElementById('primaryNavigation');
function setMenu(open) {
  navLinks.classList.toggle('is-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
}
navToggle.addEventListener('click', () => setMenu(navToggle.getAttribute('aria-expanded') !== 'true'));
navLinks.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    navToggle.focus();
  }
});
window.addEventListener('resize', () => { if (window.innerWidth > 960) setMenu(false); });

// SCROLL REVEAL — adds .is-visible once an element is reached. .sl-reveal fades in;
// .sl-watch only gets the class, which starts its own effect in style.css.
const revealTargets = document.querySelectorAll('.sl-reveal, .sl-watch');
if ('IntersectionObserver' in window && !prefersReducedMotion) {
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
  revealTargets.forEach((el) => revealObserver.observe(el));
} else {
  revealTargets.forEach((el) => el.classList.add('is-visible'));
}

// CURSOR LIGHT — a soft patch of the logo's hexagon lattice trails the mouse across
// [data-hex-light] sections. Mouse only: never on touch screens or with reduced motion.
// The patch moves one way and its pattern the other, so the lattice itself stays still.
if (!prefersReducedMotion && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const TILE_WIDTH = 60;
  const TILE_HEIGHT = 87.5;  // one repeat of the lattice, as in style.css
  const wrap = (value, size) => ((value % size) + size) % size;

  document.querySelectorAll('[data-hex-light]').forEach((section) => {
    const light = document.createElement('div');
    const lattice = document.createElement('span');
    light.className = 'hex-light';
    light.setAttribute('aria-hidden', 'true');
    light.append(lattice);
    section.prepend(light);

    const at = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    let frame = 0;

    const place = () => {
      light.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
      lattice.style.transform = `translate3d(${-wrap(at.x, TILE_WIDTH)}px, ${-wrap(at.y, TILE_HEIGHT)}px, 0)`;
    };
    const follow = () => {
      at.x += (target.x - at.x) * 0.14;
      at.y += (target.y - at.y) * 0.14;
      place();
      const settled = Math.abs(target.x - at.x) < 0.5 && Math.abs(target.y - at.y) < 0.5;
      frame = settled ? 0 : requestAnimationFrame(follow);
    };

    section.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const box = section.getBoundingClientRect();
      target.x = event.clientX - box.left;
      target.y = event.clientY - box.top;
      if (!light.classList.contains('is-on')) {  // appear under the cursor instead of flying in
        Object.assign(at, target);
        light.classList.add('is-on');
      }
      if (!frame) frame = requestAnimationFrame(follow);
    }, { passive: true });
    section.addEventListener('pointerleave', () => light.classList.remove('is-on'));
  });
}

// FORM VALIDATION — shared by the contact form and the booking questions.
// Without JavaScript the browser's own validation applies (required, type="email");
// with it, each field shows its own message once the visitor leaves it, clears it
// as they fix it, and every field is checked again on submit.
const FIELD_RULES = {
  name: (value) => value.trim().length >= 2 || 'Enter your full name.',
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim()) || 'Enter a valid email address, like name@company.com.',
  // 10 to 15 digits: a local number with area code, or an international one with country code.
  phone: (value) => {
    const digits = value.replace(/\D/g, '');
    return (/^\+?[\d\s().-]+$/.test(value.trim()) && digits.length >= 10 && digits.length <= 15) || 'Enter a phone number with area code, like 604 555 0123.';
  },
  website: (value) => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(value.trim()) || 'Enter your company website, like company.com.',
  choice: (value) => value !== '' || 'Choose an option.',
  description: (value) => value.trim().length >= 10 || 'Tell us in a sentence what you sell and who buys it.',
};

// fields maps each input's name to a rule; each input's message lives in #<input id>-error.
function attachValidation(formElement, fields) {
  const check = (name) => {
    const input = formElement.elements[name];
    const message = document.getElementById(`${input.id}-error`);
    const result = FIELD_RULES[fields[name]](input.value);
    const valid = result === true;
    input.setAttribute('aria-invalid', String(!valid));
    message.textContent = valid ? '' : result;
    message.hidden = valid;
    return valid;
  };
  formElement.noValidate = true;
  Object.keys(fields).forEach((name) => {
    const input = formElement.elements[name];
    input.addEventListener('blur', () => { if (input.value || input.dataset.touched) check(name); input.dataset.touched = '1'; });
    input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => { if (input.getAttribute('aria-invalid') === 'true') check(name); });
  });
  return {
    invalidFields: () => Object.keys(fields).filter((name) => !check(name)),
    reset: () => Object.keys(fields).forEach((name) => {
      formElement.elements[name].removeAttribute('aria-invalid');
      delete formElement.elements[name].dataset.touched;
    }),
  };
}

// BOOKING — every "Book a Strategy Call" is a plain link to the Google Calendar
// appointment page, so booking still works without JavaScript. With JavaScript every
// booking link (ctrl/cmd and middle clicks included) opens a dialog in two steps:
//   1. qualifying questions, sent to ScaleLab's server (texted to the owner) so the
//      call starts with context;
//   2. the Google Calendar schedule.
// A visitor who sells only to consumers sees a "not a fit" message instead of the
// calendar. Once someone has answered, later booking clicks in the same browser
// session go straight to the calendar.
//
// Measured separately, never conflated (no personal data is sent to GA4):
//   strategy_call_click + <location>_booking_click   a booking link was clicked
//                                (both kept so earlier GA4 reports stay comparable)
//   booking_dialog_open        the dialog opened (step: qualify or calendar)
//   booking_qualify_invalid    the questions were submitted with errors
//   booking_qualify_submit     the questions were answered (qualified: true/false)
//   booking_qualify_send_failed  the answers could not be sent to ScaleLab's server
//   booking_embed_loaded       Google's schedule finished loading
//   booking_embed_slow         it had not loaded after 8 seconds
//   booking_new_tab            the schedule was opened in a new tab instead
// A booked meeting is NOT known here: Google's embed does not tell the page when a
// booking is confirmed.
//
// Clicks are handled by delegation so links added later (the chat widget's booking
// button) behave the same way.
const BOOKING_EMBED_URL = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ2qt7Yk5pjd4beD8UsAZc1Nl4TwkSqc3cMoH4HbjxGi8MoDRUPfAH32a7y6Oa2SuypSIKBZiWNA?gv=true';
const BOOKING_SLOW_MS = 8000;
const BOOKING_QUALIFIED_KEY = 'scalelab-booking-qualified';
const BOOKING_EVENTS = {
  nav: 'nav_booking_click',
  hero: 'hero_booking_click',
  after_proof: 'midpage_booking_click',
  after_process: 'midpage_booking_click',
  final_cta: 'final_booking_click',
  footer: 'final_booking_click',
  chat: 'chat_booking_click',
};
const BOOKING_STEPS = {
  qualify: { number: 'Step 1 of 2', title: 'A few questions first.' },
  nofit: { number: 'Step 1 of 2', title: 'Thanks for your answers.' },
  calendar: { number: 'Step 2 of 2', title: 'Pick a time that works.' },
};
const bookingDialog = document.getElementById('bookingDialog');
const canUseBookingDialog = Boolean(bookingDialog) && typeof bookingDialog.showModal === 'function';
const qualifyForm = document.getElementById('qualifyForm');
let bookingFrame = null;
let bookingOpenedFrom = 'unknown';

// Screen reader hint for links that now open a dialog instead of a new tab.
function prepareBookingLink(link) {
  if (!canUseBookingDialog || link.dataset.bookingReady) return;
  link.dataset.bookingReady = '1';
  link.setAttribute('aria-haspopup', 'dialog');
  const hint = link.querySelector('.sr-only');
  if (hint && /new tab/i.test(hint.textContent)) hint.textContent = ' (opens a scheduling dialog)';
}

function isBookingQualified() {
  try { return sessionStorage.getItem(BOOKING_QUALIFIED_KEY) === '1'; } catch { return false; }
}

function loadBookingFrame() {
  const body = bookingDialog.querySelector('[data-booking-frame]');
  const status = bookingDialog.querySelector('[data-booking-status]');
  bookingFrame = document.createElement('iframe');
  bookingFrame.title = 'Choose a time for a strategy call with ScaleLab AI (Google Calendar)';
  bookingFrame.referrerPolicy = 'strict-origin-when-cross-origin';
  const slow = setTimeout(() => {
    bookingDialog.classList.add('is-slow');
    status.textContent = 'Still loading. You can also open the booking page in a new tab below.';
    trackOnce('booking:slow', 'booking_embed_slow', {});
  }, BOOKING_SLOW_MS);
  bookingFrame.addEventListener('load', () => {
    clearTimeout(slow);
    bookingDialog.classList.remove('is-slow');
    bookingDialog.classList.add('is-loaded');
    status.textContent = '';
    trackOnce('booking:loaded', 'booking_embed_loaded', { cta_location: bookingOpenedFrom });
  }, { once: true });
  bookingFrame.src = BOOKING_EMBED_URL;
  body.append(bookingFrame);
}

function showBookingStep(step, { focusTitle = false } = {}) {
  bookingDialog.dataset.step = step;
  bookingDialog.querySelectorAll('[data-booking-step]').forEach((panel) => { panel.hidden = panel.dataset.bookingStep !== step; });
  bookingDialog.querySelector('[data-booking-foot]').hidden = step !== 'calendar';
  bookingDialog.querySelector('[data-booking-stepnum]').textContent = BOOKING_STEPS[step].number;
  const title = bookingDialog.querySelector('#bookingTitle');
  title.textContent = BOOKING_STEPS[step].title;
  if (step === 'calendar' && !bookingFrame) loadBookingFrame();
  if (focusTitle) title.focus();
}

function openBooking(location) {
  bookingOpenedFrom = location;
  const step = isBookingQualified() ? 'calendar' : 'qualify';
  showBookingStep(step);
  if (!bookingDialog.open) bookingDialog.showModal();
  trackOnce(`booking:dialog:${location}:${step}`, 'booking_dialog_open', { cta_location: location, step });
}

document.querySelectorAll('[data-booking-cta]').forEach(prepareBookingLink);

document.addEventListener('click', (event) => {
  const link = event.target.closest && event.target.closest('[data-booking-cta]');
  if (!link) return;
  const location = link.dataset.bookingCta || 'unknown';
  trackAnalyticsEvent('strategy_call_click', { cta_location: location });
  trackAnalyticsEvent(BOOKING_EVENTS[location] || 'midpage_booking_click', { cta_location: location });
  if (!canUseBookingDialog) {
    trackOnce(`booking:new_tab:${location}`, 'booking_new_tab', { cta_location: location });
    return;
  }
  event.preventDefault();
  prepareBookingLink(link);
  openBooking(location);
});

// Middle clicks would otherwise open the schedule in a new tab, skipping the questions.
document.addEventListener('auxclick', (event) => {
  const link = event.button === 1 && event.target.closest && event.target.closest('[data-booking-cta]');
  if (!link || !canUseBookingDialog) return;
  event.preventDefault();
  openBooking(link.dataset.bookingCta || 'unknown');
});

if (canUseBookingDialog && qualifyForm) {
  const qualifyValidation = attachValidation(qualifyForm, {
    name: 'name', email: 'email', phone: 'phone', website: 'website',
    sells_to: 'choice', offer_and_customer: 'description', cold_email_experience: 'choice', timeline: 'choice',
  });

  qualifyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const invalid = qualifyValidation.invalidFields();
    if (invalid.length) {
      qualifyForm.elements[invalid[0]].focus();
      trackAnalyticsEvent('booking_qualify_invalid', { fields: invalid.join(',') });
      return;
    }
    const fields = qualifyForm.elements;
    const notFit = fields.sells_to.selectedOptions[0].hasAttribute('data-not-fit');
    // Sent urlencoded: the server reads that format, and it needs no CORS preflight.
    // The server decides "not a fit" from the answer itself.
    const data = new URLSearchParams(new FormData(qualifyForm));
    data.set('cta_location', bookingOpenedFrom);

    const button = qualifyForm.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Saving your answers…';
    // The calendar opens even if the answers cannot be sent: a lost form must never lose a booking.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(qualifyForm.action, { method: 'POST', body: data, headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!response.ok) throw new Error('The server did not accept the answers');
    } catch {
      trackAnalyticsEvent('booking_qualify_send_failed', { cta_location: bookingOpenedFrom });
    } finally {
      clearTimeout(timer);
      button.disabled = false;
      button.textContent = 'Continue to the calendar';
    }

    trackAnalyticsEvent('booking_qualify_submit', {
      cta_location: bookingOpenedFrom,
      qualified: !notFit,
      sells_to: fields.sells_to.value,
      cold_email_experience: fields.cold_email_experience.value,
      timeline: fields.timeline.value,
    });
    if (notFit) {
      showBookingStep('nofit', { focusTitle: true });
      return;
    }
    try { sessionStorage.setItem(BOOKING_QUALIFIED_KEY, '1'); } catch { /* Storage is optional. */ }
    showBookingStep('calendar', { focusTitle: true });
  });

  bookingDialog.querySelector('[data-booking-back]').addEventListener('click', () => {
    showBookingStep('qualify');
    qualifyForm.elements.sells_to.focus();
  });

  // "Send us a message": close the dialog and carry the answers into the contact form.
  bookingDialog.querySelector('[data-booking-contact]').addEventListener('click', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    bookingDialog.close();
    const contact = document.getElementById('contactForm');
    const from = qualifyForm.elements;
    [['name', 'name'], ['email', 'email'], ['phone', 'phone'], ['business', 'website'], ['message', 'offer_and_customer']].forEach(([to, source]) => {
      if (contact.elements[to] && !contact.elements[to].value) contact.elements[to].value = from[source].value;
    });
    requestAnimationFrame(() => {
      document.getElementById('contact').scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      contact.elements.message.focus({ preventScroll: true });
    });
  });
}

if (canUseBookingDialog) {
  bookingDialog.querySelector('[data-booking-close]').addEventListener('click', () => bookingDialog.close());
  bookingDialog.querySelector('[data-booking-newtab]').addEventListener('click', () => {
    trackOnce(`booking:new_tab:fallback:${bookingOpenedFrom}`, 'booking_new_tab', { cta_location: bookingOpenedFrom, method: 'fallback' });
  });
  // Native <dialog> handles Escape, focus containment and focus return; this adds backdrop dismissal.
  bookingDialog.addEventListener('click', (event) => {
    if (event.target !== bookingDialog) return;
    const r = bookingDialog.getBoundingClientRect();
    const inside = event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
    if (!inside) bookingDialog.close();
  });
}

// SOLUTIONS — which outcome a visitor explores (once per link per page load).
document.querySelectorAll('[data-solution]').forEach((link) => {
  link.addEventListener('click', () => {
    trackOnce(`solution:${link.dataset.solution}`, 'solution_section_interaction', { solution: link.dataset.solution });
  });
});

// INFRASTRUCTURE BREAKDOWNS — cards rendered from window.SCALELAB_CREATIVES (creatives.js).
const CREATIVE_DIAGRAMS = {
  // Stacked layers: targeting → sending.
  stack: `<svg class="creative-diagram" viewBox="0 0 320 180" fill="none" aria-hidden="true">
      <g stroke="currentColor" stroke-opacity="0.55" stroke-width="1">
        <rect x="70" y="16" width="180" height="24" rx="6"/><rect x="70" y="52" width="180" height="24" rx="6"/>
        <rect x="70" y="88" width="180" height="24" rx="6"/><rect x="70" y="124" width="180" height="24" rx="6" stroke="currentColor"/>
      </g>
      <g fill="currentColor"><circle cx="86" cy="28" r="3"/><circle cx="86" cy="64" r="3"/><circle cx="86" cy="100" r="3"/><circle cx="86" cy="136" r="3"/></g>
      <g stroke="currentColor" stroke-opacity="0.25" stroke-width="6" stroke-linecap="round"><path d="M100 28h80M100 64h110M100 100h64M100 136h96"/></g>
      <path d="M260 28v108" stroke="currentColor" stroke-opacity="0.4" stroke-dasharray="3 4"/>
    </svg>`,
  // Replies branching into qualified / not now / opt-out, one path to a calendar.
  reply: `<svg class="creative-diagram" viewBox="0 0 320 180" fill="none" aria-hidden="true">
      <rect x="20" y="74" width="64" height="32" rx="6" stroke="currentColor" stroke-opacity="0.55"/>
      <g stroke="currentColor" stroke-opacity="0.4"><path d="M84 90h32M116 90c20 0 20-52 44-52M116 90h44M116 90c20 0 20 52 44 52"/></g>
      <g stroke="currentColor" stroke-opacity="0.4"><rect x="160" y="24" width="60" height="28" rx="6" stroke="currentColor"/><rect x="160" y="76" width="60" height="28" rx="6"/><rect x="160" y="128" width="60" height="28" rx="6"/></g>
      <path d="M220 38h36" stroke="currentColor"/>
      <rect x="256" y="18" width="44" height="40" rx="6" stroke="currentColor"/>
      <path d="M256 30h44" stroke="currentColor"/><circle cx="278" cy="44" r="4" fill="currentColor"/>
      <g fill="currentColor" fill-opacity="0.3"><rect x="30" y="86" width="44" height="8" rx="4"/></g>
    </svg>`,
  // Five connected stages with a feedback loop.
  system: `<svg class="creative-diagram" viewBox="0 0 320 180" fill="none" aria-hidden="true">
      <path d="M40 80h240" stroke="currentColor" stroke-opacity="0.5"/>
      <path d="M40 92c0 50 240 50 240 0" stroke="currentColor" stroke-opacity="0.35" stroke-dasharray="3 4"/>
      <g stroke="currentColor" fill="#0D1E35"><circle cx="40" cy="80" r="10"/><circle cx="100" cy="80" r="10"/><circle cx="160" cy="80" r="10"/><circle cx="220" cy="80" r="10"/><circle cx="280" cy="80" r="10"/></g>
      <g fill="currentColor"><circle cx="40" cy="80" r="4"/><circle cx="100" cy="80" r="4"/><circle cx="160" cy="80" r="4"/><circle cx="220" cy="80" r="4"/><circle cx="280" cy="80" r="4"/></g>
      <g fill="currentColor" fill-opacity="0.3"><rect x="24" y="44" width="32" height="6" rx="3"/><rect x="84" y="44" width="32" height="6" rx="3"/><rect x="144" y="44" width="32" height="6" rx="3"/><rect x="204" y="44" width="32" height="6" rx="3"/><rect x="264" y="44" width="32" height="6" rx="3"/></g>
    </svg>`,
};
const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

const hasMedia = (item) => Boolean(item && item.id && item.title && item.media && item.media.src);

// Only creatives with media are rendered; placeholders are never shown.
function renderCreative(item) {
  const media = item.media;
  const card = document.createElement('article');
  card.className = 'creative-card sl-reveal is-visible';
  card.dataset.creativeId = item.id;

  let frame;
  if (media.type === 'image') {
    const image = `<img src="${escapeHTML(media.src)}" alt="${escapeHTML(media.alt || item.title)}" loading="lazy" decoding="async" />`;
    frame = `<div class="creative-frame">${media.href
      ? `<a href="${escapeHTML(media.href)}" target="_blank" rel="noopener" data-creative-click>${image}<span class="sr-only"> (opens in a new tab)</span></a>`
      : image}</div>`;
  } else {
    // Video or embed: show the poster with a play button; nothing heavy loads until play.
    frame = `<div class="creative-frame">
        <span class="creative-status creative-status--live">Watch</span>
        ${media.poster ? `<img src="${escapeHTML(media.poster)}" alt="" loading="lazy" decoding="async" />` : CREATIVE_DIAGRAMS[item.diagram] || ''}
        <button type="button" class="creative-play" data-creative-play aria-label="Play: ${escapeHTML(media.label || item.title)}"><span>${PLAY_ICON}</span></button>
        ${item.duration ? `<span class="creative-duration">${escapeHTML(item.duration)}</span>` : ''}
      </div>`;
  }

  const cta = item.cta && item.cta.href
    ? `<a class="text-link" href="${escapeHTML(item.cta.href)}" target="_blank" rel="noopener" data-creative-click>${escapeHTML(item.cta.label || 'Watch')} <span aria-hidden="true">↗</span></a>`
    : '';

  card.innerHTML = `${frame}
    <div class="creative-body">
      <p class="creative-kicker">${escapeHTML(item.kicker)}</p>
      <h3>${escapeHTML(item.title)}</h3>
      <p>${escapeHTML(item.description)}</p>
      ${cta}
    </div>`;

  const params = { creative_id: item.id };
  whenSeen(card, () => trackOnce(`creative_view:${item.id}`, 'creative_view', params));
  card.querySelectorAll('[data-creative-click]').forEach((link) => {
    link.addEventListener('click', () => trackAnalyticsEvent('creative_click', params));
  });
  const play = card.querySelector('[data-creative-play]');
  if (play) {
    play.addEventListener('click', () => {
      const frameEl = card.querySelector('.creative-frame');
      let player;
      if (media.type === 'embed') {
        player = document.createElement('iframe');
        const url = new URL(media.src, location.href);
        url.searchParams.set('autoplay', '1');
        player.src = url.href;
        player.title = media.label || item.title;
        player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        player.allowFullscreen = true;
      } else {
        player = document.createElement('video');
        player.src = media.src;
        if (media.poster) player.poster = media.poster;
        player.controls = true;
        player.playsInline = true;
        player.setAttribute('aria-label', media.label || item.title);
      }
      frameEl.querySelectorAll('img, svg.creative-diagram, .creative-play, .creative-status, .creative-duration').forEach((node) => node.remove());
      frameEl.append(player);
      if (player.tagName === 'VIDEO') player.play().catch(() => {});
      player.focus();
      trackOnce(`creative_play:${item.id}`, 'creative_play', params);
    });
  }
  return card;
}

// The section ships hidden and is revealed only when there is something to watch.
const creativeGrid = document.getElementById('creativeGrid');
const publishedCreatives = Array.isArray(window.SCALELAB_CREATIVES) ? window.SCALELAB_CREATIVES.filter(hasMedia) : [];
if (creativeGrid && publishedCreatives.length) {
  creativeGrid.replaceChildren(...publishedCreatives.map(renderCreative));
  document.getElementById('breakdowns').hidden = false;
}

// LIVE TIME IN THE WORKFLOW DEMONSTRATION
const liveTime = document.getElementById('liveTime');
function updateLiveTime() {
  const now = new Date();
  liveTime.textContent = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}
if (liveTime) {
  updateLiveTime();
  setInterval(updateLiveTime, 1000);
}

// CONTACT FORM. Sent to ScaleLab's server (the chat backend), which saves it and
// texts it to the owner; it does not book a call. Name, email and phone are required
// (see FORM VALIDATION above), and the server checks the same rules.
const form    = document.getElementById('contactForm');
const success = document.getElementById('formSuccess');
const error   = document.getElementById('formError');
const contactValidation = attachValidation(form, { name: 'name', email: 'email', phone: 'phone' });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const invalid = contactValidation.invalidFields();
  if (invalid.length) {
    form.elements[invalid[0]].focus();
    trackAnalyticsEvent('contact_form_invalid', { fields: invalid.join(',') });
    return;
  }
  const btn = form.querySelector('button[type="submit"]');
  btn.textContent = 'Sending...';
  btn.disabled = true;
  error.classList.remove('visible');

  fetch(form.action, {
    method: 'POST',
    body: new URLSearchParams(new FormData(form)),
    headers: { 'Accept': 'application/json' }
  })
    .then((response) => {
      if (!response.ok) throw new Error('Form submission failed');
      form.reset();
      contactValidation.reset();
      success.classList.add('visible');
      trackAnalyticsEvent('generate_lead');
      setTimeout(() => success.classList.remove('visible'), 6000);
    })
    .catch(() => {
      error.classList.add('visible');
      setTimeout(() => error.classList.remove('visible'), 8000);
    })
    .finally(() => {
      btn.textContent = 'Send Message';
      btn.disabled = false;
    });
});

// SMOOTH SCROLL — CSS scroll-padding-top accounts for the sticky nav.
document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (e) => {
    const href = link.getAttribute('href');
    if (!href || href === '#') return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    history.pushState(null, '', href);
  });
});

// Keep the footer current without requiring annual content edits.
const currentYear = document.getElementById('currentYear');
if (currentYear) currentYear.textContent = new Date().getFullYear();
