(function () {
  "use strict";

  // ── Config ─────────────────────────────────────────────────────────────────
  // Read backend URL from the script tag: <script src="widget.js" data-backend="https://yourserver.com">
  const scriptTag  = document.currentScript ||
    [...document.querySelectorAll("script")].find(s => s.src && s.src.includes("widget.js"));
  const BACKEND    = (scriptTag && scriptTag.getAttribute("data-backend")) || "https://scalelab-agent-production.up.railway.app";
  const API_URL    = BACKEND.replace(/\/$/, "") + "/api/chat";

  // Guard against loading twice
  if (window.__scalelabWidget) return;
  window.__scalelabWidget = true;

  // ── Conversation state ──────────────────────────────────────────────────────
  // v3: assistant turns carry the server's signature (`sig`), which the backend
  // requires when they are sent back. Older stored conversations have none.
  const STORAGE_KEY = "scalelab-chat-v3";
  const savedState = (() => {
    try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
  })();
  const history = Array.isArray(savedState.history) ? savedState.history.slice(-30) : [];
  const conversationId = savedState.conversationId || crypto.randomUUID();
  let   isOpen  = false;
  let   isLoading = false;
  let   greeted = history.length > 0;

  // ── Styles ──────────────────────────────────────────────────────────────────
  const css = `
    /* Colours match style.css: navy and slate, with cyan for actions. */
    #sla-launcher, #sla-window {
      --sla-bg: #020D18; --sla-bar: #0A1628; --sla-card: #0D1E35;
      --sla-text: #F2F5F8; --sla-text-2: #94A3B8; --sla-text-3: #8494AB;
      --sla-line: rgba(0,212,255,0.24); --sla-field: #64748B;
      --sla-cyan: #00D4FF; --sla-cyan-hover: #4ADFFF; --sla-on-cyan: #020D18;
      font-family: 'Mona Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      line-height: 1.5;
    }
    #sla-launcher {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 2147483646;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 12px;
    }

    /* ── Tooltip ── */
    #sla-tooltip {
      display: none;
      padding: 10px 16px;
      border-radius: 4px;
      background: var(--sla-card);
      color: var(--sla-text);
      font-size: 15px;
      white-space: nowrap;
      box-shadow: 0 0 0 1px var(--sla-line), 0 12px 28px rgba(0,0,0,0.45);
      animation: sla-fade-in 0.2s ease-out;
      cursor: pointer;
    }

    /* ── Launcher button ── */
    #sla-bubble {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 58px;
      height: 58px;
      border: 0;
      border-radius: 50%;
      background: var(--sla-cyan);
      color: var(--sla-on-cyan);
      cursor: pointer;
      box-shadow: 0 0 0 3px var(--sla-bg), 0 4px 24px rgba(0,212,255,0.35);  /* the ring keeps it visible over cyan blocks */
      transition: background-color 0.2s;
    }
    #sla-bubble:hover { background: var(--sla-cyan-hover); }
    #sla-bubble:focus-visible { outline: 2px solid var(--sla-text); outline-offset: 3px; }
    #sla-bubble svg { width: 28px; height: 28px; transition: opacity 0.2s; }
    #sla-bubble .sla-icon-chat  { opacity: 1; position: absolute; }
    #sla-bubble .sla-icon-close { opacity: 0; position: absolute; fill: currentColor; }
    #sla-launcher.sla-open #sla-bubble .sla-icon-chat  { opacity: 0; }
    #sla-launcher.sla-open #sla-bubble .sla-icon-close { opacity: 1; }

    /* ── Unread badge ── */
    #sla-badge {
      position: absolute;
      top: -3px;
      right: -3px;
      display: none;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--sla-text);
      color: var(--sla-on-cyan);
      font-size: 13px;
      font-weight: 600;
    }
    #sla-badge.sla-visible { display: flex; }

    /* ── Chat window ── */
    #sla-window {
      position: fixed;
      bottom: 98px;
      right: 24px;
      z-index: 2147483645;
      display: flex;
      flex-direction: column;
      width: 384px;
      height: min(560px, calc(100vh - 122px));
      overflow: hidden;
      border-radius: 4px;
      background: var(--sla-bg);
      color: var(--sla-text);
      color-scheme: dark;
      box-shadow: 0 0 0 1px var(--sla-line), 0 24px 64px rgba(0,0,0,0.6);
      transform: translateY(12px);
      opacity: 0;
      pointer-events: none;
      visibility: hidden;
      transition: transform 0.2s cubic-bezier(0.2,0,0,1), opacity 0.2s ease-out, visibility 0s linear 0.2s;
    }
    #sla-window.sla-visible {
      transform: none;
      opacity: 1;
      pointer-events: all;
      visibility: visible;
      transition: transform 0.2s cubic-bezier(0.2,0,0,1), opacity 0.2s ease-out, visibility 0s;
    }

    /* ── Header ── */
    #sla-header {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
      padding: 14px 16px;
      background: var(--sla-bar);
      border-bottom: 1px solid var(--sla-line);
    }
    #sla-avatar {
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      width: 36px; height: 36px; border-radius: 9px;
      background: rgba(0,212,255,0.12); border: 1px solid rgba(0,212,255,0.25);
    }
    #sla-avatar svg { width: 22px; height: 22px; }
    #sla-header-text { flex: 1; min-width: 0; }
    #sla-header-text strong { display: block; font-size: 16px; font-weight: 600; line-height: 1.3; }
    #sla-header-text span { font-size: 14px; color: var(--sla-text-2); }
    #sla-status-dot { flex-shrink: 0; width: 8px; height: 8px; border-radius: 50%; background: #4ADE80; }
    #sla-book {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      min-height: 44px;
      padding: 0 16px;
      border-radius: 4px;
      background: var(--sla-cyan);
      color: var(--sla-on-cyan);
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color 0.2s;
    }
    #sla-book:hover { background: var(--sla-cyan-hover); }
    #sla-book:focus-visible { outline: 2px solid var(--sla-text); outline-offset: 2px; }

    /* ── Messages ── */
    #sla-messages {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 20px 16px;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      scrollbar-color: var(--sla-line) transparent;
    }
    .sla-msg { max-width: 86%; animation: sla-fade-in 0.2s ease-out; }
    .sla-msg.sla-bot  { align-self: flex-start; }
    .sla-msg.sla-user { align-self: flex-end; }
    /* "AI" / "You": read by screen readers; position and colour show it on screen. */
    .sla-av {
      position: absolute; width: 1px; height: 1px; margin: -1px;
      overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
    }
    .sla-bubble { padding: 11px 14px; border-radius: 4px; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere; }
    .sla-msg.sla-bot .sla-bubble { background: var(--sla-card); }
    .sla-msg.sla-user .sla-bubble { background: var(--sla-cyan); color: var(--sla-on-cyan); }

    /* ── Typing indicator ── */
    .sla-typing { display: flex; align-items: center; gap: 5px; min-height: 22px; }
    .sla-typing span {
      display: block; width: 6px; height: 6px; border-radius: 50%;
      background: var(--sla-cyan); opacity: 0.3;
      animation: sla-type 1.2s infinite ease-in-out;
    }
    .sla-typing span:nth-child(2) { animation-delay: 0.15s; }
    .sla-typing span:nth-child(3) { animation-delay: 0.30s; }

    /* ── Input ── */
    #sla-input-area { flex-shrink: 0; padding: 12px 16px; background: var(--sla-bar); border-top: 1px solid var(--sla-line); }
    #sla-input-row { display: flex; gap: 8px; align-items: flex-end; }
    #sla-input {
      flex: 1;
      min-width: 0;
      min-height: 48px;
      max-height: 100px;
      padding: 11px 12px;
      border: 1px solid var(--sla-field);
      border-radius: 4px;
      background: var(--sla-card);
      color: var(--sla-text);
      font-family: inherit;
      font-size: 16px;
      line-height: 1.5;
      resize: none;
      outline: none;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    #sla-input::placeholder { color: var(--sla-text-3); opacity: 1; }
    #sla-input:focus { border-color: var(--sla-cyan); box-shadow: 0 0 0 3px rgba(0,212,255,0.2); }
    #sla-send {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 48px;
      height: 48px;
      border: none;
      border-radius: 4px;
      background: var(--sla-cyan);
      color: var(--sla-on-cyan);
      cursor: pointer;
      transition: background-color 0.2s;
    }
    #sla-send:hover:not(:disabled) { background: var(--sla-cyan-hover); }
    #sla-send:focus-visible { outline: 2px solid var(--sla-text); outline-offset: 2px; }
    #sla-send:disabled { opacity: 0.45; cursor: not-allowed; }
    #sla-send svg { width: 18px; height: 18px; fill: currentColor; }
    #sla-footer { margin-top: 8px; font-size: 14px; color: var(--sla-text-3); }
    #sla-footer a { color: var(--sla-text-2); text-decoration: underline; text-underline-offset: 3px; }

    /* ── Animations ── */
    @keyframes sla-fade-in {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: none; }
    }
    @keyframes sla-type {
      0%, 80%, 100% { opacity: 0.3; }
      40%           { opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      #sla-window, #sla-window.sla-visible { transition: none; }
      #sla-tooltip, .sla-msg, .sla-typing span { animation: none; }
    }

    /* ── Mobile ── */
    /* The window sits above the launcher so the close button never covers the send button. */
    @media (max-width: 460px) {
      #sla-window {
        right: 8px; left: 8px; bottom: 86px;
        width: auto; height: calc(100vh - 160px); max-height: 560px;
      }
      #sla-launcher { right: 16px; bottom: 16px; }
    }
  `;

  // ── Inject styles ───────────────────────────────────────────────────────────
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ── Build DOM ───────────────────────────────────────────────────────────────
  // ScaleLab hex mark — same icon used across scalelabai.ca
  const HEX_LOGO = `
    <svg viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <polygon points="28,4 52,17 52,39 28,52 4,39 4,17" stroke="#00D4FF" stroke-width="1.5" fill="none"/>
      <polygon points="28,14 44,23 44,33 28,42 12,33 12,23" stroke="#00D4FF" stroke-width="1" fill="none" opacity="0.5"/>
      <line x1="4"  y1="17" x2="12" y2="23" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <line x1="52" y1="17" x2="44" y2="23" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <line x1="4"  y1="39" x2="12" y2="33" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <line x1="52" y1="39" x2="44" y2="33" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <line x1="28" y1="4"  x2="28" y2="14" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <line x1="28" y1="52" x2="28" y2="42" stroke="#00D4FF" stroke-width="1" opacity="0.6"/>
      <circle cx="28" cy="28" r="4"   fill="#00D4FF" opacity="0.9"/>
      <circle cx="28" cy="28" r="2"   fill="#ffffff"/>
      <circle cx="28" cy="4"  r="2.5" fill="#00D4FF"/>
      <circle cx="52" cy="17" r="2.5" fill="#00D4FF"/>
      <circle cx="52" cy="39" r="2.5" fill="#00D4FF"/>
      <circle cx="28" cy="52" r="2.5" fill="#00D4FF"/>
      <circle cx="4"  cy="39" r="2.5" fill="#00D4FF"/>
      <circle cx="4"  cy="17" r="2.5" fill="#00D4FF"/>
    </svg>`;

  // Dark variant for the launcher bubble (solid cyan background needs dark contrast)
  const HEX_LOGO_DARK = `
    <svg class="sla-icon-chat" viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <polygon points="28,4 52,17 52,39 28,52 4,39 4,17" stroke="#020D18" stroke-width="2" fill="none"/>
      <polygon points="28,14 44,23 44,33 28,42 12,33 12,23" stroke="#020D18" stroke-width="1.4" fill="none" opacity="0.6"/>
      <line x1="4"  y1="17" x2="12" y2="23" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <line x1="52" y1="17" x2="44" y2="23" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <line x1="4"  y1="39" x2="12" y2="33" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <line x1="52" y1="39" x2="44" y2="33" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <line x1="28" y1="4"  x2="28" y2="14" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <line x1="28" y1="52" x2="28" y2="42" stroke="#020D18" stroke-width="1.4" opacity="0.7"/>
      <circle cx="28" cy="28" r="4.5" fill="#020D18"/>
      <circle cx="28" cy="28" r="2"   fill="#00D4FF"/>
      <circle cx="28" cy="4"  r="3" fill="#020D18"/>
      <circle cx="52" cy="17" r="3" fill="#020D18"/>
      <circle cx="52" cy="39" r="3" fill="#020D18"/>
      <circle cx="28" cy="52" r="3" fill="#020D18"/>
      <circle cx="4"  cy="39" r="3" fill="#020D18"/>
      <circle cx="4"  cy="17" r="3" fill="#020D18"/>
    </svg>`;

  // Chat window
  const win = document.createElement("div");
  win.id = "sla-window";
  win.setAttribute("role", "dialog");
  win.setAttribute("aria-label", "ScaleLab AI assistant");
  win.setAttribute("aria-modal", "false");
  win.setAttribute("aria-hidden", "true");
  win.innerHTML = `
    <div id="sla-header">
      <div id="sla-avatar">${HEX_LOGO}</div>
      <div id="sla-header-text">
        <strong>ScaleLab AI</strong>
        <span>Website assistant</span>
      </div>
      <div id="sla-status-dot" role="status" aria-label="Checking assistant availability"></div>
      <a id="sla-book" href="https://calendar.app.google/PmFDr6adbhfcExeWA" target="_blank" rel="noopener" data-booking-cta="chat">Book a call</a>
    </div>
    <div id="sla-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
    <div id="sla-input-area">
      <div id="sla-input-row">
        <textarea id="sla-input" aria-label="Message" placeholder="Type a message..." rows="1" maxlength="2000"></textarea>
        <button id="sla-send" aria-label="Send message">
          <svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
        </button>
      </div>
      <div id="sla-footer">AI assistant · <a href="/privacy-policy" target="_blank" rel="noopener">Privacy</a></div>
    </div>
  `;

  // Launcher (bubble + tooltip)
  const launcher = document.createElement("div");
  launcher.id = "sla-launcher";
  launcher.innerHTML = `
    <div id="sla-tooltip" aria-hidden="true">Questions? Ask ScaleLab.</div>
    <button id="sla-bubble" aria-label="Open chat" aria-expanded="false" aria-controls="sla-window">
      ${HEX_LOGO_DARK}
      <svg class="sla-icon-close" viewBox="0 0 24 24">
        <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
      </svg>
      <div id="sla-badge">1</div>
    </button>
  `;

  // Closed: nothing inside the window can take focus.
  win.inert = true;

  document.body.appendChild(win);
  document.body.appendChild(launcher);

  // ── Element refs ────────────────────────────────────────────────────────────
  const messagesEl = document.getElementById("sla-messages");
  const inputEl    = document.getElementById("sla-input");
  const sendBtn    = document.getElementById("sla-send");
  const bubble     = document.getElementById("sla-bubble");
  const badge      = document.getElementById("sla-badge");
  const tooltip    = document.getElementById("sla-tooltip");

  history.forEach((message) => addMessage(message.role === "assistant" ? "bot" : "user", message.content));

  // ── Helpers ─────────────────────────────────────────────────────────────────
  function scrollBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function addMessage(role, text) {
    const wrap = document.createElement("div");
    wrap.className = `sla-msg sla-${role}`;
    const avatar = document.createElement("div");
    avatar.className = "sla-av";
    avatar.textContent = role === "bot" ? "AI" : "You";
    const message = document.createElement("div");
    message.className = "sla-bubble";
    message.textContent = text;
    message.style.whiteSpace = "pre-wrap";
    wrap.append(avatar, message);
    messagesEl.appendChild(wrap);
    scrollBottom();
  }

  function persistHistory() {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ conversationId, history: history.slice(-30) })); } catch { /* Storage is optional. */ }
  }

  function setConnectionState(online) {
    const dot = document.getElementById("sla-status-dot");
    dot.style.background = online ? "#4ADE80" : "#F59E0B";
    dot.setAttribute("aria-label", online ? "Assistant online" : "Assistant unavailable");
  }

  function showTyping() {
    const wrap = document.createElement("div");
    wrap.className = "sla-msg sla-bot";
    wrap.id = "sla-typing";
    wrap.innerHTML = `
      <div class="sla-av">AI</div>
      <div class="sla-bubble"><div class="sla-typing"><span></span><span></span><span></span></div></div>
    `;
    messagesEl.appendChild(wrap);
    scrollBottom();
  }

  function removeTyping() {
    const el = document.getElementById("sla-typing");
    if (el) el.remove();
  }

  function setLoading(state) {
    isLoading         = state;
    sendBtn.disabled  = state;
    inputEl.disabled  = state;
  }

  function autoResize() {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 100) + "px";
  }

  function showBadge() {
    if (!isOpen) badge.classList.add("sla-visible");
  }

  function hideBadge() {
    badge.classList.remove("sla-visible");
  }

  // ── API call ────────────────────────────────────────────────────────────────
  async function fetchAI(messages) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const res = await fetch(API_URL, {
      method  : "POST",
      headers : { "Content-Type": "application/json" },
      body    : JSON.stringify({ conversationId, messages: messages.slice(-30) }),
      signal  : controller.signal,
    }).finally(() => clearTimeout(timeout));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Server error ${res.status}`);
    }
    const data = await res.json();
    return data;
  }

  // ── Send message ─────────────────────────────────────────────────────────────
  async function sendMessage(text) {
    text = text.trim();
    if (!text || isLoading) return;

    addMessage("user", text);
    history.push({ role: "user", content: text });
    persistHistory();

    inputEl.value = "";
    autoResize();
    setLoading(true);
    showTyping();

    try {
      const data = await fetchAI(history);
      const reply = data.content || "";
      removeTyping();
      history.push({ role: "assistant", content: reply, sig: data.sig });
      persistHistory();
      addMessage("bot", reply);
      setConnectionState(true);
      if (data.leadCaptured) sessionStorage.removeItem(STORAGE_KEY);
      if (!isOpen) showBadge();
    } catch (err) {
      removeTyping();
      setConnectionState(false);
      addMessage("bot", err.name === "AbortError" ? "The response took too long. Please try sending your message again." : "The assistant is temporarily unavailable. Please try again shortly.");
      console.error("[ScaleLab chat]", err.message);
    } finally {
      setLoading(false);
      inputEl.focus();
    }
  }

  // ── Open / close ────────────────────────────────────────────────────────────
  function openWidget() {
    isOpen = true;
    win.inert = false;
    win.classList.add("sla-visible");
    win.setAttribute("aria-hidden", "false");
    launcher.classList.add("sla-open");
    bubble.setAttribute("aria-expanded", "true");
    bubble.setAttribute("aria-label", "Close chat");
    tooltip.style.display = "none";
    hideBadge();
    inputEl.focus();

    // Fire greeting on first open
    if (!greeted) {
      greeted = true;
      setLoading(true);
      showTyping();
      fetchAI([{
        role: "user",
        content: "[System: The visitor just opened the chat. Greet them briefly and ask your first question.]"
      }]).then(data => {
        const reply = data.content || "";
        removeTyping();
        history.push({ role: "assistant", content: reply, sig: data.sig });
        persistHistory();
        addMessage("bot", reply);
        setConnectionState(true);
      }).catch(() => {
        removeTyping();
        setConnectionState(false);
        addMessage("bot", "Hi! I couldn't connect just now. Try sending your question, or book a free 30-minute strategy call with the button above.");
      }).finally(() => setLoading(false));
    }
  }

  function closeWidget() {
    isOpen = false;
    win.inert = true;
    win.classList.remove("sla-visible");
    win.setAttribute("aria-hidden", "true");
    launcher.classList.remove("sla-open");
    bubble.setAttribute("aria-expanded", "false");
    bubble.setAttribute("aria-label", "Open chat");
  }

  function toggleWidget() {
    isOpen ? closeWidget() : openWidget();
  }

  // ── Event listeners ─────────────────────────────────────────────────────────
  bubble.addEventListener("click", toggleWidget);
  tooltip.addEventListener("click", openWidget);

  sendBtn.addEventListener("click", () => sendMessage(inputEl.value));

  inputEl.addEventListener("input", autoResize);
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputEl.value);
    }
  });

  // Close on Escape (unless a dialog such as the booking dialog is open on top)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen || document.querySelector("dialog[open]")) return;
    const focusWasInside = win.contains(document.activeElement);
    closeWidget();
    if (focusWasInside) bubble.focus();
  });

  // Tooltip: at most once per browser session, only after the visitor has scrolled
  // past the first screen (so it never competes with the hero), never on small
  // screens or once a conversation exists. Hides itself after 6 seconds.
  const TOOLTIP_KEY = "scalelab-chat-tooltip-shown";
  function onScrollForTooltip() {
    if (window.scrollY < window.innerHeight) return;
    window.removeEventListener("scroll", onScrollForTooltip);
    if (isOpen || greeted || window.innerWidth < 720) return;
    try {
      if (sessionStorage.getItem(TOOLTIP_KEY)) return;
      sessionStorage.setItem(TOOLTIP_KEY, "1");
    } catch { return; }
    tooltip.style.display = "block";
    setTimeout(() => { tooltip.style.display = "none"; }, 6000);
  }
  window.addEventListener("scroll", onScrollForTooltip, { passive: true });

})();
