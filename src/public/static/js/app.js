const LANG_CONFIG = {
    en: { bcp47: "en-US", prefix: "en", promptHint: "Respond naturally in English." },
    ru: { bcp47: "ru-RU", prefix: "ru", promptHint: "Отвечай естественно и кратко на русском языке." },
    es: { bcp47: "es-ES", prefix: "es", promptHint: "Responde de forma natural y concisa en español." },
    de: { bcp47: "de-DE", prefix: "de", promptHint: "Antworte natürlich und präzise auf Deutsch." },
    fr: { bcp47: "fr-FR", prefix: "fr", promptHint: "Réponds naturellement et brièvement en français." },
    zh: { bcp47: "zh-CN", prefix: "zh", promptHint: "请用自然简练的中文回答。" }
};

function isIntroEnabled() {
    const direct = localStorage.getItem("ollavox_show_intro");
    if (direct !== null) return direct !== "false";
    try {
        const prefs = JSON.parse(localStorage.getItem("vanillavox_prefs") || "{}");
        if (typeof prefs.showIntro === "boolean") return prefs.showIntro;
    } catch (_) {}
    return true;
}

"use strict";
const $ = id => document.getElementById(id);
const ico = n => '<svg class="i"><use href="#i-' + n + '"/></svg>';
const DEFAULTS = {
    provider: "ollama", baseUrl: "http://localhost:11434", model: "", temperature: .7, contextSize: 4096,
    systemPrompt: "You are OV, a concise, friendly voice assistant. Answer clearly and naturally.", 
     language: "en", // <-- NEW: "en", "ru", "es", "de", "fr", "zh"
    sttEngine: "native",
    voice: "", speechRate: 1, autoBargeIn: true, stopCommands: "stop, cancel, hold on, never mind, quiet, pause",
    theme: "auto", bgColor: "", accent: "", animBg: true, sfx: true, sfxVolume: .5, bgImage: "", voskModelName: "", bgLogging: false, userName: "",
    showIntro: true,
};
const state = {
    messages: [], prefs: { ...DEFAULTS }, listening: false, continuous: false, generating: false, speaking: false,
    abortController: null, recognition: null, vosk: null, voskRecognizer: null, audioContext: null, processor: null,
    ttsQueue: "", muted: false, micMuted: false, pendingTurn: "", turnTimer: null, echoGuardUntil: 0, lastSpoken: "",
    sessionId: new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")
};

const SoundFX = {
    ctx: null,
    PRESETS: {
        info:  [[660, 0, .09, "sine"], [880, .08, .12, "sine"]],
        ok:    [[523, 0, .09, "sine"], [659, .08, .09, "sine"], [784, .16, .18, "sine"]],
        warn:  [[440, 0, .12, "triangle"], [370, .13, .18, "triangle"]],
        err:   [[220, 0, .14, "square"], [165, .15, .24, "square"]],
        send:  [[600, 0, .06, "sine"], [900, .05, .09, "sine"]],
        receive: [[784, 0, .08, "sine"], [1047, .08, .16, "sine"]],
        micOn: [[500, 0, .07, "sine"], [750, .07, .12, "sine"]],
        micOff:[[750, 0, .07, "sine"], [500, .07, .12, "sine"]]
    },
    get() {
        if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; this.ctx = new AC(); }
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => { });
        return this.ctx;
    },
    play(name) {
        if (!state.prefs.sfx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const notes = this.PRESETS[name]; if (!notes) return;
        try {
            const c = this.get(); if (!c) return;
            const vol = Math.max(0, Math.min(1, Number(state.prefs.sfxVolume))) * .25, t0 = c.currentTime + .01;
            notes.forEach(([f, at, dur, type]) => {
                const o = c.createOscillator(), g = c.createGain();
                o.type = type; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t0 + at);
                g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t0 + at + .015);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
                o.connect(g); g.connect(c.destination);
                o.start(t0 + at); o.stop(t0 + at + dur + .03);
            });
        } catch (e) { }
    }
};
['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => SoundFX.get(), { once: true, passive: true }));

const PreferencesManager = {
    load() { try { state.prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("vanillavox_prefs") || "{}") } } catch (e) { state.prefs = { ...DEFAULTS } } },
    save() { localStorage.setItem("vanillavox_prefs", JSON.stringify(state.prefs)) },
    reset() { state.prefs = { ...DEFAULTS }; this.save(); localStorage.setItem("ollavox_show_intro", "true"); location.reload() }
};

const ChatLogger = {
    STORAGE_KEY: "ollavox_bg_logs",
    toMarkdown(messages = state.messages, meta = {}) {
        if (!messages.length) return "";
        const date = meta.date || new Date().toLocaleString();
        const model = meta.model || state.prefs.model || "Unknown";
        let md = `# ollaVox Chat Log\n- **Date:** ${date}\n- **Model:** ${model}\n\n---\n\n`;
        for (const m of messages) md += `### ${m.role === "user" ? "You" : "Assistant"}\n${m.content.trim()}\n\n`;
        return md;
    },
    downloadMarkdown(mdText, filename) {
        if (!mdText) { UIRenderer.toast("Nothing to export", "warn"); return; }
        const blob = new Blob([mdText], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename || `ollavox-${state.sessionId}.md`; a.click();
        URL.revokeObjectURL(url);
        UIRenderer.toast("Exported Markdown", "ok");
    },
    exportCurrent() { this.downloadMarkdown(this.toMarkdown(state.messages), `ollavox-chat-${state.sessionId}.md`); },
    recordTurn() {
        if (!state.prefs.bgLogging || !state.messages.length) return;
        try {
            const all = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || "{}");
            all[state.sessionId] = { updatedAt: new Date().toLocaleString(), model: state.prefs.model, messages: state.messages };
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(all));
        } catch (e) { console.warn("Background log failed (storage quota?):", e); }
    },
    exportAllBackgroundLogs() {
        try {
            const sessions = Object.entries(JSON.parse(localStorage.getItem(this.STORAGE_KEY) || "{}"));
            if (!sessions.length) { UIRenderer.toast("No background logs found", "warn"); return; }
            const combined = sessions.map(([id, d]) => this.toMarkdown(d.messages, { date: d.updatedAt, model: d.model })).join("\n---\n\n");
            this.downloadMarkdown(combined, `ollavox-all-logs-${new Date().toISOString().slice(0, 10)}.md`);
        } catch (e) { UIRenderer.toast("Failed to read logs", "err"); }
    },
    clearBackgroundLogs() { localStorage.removeItem(this.STORAGE_KEY); UIRenderer.toast("Background logs cleared", "ok"); }
};

const ContextManager = {
    estimate(t) { return Math.ceil((t || "").length / 4) },
    systemContent() {
        const cfg = LANG_CONFIG[state.prefs.language] || LANG_CONFIG.en;
        // r.lang = cfg.bcp47;
        const user = state.prefs.userName ? ` The user's name is ${state.prefs.userName}.` : "";
        return `${state.prefs.systemPrompt} ${cfg.promptHint}${user}`;
    },
    total() { return this.estimate(this.systemContent()) + state.messages.reduce((n, m) => n + this.estimate(m.content), 0) },
    trim(limit) {
        const sys = { role: "system", content: this.systemContent() };
        let budget = Math.max(256, limit) - this.estimate(sys.content) - 64;
        const kept = [];
        for (let i = state.messages.length - 1; i >= 0 && budget > 0; i--) {
            const cost = this.estimate(state.messages[i].content);
            if (cost > budget && kept.length) break;
            kept.unshift(state.messages[i]); budget -= cost;
        }
        return [sys, ...kept];
    }
};

const APIClient = {
    base() { return state.prefs.baseUrl.replace(/\/+$/, "") },
    endpoint() { return this.base() + (state.prefs.provider === "ollama" ? "/api/chat" : "/v1/chat/completions") },
    modelsEndpoint() { return this.base() + (state.prefs.provider === "ollama" ? "/api/tags" : "/v1/models") },
    async models() {
        const r = await fetch(this.modelsEndpoint(), { method: "GET" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        return state.prefs.provider === "ollama" ? (j.models || []).map(m => m.name) : (j.data || []).map(m => m.id);
    },
    async stream(messages, onToken) {
        state.abortController = new AbortController();
        const ctx = Number(state.prefs.contextSize) || 4096;
        const body = state.prefs.provider === "ollama" ? { model: state.prefs.model, messages, options: { num_ctx: ctx, temperature: Number(state.prefs.temperature) }, stream: true }
            : { model: state.prefs.model, messages, temperature: Number(state.prefs.temperature), stream: true };
        const r = await fetch(this.endpoint(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: state.abortController.signal });
        if (!r.ok) throw new Error("HTTP " + r.status + " — " + (await r.text()).slice(0, 180));
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "";
        while (true) {
            const { value, done } = await reader.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n"); buf = lines.pop();
            for (const line of lines) {
                let s = line.trim(); if (!s) continue;
                if (s.startsWith("data:")) s = s.slice(5).trim();
                if (s === "[DONE]") continue;
                try {
                    const j = JSON.parse(s);
                    const tok = state.prefs.provider === "ollama" ? (j.message?.content || "") : (j.choices?.[0]?.delta?.content || "");
                    if (tok) onToken(tok);
                } catch (e) { }
            }
        }
    }
};

const MarkdownParser = {
    esc(s) { return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])) },
    inline(s) {
        return s.replace(/`([^`\n]+)`/g, "<code>$1</code>")
            .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
            .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    },
    render(t) {
        const blocks = [];
        let s = this.esc(t);
        const stash = (lang, code) => { blocks.push('<div class="codeblock"><div class="codehead"><span>' + (lang || "code") + '</span><button type="button" class="code-copy">Copy</button></div><pre><code>' + code + '</code></pre></div>'); return "\u0000" + (blocks.length - 1) + "\u0000"; };
        s = s.replace(/```(\w*)\n([\s\S]*?)```/g, (m, l, c) => stash(l, c));
        s = s.replace(/```(\w*)\n([\s\S]*)$/, (m, l, c) => stash(l, c));
        const out = []; let list = null, para = [];
        const flushP = () => { if (para.length) { out.push("<p>" + para.join("<br>") + "</p>"); para = []; } };
        const flushL = () => { if (list) { out.push("</" + list + ">"); list = null; } };
        for (const line of s.split("\n")) {
            let m;
            if (/^\u0000\d+\u0000$/.test(line.trim())) { flushP(); flushL(); out.push(line.trim()); }
            else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { flushP(); if (list !== "ul") { flushL(); out.push("<ul>"); list = "ul"; } out.push("<li>" + this.inline(m[1]) + "</li>"); }
            else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { flushP(); if (list !== "ol") { flushL(); out.push("<ol>"); list = "ol"; } out.push("<li>" + this.inline(m[1]) + "</li>"); }
            else if ((m = line.match(/^#{1,6}\s+(.*)/))) { flushP(); flushL(); out.push("<h4>" + this.inline(m[1]) + "</h4>"); }
            else if (!line.trim()) { flushP(); flushL(); }
            else { flushL(); para.push(this.inline(line)); }
        }
        flushP(); flushL();
        return out.join("").replace(/\u0000(\d+)\u0000/g, (m, i) => blocks[+i]);
    },
    plain(t) { return t.replace(/```[\s\S]*?```/g, " code block ").replace(/[#*_`>]/g, "").replace(/\[(.*?)\]\(.*?\)/g, "$1") }
};

const UIRenderer = {
    nearBottom() { const c = $("chat"); return c.scrollHeight - c.scrollTop - c.clientHeight < 140 },
    scroll(smooth) { const c = $("chat"); c.scrollTo({ top: c.scrollHeight, behavior: smooth ? "smooth" : "auto" }) },
    time() { return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) },
    empty() {
        const d = document.createElement("div"); d.className = "empty"; d.id = "emptyState";
        d.innerHTML = '<div class="big">' + ico("logo") + '</div><h2 class="logo-font">Hi, I\'m OV</h2><p>Chat or talk with your preferred model. Use headphones in hands-free mode to avoid speaker-to-mic self-interruption.</p><div class="chips"></div>';
        ["Explain how local LLMs work", "Give me a quick morning routine", "Help me debug some JavaScript", "Tell me a short story"].forEach(t => {
            const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = t; b.onclick = () => App.send(t); d.querySelector(".chips").appendChild(b);
        });
        $("chat").appendChild(d);
    },
    add(role, text) {
        $("emptyState")?.remove();
        const d = document.createElement("div"); d.className = "msg " + role;
        d.innerHTML = '<div class="avatar">' + (role === "user" ? "You" : ico("logo")) + '</div><div class="bubble"><div class="meta"><span class="name">' +
            (role === "user" ? "You" : "Assistant") + '</span><span class="time">' + this.time() + '</span><button type="button" class="copy" title="Copy" aria-label="Copy message">' + ico("copy") + '</button></div><div class="body"></div></div>';
        d._text = text || "";
        d.querySelector(".copy").onclick = () => { navigator.clipboard?.writeText(d._text); UIRenderer.toast("Copied", "ok") };
        if (text) d.querySelector(".body").innerHTML = MarkdownParser.render(text);
        else { d.classList.add("streaming"); d.querySelector(".body").innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; }
        $("chat").appendChild(d); this.scroll(true); return d;
    },
    update(el, text) {
        const stick = this.nearBottom();
        el._text = text;
        el.querySelector(".body").innerHTML = text ? MarkdownParser.render(text) : '<span class="typing"><i></i><i></i><i></i></span>';
        if (stick) this.scroll(false);
    },
    finish(el, text) { el.classList.remove("streaming"); if (text !== undefined && !text) el.querySelector(".body").innerHTML = ""; },
    pill(text) {
        const p = $("statusPill");
        p.className = text ? "show" : "";
        if (text) {
            p.textContent = text;
            if (/Listening/.test(text)) p.classList.add("listening-mode");
            if (/Thinking/.test(text)) p.classList.add("processing-mode");
            if (/Speaking/.test(text)) p.classList.add("speaking-mode");
            if (/Muted/.test(text)) p.classList.add("muted-mode");
        }
        $("stopBtn").classList.toggle("show", !!text && !/Listening|Muted/.test(text));
        $("micBtn").classList.toggle("active", state.listening && !state.continuous);
        $("micBtn").classList.toggle("live", state.listening && !state.continuous);
        $("continuousBtn").classList.toggle("active", state.continuous);
        $("continuousBtn").classList.toggle("live", state.continuous);
    },
    toast(t, type) {
        const box = $("toast"), x = document.createElement("div");
        x.className = "toastItem " + (type || "info"); x.textContent = t; box.appendChild(x);
        SoundFX.play(type || "info");
        while (box.children.length > 3) box.firstChild.remove();
        setTimeout(() => { x.classList.add("out"); setTimeout(() => x.remove(), 300) }, 2600);
    },
    // badge() { $("ctxBadge").textContent = ContextManager.total() + " / " + (Number(state.prefs.contextSize) || 4096) + " tokens" },
    // status(cls, text) { $("statusDot").className = "dot " + cls; $("statusText").textContent = text }
        badge() { $("ctxBadge").textContent = ContextManager.total() + " / " + (Number(state.prefs.contextSize) || 4096) + " tokens" },
    status(cls, text) {
        const dot = $("statusDot");
        const label = $("statusText");
        const badge = $("ctxBadge");
        const wrap = $("unifiedStatus");

        dot.className = "dot " + cls;
        label.textContent = text;

        const isConnected = cls === "ok";
        if (wrap) wrap.classList.toggle("is-connected", isConnected);
        if (label) label.style.display = isConnected ? "none" : "inline";
        if (badge) badge.style.display = isConnected ? "inline" : "none";
    }
};

const BargeInController = {
    interrupt() {
        window.speechSynthesis.cancel();
        state.speaking = false; state.ttsQueue = "";
        if (state.abortController) { state.abortController.abort(); state.abortController = null; }
        state.generating = false;
        clearTimeout(state.turnTimer); state.pendingTurn = "";
        UIRenderer.pill(state.listening ? (state.continuous ? "Listening continuously" : "Listening") : "");
        UIRenderer.status("warn", "Interrupted");
        setTimeout(() => { if (!state.listening) UIRenderer.status(state.prefs.model ? "ok" : "warn", state.prefs.model ? "Ready" : "Disconnected"); }, 900);
    },
    isStopCommand(t) {
        const norm = t.trim().toLowerCase().replace(/[.,!?]/g, "").replace(/\s+/g, " ");
        const stops = state.prefs.stopCommands.split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
        return stops.some(s => norm === s || norm.startsWith(s + " ") || norm.endsWith(" " + s));
    }
};

const SpeechEngine = {
    voices() { return window.speechSynthesis?.getVoices?.() || []; },
    toggleMicMute() {
        state.micMuted = !state.micMuted;
        $("micMuteBtn").classList.toggle("off", state.micMuted);
        if (state.micMuted) {
            clearTimeout(state.turnTimer); state.pendingTurn = ""; $("prompt").value = "";
            $("wave")?.classList.add("off");
            if (state.listening) UIRenderer.pill("Mic Muted");
            UIRenderer.toast("Microphone muted", "warn");
        } else {
            if (state.listening) { $("wave")?.classList.remove("off"); UIRenderer.pill(state.continuous ? "Listening continuously" : "Listening"); }
            UIRenderer.toast("Microphone unmuted", "ok");
        }
    },
        populateVoices() {
        const sel = $("voiceSelect");
        const langPrefix = (LANG_CONFIG[state.prefs.language] || LANG_CONFIG.en).prefix;
        const allVoices = this.voices();
        // Prioritize voices matching the selected language, fallback to all voices
        const matched = allVoices.filter(v => v.lang.toLowerCase().startsWith(langPrefix));
        const list = matched.length ? matched : allVoices;

        sel.innerHTML = '<option value="">System default (' + langPrefix.toUpperCase() + ')</option>';
        list.forEach(v => {
            const o = document.createElement("option");
            o.value = v.name;
            o.textContent = v.name + " (" + v.lang + ")";
            sel.appendChild(o);
        });
        if (state.prefs.voice && list.some(v => v.name === state.prefs.voice)) {
            sel.value = state.prefs.voice;
        } else {
            state.prefs.voice = "";
        }
    },
    // Unicode-safe normalization (preserves Cyrillic, CJK, accented Latin, etc.)
    normalize(t) {
        return (t || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
    },

    // normalize(t) { return (t || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim(); },
    isEchoGuardActive() { return state.speaking || window.speechSynthesis.speaking || window.speechSynthesis.pending || Date.now() < state.echoGuardUntil; },
    isEcho(t) {
        const heard = this.normalize(t), spoken = this.normalize(state.lastSpoken);
        if (!heard || !spoken || !this.isEchoGuardActive()) return false;
        if (heard.length >= 4 && spoken.includes(heard)) return true;
        const aw = heard.split(" ").filter(w => w.length > 2), bw = new Set(spoken.split(" "));
        if (aw.length === 0) return true;
        return (aw.filter(w => bw.has(w)).length / aw.length) >= 0.45;
    },
    queueTurn(text) {
        if (this.isEcho(text)) { UIRenderer.toast("Ignored self-echo"); return; }
        state.pendingTurn = (state.pendingTurn ? state.pendingTurn + " " : "") + text;
        clearTimeout(state.turnTimer);
        state.turnTimer = setTimeout(() => {
            const turn = state.pendingTurn.trim(); state.pendingTurn = "";
            if (!turn || this.isEcho(turn)) return;
            if (this.isEchoGuardActive() || state.generating) {
                if (!state.prefs.autoBargeIn) { UIRenderer.toast("Waiting for assistant to finish"); return; }
                BargeInController.interrupt();
                setTimeout(() => App.send(turn), 180);
            } else App.send(turn);
        }, 1100);
    },
    speak(text) {
        const cleanText = MarkdownParser.plain(text).trim();
        if (state.muted || !cleanText || !("speechSynthesis" in window)) return;
        const u = new SpeechSynthesisUtterance(cleanText);
        const v = this.voices().find(x => x.name === state.prefs.voice);
        if (v) u.voice = v;
        u.rate = Number(state.prefs.speechRate) || 1;
        state.lastSpoken = ((state.lastSpoken || "") + " " + cleanText).slice(-800);
        state.echoGuardUntil = Date.now() + Math.max(3500, cleanText.length * 90);
        u.onstart = () => { state.speaking = true; UIRenderer.pill("Speaking..."); };
        const fin = () => {
            if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
                state.speaking = false; state.echoGuardUntil = Date.now() + 1200;
                if (!state.generating) UIRenderer.pill(state.listening ? (state.continuous ? "Listening continuously" : "Listening") : "");
            }
        };
        u.onend = fin; u.onerror = fin;
        speechSynthesis.speak(u);
    },
    flushTTS(full) {
        const parts = full.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
        const speakable = parts.slice(0, -1).join(" ");
        if (speakable) { this.speak(speakable); return parts[parts.length - 1]; }
        return full;
    },
    nativeSupported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },
    startNative(continuous) {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SR) { UIRenderer.toast("Native speech recognition unavailable; use Vosk", "warn"); return false; }
        this.stop();
        const r = new SR();
        state.recognition = r; r.continuous = continuous; r.interimResults = true; 
        // r.lang = navigator.language || "en-US";
        const cfg = LANG_CONFIG[state.prefs.language] || LANG_CONFIG.en;
        r.lang = cfg.bcp47;
        r.onresult = e => {
            if (state.micMuted) return;
            let interim = "", final = "";
            for (let i = e.resultIndex; i < e.results.length; i++) {
                const res = e.results[i];
                if (res.isFinal) final += res[0].transcript; else interim += res[0].transcript;
            }
            if (SpeechEngine.isEchoGuardActive()) {
                $("prompt").value = "";
                const candidate = (final || interim).trim();
                if (!candidate) return;
                if (BargeInController.isStopCommand(candidate)) { BargeInController.interrupt(); UIRenderer.toast("Interrupted"); return; }
                if (!state.prefs.autoBargeIn || SpeechEngine.isEcho(candidate)) return;
                if (final && candidate.split(/\s+/).length >= 2) { BargeInController.interrupt(); SpeechEngine.queueTurn(candidate); }
                return;
            }
            if (interim) {
                $("prompt").value = interim;
                if (state.prefs.autoBargeIn && state.generating && !SpeechEngine.isEcho(interim) && interim.trim().split(/\s+/).length >= 2) BargeInController.interrupt();
            }
            if (final) {
                const text = final.trim(); $("prompt").value = "";
                if (!text) return;
                if (BargeInController.isStopCommand(text)) { BargeInController.interrupt(); UIRenderer.toast("Interrupted"); return; }
                if (SpeechEngine.isEcho(text)) { UIRenderer.toast("Ignored possible microphone echo"); return; }
                SpeechEngine.queueTurn(text);
            }
        };
        r.onerror = e => { if (e.error !== "no-speech") UIRenderer.toast("Mic error: " + e.error, "err"); };
        r.onend = () => {
            if (state.continuous) setTimeout(() => { try { r.start(); } catch (e) { } }, 150);
            else { state.listening = false; UIRenderer.pill(state.speaking ? "Speaking..." : ""); $("wave").classList.add("off"); }
        };
        try {
            r.start();
            state.listening = true; state.continuous = !!continuous; SoundFX.play("micOn");
            UIRenderer.pill(state.micMuted ? "Mic Muted" : (continuous ? "Listening continuously" : "Listening"));
            if (!state.micMuted) $("wave").classList.remove("off");
            return true;
        } catch (e) { UIRenderer.toast("Could not start microphone", "err"); return false; }
    },
    async startVosk(continuous) {
        if (typeof Vosk === "undefined") {
            try {
                await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "./vosk.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
            } catch (e) { UIRenderer.toast("Load local vosk.js beside this file, then select a model .zip", "warn"); return false; }
        }
        if (!state.voskModel) { UIRenderer.toast("Choose a local Vosk model .zip in Settings", "warn"); return false; }
        try {
            if (!state.vosk) {
                const model = await Vosk.createModel(state.voskModel);
                state.vosk = model;
                state.audioContext = new (window.AudioContext || window.webkitAudioContext)();
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                const source = state.audioContext.createMediaStreamSource(stream);
                state.processor = state.audioContext.createScriptProcessor(4096, 1, 1);
                state.voskRecognizer = new model.KaldiRecognizer(16000);
                state.voskRecognizer.on("result", e => {
                    const text = (e.result?.text || "").trim();
                    if (!text) return;
                    if (BargeInController.isStopCommand(text)) { BargeInController.interrupt(); UIRenderer.toast("Interrupted"); return; }
                    if (SpeechEngine.isEcho(text)) { UIRenderer.toast("Ignored possible microphone echo"); return; }
                    if (SpeechEngine.isEchoGuardActive() && !state.prefs.autoBargeIn) return;
                    SpeechEngine.queueTurn(text);
                });
                state.voskRecognizer.on("partialresult", e => {
                    const t = (e.result?.partial || "").trim();
                    if (SpeechEngine.isEchoGuardActive()) {
                        $("prompt").value = "";
                        if (t && BargeInController.isStopCommand(t)) { BargeInController.interrupt(); UIRenderer.toast("Interrupted"); }
                        return;
                    }
                    $("prompt").value = t;
                    if (t && state.prefs.autoBargeIn && state.generating && !SpeechEngine.isEcho(t)) BargeInController.interrupt();
                });
                state.processor.onaudioprocess = ev => {
                    if (state.micMuted) return;
                    if (SpeechEngine.isEchoGuardActive() && !state.prefs.autoBargeIn) return;
                    try { state.voskRecognizer.acceptWaveform(ev.inputBuffer); } catch (e) { }
                };
                source.connect(state.processor);
                state.processor.connect(state.audioContext.destination);
            }
            state.listening = true; state.continuous = continuous;
            UIRenderer.pill(continuous ? "Listening continuously" : "Listening");
            $("wave").classList.remove("off");
            return true;
        } catch (e) { UIRenderer.toast("Vosk initialization failed", "err"); return false; }
    },
    stop() {
        if (state.listening) SoundFX.play("micOff");
        try { state.recognition?.stop() } catch (e) { }
        try { state.voskRecognizer?.removeAllListeners?.() } catch (e) { }
        state.listening = false; state.continuous = false;
        UIRenderer.pill(state.speaking ? "Speaking..." : ""); $("wave").classList.add("off");
    }
};

const App = {
    async refreshModels() {
        UIRenderer.status("warn", "Connecting…");
        try {
            const models = await APIClient.models(); const sel = $("modelSelect"); sel.innerHTML = "";
            if (!models.length) sel.innerHTML = '<option value="">No models found</option>';
            models.forEach(m => { const o = document.createElement("option"); o.value = m; o.textContent = m; sel.appendChild(o) });
            if (state.prefs.model && models.includes(state.prefs.model)) sel.value = state.prefs.model;
            else if (models[0]) { sel.value = models[0]; state.prefs.model = models[0]; PreferencesManager.save() }
            UIRenderer.status("ok", "Connected"); 
            $("corsTip").style.display = "none";
            UIRenderer.toast("Connected · " + models.length + " model" + (models.length === 1 ? "" : "s"), "ok");
        } catch (e) {
            UIRenderer.status("danger", "Disconnected"); $("corsTip").style.display = "block";
            UIRenderer.toast("Can't reach " + state.prefs.baseUrl, "err");
        }
    },
    async send(text) {
        text = (typeof text === "string" ? text : $("prompt").value).trim();
        if (!text) return;
        if (!state.prefs.model) { UIRenderer.toast("Select a model first", "warn"); return; }
        if (state.generating) { BargeInController.interrupt(); await new Promise(r => setTimeout(r, 100)); }
        $("prompt").value = ""; $("prompt").style.height = "auto";
        state.messages.push({ role: "user", content: text });
        ChatLogger.recordTurn();
        UIRenderer.add("user", text); SoundFX.play("send");
        const aiEl = UIRenderer.add("assistant", "");
        state.generating = true;
        UIRenderer.pill("Thinking...");
        UIRenderer.badge();
        let full = "", pending = "";
        try {
            await APIClient.stream(ContextManager.trim(Number(state.prefs.contextSize) || 4096), tok => {
                full += tok; pending += tok;
                pending = SpeechEngine.flushTTS(pending);
                UIRenderer.update(aiEl, full);
            });
            if (pending.trim()) { UIRenderer.pill("Speaking..."); SpeechEngine.speak(pending); }
            state.messages.push({ role: "assistant", content: full });
            ChatLogger.recordTurn();
            SoundFX.play("receive");
        } catch (e) {
            if (e.name !== "AbortError") {
                UIRenderer.update(aiEl, full + "\n\n**Error:** " + e.message);
                UIRenderer.toast("Request failed", "err");
            } else if (full.trim()) {
                state.messages.push({ role: "assistant", content: full + " [interrupted]" });
                ChatLogger.recordTurn();
            }
        } finally {
            UIRenderer.finish(aiEl, full);
            state.generating = false; state.abortController = null;
            UIRenderer.pill(state.speaking ? "Speaking..." : (state.listening ? (state.continuous ? "Listening continuously" : "Listening") : ""));
            UIRenderer.badge();
        }
    },
    resolvedTheme() {
        const t = state.prefs.theme;
        if (t === "auto") return matchMedia("(prefers-color-scheme: light)").matches ? "slate" : "midnight";
        return t;
    },
    applyTheme() {
        const root = document.documentElement, p = state.prefs, th = this.resolvedTheme();
        root.dataset.theme = th;
        root.style.removeProperty("--bg-primary"); root.style.removeProperty("--accent");
        if (p.bgColor) root.style.setProperty("--bg-primary", p.bgColor);
        if (p.accent) root.style.setProperty("--accent", p.accent);
        document.querySelectorAll(".blob").forEach(b => b.style.animationPlayState = p.animBg ? "running" : "paused");
        document.querySelector(".bg").style.display = p.animBg ? "block" : "none";
        $("bgLayer").style.backgroundImage = p.bgImage ? 'url("' + p.bgImage.replace(/"/g, "") + '")' : "none";
        document.querySelectorAll(".swatch").forEach(s => s.classList.toggle("sel", s.dataset.accent === (p.accent || "")));
        document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--bg-primary").trim() || "#0b0f17";
    },
    bind() {
        const save = () => { PreferencesManager.save(); App.applyTheme(); UIRenderer.badge() };
        matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => { if (state.prefs.theme === "auto") App.applyTheme() });
        $("provider").onchange = e => { state.prefs.provider = e.target.value; state.prefs.baseUrl = e.target.value === "ollama" ? "http://localhost:11434" : "http://localhost:1234"; $("baseUrl").value = state.prefs.baseUrl; save(); App.refreshModels() };
        $("modelSelect").onchange = e => { state.prefs.model = e.target.value; save() };
        $("baseUrl").onchange = e => { state.prefs.baseUrl = e.target.value.trim(); save(); App.refreshModels() };
        $("temperature").oninput = e => { state.prefs.temperature = Number(e.target.value); $("tempVal").textContent = Number(e.target.value).toFixed(2); save() };
        $("contextSize").onchange = e => { if (e.target.value === "custom") $("customContext").style.display = "block"; else { state.prefs.contextSize = Number(e.target.value); $("customContext").style.display = "none"; save() } };
        $("customContext").oninput = e => { state.prefs.contextSize = Number(e.target.value) || 4096; save() };
        $("systemPrompt").oninput = e => { state.prefs.systemPrompt = e.target.value; save() };
        document.querySelectorAll("[data-persona]").forEach(b => b.onclick = () => { state.prefs.systemPrompt = b.dataset.persona; $("systemPrompt").value = b.dataset.persona; save(); UIRenderer.toast("Persona applied", "ok") });
        $("sttEngine").onchange = e => { state.prefs.sttEngine = e.target.value; save() };
        $("voskModel").onchange = e => { state.voskModel = e.target.files[0]; state.prefs.voskModelName = state.voskModel?.name || ""; save(); UIRenderer.toast("Vosk model selected", "ok") };
        $("voiceSelect").onchange = e => { state.prefs.voice = e.target.value; save() };
        $("speechRate").oninput = e => { state.prefs.speechRate = Number(e.target.value); $("rateVal").textContent = Number(e.target.value).toFixed(2) + "x"; save() };
        $("autoBargeIn").onchange = e => { state.prefs.autoBargeIn = e.target.checked; save() };
        $("stopCommands").oninput = e => { state.prefs.stopCommands = e.target.value; save() };
        $("theme").onchange = e => { state.prefs.theme = e.target.value; save() };
        $("themeBtn").onclick = () => { state.prefs.theme = App.resolvedTheme() === "slate" ? "midnight" : "slate"; state.prefs.bgColor = ""; $("theme").value = state.prefs.theme; save() };
        $("sfx").onchange = e => { state.prefs.sfx = e.target.checked; save(); SoundFX.play("ok") };
        $("sfxVolume").oninput = e => { state.prefs.sfxVolume = Number(e.target.value); $("sfxVal").textContent = Math.round(e.target.value * 100) + "%"; save() };
        $("sfxVolume").onchange = () => SoundFX.play("info");
        $("sfxTest").onclick = () => ["info", "ok", "warn", "err"].forEach((n, i) => setTimeout(() => SoundFX.play(n), i * 650));
        $("animBg").onchange = e => { state.prefs.animBg = e.target.checked; save() };
        $("bgColor").oninput = e => { state.prefs.bgColor = e.target.value; save() };
        $("bgImage").onchange = e => { state.prefs.bgImage = e.target.value.trim(); save() };
        document.querySelectorAll(".swatch").forEach(s => s.onclick = () => { state.prefs.accent = s.dataset.accent; save() });
        $("resetPrefs").onclick = () => PreferencesManager.reset();
        const openDrawer = o => { $("drawer").classList.toggle("open", o); $("drawer").setAttribute("aria-hidden", String(!o)); };
        $("settingsBtn").onclick = () => openDrawer(true);
        $("statusText").onclick = () => openDrawer(true);
        $("closeSettings").onclick = $("drawerScrim").onclick = () => openDrawer(false);
        document.addEventListener("keydown", e => { if (e.key === "Escape") openDrawer(false) });
        $("sendBtn").onclick = () => App.send();
        $("prompt").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); App.send() } };
        $("prompt").oninput = e => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 150) + "px" };
        $("exportMdBtn").onclick = () => ChatLogger.exportCurrent();
        $("bgLogging").onchange = e => { state.prefs.bgLogging = e.target.checked; save(); if (e.target.checked) ChatLogger.recordTurn() };
        $("exportAllLogsBtn").onclick = () => ChatLogger.exportAllBackgroundLogs();
        $("clearLogsBtn").onclick = () => ChatLogger.clearBackgroundLogs();
        $("stopBtn").onclick = () => BargeInController.interrupt();
        $("muteBtn").onclick = () => { state.muted = !state.muted; if (state.muted) speechSynthesis.cancel(); $("muteBtn").classList.toggle("off", state.muted); UIRenderer.toast(state.muted ? "AI voice muted" : "AI voice unmuted", state.muted ? "warn" : "ok") };
        $("micMuteBtn").onclick = () => SpeechEngine.toggleMicMute();
        $("micBtn").onclick = () => {
            if (state.listening) { SpeechEngine.stop(); return }
            const ok = state.prefs.sttEngine === "vosk" ? SpeechEngine.startVosk(false) : SpeechEngine.startNative(false);
            if (!ok && state.prefs.sttEngine === "native") UIRenderer.toast("Switch to Offline Vosk-Browser in Settings", "warn");
        };
        $("continuousBtn").onclick = () => {
            if (state.continuous) { SpeechEngine.stop(); return }
            const ok = state.prefs.sttEngine === "vosk" ? SpeechEngine.startVosk(true) : SpeechEngine.startNative(true);
            if (ok) UIRenderer.toast("Hands-free mode on — use headphones", "ok");
        };
        $("chat").addEventListener("click", e => {
            const b = e.target.closest(".code-copy"); if (!b) return;
            navigator.clipboard?.writeText(b.closest(".codeblock").querySelector("code").textContent);
            b.textContent = "Copied"; setTimeout(() => b.textContent = "Copy", 1400);
        });
        $("chat").addEventListener("scroll", () => $("scrollBtn").classList.toggle("show", !UIRenderer.nearBottom()), { passive: true });
        $("scrollBtn").onclick = () => UIRenderer.scroll(true);
        $("ollavox-lang-select").onchange = e => {
            state.prefs.language = e.target.value;
            state.prefs.voice = ""; // Reset TTS voice so it picks the new language default
            SpeechEngine.populateVoices();
            if (state.listening && state.prefs.sttEngine === "native") {
                const wasCont = state.continuous;
                SpeechEngine.startNative(wasCont); // Restart STT immediately with new r.lang
            }
            save();
            UIRenderer.toast("Language: " + e.target.value.toUpperCase(), "ok");
        };
        $("userName").oninput = e => { state.prefs.userName = e.target.value; save(); };
        new ResizeObserver(() => document.documentElement.style.setProperty("--footer-h", $("footer").offsetHeight + "px")).observe($("footer"));
        window.addEventListener("beforeunload", () => { try { state.recognition?.stop() } catch (e) { } speechSynthesis.cancel() });
        const showIntroCb = $("ov-setting-show-intro");
if (showIntroCb) {
    showIntroCb.onchange = e => {
        const enabled = e.target.checked;
        state.prefs.showIntro = enabled;
        localStorage.setItem("ollavox_show_intro", String(enabled));
        save();
    };
}

    }
};

PreferencesManager.load();
const p = state.prefs;
$("provider").value = p.provider; $("baseUrl").value = p.baseUrl; $("temperature").value = p.temperature; $("tempVal").textContent = Number(p.temperature).toFixed(2);
$("contextSize").value = [2048, 4096, 8192, 16384, 32768].includes(Number(p.contextSize)) ? String(p.contextSize) : "custom";
if ($("contextSize").value === "custom") { $("customContext").style.display = "block"; $("customContext").value = p.contextSize }
$("systemPrompt").value = p.systemPrompt; $("sttEngine").value = p.sttEngine; $("speechRate").value = p.speechRate; $("rateVal").textContent = Number(p.speechRate).toFixed(2) + "x";
$("autoBargeIn").checked = p.autoBargeIn; $("stopCommands").value = p.stopCommands; $("theme").value = p.theme; $("animBg").checked = p.animBg; $("sfx").checked = p.sfx; $("sfxVolume").value = p.sfxVolume; $("sfxVal").textContent = Math.round(p.sfxVolume * 100) + "%";
$("bgImage").value = p.bgImage; $("bgLogging").checked = !!p.bgLogging; if (p.bgColor) $("bgColor").value = p.bgColor; $("userName").value = p.userName; 
App.applyTheme(); UIRenderer.badge(); App.bind(); UIRenderer.empty(); App.refreshModels();
if ("speechSynthesis" in window) { SpeechEngine.populateVoices(); speechSynthesis.onvoiceschanged = () => SpeechEngine.populateVoices() }
if (!SpeechEngine.nativeSupported()) UIRenderer.toast("Native STT unavailable in this browser — use Offline Vosk-Browser", "warn");
if ($("ollavox-lang-select")) $("ollavox-lang-select").value = p.language || "en";

const showIntroCb = $("ov-setting-show-intro");
if (showIntroCb) {
    const stored = localStorage.getItem("ollavox_show_intro");
    const enabled = stored !== null ? stored !== "false" : (p.showIntro !== false);
    showIntroCb.checked = enabled;
    localStorage.setItem("ollavox_show_intro", String(enabled));
}

 

(function () {
  const splash = document.getElementById("ollavox-splash");
  const appMain = document.getElementById("app-main");
  const canvas = document.getElementById("neural-wave");
  const ctx = canvas.getContext("2d");

  const DURATION_MS = 2900;
  let rafId = null;
  let startTime = null;
  let exitTimer = null;

  function drawWave(timestamp) {
    if (!startTime) startTime = timestamp;
    const elapsed = timestamp - startTime;
    const progress = Math.min(elapsed / DURATION_MS, 1);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const midY = canvas.height / 2;
    const width = canvas.width;

    // Envelope peaks around ~0.8s and settles into a calm idle line
    const peakEnvelope = Math.sin(Math.min(progress * 1.4, 1) * Math.PI);
    const settleFactor = Math.max(0.08, Math.pow(1 - progress, 1.6));
    const amplitude = 46 * peakEnvelope * settleFactor + 3;

    const strands = [
      { color: "rgba(91, 140, 255, 0.25)", freq: 0.018, speed: 0.011, width: 2 },
      { color: "rgba(130, 175, 255, 0.55)", freq: 0.024, speed: 0.015, width: 2.5 },
      { color: "#ffffff", freq: 0.030, speed: 0.019, width: 3 }
    ];

    strands.forEach((strand, idx) => {
      ctx.beginPath();
      ctx.strokeStyle = strand.color;
      ctx.lineWidth = strand.width;

      for (let x = 0; x <= width; x += 4) {
        const normX = (x / width) * 2 - 1;
        const edgeTaper = Math.pow(Math.max(0, 1 - normX * normX), 2.2);

        const y =
          midY +
          Math.sin(x * strand.freq - elapsed * strand.speed + idx) *
            amplitude *
            edgeTaper;

        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    if (progress < 1) {
      rafId = requestAnimationFrame(drawWave);
    }
  }

  function playSplash() {
    // Respect "Show startup intro" setting stored in localStorage
    const showIntro = localStorage.getItem("ollavox_show_intro");
    const audio = document.getElementById("ov-intro-audio");
    if (showIntro === "false") {
      splash.style.display = "none";
      if (appMain) appMain.classList.add("is-visible");
      return;
    }

    // 3. Play intro audio
    if (audio) {
      audio.volume = 0.6;
      audio.play().catch(() => {
        const unlockAudio = () => {
          audio.play().catch(() => {});
          document.removeEventListener("pointerdown", unlockAudio);
        };
        document.addEventListener("pointerdown", unlockAudio, { once: true });
      });
    };

    if (!isIntroEnabled()) {
    splash.style.display = "none";
    if (appMain) appMain.classList.add("is-visible");

    
    return;
}

    cancelAnimationFrame(rafId);
    clearTimeout(exitTimer);
    startTime = null;

    splash.style.display = "flex";
    splash.classList.remove("is-exiting");
    if (appMain) appMain.classList.remove("is-visible");

    // Retrigger CSS animations cleanly
    const animatedNodes = splash.querySelectorAll(
      ".aurora-layer, .dot-matrix, .ring, .wordmark, .subtitle"
    );
    animatedNodes.forEach((el) => {
      el.style.animation = "none";
      el.offsetHeight; // force reflow
      el.style.animation = "";
    });

    rafId = requestAnimationFrame(drawWave);

    // Transition into main workspace
    exitTimer = setTimeout(() => {
      splash.classList.add("is-exiting");
      if (appMain) appMain.classList.add("is-visible");
    }, DURATION_MS);
  }

  window.addEventListener("DOMContentLoaded", playSplash);

  const replayBtn = document.getElementById("replay-intro");
  if (replayBtn) {
    replayBtn.addEventListener("click", playSplash);
  }
})();

  const I18N = {
  en: {
    splash_status: "Initializing local neural voice...",
    greeting: "Hi, I'm OV. Chat or talk with your local model.",
    settings_language: "Language",
    llm_instruction: "Respond naturally in English."
  },
  ru: {
    splash_status: "Инициализация локального нейро-голоса...",
    greeting: "Привет, я OV. Пишите или говорите с локальной моделью.",
    settings_language: "Язык интерфейса",
    llm_instruction: "Отвечай естественно на русском языке."
  },
  es: {
    splash_status: "Inicializando voz neuronal local...",
    greeting: "Hola, soy OV. Chatea o habla con tu modelo local.",
    settings_language: "Idioma",
    llm_instruction: "Responde de forma natural en español."
  },
  de: {
    splash_status: "Lokale neuronale Stimme wird initialisiert...",
    greeting: "Hallo, ich bin OV. Chatte oder sprich mit deinem lokalen Modell.",
    settings_language: "Sprache",
    llm_instruction: "Antworte natürlich auf Deutsch."
  },
  fr: {
    splash_status: "Initialisation de la voix neuronale locale...",
    greeting: "Salut, je suis OV. Discutez ou parlez avec votre modèle local.",
    settings_language: "Langue",
    llm_instruction: "Réponds naturellement en français."
  },
  zh: {
    splash_status: "正在初始化本地神经语音...",
    greeting: "你好，我是 OV。与你的本地模型聊天或语音对话。",
    settings_language: "语言",
    llm_instruction: "请用自然流畅的中文回答。"
  }
};

function applyLanguage(langCode) {
  const lang = I18N[langCode] ? langCode : "en";
  localStorage.setItem("ollavox_lang", lang);
  document.documentElement.lang = lang;

  // Update all tagged UI text
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (I18N[lang][key]) {
      el.textContent = I18N[lang][key];
    }
  });

  // Expose active language config for your LLM, STT, and TTS modules
  window.OllaVoxLocale = {
    code: lang,
    systemPromptHint: I18N[lang].llm_instruction
  };
}

document.addEventListener("DOMContentLoaded", () => {
  const savedLang = localStorage.getItem("ollavox_lang") || "en";
  const selector = document.getElementById("ollavox-lang-select");

  if (selector) {
    selector.value = savedLang;
    selector.addEventListener("change", (e) => applyLanguage(e.target.value));
  }

  applyLanguage(savedLang);
});
