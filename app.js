// ============================================================
// Random Chat World — app logic
// Phase 1: UI flow, age gate, validation, toasts.
// Phase 2+: Firebase anonymous auth, matching queue, realtime
// chat and WebRTC video (implemented in chat.js / webrtc.js
// once firebase-config.js holds a real project config).
// No fake users or fake chat anywhere: until Firebase is
// connected, Start buttons clearly say setup is pending.
// ============================================================
const $ = (id) => document.getElementById(id);
const views = { home: $("homeView"), search: $("searchView"), chat: $("chatView") };
function show(name){ for (const k in views) views[k].classList.toggle("active", k === name); }
function addMsg(text, who){ const d = document.createElement("div"); d.className = "msg " + who; d.textContent = text; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; }
function toast(msg){ const t = $("toast"); t.textContent = msg; t.hidden = false; setTimeout(()=> t.hidden = true, 3400); }

const cfg = window.RCW_FIREBASE_CONFIG || {};
const firebaseReady = cfg.apiKey && !String(cfg.apiKey).startsWith("PASTE");

// ---- Age gate (18+) ----
const ageModal = $("ageModal");
if (localStorage.getItem("rcw_age_ok") === "1") ageModal.style.display = "none";
$("ageYesBtn").onclick = () => { localStorage.setItem("rcw_age_ok", "1"); ageModal.style.display = "none"; };
$("ageNoBtn").onclick = () => { document.body.innerHTML = "<div style='padding:60px 20px;text-align:center;font-family:sans-serif;color:#eef0ff;background:#070714;min-height:100vh'><h1>Sorry — 18+ only</h1><p style='color:#9aa0c7;margin-top:12px'>Random Chat World is only for adults. Please come back when you are 18.</p></div>"; };

// ---- Online count (real value arrives with Firebase presence in Phase 2) ----
$("onlineCount").textContent = firebaseReady ? "…" : "—";

// ---- Start buttons ----
function startChat(mode){
  if (!firebaseReady){
    toast("⚙️ Setup in progress: Firebase is not connected yet (Phase 2). The design is ready — chat goes live once Firebase is linked.");
    return;
  }
  // Phase 3/4 hook: window.RCW_startMatching(mode) is provided by chat.js
  if (typeof window.RCW_startMatching === "function"){ window.RCW_startMatching(mode); }
  else { toast("Matching is being switched on — one moment."); show("search"); }
}
$("startTextBtn").onclick = () => startChat("text");
$("startVideoBtn").onclick = () => startChat("video");
$("cancelSearchBtn").onclick = () => { if (typeof window.RCW_cancelMatching === "function") window.RCW_cancelMatching(); show("home"); };

// ---- Chat UI (events wired for real in Phase 3; guards keep them honest) ----
const input = $("msgInput"), msgs = $("messages");
window.RCW_UI = { show, sysMsg, addMsg, toast, clearMessages: () => { msgs.innerHTML = ""; } };
function sysMsg(text){ const d = document.createElement("div"); d.className = "msg sys"; d.textContent = text; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; }
function send(){
  const text = input.value.trim();
  if (!text) return;
  if (text.length > 500){ toast("Message is too long (max 500 characters)."); return; }
  if (typeof window.RCW_sendMessage === "function"){ window.RCW_sendMessage(text); input.value = ""; }
  else toast("You are not connected to a stranger yet.");
}
$("sendBtn").onclick = send;
input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
input.addEventListener("input", () => { if (typeof window.RCW_typing === "function") window.RCW_typing(input.value.length > 0); });
$("endBtn").onclick = () => { if (typeof window.RCW_endChat === "function") window.RCW_endChat(); show("home"); sysMsg("Chat ended."); };
$("nextBtn").onclick = () => { if (typeof window.RCW_nextStranger === "function") window.RCW_nextStranger(); };
$("camBtn").onclick = (e) => { if (typeof window.RCW_toggleCam === "function"){ const on = window.RCW_toggleCam(); e.currentTarget.classList.toggle("off", on === false); } };
$("micBtn").onclick = (e) => { if (typeof window.RCW_toggleMic === "function"){ const on = window.RCW_toggleMic(); e.currentTarget.classList.toggle("off", on === false); } };
$("blockBtn").onclick = () => { if (typeof window.RCW_blockPartner === "function"){ window.RCW_blockPartner(); toast("Stranger blocked. Finding you someone new…"); } else toast("No active chat to block."); };

// ---- Report modal ----
const reportModal = $("reportModal");
$("reportBtn").onclick = () => { reportModal.hidden = false; };
$("reportCancelBtn").onclick = () => { reportModal.hidden = true; };
reportModal.querySelectorAll("[data-reason]").forEach(b => b.onclick = () => {
  reportModal.hidden = true;
  if (typeof window.RCW_reportPartner === "function") window.RCW_reportPartner(b.dataset.reason);
  toast("Thanks — your report was recorded. Ending this chat keeps you safe.");
});
