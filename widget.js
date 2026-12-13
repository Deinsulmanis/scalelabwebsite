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
    #sla-launcher {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 2147483646;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 12px;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }

    /* ── Tooltip ── */
    #sla-tooltip {
      background: #020D18;
      color: #e8f4f8;
      font-size: 13px;
      padding: 8px 14px;
      border-radius: 20px;
      border: 1px solid rgba(0,212,255,0.25);
      white-space: nowrap;
      box-shadow: 0 4px 20px rgba(0,0,0,0.4);
      animation: sla-fade-in 0.3s ease;
      cursor: pointer;
      display: none;
    }

    /* ── Bubble button ── */
    #sla-bubble {
      width: 58px;
      height: 58px;
      border-radius: 50%;
      background: #00D4FF;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 24px rgba(0,212,255,0.45);
      transition: transform 0.2s ease, box-shadow 0.2s ease;
      position: relative;
      flex-shrink: 0;
    }
    #sla-bubble:hover {
      transform: scale(1.08);
      box-shadow: 0 6px 28px rgba(0,212,255,0.6);
    }
    #sla-bubble svg { width: 26px; height: 26px; fill: #020D18; transition: opacity 0.2s; }
    #sla-bubble .sla-icon-chat  { opacity: 1; position: absolute; }
    #sla-bubble .sla-icon-close { opacity: 0; position: absolute; }
    #sla-launcher.sla-open #sla-bubble .sla-icon-chat  { opacity: 0; }
    #sla-launcher.sla-open #sla-bubble .sla-icon-close { opacity: 1; }

    /* ── Unread badge ── */
    #sla-badge {
      position: absolute;
      top: -2px;
      right: -2px;
      width: 18px;
      height: 18px;
      background: #ff4d6d;
      border-radius: 50%;
      border: 2px solid #fff;
      font-size: 10px;
      font-weight: 700;
      color: #fff;
      display: none;
      align-items: center;
      justify-content: center;
      font-family: 'Segoe UI', sans-serif;
    }
    #sla-badge.sla-visible { display: flex; }

    /* ── Chat window ── */
    #sla-window {
      position: fixed;
      bottom: 98px;
      right: 24px;
      z-index: 2147483645;
      width: 360px;
      height: 520px;
      background: #020D18;
      border: 1px solid rgba(0,212,255,0.18);
      border-radius: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 16px 48px rgba(0,0,0,0.55);
      transform: translateY(16px) scale(0.97);
      opacity: 0;
      pointer-events: none;
      visibility: hidden;
      transition: transform 0.25s cubic-bezier(0.34,1.56,0.64,1), opacity 0.2s ease, visibility 0s linear 0.25s;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }
    #sla-window.sla-visible {
      transform: translateY(0) scale(1);
      opacity: 1;
      pointer-events: all;
      visibility: visible;
      transition: transform 0.25s cubic-bezier(0.34,1.56,0.64,1), opacity 0.2s ease, visibility 0s;
    }

    /* ── Header ── */
    #sla-header {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 14px 16px;
      background: #071a2e;
      border-bottom: 1px solid rgba(0,212,255,0.15);
      flex-shrink: 0;
    }
    #sla-avatar {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      background: rgba(0,212,255,0.12);
      border: 1px solid rgba(0,212,255,0.25);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    #sla-avatar svg { width: 22px; height: 22px; }
    #sla-header-text { flex: 1; min-width: 0; }
    #sla-header-text strong {
      display: block;
      font-size: 13px;
      font-weight: 700;
      color: #00D4FF;
      letter-spacing: 0.02em;
    }
    #sla-header-text span {
      font-size: 11px;
      color: #7da8be;
    }
    #sla-book {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 14px;
      border-radius: 8px;
      background: #00D4FF;
      color: #020D18;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.2s;
    }
    #sla-book:hover { background: #4ADFFF; }
    #sla-book:focus-visible { outline: 2px solid #e8f4f8; outline-offset: 2px; }
    #sla-status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #22c55e;
      box-shadow: 0 0 6px #22c55e;
      flex-shrink: 0;
      animation: sla-pulse 2s infinite;
    }

    /* ── Messages ── */
    #sla-messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scroll-behavior: smooth;
    }
    #sla-messages::-webkit-scrollbar { width: 4px; }
    #sla-messages::-webkit-scrollbar-track { background: transparent; }
    #sla-messages::-webkit-scrollbar-thumb { background: rgba(0,212,255,0.2); border-radius: 2px; }

    .sla-msg {
      display: flex;
      gap: 8px;
      max-width: 88%;
      animation: sla-fade-up 0.22s ease;
    }
    .sla-msg.sla-bot  { align-self: flex-start; }
    .sla-msg.sla-user { align-self: flex-end; flex-direction: row-reverse; }

    .sla-av {
      width: 28px;
      height: 28px;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .sla-msg.sla-bot .sla-av {
      background: rgba(0,212,255,0.1);
      border: 1px solid rgba(0,212,255,0.2);
      color: #00D4FF;
    }
    .sla-msg.sla-user .sla-av {
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.1);
      color: #7da8be;
    }

    .sla-bubble {
      padding: 9px 13px;
      border-radius: 12px;
      font-size: 13px;
      line-height: 1.5;
      word-break: break-word;
    }
    .sla-msg.sla-bot .sla-bubble {
      background: #0d2440;
      border: 1px solid rgba(0,212,255,0.15);
      border-top-left-radius: 3px;
      color: #e8f4f8;
    }
    .sla-msg.sla-user .sla-bubble {
      background: #00D4FF;
      color: #020D18;
      font-weight: 500;
      border-top-right-radius: 3px;
    }

    /* ── Typing indicator ── */
    .sla-typing { display: flex; align-items: center; gap: 4px; padding: 10px 13px; }
    .sla-typing span {
      width: 6px; height: 6px; border-radius: 50%;
      background: #00D4FF; opacity: 0.4;
      animation: sla-bounce 1.2s infinite ease-in-out;
      display: block;
    }
    .sla-typing span:nth-child(2) { animation-delay: 0.15s; }
    .sla-typing span:nth-child(3) { animation-delay: 0.30s; }

    /* ── Input ── */
    #sla-input-area {
      padding: 10px 12px 14px;
      background: #071a2e;
      border-top: 1px solid rgba(0,212,255,0.12);
      flex-shrink: 0;
    }
    #sla-input-row { display: flex; gap: 8px; align-items: flex-end; }
    #sla-input {
      flex: 1;
      background: #0d2440;
      border: 1px solid rgba(0,212,255,0.18);
      border-radius: 8px;
      color: #e8f4f8;
      font-size: 13px;
      font-family: inherit;
      padding: 9px 12px;
      resize: none;
      min-height: 48px;
      max-height: 100px;
      outline: none;
      transition: border-color 0.2s;
      line-height: 1.4;
    }
    #sla-input::placeholder { color: #4a7a96; }
    #sla-input:focus { border-color: #00D4FF; }

    #sla-send {
      width: 48px;
      height: 48px;
      border-radius: 8px;
      background: #00D4FF;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background 0.2s, transform 0.1s;
    }
    #sla-send:hover:not(:disabled) { background: #00a8cc; }
    #sla-send:active:not(:disabled) { transform: scale(0.93); }
    #sla-send:disabled { opacity: 0.38; cursor: not-allowed; }
    #sla-send svg { width: 15px; height: 15px; fill: #020D18; }

    #sla-footer {
      text-align: center;
      font-size: 10px;
      color: #3a6070;
      margin-top: 8px;
      letter-spacing: 0.02em;
    }
    #sla-footer a { color: #5f91a8; text-underline-offset: 2px; }

    /* ── Animations ── */
    @keyframes sla-fade-in {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes sla-fade-up {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes sla-pulse {
      0%, 100% { opacity: 1; }
      50%       { opacity: 0.45; }
    }
    @keyframes sla-bounce {
      0%, 80%, 100% { transform: translateY(0);   opacity: 0.4; }
      40%            { transform: translateY(-5px); opacity: 1;   }
    }

    /* ── Mobile ── */
    /* The window sits above the launcher so the close bubble never covers the send button. */
    @media (max-width: 420px) {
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
    dot.style.background = online ? "#22c55e" : "#f59e0b";
    dot.style.boxShadow = online ? "0 0 6px #22c55e" : "0 0 6px #f59e0b";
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
