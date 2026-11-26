(() => {
  "use strict";

  const STORAGE_KEY_API = "jarvis_pwa_gemini_key";
  const STORAGE_KEY_MODEL = "jarvis_pwa_gemini_model";
  const DEFAULT_MODEL = "gemini-3.8-flash";

  // Supported universal links that Android Chrome opens in installed phone apps
  const SUPPORTED_APPS = {
    youtube: {
      name: "YouTube",
      icon: "▶️",
      url: (q) => q ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` : "https://www.youtube.com"
    },
    whatsapp: {
      name: "WhatsApp",
      icon: "💬",
      url: (q) => q ? `https://wa.me/?text=${encodeURIComponent(q)}` : "https://wa.me/"
    },
    maps: {
      name: "Google Maps",
      icon: "📍",
      url: (q) => q ? `https://maps.google.com/?q=${encodeURIComponent(q)}` : "https://maps.google.com/"
    },
    spotify: {
      name: "Spotify",
      icon: "🎵",
      url: (q) => q ? `https://open.spotify.com/search/${encodeURIComponent(q)}` : "https://open.spotify.com/"
    },
    instagram: {
      name: "Instagram",
      icon: "📸",
      url: () => "https://www.instagram.com/"
    },
    telegram: {
      name: "Telegram",
      icon: "✈️",
      url: () => "https://t.me/"
    },
    gmail: {
      name: "Email / Gmail",
      icon: "✉️",
      url: () => "mailto:"
    },
    google: {
      name: "Google Search",
      icon: "🔎",
      url: (q) => q ? `https://www.google.com/search?q=${encodeURIComponent(q)}` : "https://www.google.com/"
    }
  };

  // DOM References
  const el = {
    connectionStatus: document.getElementById("connectionStatus"),
    langToggleBtn: document.getElementById("langToggleBtn"),
    autoSpeakBtn: document.getElementById("autoSpeakBtn"),
    settingsBtn: document.getElementById("settingsBtn"),
    installBanner: document.getElementById("installBanner"),
    installPwaBtn: document.getElementById("installPwaBtn"),
    orbCanvas: document.getElementById("orbCanvas"),
    orbStateLabel: document.getElementById("orbStateLabel"),
    liveTranscript: document.getElementById("liveTranscript"),
    voiceIndicator: document.getElementById("voiceIndicator"),
    stopSpeakBtn: document.getElementById("stopSpeakBtn"),
    openAppsBtn: document.getElementById("openAppsBtn"),
    openCallBtn: document.getElementById("openCallBtn"),
    openSmsBtn: document.getElementById("openSmsBtn"),
    voiceLoopBtn: document.getElementById("voiceLoopBtn"),
    resetChatBtn: document.getElementById("resetChatBtn"),
    chatContainer: document.getElementById("chatContainer"),
    textForm: document.getElementById("textForm"),
    textInput: document.getElementById("textInput"),
    micBtn: document.getElementById("micBtn"),
    settingsModal: document.getElementById("settingsModal"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    modelSelect: document.getElementById("modelSelect"),
    ttsStatusText: document.getElementById("ttsStatusText"),
    sttStatusText: document.getElementById("sttStatusText"),
    contactApiStatus: document.getElementById("contactApiStatus"),
    downloadIconsBtn: document.getElementById("downloadIconsBtn"),
    clearKeyBtn: document.getElementById("clearKeyBtn"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    appsModal: document.getElementById("appsModal"),
    appsGrid: document.getElementById("appsGrid"),
    callModal: document.getElementById("callModal"),
    callContactHint: document.getElementById("callContactHint"),
    pickCallContactBtn: document.getElementById("pickCallContactBtn"),
    callPhoneInput: document.getElementById("callPhoneInput"),
    confirmCallLink: document.getElementById("confirmCallLink"),
    smsModal: document.getElementById("smsModal"),
    smsContactHint: document.getElementById("smsContactHint"),
    pickSmsContactBtn: document.getElementById("pickSmsContactBtn"),
    smsPhoneInput: document.getElementById("smsPhoneInput"),
    smsBodyInput: document.getElementById("smsBodyInput"),
    confirmSmsLink: document.getElementById("confirmSmsLink")
  };

  // App State
  const state = {
    orbMode: "IDLE", // IDLE | LISTENING | THINKING | SPEAKING | ERROR
    language: "hi-IN", // "hi-IN" (Hindi/Hinglish) or "en-IN"
    autoSpeak: true,
    voiceLoop: false,
    isListening: false,
    isThinking: false,
    isSpeaking: false,
    speechIntensity: 0,
    sessionHistory: [], // Raw Gemini contents turns
    hindiVoice: null,
    deferredInstallPrompt: null,
    speakWatchdog: null
  };

  const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const contactsSupported = ("contacts" in navigator && "ContactsManager" in window);
  let recognition = null;

  // ---------------------------------------------------------------------------
  // 1. Service Worker & PWA Install Prompt
  // ---------------------------------------------------------------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    el.installBanner.classList.remove("hidden");
  });

  el.installPwaBtn.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    el.installBanner.classList.add("hidden");
  });

  // ---------------------------------------------------------------------------
  // 2. Glowing Arc Reactor Canvas Animation
  // ---------------------------------------------------------------------------
  const ctx = el.orbCanvas.getContext("2d");
  let rotSlow = 0;
  let rotFast = 0;
  let pulsePhase = 0;

  function setOrbMode(mode) {
    state.orbMode = mode;
    const labels = {
      IDLE: "CORE ONLINE",
      LISTENING: "LISTENING",
      THINKING: "PROCESSING",
      SPEAKING: "SPEAKING",
      ERROR: "FAULT"
    };
    el.orbStateLabel.textContent = labels[mode] || "CORE ONLINE";
  }

  function renderOrb() {
    const w = el.orbCanvas.width;
    const h = el.orbCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = w * 0.44;

    ctx.clearRect(0, 0, w, h);

    rotSlow += state.orbMode === "THINKING" ? 0.025 : 0.008;
    rotFast -= state.orbMode === "THINKING" ? 0.055 : 0.018;
    pulsePhase += state.orbMode === "SPEAKING" ? 0.16 : 0.045;

    let coreColor = "#00e5ff";
    if (state.orbMode === "ERROR") coreColor = "#ff4d4d";
    else if (state.orbMode === "THINKING") coreColor = "#0088ff";
    else if (state.orbMode === "LISTENING") coreColor = "#38f8ff";

    // Dynamic radius scale
    let waveScale = 1 + Math.sin(pulsePhase) * 0.05;
    if (state.orbMode === "LISTENING") {
      state.speechIntensity *= 0.92;
      waveScale = 1 + Math.sin(pulsePhase * 2.2) * 0.07 + state.speechIntensity * 0.16;
    } else if (state.orbMode === "SPEAKING") {
      waveScale = 1 + Math.sin(pulsePhase) * 0.12;
    }

    // Outer radial glow
    const grad = ctx.createRadialGradient(cx, cy, maxR * 0.1, cx, cy, maxR * 1.12 * waveScale);
    grad.addColorStop(0, coreColor + "55");
    grad.addColorStop(0.6, coreColor + "18");
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 1.12, 0, Math.PI * 2);
    ctx.fill();

    // Outer segmented arcs
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const start = rotSlow + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.88, start, start + 0.95);
      ctx.stroke();
    }

    // Middle counter-rotating segments
    ctx.strokeStyle = "#0088ff";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const start = rotFast + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.7, start, start + 0.55);
      ctx.stroke();
    }

    // Radial ticks
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180 + rotSlow * 0.4;
      const r1 = maxR * 0.54;
      const r2 = maxR * (deg % 45 === 0 ? 0.62 : 0.59);
      ctx.strokeStyle = deg % 45 === 0 ? coreColor : coreColor + "55";
      ctx.lineWidth = deg % 45 === 0 ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
      ctx.lineTo(cx + Math.cos(rad) * r2, cy + Math.sin(rad) * r2);
      ctx.stroke();
    }

    // Inner core circle
    const innerR = maxR * 0.39 * (0.94 + (waveScale - 1) * 0.7);
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = coreColor + "28";
    ctx.beginPath();
    ctx.arc(cx, cy, innerR * 0.86, 0, Math.PI * 2);
    ctx.fill();

    requestAnimationFrame(renderOrb);
  }
  requestAnimationFrame(renderOrb);

  // ---------------------------------------------------------------------------
  // 3. Chat History Rendering (Safe textContent, zero XSS)
  // ---------------------------------------------------------------------------
  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  function addChatMessage(sender, text, isError = false) {
    const row = document.createElement("div");
    row.className = `msg-row ${sender.toLowerCase()}${isError ? " error" : ""}`;

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";

    const meta = document.createElement("div");
    meta.className = "msg-meta";

    const senderSpan = document.createElement("span");
    senderSpan.className = "msg-sender";
    senderSpan.textContent = sender === "USER" ? "YOU" : sender === "JARVIS" ? "J.A.R.V.I.S." : "SYSTEM";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = nowTime();

    meta.append(senderSpan, timeSpan);

    const body = document.createElement("div");
    body.textContent = text;

    bubble.append(meta, body);
    row.appendChild(bubble);
    el.chatContainer.appendChild(row);
    el.chatContainer.scrollTop = el.chatContainer.scrollHeight;
  }

  // ---------------------------------------------------------------------------
  // 4. Hindi Text-to-Speech (TTS)
  // ---------------------------------------------------------------------------
  function loadTtsVoices() {
    if (!("speechSynthesis" in window)) {
      el.ttsStatusText.textContent = "SpeechSynthesis is not supported in this browser.";
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    const hindiVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("hi"));
    state.hindiVoice =
      hindiVoices.find((v) => v.localService) ||
      hindiVoices[0] ||
      voices.find((v) => v.lang && v.lang.toLowerCase() === "en-in") ||
      null;

    if (hindiVoices.length > 0) {
      el.ttsStatusText.textContent = `Hindi Voice Ready: ${state.hindiVoice.name} (${state.hindiVoice.lang})`;
    } else if (voices.length > 0) {
      el.ttsStatusText.textContent = "No hi-IN voice found yet. Enable Hindi in Android Settings → Text-to-speech output.";
    } else {
      el.ttsStatusText.textContent = "Waiting for browser voice list...";
    }
  }

  if ("speechSynthesis" in window) {
    loadTtsVoices();
    window.speechSynthesis.onvoiceschanged = loadTtsVoices;
  } else {
    loadTtsVoices();
  }

  function stopSpeaking() {
    clearTimeout(state.speakWatchdog);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    state.isSpeaking = false;
    el.voiceIndicator.classList.add("hidden");
    if (!state.isListening && !state.isThinking) setOrbMode("IDLE");
  }

  function speakHindi(rawText) {
    if (!state.autoSpeak || !("speechSynthesis" in window)) return;
    const clean = rawText.replace(/[*_`#~]/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return;

    stopSpeaking();

    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "hi-IN";
    if (state.hindiVoice) utterance.voice = state.hindiVoice;
    utterance.pitch = 0.96;
    utterance.rate = 1.0;

    utterance.onstart = () => {
      state.isSpeaking = true;
      el.voiceIndicator.classList.remove("hidden");
      setOrbMode("SPEAKING");
    };

    const finishSpeak = () => {
      clearTimeout(state.speakWatchdog);
      state.isSpeaking = false;
      el.voiceIndicator.classList.add("hidden");
      if (!state.isListening && !state.isThinking) setOrbMode("IDLE");

      // Hands-free conversation loop if enabled
      if (state.voiceLoop && !state.isListening && !state.isThinking) {
        setTimeout(() => {
          if (state.voiceLoop && !state.isListening && !state.isThinking) {
            startListening(true);
          }
        }, 350);
      }
    };

    utterance.onend = finishSpeak;
    utterance.onerror = finishSpeak;

    // Chrome Android fallback watchdog in case onend is dropped on long utterances
    state.speakWatchdog = setTimeout(() => {
      if (state.isSpeaking && !window.speechSynthesis.speaking) {
        finishSpeak();
      }
    }, Math.max(8000, clean.length * 140));

    window.speechSynthesis.speak(utterance);
  }

  el.stopSpeakBtn.addEventListener("click", () => {
    state.voiceLoop = false;
    updateLoopButton();
    stopSpeaking();
  });

  // ---------------------------------------------------------------------------
  // 5. Hindi & Hinglish Speech-to-Text (STT)
  // ---------------------------------------------------------------------------
  function startListening(silentAuto = false) {
    if (!SpeechRecognitionAPI) {
      const msg = "Speech recognition is not supported in this browser. Please open JARVIS AI in Google Chrome on Android.";
      if (!silentAuto) addChatMessage("SYSTEM", msg, true);
      setOrbMode("ERROR");
      return;
    }

    if (state.isSpeaking) stopSpeaking();
    if (state.isListening && recognition) {
      recognition.stop();
      return;
    }

    try {
      recognition = new SpeechRecognitionAPI();
      recognition.lang = state.language;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        state.isListening = true;
        el.micBtn.classList.add("listening");
        setOrbMode("LISTENING");
      };

      recognition.onresult = (event) => {
        let interim = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += chunk;
          else interim += chunk;
        }

        state.speechIntensity = 1.0;

        if (interim.trim()) {
          el.liveTranscript.textContent = `"${interim.trim()}"`;
          el.liveTranscript.classList.remove("hidden");
        }
        if (finalText.trim()) {
          el.liveTranscript.classList.add("hidden");
          el.liveTranscript.textContent = "";
          handleUserPrompt(finalText.trim());
        }
      };

      recognition.onerror = (event) => {
        state.isListening = false;
        el.micBtn.classList.remove("listening");
        el.liveTranscript.classList.add("hidden");

        if (event.error === "aborted") {
          setOrbMode("IDLE");
          return;
        }
        const errorMap = {
          "not-allowed": "Microphone permission denied. Allow Microphone access in Chrome Site Settings.",
          "no-speech": "कोई आवाज़ सुनाई नहीं दी। माइक बटन दबाकर फिर बोलें। (No speech detected)",
          "audio-capture": "No microphone found or another app is using it.",
          "network": "Speech recognition network error. Check your internet connection."
        };
        const msg = errorMap[event.error] || `Voice input error: ${event.error}`;
        addChatMessage("SYSTEM", msg, true);
        setOrbMode("ERROR");
      };

      recognition.onend = () => {
        state.isListening = false;
        el.micBtn.classList.remove("listening");
        el.liveTranscript.classList.add("hidden");
        if (!state.isThinking && !state.isSpeaking && state.orbMode === "LISTENING") {
          setOrbMode("IDLE");
        }
      };

      recognition.start();
    } catch (err) {
      state.isListening = false;
      el.micBtn.classList.remove("listening");
      if (!silentAuto) {
        addChatMessage("SYSTEM", `Could not start microphone: ${err.message}`, true);
      }
      setOrbMode("IDLE");
    }
  }

  el.micBtn.addEventListener("click", () => {
    if (state.isListening && recognition) {
      recognition.stop();
    } else {
      startListening(false);
    }
  });

  // ---------------------------------------------------------------------------
  // 6. Gemini AI Integration + Session Memory
  // ---------------------------------------------------------------------------
  async function callGemini(userText) {
    const apiKey = (localStorage.getItem(STORAGE_KEY_API) || "").trim();
    const model = localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MODEL;

    if (!apiKey) {
      addChatMessage("SYSTEM", "Please add your Gemini API key in Settings (⚙️) first.", true);
      openModal("settingsModal");
      return null;
    }

    const systemPrompt = [
      "You are J.A.R.V.I.S., a smart, polite Iron Man-inspired AI assistant running as a mobile web app.",
      "Reply naturally in conversational Hindi written in Devanagari script (keeping common English words natural where appropriate) so Hindi Text-to-Speech pronounces it clearly, unless the user explicitly asks for pure English.",
      "Keep replies concise (1 to 3 sentences) and clean for voice output without markdown symbols.",
      "Trigger Android browser actions ONLY via these JSON fields:",
      '1. action="OPEN_APP": set target to one of [youtube, whatsapp, maps, spotify, instagram, telegram, gmail, google] and optional query (e.g., song/video/place).',
      '2. action="CALL_CONTACT": when user wants to call someone; put phone number or contact name in target.',
      '3. action="COMPOSE_SMS": when user wants to send an SMS/text message; put recipient name/number in target and SMS text in message.',
      '4. action="NONE": for all general conversation, questions, coding help, or tasks.',
      "Remember the conversation across turns in this session."
    ].join("\n");

    const userTurn = { role: "user", parts: [{ text: userText }] };
    const contents = [...state.sessionHistory.slice(-16), userTurn];

    const payload = {
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      contents,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            reply: { type: "string" },
            action: { type: "string", enum: ["NONE", "OPEN_APP", "CALL_CONTACT", "COMPOSE_SMS"] },
            target: { type: "string" },
            query: { type: "string" },
            message: { type: "string" }
          },
          required: ["reply", "action", "target", "query", "message"]
        }
      }
    };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiErr = data?.error?.message || `HTTP ${response.status}`;
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Invalid Gemini API key (${apiErr}). Check Settings.`);
      }
      if (response.status === 429) {
        throw new Error("Rate limit or quota exceeded. Please wait a moment and try again.");
      }
      throw new Error(`Gemini error (${response.status}): ${apiErr}`);
    }

    const candidateContent = data?.candidates?.[0]?.content;
    const rawText = candidateContent?.parts?.[0]?.text || "";
    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    // Save session turns (preserving model parts if returned)
    state.sessionHistory.push(userTurn);
    state.sessionHistory.push({
      role: "model",
      parts: candidateContent?.parts || [{ text: rawText }]
    });

    try {
      return JSON.parse(rawText);
    } catch {
      return { reply: rawText, action: "NONE", target: "", query: "", message: "" };
    }
  }

  async function handleUserPrompt(text) {
    if (!text || state.isThinking) return;
    addChatMessage("USER", text);

    state.isThinking = true;
    setOrbMode("THINKING");

    try {
      const ai = await callGemini(text);
      state.isThinking = false;
      if (!ai) {
        setOrbMode("IDLE");
        return;
      }

      const reply = (ai.reply || "जी सर।").trim();
      addChatMessage("JARVIS", reply);
      speakHindi(reply);
      executeDeviceAction(ai);
    } catch (err) {
      state.isThinking = false;
      const errMsg = err.message.includes("Failed to fetch")
        ? "Network error: Please check your internet connection."
        : err.message;
      addChatMessage("SYSTEM", errMsg, true);
      setOrbMode("ERROR");
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Device Actions: Supported App Links, Dialer Calls, Contact Picker, SMS
  // ---------------------------------------------------------------------------
  function executeDeviceAction(ai) {
    const action = (ai.action || "NONE").toUpperCase();
    const target = (ai.target || "").trim();
    const query = (ai.query || "").trim();
    const message = (ai.message || "").trim();

    if (action === "OPEN_APP") {
      const key = target.toLowerCase();
      const app = SUPPORTED_APPS[key];
      if (!app) {
        openModal("appsModal");
        addChatMessage("SYSTEM", `Opened supported apps list (web apps cannot directly launch arbitrary system packages like "${target}").`);
        return;
      }
      const url = app.url(query);
      window.open(url, "_blank", "noopener,noreferrer");
      addChatMessage("SYSTEM", `Opening ${app.name}...`);
    } else if (action === "CALL_CONTACT") {
      openCallDialog(target);
    } else if (action === "COMPOSE_SMS") {
      openSmsDialog(target, message);
    }
  }

  function sanitizePhone(raw) {
    return (raw || "").replace(/[^+0-9]/g, "");
  }

  async function pickSinglePhoneContact() {
    if (!contactsSupported) {
      addChatMessage("SYSTEM", "Contact Picker requires Google Chrome on Android over HTTPS. Please enter the phone number manually.", true);
      return null;
    }
    try {
      const selected = await navigator.contacts.select(["name", "tel"], { multiple: false });
      if (!selected || selected.length === 0) return null;
      const c = selected[0];
      const name = c.name?.[0] || "Selected Contact";
      const tel = c.tel?.[0] || "";
      if (!tel) {
        addChatMessage("SYSTEM", "Selected contact has no phone number.", true);
        return null;
      }
      return { name, tel };
    } catch (err) {
      if (err.name !== "AbortError") {
        addChatMessage("SYSTEM", `Contact picker error: ${err.message}`, true);
      }
      return null;
    }
  }

  function updateCallLink() {
    const phone = sanitizePhone(el.callPhoneInput.value);
    if (phone) {
      el.confirmCallLink.href = `tel:${encodeURIComponent(phone)}`;
      el.confirmCallLink.classList.remove("disabled");
    } else {
      el.confirmCallLink.href = "#";
      el.confirmCallLink.classList.add("disabled");
    }
  }

  function openCallDialog(target = "") {
    const cleanNum = sanitizePhone(target);
    const looksLikeNumber = cleanNum.length >= 3 && /^[+0-9()\-\s]+$/.test(target);
    el.callPhoneInput.value = looksLikeNumber ? cleanNum : "";
    el.callContactHint.textContent = target && !looksLikeNumber
      ? `Tap "Pick Contact from Phone" to select "${target}" from your contacts.`
      : "Pick a contact or enter a phone number to open the Android Dialer.";
    updateCallLink();
    openModal("callModal");
  }

  function updateSmsLink() {
    const phone = sanitizePhone(el.smsPhoneInput.value);
    const body = el.smsBodyInput.value || "";
    if (phone) {
      el.confirmSmsLink.href = `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(body)}`;
      el.confirmSmsLink.classList.remove("disabled");
    } else {
      el.confirmSmsLink.href = "#";
      el.confirmSmsLink.classList.add("disabled");
    }
  }

  function openSmsDialog(target = "", message = "") {
    const cleanNum = sanitizePhone(target);
    const looksLikeNumber = cleanNum.length >= 3 && /^[+0-9()\-\s]+$/.test(target);
    el.smsPhoneInput.value = looksLikeNumber ? cleanNum : "";
    el.smsBodyInput.value = message;
    el.smsContactHint.textContent = target && !looksLikeNumber
      ? `Tap "Pick Contact from Phone" to choose "${target}" as recipient.`
      : "Pick a contact or enter a phone number, review your SMS, and confirm.";
    updateSmsLink();
    openModal("smsModal");
  }

  // Render Apps Grid
  Object.values(SUPPORTED_APPS).forEach((app) => {
    const a = document.createElement("a");
    a.className = "app-tile";
    a.href = app.url("");
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = `${app.icon} ${app.name}`;
    el.appsGrid.appendChild(a);
  });

  // ---------------------------------------------------------------------------
  // 8. Built-in PNG Icon Generator (For Phone-Only Deployment)
  // ---------------------------------------------------------------------------
  function generateAndDownloadIcon(size, filename) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");

    // Dark background
    g.fillStyle = "#02060c";
    g.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.34;

    const radial = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.35);
    radial.addColorStop(0, "rgba(0, 229, 255, 0.55)");
    radial.addColorStop(1, "transparent");
    g.fillStyle = radial;
    g.beginPath();
    g.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = "#00e5ff";
    g.lineWidth = size * 0.045;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = "#0088ff";
    g.lineWidth = size * 0.03;
    g.beginPath();
    g.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = "#e6f7ff";
    g.beginPath();
    g.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    g.fill();

    c.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }, "image/png");
  }

  el.downloadIconsBtn.addEventListener("click", () => {
    generateAndDownloadIcon(192, "icon-192.png");
    setTimeout(() => generateAndDownloadIcon(512, "icon-512.png"), 400);
    addChatMessage("SYSTEM", "Downloaded icon-192.png and icon-512.png to your phone.");
  });

  // ---------------------------------------------------------------------------
  // 9. UI Event Wiring
  // ---------------------------------------------------------------------------
  function openModal(id) {
    document.getElementById(id)?.classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.add("hidden");
  }

  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });

  function updateConnectionHeader() {
    const hasKey = Boolean((localStorage.getItem(STORAGE_KEY_API) || "").trim());
    const model = localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MODEL;
    if (hasKey) {
      el.connectionStatus.textContent = `GEMINI READY • ${model}`;
      el.connectionStatus.className = "brand-sub status-ok";
    } else {
      el.connectionStatus.textContent = "API KEY REQUIRED (TAP ⚙️)";
      el.connectionStatus.className = "brand-sub status-warn";
    }
  }

  function updateLoopButton() {
    el.voiceLoopBtn.textContent = `Loop: ${state.voiceLoop ? "ON" : "OFF"}`;
    el.voiceLoopBtn.classList.toggle("active", state.voiceLoop);
  }

  el.langToggleBtn.addEventListener("click", () => {
    state.language = state.language === "hi-IN" ? "en-IN" : "hi-IN";
    el.langToggleBtn.textContent = state.language === "hi-IN" ? "HI / HINGLISH" : "EN-IN";
  });

  el.autoSpeakBtn.addEventListener("click", () => {
    state.autoSpeak = !state.autoSpeak;
    if (!state.autoSpeak) stopSpeaking();
    el.autoSpeakBtn.textContent = state.autoSpeak ? "🔊" : "🔇";
    el.autoSpeakBtn.classList.toggle("active", state.autoSpeak);
  });

  el.voiceLoopBtn.addEventListener("click", () => {
    state.voiceLoop = !state.voiceLoop;
    updateLoopButton();
  });

  el.settingsBtn.addEventListener("click", () => {
    el.apiKeyInput.value = "";
    el.modelSelect.value = localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MODEL;
    loadTtsVoices();
    el.sttStatusText.textContent = SpeechRecognitionAPI
      ? "Speech-to-Text: Supported in this browser."
      : "Speech-to-Text: NOT supported here. Use Google Chrome on Android.";
    el.contactApiStatus.textContent = contactsSupported
      ? "Contact Picker API: Supported (Chrome Android HTTPS)."
      : "Contact Picker API: Unavailable (requires Chrome Android over HTTPS).";
    openModal("settingsModal");
  });

  el.saveSettingsBtn.addEventListener("click", () => {
    const newKey = el.apiKeyInput.value.trim();
    if (newKey) localStorage.setItem(STORAGE_KEY_API, newKey);
    localStorage.setItem(STORAGE_KEY_MODEL, el.modelSelect.value);
    updateConnectionHeader();
    closeModal("settingsModal");
    addChatMessage("SYSTEM", "Configuration saved on this device.");
  });

  el.clearKeyBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY_API);
    updateConnectionHeader();
    addChatMessage("SYSTEM", "Saved Gemini API key removed.");
  });

  el.openAppsBtn.addEventListener("click", () => openModal("appsModal"));
  el.openCallBtn.addEventListener("click", () => openCallDialog(""));
  el.openSmsBtn.addEventListener("click", () => openSmsDialog("", ""));

  el.resetChatBtn.addEventListener("click", () => {
    stopSpeaking();
    state.sessionHistory = [];
    el.chatContainer.innerHTML = "";
    addChatMessage("JARVIS", "सेशन रीसेट हो गया है सर। नया आदेश दीजिए।");
  });

  el.textForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = el.textInput.value.trim();
    if (!val) return;
    el.textInput.value = "";
    handleUserPrompt(val);
  });

  el.callPhoneInput.addEventListener("input", updateCallLink);
  el.smsPhoneInput.addEventListener("input", updateSmsLink);
  el.smsBodyInput.addEventListener("input", updateSmsLink);

  el.pickCallContactBtn.addEventListener("click", async () => {
    const contact = await pickSinglePhoneContact();
    if (contact) {
      el.callPhoneInput.value = sanitizePhone(contact.tel);
      el.callContactHint.textContent = `Selected: ${contact.name}`;
      updateCallLink();
    }
  });

  el.pickSmsContactBtn.addEventListener("click", async () => {
    const contact = await pickSinglePhoneContact();
    if (contact) {
      el.smsPhoneInput.value = sanitizePhone(contact.tel);
      el.smsContactHint.textContent = `Recipient: ${contact.name}`;
      updateSmsLink();
    }
  });

  el.confirmCallLink.addEventListener("click", () => closeModal("callModal"));
  el.confirmSmsLink.addEventListener("click", () => closeModal("smsModal"));

  // Boot Greeting
  updateConnectionHeader();
  const hasSavedKey = Boolean((localStorage.getItem(STORAGE_KEY_API) || "").trim());
  if (hasSavedKey) {
    addChatMessage("JARVIS", "नमस्ते सर! J.A.R.V.I.S. ऑनलाइन है। माइक दबाइए या अपना संदेश लिखिए।");
  } else {
    addChatMessage("JARVIS", "Welcome! Tap Settings (⚙️) at the top right and paste your free Google AI Studio Gemini API key to activate AI voice & chat.");
  }
})();