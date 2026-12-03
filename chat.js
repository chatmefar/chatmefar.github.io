// ============================================================
// Random Chat World — realtime engine (Phases 3, 4, 5)
// Firebase Anonymous Auth + Realtime Database:
//   presence, matching queue, rooms, messages, typing,
//   reports, blocks. WebRTC video with Firebase signalling.
// No fake users. No message storage after a room ends:
// the room node is deleted when a chat ends.
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, push, remove, onValue, onChildAdded, onDisconnect, serverTimestamp, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const UI = window.RCW_UI;
const cfg = window.RCW_FIREBASE_CONFIG;
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getDatabase(app);

let uid = null;
let mode = "text";            // "text" | "video"
let roomId = null;
let partnerId = null;
let isCaller = false;
let searching = false;
let listeners = [];           // unsubscribe fns for the current room
let blockedSet = new Set(JSON.parse(localStorage.getItem("rcw_blocked") || "[]"));

// WebRTC
let pc = null, localStream = null;
const ICE = { iceServers: [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  // Free TURN relay (Open Relay Project) — needed on many mobile/4G networks
  // where a direct peer connection is blocked. Free service, no sign-up.
  { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" }
] };

function listen(unsub){ listeners.push(unsub); return unsub; }
function clearListeners(){ listeners.forEach(u => { try{ u(); }catch(e){} }); listeners = []; }

// ---------- Auth + presence + online count ----------
signInAnonymously(auth).catch(e => UI.toast("Sign-in failed: " + e.message));
onAuthStateChanged(auth, (user) => {
  if (!user) return;
  uid = user.uid;
  const myPresence = ref(db, "presence/" + uid);
  set(myPresence, { t: serverTimestamp() });
  onDisconnect(myPresence).remove();
  // load my server-side block list too
  get(ref(db, "blocks/" + uid)).then(s => {
    if (s.exists()) Object.keys(s.val()).forEach(k => blockedSet.add(k));
  }).catch(()=>{});
});
onValue(ref(db, "presence"), (snap) => {
  const n = snap.exists() ? Object.keys(snap.val()).length : 0;
  const el = document.getElementById("onlineCount");
  if (el) el.textContent = n;
});

// ---------- Matching ----------
async function startMatching(m){
  if (!uid){ UI.toast("Connecting… try again in a second."); return; }
  mode = m;
  searching = true;
  UI.show("search");
  if (mode === "video"){ try { await startLocalMedia(); } catch(e){ UI.toast("Camera/mic permission is needed for video chat."); stopSearch(); UI.show("home"); return; } }
  joinQueue();
}

async function joinQueue(){
  const myQ = ref(db, "queue/" + mode + "/" + uid);
  await set(myQ, { t: Date.now() });
  onDisconnect(myQ).remove();
  // listen for someone claiming me
  listen(onValue(ref(db, "matches/" + uid), (snap) => {
    if (!searching) return;
    const rid = snap.val();
    if (rid && typeof rid === "string" && rid.startsWith("room_")) enterRoom(rid, false);
  }));
  tryMatch();
}

async function tryMatch(){
  if (!searching) return;
  try {
  const snap = await get(ref(db, "queue/" + mode));
  if (!snap.exists()) return;
  const now = Date.now();
  const candidates = Object.entries(snap.val())
    .filter(([id, v]) => id !== uid && !blockedSet.has(id) && now - (v.t || 0) < 120000)
    .sort((a, b) => (a[1].t || 0) - (b[1].t || 0));
  for (const [otherId] of candidates){
    if (!searching) return;
    // claim the other user atomically via their matches node
    const claim = await runTransaction(ref(db, "matches/" + otherId), (cur) => {
      if (cur) return; // already claimed -> abort
      return "pending:" + uid;
    });
    if (!claim.committed) continue;
    const rid = "room_" + [uid, otherId].sort().join("_") + "_" + Date.now();
    await set(ref(db, "rooms/" + rid), { a: uid, b: otherId, mode, created: Date.now() });
    await set(ref(db, "matches/" + otherId), rid);
    await set(ref(db, "matches/" + uid), rid);
    remove(ref(db, "queue/" + mode + "/" + otherId));
    enterRoom(rid, true);
    return;
  }
  } catch(e) { /* keep retrying below */ }
  // nobody yet — retry quietly while searching
  setTimeout(() => { if (searching && !roomId) tryMatch(); }, 2500);
}

function stopSearch(){
  searching = false;
  clearListeners();
  if (uid) remove(ref(db, "queue/" + mode + "/" + uid));
  if (uid) remove(ref(db, "matches/" + uid));
}

// ---------- Room ----------
async function enterRoom(rid, caller){
  if (roomId) return;
  roomId = rid; isCaller = caller; searching = false;
  remove(ref(db, "queue/" + mode + "/" + uid));
  const snap = await get(ref(db, "rooms/" + rid));
  if (!snap.exists()){ roomId = null; UI.toast("That stranger left. Searching again…"); searching = true; joinQueue(); return; }
  const room = snap.val();
  partnerId = room.a === uid ? room.b : room.a;
  UI.show("chat");
  document.getElementById("videoArea").hidden = mode !== "video";
  document.getElementById("partnerStatus").textContent = "Stranger connected";
  UI.clearMessages();
  UI.sysMsg(mode === "video" ? "You are now video chatting with a random stranger. Say hi! 👋" : "You are now chatting with a random stranger. Say hi! 👋");

  // partner presence in the room (detect leaving).
  // Only treat the partner as "left" after we have SEEN them present —
  // the listener fires immediately with the current (often empty) value,
  // which used to end every chat instantly.
  let partnerSeen = false;
  const mySeat = ref(db, "rooms/" + rid + "/online/" + uid);
  set(mySeat, true); onDisconnect(mySeat).remove();
  listen(onValue(ref(db, "rooms/" + rid + "/online/" + partnerId), (s) => {
    if (roomId !== rid) return;
    if (s.exists()) partnerSeen = true;
    else if (partnerSeen) partnerLeft(false);
  }));
  // messages
  listen(onChildAdded(ref(db, "rooms/" + rid + "/messages"), (s) => {
    const m = s.val(); if (!m) return;
    if (m.from !== uid) UI.addMsg(m.text, "them");
  }));
  // typing
  listen(onValue(ref(db, "rooms/" + rid + "/typing/" + partnerId), (s) => {
    document.getElementById("typingLine").textContent = s.val() ? "Stranger is typing…" : "";
  }));
  if (mode === "video") startCall(rid);
}

function cleanupRoom(deleteRoom){
  if (!roomId) return;
  const rid = roomId;
  clearListeners();
  if (pc){ try{ pc.close(); }catch(e){} pc = null; }
  if (deleteRoom) remove(ref(db, "rooms/" + rid));
  remove(ref(db, "matches/" + uid));
  roomId = null; partnerId = null;
  document.getElementById("typingLine").textContent = "";
}

function partnerLeft(byBlock){
  if (!roomId) return;
  UI.sysMsg(byBlock ? "You blocked this stranger." : "Stranger has left the chat.");
  cleanupRoom(true);
  UI.toast("Stranger left. Tap Next Stranger to find someone new.");
}

function endChat(){
  cleanupRoom(true);
  stopLocalMedia();
}
function nextStranger(){
  cleanupRoom(true);
  searching = true;
  UI.show("search");
  joinQueue();
}

// ---------- Messages ----------
function sendMessage(text){
  if (!roomId) return;
  push(ref(db, "rooms/" + roomId + "/messages"), { from: uid, text, t: Date.now() });
  UI.addMsg(text, "me");
}
let typingTimer = null;
function typing(on){
  if (!roomId) return;
  set(ref(db, "rooms/" + roomId + "/typing/" + uid), on);
  clearTimeout(typingTimer);
  if (on) typingTimer = setTimeout(() => { if (roomId) set(ref(db, "rooms/" + roomId + "/typing/" + uid), false); }, 2500);
}

// ---------- Report & block ----------
function reportPartner(reason){
  if (!partnerId) return;
  push(ref(db, "reports"), { reporter: uid, reported: partnerId, reason, t: Date.now() });
}
function blockPartner(){
  if (!partnerId) return;
  blockedSet.add(partnerId);
  localStorage.setItem("rcw_blocked", JSON.stringify([...blockedSet]));
  set(ref(db, "blocks/" + uid + "/" + partnerId), true);
  partnerLeft(true);
  nextStranger();
}

// ---------- Video / WebRTC ----------
async function startLocalMedia(){
  localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  document.getElementById("localVideo").srcObject = localStream;
}
function stopLocalMedia(){
  if (localStream){ localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  const lv = document.getElementById("localVideo"); if (lv) lv.srcObject = null;
  const rv = document.getElementById("remoteVideo"); if (rv) rv.srcObject = null;
}
async function startCall(rid){
  if (!localStream) { try { await startLocalMedia(); } catch(e){ UI.toast("Camera/mic blocked."); return; } }
  pc = new RTCPeerConnection(ICE);
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.ontrack = (e) => { document.getElementById("remoteVideo").srcObject = e.streams[0]; };
  pc.onicecandidate = (e) => { if (e.candidate) push(ref(db, "rooms/" + rid + "/ice/" + uid), JSON.stringify(e.candidate)); };
  listen(onChildAdded(ref(db, "rooms/" + rid + "/ice/" + partnerId), async (s) => {
    try { await pc.addIceCandidate(JSON.parse(s.val())); } catch(e){}
  }));
  if (isCaller){
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    set(ref(db, "rooms/" + rid + "/rtc/offer"), JSON.stringify(offer));
    listen(onValue(ref(db, "rooms/" + rid + "/rtc/answer"), async (s) => {
      if (s.exists() && pc && !pc.currentRemoteDescription) await pc.setRemoteDescription(JSON.parse(s.val()));
    }));
  } else {
    listen(onValue(ref(db, "rooms/" + rid + "/rtc/offer"), async (s) => {
      if (!s.exists() || !pc || pc.currentRemoteDescription) return;
      await pc.setRemoteDescription(JSON.parse(s.val()));
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      set(ref(db, "rooms/" + rid + "/rtc/answer"), JSON.stringify(ans));
    }));
  }
}
function toggleCam(){
  if (!localStream) return true;
  const t = localStream.getVideoTracks()[0]; if (!t) return true;
  t.enabled = !t.enabled; return t.enabled;
}
function toggleMic(){
  if (!localStream) return true;
  const t = localStream.getAudioTracks()[0]; if (!t) return true;
  t.enabled = !t.enabled; return t.enabled;
}

// ---------- Hooks used by app.js ----------
window.RCW_startMatching = startMatching;
window.RCW_cancelMatching = stopSearch;
window.RCW_sendMessage = sendMessage;
window.RCW_typing = typing;
window.RCW_endChat = endChat;
window.RCW_nextStranger = nextStranger;
window.RCW_toggleCam = toggleCam;
window.RCW_toggleMic = toggleMic;
window.RCW_blockPartner = blockPartner;
window.RCW_reportPartner = reportPartner;
