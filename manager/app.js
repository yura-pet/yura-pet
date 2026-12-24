/* Yura 預約管理系統 */
(() => {
"use strict";

// ================= 選項（要改選項就改這裡） =================
// 客人是怎麼來的（朋友介紹會寫成「朋友介紹｜朋友名字」）
const SOURCES  = ["Instagram", "Threads", "Luna 老師介紹", "朋友介紹"];
const CHANNELS = ["官方LINE", "IG"];
const METHODS  = ["文字", "語音", "視訊"];
// 加時（價錢給你參考，總金額請自己填）
const EXTS = { "": "不加時", "10": "加時 10 分鐘（NT$500）", "15": "加時 15 分鐘（NT$700）", "20": "加時 20 分鐘（舊）" };
const SERVICES = [
  "一般溝通｜單寵", "一般溝通｜多寵（2 隻）", "一般溝通｜三寵（3 隻）",
  "一般溝通｜單寵＋似顏繪", "一般溝通｜多寵（2 隻）＋似顏繪", "一般溝通｜三寵（3 隻）＋似顏繪",
  "離世溝通", "離世溝通＋似顏繪", "離世溝通＋超度", "離世溝通＋超度＋似顏繪", "離世｜單獨超度", "找寵｜單溝通", "找寵｜單溝通（2 隻）", "找寵｜單溝通（3 隻）", "找寵｜單溝通＋奇門遁甲", "找寵｜單溝通＋奇門遁甲＋似顏繪", "找寵｜單溝通＋似顏繪",
  "加購｜生死與轉世確認", "加購｜陽五雷符", "加購｜多一幅似顏繪", "離世｜加 1 隻（共 2 隻）", "離世｜加 2 隻（共 3 隻）",
  "聊天服務｜5 分鐘", "聊天服務｜10 分鐘", "其他"
];
const STATUS = { pending: "待確認", booked: "已預約", done: "已完成", cancelled: "已取消" };
const WD5 = ["14:00", "15:00", "19:00", "20:00"], WE2 = ["19:00", "20:00"];
let DEFAULT_CFG = { id: "config01", weekly: { 0: WE2, 1: WD5, 2: WD5, 3: WD5, 4: WD5, 5: ["15:00", "19:00", "20:00"], 6: WE2 }, closed: {}, extra: {}, blocked: {}, full: {} };
// 從網站設定檔（config.js）帶入時段，前台和後台用同一份
function cfgFromSite(C) {
  const d = C.defaults || {}, o = d.weekdayOverride || {}, wk = {};
  for (let i = 0; i < 7; i++) wk[i] = (o[i] || ((i === 0 || i === 6) ? d.weekendTimes : d.weekdayTimes) || []).slice();
  return { id: "config01", weekly: wk, closed: {}, extra: {}, blocked: { ...(d.hiddenSlots || {}) }, full: { ...(d.fullSlots || {}) } };
}
const ART_STATUS = { queue: "排單中", drawing: "繪製中", ready: "完成待寄出", shipped: "已寄出" };
const ART_ORDER = ["queue", "drawing", "ready", "shipped"];
const FRAMES = ["大一點的框｜壓克力胡桃木", "小一點的框｜玻璃胡桃木", "小一點的框｜玻璃原木色"];
const TIMES = []; for (let m = 10 * 60; m <= 24 * 60; m += 30) TIMES.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const WD = ["日", "一", "二", "三", "四", "五", "六"];

// ================= 小工具 =================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const todayStr = () => ymd(new Date());
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dLabel = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`; };
const money = n => "NT$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const num = v => (v === "" || v === null || v === undefined || isNaN(+v)) ? null : +v;
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : (Date.now().toString(36) + Math.random().toString(36).slice(2))).slice(0, 20);
const opts = (arr, sel, empty) => (empty !== undefined ? `<option value="">${empty}</option>` : "") + arr.map(v => `<option ${v === sel ? "selected" : ""}>${esc(v)}</option>`).join("");
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400); }

// ================= 付款計算 =================
function pay(b) {
  const total = num(b.total), dep = num(b.deposit) || 0;
  const balance = total === null ? null : Math.max(total - dep, 0);
  const received = (b.depositPaid ? dep : 0) + (b.balancePaid && balance !== null ? balance : 0);
  let st = "none", label = "未付款";
  if (total === null) { st = "noprice"; label = "未填金額"; }
  else if ((b.balancePaid || balance === 0) && (dep === 0 || b.depositPaid)) { st = "paid"; label = "已付清"; }
  else if (b.depositPaid && dep > 0) { st = "dep"; label = "已付訂金"; }
  return { total, dep, balance, received, outstanding: total === null ? 0 : Math.max(total - received, 0), st, label };
}

// ================= 資料層（Firebase） =================
const CACHE_KEY = "yura_mgr_cache", LOCAL_KEY = "yura_mgr_local";
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
let mode = "cloud"; // cloud（Firebase）| local（還沒設定 Firebase：資料只在這台裝置）
let DB = { bookings: [], customers: [], arts: [], settings: [], lineUsers: [], payments: [] };
const fixDB = () => { DB.bookings ||= []; DB.customers ||= []; DB.arts ||= []; DB.settings ||= []; DB.lineUsers ||= []; DB.payments ||= []; };
const KINDS = ["bookings", "customers", "arts", "settings", "lineUsers", "payments"];
const FBV = "https://www.gstatic.com/firebasejs/10.12.2/";
let F = null; // { fs, db, auth, au }

async function firebase() {
  if (F) return F;
  const { CONFIG } = await import("../assets/js/config.js?v=" + Date.now().toString(36).slice(0, 6));
  DEFAULT_CFG = cfgFromSite(CONFIG);
  if (!CONFIG.firebase || !CONFIG.firebase.apiKey) return null;
  const [app, fs, auth] = await Promise.all([import(FBV + "firebase-app.js"), import(FBV + "firebase-firestore.js"), import(FBV + "firebase-auth.js")]);
  const a = app.getApps().length ? app.getApp() : app.initializeApp(CONFIG.firebase);
  F = { fs, db: fs.getFirestore(a), auth, au: auth.getAuth(a) };
  if (window.__FB_EMULATOR__) { fs.connectFirestoreEmulator(F.db, "127.0.0.1", 8080); auth.connectAuthEmulator(F.au, "http://127.0.0.1:9099", { disableWarnings: true }); } // 只在本機測試時使用
  return F;
}
const clean = o => JSON.parse(JSON.stringify(o)); // 拿掉 undefined
function persistLocal() { ls.set(mode === "local" ? LOCAL_KEY : CACHE_KEY, JSON.stringify(DB)); }
function setSync(t) { $("#syncState").textContent = t; }

// 被預約走的時段 → taken/日期_時間（給預約網站看，沒有客人資料）
const isTimeStr = x => /^\d{2}:\d{2}$/.test(x || "");
const takenKeyOf = b => (["booked", "pending"].includes(b.status) && /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") && isTimeStr(b.time)) ? `${b.date}_${b.time}` : "";
async function syncTaken(prevKey, b) {
  if (mode !== "cloud") return;
  const { fs, db } = F, key = takenKeyOf(b);
  if (prevKey && prevKey !== key && !DB.bookings.some(x => x.id !== b.id && takenKeyOf(x) === prevKey))
    await fs.deleteDoc(fs.doc(db, "taken", prevKey)).catch(() => {});
  if (key) await fs.setDoc(fs.doc(db, "taken", key), { date: b.date, time: b.time, createdAt: Date.now() });
}

async function loadAll() {
  if (mode === "local") { try { DB = JSON.parse(ls.get(LOCAL_KEY)) || DB; } catch {} fixDB(); splitTrash(); render(); return; }
  setSync("同步中…");
  const { fs, db } = F;
  const snaps = await Promise.all(KINDS.map(k => fs.getDocs(fs.collection(db, k))));
  KINDS.forEach((k, i) => DB[k] = snaps[i].docs.map(d => ({ ...d.data(), id: d.id })));
  splitTrash();
  await linkWebBookings();
  await linkLineUsers();
  if (!DB.settings.length) { await put("settings", { ...DEFAULT_CFG }); } // 第一次登入：把網站目前的時段存進後台
  persistLocal(); render();
  setSync("已同步 " + nowHM());
  cleanupTaken().catch(() => {});
  purgeTrash().catch(() => {});
  loadExtra();
}
// 網站來的預約：自動找到或建立客人資料，把同一位客人的預約都連在一起
async function linkWebBookings() {
  for (const b of DB.bookings.filter(x => x.web && !x.customerId)) {
    const email = (b.contact || "").trim().toLowerCase();
    let c = DB.customers.find(x => email && (x.contact || "").trim().toLowerCase() === email)
         || DB.customers.find(x => (x.name || "").trim() === (b.customerName || "").trim());
    if (!c) {
      c = { id: uid(), name: (b.customerName || email || "網站客人").trim(), source: b.source || "網站預約", contact: b.contact || "", note: "", createdAt: Date.now() };
      await put("customers", c);
    }
    await put("bookings", { ...b, customerId: c.id, customerName: c.name });
  }
}
// 清掉沒有對應預約的「已預約時段」（例如客人送出失敗、預約被刪掉）
async function cleanupTaken() {
  const { fs, db } = F;
  const snap = await fs.getDocs(fs.query(fs.collection(db, "taken"), fs.where("date", ">=", todayStr())));
  const live = new Set(DB.bookings.map(takenKeyOf).filter(Boolean));
  for (const d of snap.docs) if (!live.has(d.id) && Date.now() - (d.data().createdAt || 0) > 30 * 60e3) await fs.deleteDoc(d.ref).catch(() => {});
  for (const k of live) if (!snap.docs.some(d => d.id === k)) { const [date, time] = k.split("_"); await fs.setDoc(fs.doc(db, "taken", k), { date, time, createdAt: Date.now() }).catch(() => {}); }
}
async function put(kind, item) {
  const list = DB[kind], i = list.findIndex(x => x.id === item.id);
  const prev = i >= 0 ? list[i] : null;
  const prevKey = kind === "bookings" && prev ? takenKeyOf(prev) : "";
  // 溝通紀錄只由 📝 存：存預約其他資料時，一律保留目前的紀錄、也不寫到雲端
  if (kind === "bookings") { if (prev && "record" in prev) item.record = prev.record; }
  item.updatedAt = Date.now();
  if (kind === "bookings") item.takenKey = takenKeyOf(item);
  if (i >= 0) list[i] = item; else list.push(item);
  persistLocal(); render();
  if (mode === "cloud") {
    setSync("儲存中…");
    try {
      if (kind === "bookings") {
        const { record, ...rest } = item, data = clean(rest);
        if (prev) Object.keys(prev).forEach(k => { if (k !== "record" && !(k in data)) data[k] = F.fs.deleteField(); });
        await F.fs.setDoc(F.fs.doc(F.db, kind, item.id), data, { merge: true });
        await syncTaken(prevKey, item);
      } else await F.fs.setDoc(F.fs.doc(F.db, kind, item.id), clean(item));
      setSync("已同步 " + nowHM());
    } catch (e) { setSync("⚠️ 儲存失敗"); toast("儲存到雲端失敗：" + e.message); throw e; }
  }
}
async function del(kind, id) {
  const old = DB[kind].find(x => x.id === id);
  DB[kind] = DB[kind].filter(x => x.id !== id);
  persistLocal(); render();
  if (mode === "cloud") {
    try {
      await F.fs.deleteDoc(F.fs.doc(F.db, kind, id));
      if (kind === "bookings" && old) await syncTaken(takenKeyOf(old), { ...old, status: "cancelled" });
      setSync("已同步 " + nowHM());
    } catch (e) { toast("刪除失敗：" + e.message); loadAll(); }
  }
}
async function importAll(d) {
  for (const k of ["customers", "arts", "bookings", "settings"]) for (const item of d[k] || []) {
    if (!item || !item.id) continue;
    if (k === "bookings") item.takenKey = takenKeyOf(item);
    if (mode === "cloud") await F.fs.setDoc(F.fs.doc(F.db, k, item.id), clean(item));
    const i = DB[k].findIndex(x => x.id === item.id); i >= 0 ? DB[k][i] = item : DB[k].push(item);
  }
  if (mode === "cloud") await loadAll(); else { persistLocal(); render(); }
}

// ================= 啟動 / 登入 =================
let unsubLive = null;
async function boot() {
  let ok = null;
  try { ok = await firebase(); } catch (e) { console.warn(e); }
  if (!ok) {
    mode = "local";
    $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
    const bar = $("#modeBar");
    bar.innerHTML = "目前是「本機模式」：還沒設定 Firebase，資料只存在這台裝置的瀏覽器。";
    bar.classList.remove("hidden"); setSync("本機模式"); $("#mLogout").classList.add("hidden");
    return loadAll();
  }
  F.auth.onAuthStateChanged(F.au, async user => {
    if (!user) { if (unsubLive) unsubLive(); return showLogin(""); }
    $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
    $("#who") && ($("#who").textContent = user.email || "");
    try { const c = JSON.parse(ls.get(CACHE_KEY)); if (c) { DB = c; fixDB(); render(); } } catch {}
    try { await loadAll(); }
    catch (e) {
      setSync("⚠️ 無法同步");
      toast(e.code === "permission-denied" ? "這個帳號沒有權限：請確認 Firebase 規則裡的 Email" : "讀取資料失敗：" + e.message);
      render();
    }
    // 客人從網站預約時，即時出現
    if (unsubLive) unsubLive();
    let first = true;
    unsubLive = F.fs.onSnapshot(F.fs.collection(F.db, "bookings"), snap => {
      if (first) { first = false; return; }
      const fresh = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      const newOnes = fresh.filter(b => b.status === "pending" && !b.deletedAt && !DB.bookings.some(x => x.id === b.id) && !(DB.trash || []).some(x => x.id === b.id));
      DB.bookings = fresh; splitTrash(); persistLocal();
      if (newOnes.length) linkWebBookings().catch(() => {});
      if (!bkDlg.open && !custDlg.open && !$("#artDlg").open) render();
      if (newOnes.length) toast(`🔔 有 ${newOnes.length} 筆新的網站預約！`);
    }, () => {});
  });
}
function showLogin(msg) {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
  $("#loginErr").textContent = msg || "";
  setTimeout(() => ($("#em").value ? $("#pw") : $("#em")).focus(), 50);
}
$("#loginForm").onsubmit = async e => {
  e.preventDefault();
  $("#loginErr").textContent = "登入中…";
  try {
    await firebase();
    await F.auth.setPersistence(F.au, $("#remember").checked ? F.auth.browserLocalPersistence : F.auth.browserSessionPersistence);
    await F.auth.signInWithEmailAndPassword(F.au, $("#em").value.trim(), $("#pw").value);
  } catch (err) {
    console.warn(err);
    $("#loginErr").textContent = /invalid|wrong|not-found|credential/.test(err.code || "") ? "Email 或密碼不對，請再試一次" : "登入失敗：" + (err.code || err.message);
  }
};

// ================= 狀態 =================
let view = new Date(); view.setDate(1);
let selDay = todayStr();
let tab = "day";

const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
const custOf = b => DB.customers.find(c => c.id === b.customerId);
const custName = b => (custOf(b) || {}).name || b.customerName || "（未知客人）";
const active = b => b.status !== "cancelled";

function custStats(c) {
  const list = DB.bookings.filter(b => b.customerId === c.id).sort(byTime);
  const t = todayStr();
  const visited = list.filter(b => b.status === "done" || (b.status === "booked" && b.date < t));
  const spent = list.filter(active).reduce((n, b) => n + pay(b).received, 0);
  const next = list.find(b => b.status === "booked" && b.date >= t);
  const pets = [...new Set(list.map(b => b.pet).filter(Boolean))];
  return { list, visits: visited.length, last: visited.length ? visited[visited.length - 1].date : "", spent, next, pets, total: list.filter(active).length };
}

// ================= 畫面 =================
function render() {
  renderToday(); renderCal(); renderDay(); renderUpcoming(); renderUnpaid();
  if (tab === "customers") renderCustomers();
  if (tab === "stats") renderStats();
  renderArts();
  renderPending();
  renderTrash();
  renderCases();
  renderDayCtl();
  if (tab === "slots") renderSlots();
  renderLineList();
  renderCare();
  if (tab === "fb") renderFeedback();
  $("#dl_customers").innerHTML = DB.customers.map(c => `<option value="${esc(c.name)}">`).join("");
}

// 溝通總長度（方案分鐘＋加時）
function minutesOf(b) {
  const sv = b.service || "";
  if (/單獨超度/.test(sv)) return 0; // 單獨超度沒有溝通時間
  const m = sv.match(/(\d+)\s*分鐘/);
  let base = m ? +m[1] : /三寵|3 隻/.test(sv) ? 40 : /多寵|雙寵|2 隻/.test(sv) ? 30 : /離世/.test(sv) ? 30 : /單寵|單次溝通|一般溝通/.test(sv) ? 20 : 0;
  const chat = String(b.note || "").match(/溝通後語音聊天 (\d+) 分鐘/); // 溝通完接著聊天的時間也算進去
  const pets = String(b.note || "").match(/加購：[^\n]*加 (\d) 隻/); // 找寵多找幾隻，每隻多 20 分鐘
  return base ? base + (+b.ext || 0) + (pets ? 20 * +pets[1] : 0) + (chat && !/聊天服務/.test(sv) ? +chat[1] : 0) : 0;
}
const hasArt = b => /似顏繪/.test(b.service || "");
const durTag = b => { const n = minutesOf(b); return [n ? `⏱ ${n} 分鐘` : "", hasArt(b) ? "🎨 似顏繪" : ""].filter(Boolean).join("・"); };
// 客人在網站勾選同意的須知（存在備註裡）
const agreeOf = b => { const m = String(b.note || "").match(/【客人已勾選同意的須知】（([^）]*)）\n((?:☑[^\n]*\n?)+)/); return m ? { at: m[1], items: m[2].trim().split("\n") } : null; };
const payOf = b => DB.payments.find(x => x.id === b.id);
const payNote = b => { const r = payOf(b); return r ? `💰 客人說已匯款：${r.payer}・後五碼 ${r.last5}` : ""; };
function bookingLine(b) {
  const p = pay(b);
  return [durTag(b), agreeOf(b) ? "☑ 已同意須知" : "", payOf(b) && p.st !== "paid" ? `💰 已匯款待確認（後五碼 ${payOf(b).last5}）` : "", b.photoCount ? `📷 ${b.photoCount}` : "", b.service, b.ext ? `加時 ${b.ext} 分` : "", b.method, b.channel && "於" + b.channel].filter(Boolean).join("・") + ` <span class="badge ${p.st}">${p.label}</span>` +
    (b.status !== "booked" ? ` <span class="badge st-${b.status}">${STATUS[b.status]}</span>` : "");
}

function renderToday() {
  const t = todayStr(), now = nowHM();
  $("#todayLabel").textContent = `${dLabel(t)}`;
  const list = DB.bookings.filter(b => b.date === t).sort(byTime);
  const live = list.filter(active);
  const nextB = live.find(b => b.time >= now && b.status === "booked");
  const artsToday = DB.arts.filter(a => a.due === t && a.status !== "shipped" && a.status !== "ready").length;
  $("#todaySum").textContent = [live.length ? `共 ${live.length} 個預約` : "", artsToday ? `🎨 今天要完成 ${artsToday} 幅` : ""].filter(Boolean).join("・");
  $("#todayList").innerHTML = list.length ? list.map(b => `
    <button type="button" class="tcard ${b === nextB ? "next" : ""} ${b.time < now && b !== nextB ? "past" : ""} ${b.status === "cancelled" ? "cancelled" : ""}" data-bk="${b.id}">
      <div class="tt">${esc(b.time)}</div>
      <div class="ti"><b>${esc(b.pet)}｜${esc(custName(b))}</b><span>${esc(b.service)}${b.method ? "・" + esc(b.method) : ""}</span>
      <span>${esc(durTag(b))}</span>
      <span>${b === nextB ? "⏰ 下一個" : ""} ${pay(b).label}</span></div>
    </button>`).join("") : `<div class="empty">今天沒有預約，好好休息 ☕</div>`;
}

function renderCal() {
  const y = view.getFullYear(), m = view.getMonth();
  $("#monthLabel").textContent = `${y} 年 ${m + 1} 月`;
  const start = new Date(y, m, 1 - new Date(y, m, 1).getDay());
  const t = todayStr();
  const map = {};
  DB.bookings.forEach(b => (map[b.date] ||= []).push(b));
  const artMap = {};
  DB.arts.filter(a => a.due && a.status !== "shipped").forEach(a => (artMap[a.due] ||= []).push(a));
  let html = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (i === 35 && d.getMonth() !== m) break;
    const s = ymd(d);
    const list = (map[s] || []).sort(byTime);
    const n = list.filter(active).length;
    const show = list.slice(0, 3);
    const isClosed = dayTimes(s).closed;
    html += `<button type="button" class="day ${d.getMonth() !== m ? "out" : ""} ${s === t ? "today" : ""} ${s === selDay ? "sel" : ""} ${isClosed ? "closed" : ""}" data-day="${s}">
      <div class="dn"><span>${d.getDate()}</span>${isClosed ? `<i>休</i>` : ""}${n ? `<em>${n}</em>` : ""}</div>
      ${show.map(b => `<div class="chip st-${b.status} ${active(b) && pay(b).st !== "paid" ? "unpaid" : ""}"><b>${esc(b.time)}</b><span>${esc(b.pet)}</span></div>`).join("")}
      ${list.length > 3 ? `<div class="more">+${list.length - 3}</div>` : ""}
      ${(artMap[s] || []).slice(0, 2).map(a => `<div class="chip art"><b>🎨</b><span>${esc(a.pet)}</span></div>`).join("")}
    </button>`;
  }
  $("#calGrid").innerHTML = html;
}

function rowHtml(b, showDate) {
  const p = pay(b);
  return `<div class="row" data-bk="${b.id}">
    <div class="when">${esc(b.time)}${showDate ? `<small>${dLabel(b.date)}</small>` : ""}</div>
    <div class="who"><b>${esc(b.pet)}｜${esc(custName(b))}</b><span class="tag">${esc(b.source || "")}</span><div>${bookingLine(b)}</div></div>
    <div class="amt">${p.total !== null ? money(p.total) : ""}${active(b) && p.st !== "paid" && p.total !== null ? `<br><button class="btn small paid" type="button" data-payall="${b.id}">付清</button>` : ""}${canRecord(b) ? `<br><button class="rec-btn ${hasRecord(b) ? "on" : ""}" type="button" data-rec="${b.id}" title="${hasRecord(b) ? "看溝通紀錄" : "填溝通紀錄"}" aria-label="溝通紀錄">📝</button>` : ""}</div>
  </div>`;
}

function renderDay() {
  $("#dayTitle").textContent = `${dLabel(selDay)} 的預約` + (selDay === todayStr() ? "（今天）" : "");
  const list = DB.bookings.filter(b => b.date === selDay).sort(byTime);
  $("#dayList").innerHTML = list.length ? list.map(b => rowHtml(b, false)).join("") : `<div class="empty">這天還沒有預約</div>`;
}
function renderUpcoming() {
  const t = todayStr(), end = ymd(new Date(Date.now() + 14 * 86400e3));
  const list = DB.bookings.filter(b => ["booked", "pending"].includes(b.status) && b.date > t && b.date <= end).sort(byTime);
  $("#upList").innerHTML = list.length ? list.map(b => rowHtml(b, true)).join("") : `<div class="empty">接下來兩週沒有預約</div>`;
}
function renderUnpaid() {
  const list = DB.bookings.filter(b => active(b) && pay(b).outstanding > 0).sort(byTime);
  $("#unpaidSum").textContent = list.length ? `共 ${money(list.reduce((n, b) => n + pay(b).outstanding, 0))}` : "";
  $("#unpaidList").innerHTML = list.length ? list.map(b => rowHtml(b, true).replace(`${money(pay(b).total)}`, `未收 <b>${money(pay(b).outstanding)}</b>`)).join("") : `<div class="empty">款項都收齊了 🎉</div>`;
}

function renderCustomers() {
  const q = $("#custSearch").value.trim().toLowerCase();
  const sort = $("#custSort").value;
  let rows = DB.customers.map(c => ({ c, s: custStats(c) }));
  if (q) rows = rows.filter(({ c, s }) => [c.name, c.contact, c.note, ...s.pets].join(" ").toLowerCase().includes(q));
  const cmp = { recent: (a, b) => (b.s.last || b.s.next?.date || "").localeCompare(a.s.last || a.s.next?.date || ""), visits: (a, b) => b.s.visits - a.s.visits, spent: (a, b) => b.s.spent - a.s.spent, name: (a, b) => a.c.name.localeCompare(b.c.name, "zh-Hant") }[sort];
  rows.sort(cmp);
  $("#custCount").textContent = `${DB.customers.length} 位`;
  $("#custList").innerHTML = rows.length ? rows.map(({ c, s }) => `
    <div class="crow" data-cust="${c.id}">
      <div class="avatar">${esc((c.name || "?").slice(0, 1))}</div>
      <div class="cn"><b>${esc(c.name)}</b><span class="tag">${esc(c.source || "")}</span>
        <div>🐾 ${esc(s.pets.join("、") || "—")}</div>
        <div>${s.last ? "上次：" + dLabel(s.last) : "還沒來過"}${s.next ? "・下次：" + dLabel(s.next.date) + " " + s.next.time : ""}・累計 ${money(s.spent)}</div></div>
      <div class="visits"><b>${s.visits}</b><span>來過次數</span></div>
    </div>`).join("") : `<div class="empty">${q ? "找不到符合的客人" : "還沒有客人資料，新增預約時會自動建立"}</div>`;
}

// ---- 統計 ----
let statRange = "month";
function fillStatMonth() {
  const sel = $("#statMonth"), now = new Date(), cur = sel.value;
  const items = [];
  if (statRange === "month") for (let i = -3; i < 24; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); items.push([`${d.getFullYear()}-${pad(d.getMonth() + 1)}`, `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`]); }
  if (statRange === "year") for (let i = 0; i < 6; i++) items.push([String(now.getFullYear() - i), `${now.getFullYear() - i} 年`]);
  sel.innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  sel.classList.toggle("hidden", statRange === "all");
  const def = statRange === "month" ? `${now.getFullYear()}-${pad(now.getMonth() + 1)}` : String(now.getFullYear());
  sel.value = items.some(x => x[0] === cur) ? cur : def;
}
function renderStats() {
  const key = $("#statMonth").value;
  const inRange = b => statRange === "all" || b.date.startsWith(key);
  const all = DB.bookings.filter(inRange);
  const list = all.filter(active);
  const P = list.map(pay);
  const sum = f => P.reduce((n, p) => n + f(p), 0);
  const firstDate = {};
  DB.bookings.filter(active).sort(byTime).forEach(b => { if (b.customerId && !firstDate[b.customerId]) firstDate[b.customerId] = b.date; });
  const custs = [...new Set(list.map(b => b.customerId))];
  const newC = custs.filter(id => firstDate[id] && inRange({ date: firstDate[id] })).length;
  const depRecv = list.reduce((n, b) => n + (b.depositPaid ? (num(b.deposit) || 0) : 0), 0);
  $("#statCards").innerHTML = [
    ["y", "預約數", list.length + " 筆", `已完成 ${list.filter(b => b.status === "done").length}・取消 ${all.length - list.length}`],
    ["b", "應收總額", money(sum(p => p.total || 0)), list.some(b => num(b.total) === null) ? `${list.filter(b => num(b.total) === null).length} 筆未填金額` : ""],
    ["g", "已收金額", money(sum(p => p.received)), `${P.filter(p => p.st === "paid").length} 筆已付款`],
    ["r", "未收金額", money(sum(p => p.outstanding)), `${P.filter(p => p.outstanding > 0).length} 筆`],
    ["p", "客人數", custs.length + " 位", `新客 ${newC}・回頭客 ${custs.length - newC}`],
    ["y", "平均客單價", money(list.length ? sum(p => p.total || 0) / Math.max(P.filter(p => p.total !== null).length, 1) : 0), ""]
  ].map(([c, l, v, sub]) => `<div class="sc ${c}"><span>${l}</span><b>${v}</b>${sub ? `<span>${sub}</span>` : ""}</div>`).join("");

  const group = (title, keyFn, always = []) => {
    const g = {}; always.forEach(k => g[k] = { n: 0, amt: 0 });
    list.forEach(b => { const k0 = keyFn(b); if (k0 === null) return; const k = k0 || "未填"; (g[k] ||= { n: 0, amt: 0 }); g[k].n++; g[k].amt += pay(b).total || 0; });
    const arr = Object.entries(g).sort((a, b) => b[1].n - a[1].n);
    const max = Math.max(1, ...arr.map(x => x[1].n));
    return `<div class="bd"><h4>${title}</h4>${arr.length ? arr.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><span class="v">${v.n} 筆${v.n ? "・" + money(v.amt) : ""}</span><div class="tr"><div class="fill" style="width:${v.n / max * 100}%"></div></div></div>`).join("") : `<div class="muted small">沒有資料</div>`}</div>`;
  };
  $("#breakdowns").innerHTML = group("預約項目", b => b.service) + group("客人來源", b => (b.source || "").split("｜")[0], SOURCES) + group("溝通方式", b => b.method) + group("加時", b => b.ext ? `加時 ${b.ext} 分鐘` : "不加時") + group("溝通地點", b => b.channel)
    + group("IG／Threads 客人看到哪支影片", b => /^(Instagram|Threads)/.test(b.source || "") ? ((b.source.split("｜")[1] || "").trim() || "沒寫") : null)
    + group("從哪個連結進來", b => { const m = String(b.note || "").match(/進站連結：([^\n]+)/); return m ? m[1].trim() : null; })
    + (statRange !== "month" ? group("每月預約", b => b.date.slice(0, 7)) : "");
}

// ================= 預約表單 =================
let editing = null;
const bkDlg = $("#bkDlg");
function fillDateSelects(dateStr) {
  const d = parseYmd(dateStr), y0 = new Date().getFullYear();
  const years = []; for (let y = Math.min(y0 - 3, d.getFullYear()); y <= Math.max(y0 + 2, d.getFullYear()); y++) years.push(y);
  $("#f_y").innerHTML = years.map(y => `<option value="${y}" ${y === d.getFullYear() ? "selected" : ""}>${y} 年</option>`).join("");
  $("#f_m").innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i === d.getMonth() ? "selected" : ""}>${i + 1} 月</option>`).join("");
  fillDays(d.getDate());
}
function fillDays(keep) {
  const y = +$("#f_y").value, m = +$("#f_m").value, n = new Date(y, m, 0).getDate();
  const cur = Math.min(keep || +$("#f_d").value || 1, n);
  $("#f_d").innerHTML = Array.from({ length: n }, (_, i) => { const wd = WD[new Date(y, m - 1, i + 1).getDay()]; return `<option value="${i + 1}" ${i + 1 === cur ? "selected" : ""}>${i + 1} 日（${wd}）</option>`; }).join("");
}
$("#f_y").onchange = () => fillDays(); $("#f_m").onchange = () => fillDays();
const formDate = () => `${$("#f_y").value}-${pad($("#f_m").value)}-${pad($("#f_d").value)}`;

// ================= 照片（存在 photos/預約ID_編號，打開預約時才讀取） =================
let photoState = { list: [], pending: [] }; // list: [{id,data}] 已存的；pending: [{data}] 還沒儲存的
async function loadPhotos(bookingId) {
  photoState = { list: [], pending: [] };
  drawPhotos();
  if (!bookingId) return;
  if (mode !== "cloud") { photoState.list = JSON.parse(ls.get("yura_mgr_photos_" + bookingId) || "[]"); return drawPhotos(); }
  $("#photoList").innerHTML = `<div class="ph-wait">讀取中…</div>`;
  try {
    const snap = await F.fs.getDocs(F.fs.query(F.fs.collection(F.db, "photos"), F.fs.where("bookingId", "==", bookingId)));
    photoState.list = snap.docs.map(d => ({ id: d.id, data: d.data().data, at: d.data().createdAt || 0 })).sort((a, b) => a.at - b.at);
  } catch (e) { toast("讀取照片失敗：" + (e.code === "permission-denied" ? "請更新 Firebase 規則（照片）" : e.message)); }
  drawPhotos();
}
function drawPhotos() {
  const all = [...photoState.list.map((p, i) => ({ ...p, k: "s" + i })), ...photoState.pending.map((p, i) => ({ ...p, k: "p" + i }))];
  $("#photoList").innerHTML = all.map(p => `<img src="${p.data}" data-ph="${p.k}" alt="毛孩照片">`).join("");
  $("#photoHint").textContent = photoState.pending.length ? `有 ${photoState.pending.length} 張新照片，按「儲存」才會存起來。` : "照片會自動縮小後存起來（最多 6 張）。";
}
function shrink(file, max = 1280, q = 0.8) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      let { width: w, height: h } = img; const r = Math.min(1, max / Math.max(w, h)); w = Math.round(w * r); h = Math.round(h * r);
      const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let d = c.toDataURL("image/jpeg", q); while (d.length > 700000 && q > 0.4) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
      res(d);
    };
    img.onerror = () => rej(new Error("這張照片打不開"));
    img.src = url;
  });
}
$("#photoInput").onchange = async e => {
  const files = [...e.target.files]; e.target.value = "";
  for (const f of files) {
    if (photoState.list.length + photoState.pending.length >= 6) { toast("最多 6 張照片"); break; }
    try { photoState.pending.push({ data: await shrink(f) }); } catch (err) { toast(err.message); }
  }
  drawPhotos();
};
let phOpen = null;
$("#photoList").onclick = e => { const im = e.target.closest("[data-ph]"); if (!im) return; phOpen = im.dataset.ph; $("#photoBig").src = im.src; $("#photoDlg").showModal(); };
$("#photoDel").onclick = async () => {
  if (!phOpen) return toast("LINE 的照片不能在這裡刪除");
  if (!confirm("刪除這張照片？")) return;
  const i = +phOpen.slice(1);
  if (phOpen[0] === "p") photoState.pending.splice(i, 1);
  else { const ph = photoState.list[i];
    try { if (mode === "cloud") await F.fs.deleteDoc(F.fs.doc(F.db, "photos", ph.id)); else { photoState.list.splice(i, 1); } } catch (err) { return toast("刪除失敗：" + err.message); }
    if (mode === "cloud") photoState.list.splice(i, 1);
    if (mode !== "cloud" && editing) ls.set("yura_mgr_photos_" + editing.id, JSON.stringify(photoState.list));
  }
  $("#photoDlg").close(); drawPhotos(); toast("已刪除照片");
};
async function savePhotos(bookingId) {
  if (!photoState.pending.length) return 0;
  const n = photoState.pending.length;
  if (mode !== "cloud") {
    photoState.list.push(...photoState.pending.map((p, i) => ({ id: bookingId + "_" + Date.now() + i, data: p.data })));
    ls.set("yura_mgr_photos_" + bookingId, JSON.stringify(photoState.list));
  } else {
    for (const [i, p] of photoState.pending.entries()) {
      const id = `${bookingId}_${Date.now().toString(36)}${i}`;
      await F.fs.setDoc(F.fs.doc(F.db, "photos", id), { bookingId, data: p.data, createdAt: Date.now() });
      photoState.list.push({ id, data: p.data });
    }
  }
  photoState.pending = [];
  const b = DB.bookings.find(x => x.id === bookingId);
  if (b) { b.photoCount = photoState.list.length; if (mode === "cloud") await F.fs.updateDoc(F.fs.doc(F.db, "bookings", bookingId), { photoCount: b.photoCount }).catch(() => {}); persistLocal(); }
  return n;
}

function openBooking(b, preset = {}) {
  editing = b ? { ...b } : null;
  const x = b || { date: preset.date || selDay, time: "", status: "booked", source: "", channel: "", method: "", ...preset };
  $("#bkTitle").textContent = b ? "編輯預約" : "新增預約";
  $("#f_customer").value = b ? custName(b) : (preset.customerName || "");
  $("#f_source").innerHTML = opts(SOURCES, x.source, "請選擇");
  $("#f_pet").value = x.pet || "";
  const withCur = (list, v) => (v && !list.includes(v) ? [v, ...list] : list); // 網站預約的項目名稱也能顯示
  $("#f_service").innerHTML = opts(withCur(SERVICES, x.service), x.service, "請選擇");
  fillDateSelects(x.date);
  $("#f_time").innerHTML = opts(TIMES, x.time, x.time === "待安排" ? "待安排（請選擇時間）" : "請選擇時間");
  $("#f_status").innerHTML = Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === x.status ? "selected" : ""}>${v}</option>`).join("");
  $("#f_channel").innerHTML = opts(CHANNELS, x.channel, "請選擇");
  $("#f_method").innerHTML = opts(withCur(METHODS, x.method), x.method, "請選擇");
  $("#f_ext").innerHTML = Object.entries(EXTS).map(([k, v]) => `<option value="${k}" ${String(x.ext || "") === k ? "selected" : ""}>${v}</option>`).join("");
  $("#extHint").textContent = "";
  $("#f_total").value = x.total ?? "";
  $("#f_deposit").value = x.deposit ?? "";  // 舊資料才會有
  $("#f_depositPaid").checked = !!x.depositPaid;
  $("#f_balancePaid").checked = !!x.balancePaid;
  $("#f_note").value = x.note || "";
  const ag = b && agreeOf(b);
  $("#agreeInfo").textContent = ag ? `☑ 客人已勾選同意須知（${ag.at}）\n` + ag.items.join("\n") : ""; $("#agreeInfo").classList.toggle("hidden", !ag);
  $("#payInfo").textContent = b ? payNote(b) : ""; $("#payInfo").classList.toggle("hidden", !(b && payOf(b)));
  $("#fbLinkBtn").classList.toggle("hidden", !b); if (b) $("#fbLinkBtn").dataset.fblink = b.id;
  loadPhotos(b ? b.id : null);
  $("#bkDel").classList.toggle("hidden", !b);
  bkDlg.dataset.paidAt = x.paidAt || "";
  onCustomerInput(); updatePay();
  bkDlg.showModal();
  if (!b) setTimeout(() => $("#f_customer").focus(), 50);
}
function formPay() {
  return { total: num($("#f_total").value), deposit: num($("#f_deposit").value), depositPaid: $("#f_depositPaid").checked, balancePaid: $("#f_balancePaid").checked };
}
function updatePay() {
  const p = pay(formPay());
  $("#balanceOut").textContent = p.balance === null ? "—（先填總金額）" : money(p.balance);
  const bd = $("#payBadge"); bd.className = "badge " + p.st; bd.textContent = p.label;
  $("#paidAtOut").textContent = bkDlg.dataset.paidAt ? `付清日期：${dLabel(bkDlg.dataset.paidAt)}` : "";
}
["#f_total", "#f_deposit"].forEach(s => $(s).oninput = updatePay);
$("#f_ext").onchange = () => { const v = $("#f_ext").value;
  $("#extHint").textContent = v ? `記得把加時的 NT$${({ "10": 500, "15": 700, "20": 900 })[v]} 算進總金額` : ""; };
["#f_depositPaid", "#f_balancePaid"].forEach(s => $(s).onchange = updatePay);
$("#payAll").onclick = () => {
  if (num($("#f_total").value) === null) {
    const v = prompt("請輸入總金額（客人付清的金額）");
    if (v === null || num(v) === null) return;
    $("#f_total").value = num(v);
  }
  $("#f_depositPaid").checked = (num($("#f_deposit").value) || 0) > 0;
  $("#f_balancePaid").checked = true;
  bkDlg.dataset.paidAt = todayStr();
  updatePay(); toast("已標記付清 ✔ 記得按儲存");
};

function findCustomerByName(name) { const n = name.trim(); return DB.customers.find(c => c.name.trim() === n); }
function onCustomerInput() {
  const c = findCustomerByName($("#f_customer").value);
  const h = $("#custHint");
  if (c) {
    const s = custStats(c);
    h.textContent = `✔ 老客人・來過 ${s.visits} 次`;
    if (!$("#f_source").value && c.source) $("#f_source").value = c.source;
    $("#dl_pets").innerHTML = s.pets.map(p => `<option value="${esc(p)}">`).join("");
  } else {
    h.textContent = $("#f_customer").value.trim() ? "＋ 新客人，儲存時自動建立客人資料" : "";
    $("#dl_pets").innerHTML = "";
  }
}
$("#f_customer").oninput = onCustomerInput;

$("#bkForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("#f_customer").value.trim();
  if (!name || !$("#f_pet").value.trim() || !$("#f_service").value || !$("#f_time").value || !$("#f_source").value) return toast("請填寫有 * 的欄位");
  let c = findCustomerByName(name);
  const isNew = !c;
  if (!c) c = { id: uid(), name, source: $("#f_source").value, contact: "", note: "", createdAt: Date.now() };
  const p = formPay();
  const b = {
    ...(editing || { id: uid(), createdAt: Date.now() }),
    customerId: c.id, customerName: name, pet: $("#f_pet").value.trim(), service: $("#f_service").value,
    source: $("#f_source").value, channel: $("#f_channel").value, method: $("#f_method").value, ext: $("#f_ext").value,
    date: formDate(), time: $("#f_time").value, status: $("#f_status").value,
    ...p, paidAt: pay(p).st === "paid" ? (bkDlg.dataset.paidAt || todayStr()) : "", note: $("#f_note").value.trim()
  };
  const conflict = DB.bookings.find(x => x.id !== b.id && active(x) && b.status !== "cancelled" && x.date === b.date && x.time === b.time);
  if (conflict && !confirm(`${dLabel(b.date)} ${b.time} 已經有「${conflict.pet}｜${custName(conflict)}」的預約，還是要儲存嗎？`)) return;
  bkDlg.close();
  try {
    if (isNew) await put("customers", c);
    await put("bookings", b);
    let phSaved = 0;
    try { phSaved = await savePhotos(b.id); } catch (e) { toast("照片儲存失敗：" + (e.code === "permission-denied" ? "請更新 Firebase 規則（照片）" : e.message)); }
    let artAdded = false;
    if (b.service.includes("似顏繪") && b.status !== "cancelled" && !DB.arts.some(a => a.bookingId === b.id)) {
      await put("arts", { id: uid(), bookingId: b.id, customerId: c.id, customerName: name, pet: b.pet, status: "queue", frame: "", due: "", photos: false, address: "", tracking: "", note: "", createdAt: Date.now() });
      artAdded = true;
    }
    selDay = b.date;
    const d = parseYmd(b.date); view = new Date(d.getFullYear(), d.getMonth(), 1);
    render();
    toast((isNew ? "已儲存，並建立新客人 ✨" : "已儲存 ✨") + (phSaved ? `　📷 存了 ${phSaved} 張照片` : "") + (artAdded ? "　🎨 已加進似顏繪排程" : ""));
  } catch {}
};
$("#bkDel").onclick = async () => {
  if (!editing || !confirm(`確定要刪除「${editing.pet}」${dLabel(editing.date)} ${editing.time} 的預約嗎？\n\n刪除後會放在「📅 預約」最下面的「🗑 最近刪除」，30 天內都可以救回來。\n（如果只是客人取消，建議把狀態改成「已取消」）`)) return;
  bkDlg.close();
  await trashBooking(editing);
};

// ================= 垃圾桶（刪除的預約先保留 30 天）=================
const TRASH_DAYS = 30;
function splitTrash() {
  const seen = new Set(), all = [...DB.bookings, ...(DB.trash || [])].filter(b => !seen.has(b.id) && seen.add(b.id));
  DB.trash = all.filter(b => b.deletedAt);
  DB.bookings = all.filter(b => !b.deletedAt);
}
async function trashBooking(b) {
  const prevKey = takenKeyOf(b);
  const t = { ...b, deletedAt: Date.now(), updatedAt: Date.now() };
  DB.bookings = DB.bookings.filter(x => x.id !== b.id);
  DB.trash = [t, ...(DB.trash || []).filter(x => x.id !== b.id)];
  persistLocal(); render();
  if (mode === "cloud") {
    try {
      await F.fs.updateDoc(F.fs.doc(F.db, "bookings", b.id), { deletedAt: t.deletedAt, updatedAt: t.updatedAt });
      if (prevKey) await syncTaken(prevKey, { ...b, status: "cancelled" });
      setSync("已同步 " + nowHM());
    } catch (e) { toast("刪除失敗：" + e.message); loadAll(); return; }
  }
  toast(`已刪除「${b.pet}」，可以到最下面的「🗑 最近刪除」救回來`);
}
async function restoreBooking(id) {
  const t = (DB.trash || []).find(x => x.id === id); if (!t) return;
  const b = { ...t }; delete b.deletedAt;
  const conflict = DB.bookings.find(x => active(x) && b.status !== "cancelled" && x.date === b.date && x.time === b.time);
  if (conflict && !confirm(`${dLabel(b.date)} ${b.time} 已經有「${conflict.pet}｜${custName(conflict)}」的預約，還是要救回來嗎？`)) return;
  DB.trash = DB.trash.filter(x => x.id !== id);
  DB.bookings.push(t); // 讓 put 知道要把雲端的 deletedAt 拿掉
  try { await put("bookings", b); toast(`已救回「${b.pet}」${dLabel(b.date)} ${b.time} ✨`); }
  catch { DB.bookings = DB.bookings.filter(x => x.id !== id); DB.trash.unshift(t); render(); }
}
async function purgeTrash() {
  const old = (DB.trash || []).filter(b => Date.now() - b.deletedAt > TRASH_DAYS * 86400e3);
  for (const b of old) {
    DB.trash = DB.trash.filter(x => x.id !== b.id);
    if (mode === "cloud") {
      const ph = await F.fs.getDocs(F.fs.query(F.fs.collection(F.db, "photos"), F.fs.where("bookingId", "==", b.id))).catch(() => null);
      if (ph) for (const d of ph.docs) await F.fs.deleteDoc(d.ref).catch(() => {});
      await F.fs.deleteDoc(F.fs.doc(F.db, "bookings", b.id)).catch(() => {});
    } else ls.del("yura_mgr_photos_" + b.id);
  }
  if (old.length) persistLocal();
}
function renderTrash() {
  const list = [...(DB.trash || [])].sort((a, b) => b.deletedAt - a.deletedAt);
  $("#trashCnt").textContent = list.length ? `${list.length} 筆` : "";
  $("#trashList").innerHTML = list.length ? list.map(b => {
    const left = Math.max(0, TRASH_DAYS - Math.floor((Date.now() - b.deletedAt) / 86400e3));
    return `<div class="crow trow"><div class="cn"><b>${esc(b.pet)}｜${esc(custName(b))}</b><div>${esc(dLabel(b.date))} ${esc(b.time)}・${esc(b.service || "")}</div>
      <small class="muted">刪除於 ${fmtTs(b.deletedAt)}・還會保留 ${left} 天</small></div>
      <button class="btn small primary" type="button" data-restore="${esc(b.id)}">↩ 救回來</button></div>`;
  }).join("") : `<div class="empty">沒有刪除的預約</div>`;
  $("#trashList").querySelectorAll("[data-restore]").forEach(bt => bt.onclick = () => restoreBooking(bt.dataset.restore));
}

async function quickPayAll(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  const nb = { ...b };
  if (num(nb.total) === null) { const v = prompt("請輸入總金額"); if (v === null || num(v) === null) return; nb.total = num(v); }
  const p0 = pay(nb);
  if (!confirm(`「${nb.pet}」標記為已付清？\n總金額 ${money(nb.total)}（尚未收 ${money(p0.outstanding)}）`)) return;
  nb.depositPaid = (num(nb.deposit) || 0) > 0; nb.balancePaid = true; nb.paidAt = todayStr();
  try { await put("bookings", nb); toast("已付清 ✔"); } catch {}
}

// ================= 客人表單 =================
let editingCust = null;
const custDlg = $("#custDlg");
function openCustomer(c) {
  editingCust = c;
  const s = custStats(c);
  $("#custTitle").textContent = c.name;
  $("#custStats").innerHTML = [["p", "來過次數", s.visits + " 次"], ["b", "預約總數", s.total + " 筆"], ["g", "累計付款", money(s.spent)], ["y", "下次預約", s.next ? `${dLabel(s.next.date)} ${s.next.time}` : "—"]]
    .map(([k, l, v]) => `<div class="sc ${k}"><span>${l}</span><b>${v}</b></div>`).join("");
  $("#c_name").value = c.name; $("#c_source").innerHTML = opts(SOURCES, c.source, "請選擇");
  $("#c_contact").value = c.contact || ""; $("#c_note").value = c.note || "";
  $("#custHistory").innerHTML = s.list.length ? [...s.list].reverse().map(b => rowHtml(b, true)).join("") : `<div class="empty">還沒有預約紀錄</div>`;
  const lus = DB.lineUsers.filter(u => u.customerId === c.id);
  $("#custLine").innerHTML = lus.length ? `<div class="chat" id="custChat"><div class="empty">讀取中…</div></div>` : `<div class="empty">還沒有對應的 LINE 帳號（到「💬 LINE」點客人就能對應）</div>`;
  if (lus.length) loadChat(lus.map(u => u.id)).then(html => { const el = $("#custChat"); if (el) el.innerHTML = html; });
  custDlg.showModal();
}
$("#custForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("#c_name").value.trim(); if (!name) return;
  const dup = DB.customers.find(x => x.id !== editingCust.id && x.name.trim() === name);
  if (dup) return toast("已經有同名的客人了，請換個名字（例如加上寵物名）");
  custDlg.close();
  try { await put("customers", { ...editingCust, name, source: $("#c_source").value, contact: $("#c_contact").value.trim(), note: $("#c_note").value.trim() }); toast("客人資料已儲存"); } catch {}
};
$("#custDel").onclick = async () => {
  const n = DB.bookings.filter(b => b.customerId === editingCust.id).length;
  if (n) return toast(`這位客人還有 ${n} 筆預約，請先刪除預約紀錄`);
  if (!confirm(`刪除客人「${editingCust.name}」？`)) return;
  custDlg.close(); await del("customers", editingCust.id); toast("已刪除");
};
$("#custBook").onclick = () => { custDlg.close(); openBooking(null, { customerName: editingCust.name, source: editingCust.source, date: selDay }); };

// ================= 時段設定 =================
const cfg = () => DB.settings[0] ? { ...DEFAULT_CFG, ...DB.settings[0] } : { ...DEFAULT_CFG };
const sortT = a => [...new Set(a)].sort();
const isTime = x => /^\d{2}:\d{2}$/.test(x || "");
// 某一天：固定時段、加開、封鎖、公休、已被預約
function dayTimes(date) {
  const c = cfg(), wd = parseYmd(date).getDay();
  const base = (c.weekly[wd] || []).slice();
  const extra = (c.extra[date] || []).filter(x => !base.includes(x));
  const blocked = c.blocked[date] || [];
  const closed = !!c.closed[date];
  const full = (c.full || {})[date] || [];
  const taken = DB.bookings.filter(b => b.date === date && ["booked", "pending"].includes(b.status) && isTime(b.time)).map(b => b.time);
  const open = closed ? [] : sortT([...base, ...extra]).filter(x => !blocked.includes(x) && !taken.includes(x) && !full.includes(x));
  return { base, extra, blocked, closed, taken, full, open };
}
async function saveCfg(next, msg) {
  const c = { ...cfg(), ...next, id: "config01" };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v && (!Array.isArray(v) || v.length)));
  c.closed = clean(c.closed); c.extra = clean(c.extra); c.blocked = clean(c.blocked); c.full = clean(c.full || {});
  try { await put("settings", c); toast(msg || "時段已更新 ✨"); $("#slotSaved").textContent = "已儲存 " + nowHM(); } catch {}
}
const timeSelect = (attrs, exclude = [], label = "＋ 加時段") =>
  `<select class="tadd" ${attrs}><option value="">${label}</option>${TIMES.filter(t => !exclude.includes(t)).map(t => `<option>${t}</option>`).join("")}</select>`;

// ---- 一鍵套用的時段設定（Yura 交代的調整）----
const PRESETS = [{
  id: "2026-12-08-a", title: "明天 12/8（二）20:00 不開",
  lines: ["12/8 的 20:00 拿掉（客人選不到，海報上也不會出現）"],
  apply: c => {
    const d = "2026-12-08", blocked = { ...c.blocked };
    blocked[d] = sortT([...(blocked[d] || []), "20:00"]);
    return { blocked };
  }
}, {
  id: "2026-12-17-a", title: "12/17（四）晚上不開",
  lines: ["12/17 的 19:00、20:00 拿掉（客人選不到，海報上也不會出現）"],
  apply: c => {
    const d = "2026-12-17", blocked = { ...c.blocked };
    blocked[d] = sortT([...(blocked[d] || []), "19:00", "20:00"]);
    return { blocked };
  }
}, {
  id: "2026-12-07-no11", title: "從今天起關掉早上 11:00",
  lines: ["每週固定時段：週一到週四的 11:00 拿掉", "今天以後加開或標約滿的 11:00 也一起拿掉（例如每週五）", "以後網站、預約海報都不會再出現 11:00"],
  apply: c => {
    const t = todayStr(), weekly = {}, extra = { ...c.extra }, full = { ...(c.full || {}) };
    Object.keys(c.weekly).forEach(k => weekly[k] = (c.weekly[k] || []).filter(x => x !== "11:00"));
    Object.keys(extra).forEach(d => { if (d >= t) extra[d] = extra[d].filter(x => x !== "11:00"); });
    Object.keys(full).forEach(d => { if (d >= t) full[d] = full[d].filter(x => x !== "11:00"); });
    return { weekly, extra, full };
  }
}, {
  id: "2026-12-01-a", title: "明天 12/1（二）時段調整",
  lines: ["11:00、14:00 顯示已約滿", "加開晚上 18:30"],
  apply: c => {
    const d = "2026-12-01", extra = { ...c.extra }, blocked = { ...c.blocked }, full = { ...(c.full || {}) };
    blocked[d] = (blocked[d] || []).filter(t => t !== "11:00" && t !== "14:00");
    full[d] = sortT([...(full[d] || []), "11:00", "14:00"]);
    extra[d] = sortT([...(extra[d] || []), "18:30"]);
    return { extra, blocked, full };
  }
}, {
  id: "2026-12-a", title: "12 月時段調整",
  lines: ["12/4（五）：只留 20:00，其他顯示已約滿", "每週五 12/11、12/18、12/25：11:00、14:00 顯示已約滿", "12/7（一）：11:00、14:00 顯示已約滿", "12/9（三）、12/30（三）：只留 11:00、20:00，其他顯示已約滿"],
  apply: c => {
    const extra = { ...c.extra }, blocked = { ...c.blocked }, full = { ...(c.full || {}) };
    const add = (o, d, ts) => { o[d] = sortT([...(o[d] || []), ...ts]); };
    ["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"].forEach(d => { add(extra, d, ["11:00", "14:00"]); add(full, d, ["11:00", "14:00"]); });
    add(full, "2026-12-04", ["15:00", "19:00"]);
    blocked["2026-12-07"] = (blocked["2026-12-07"] || []).filter(t => t !== "11:00" && t !== "14:00");
    add(full, "2026-12-07", ["11:00", "14:00"]);
    ["2026-12-09", "2026-12-30"].forEach(d => add(full, d, ["14:00", "15:00", "19:00"]));
    return { extra, blocked, full };
  }
}];
// ================= 🖼 預約海報（跟「12 月可預約時段」那張一樣的樣式）=================
const POSTER = { W: 1080, H: 1350 };
let posterAssets = null, posterURL = "";
async function posterLoad() {
  if (posterAssets) return posterAssets;
  const font = async (name, file) => { try { const f = new FontFace(name, `url(../${file})`); await f.load(); document.fonts.add(f); } catch (e) { console.warn(e); } };
  const img = new Image(); img.src = "../yura-background.jpg";
  await Promise.all([font("ChenYuluoyan", "ChenYuluoyan.woff2"), font("Iansui", "Iansui.woff2"), img.decode().catch(() => {})]);
  return (posterAssets = { img });
}
// 某個月每天的時段：每週固定＋加開－封鎖；有人預約、標約滿的劃掉
function posterMonthData(ym) {
  const c = cfg(), [y, m] = ym.split("-").map(Number), n = new Date(y, m, 0).getDate();
  const booked = {};
  DB.bookings.forEach(b => { const k = takenKeyOf(b); if (k) { const [d, t] = k.split("_"); (booked[d] ||= new Set()).add(t); } });
  const days = [];
  for (let d = 1; d <= n; d++) {
    const ds = `${ym}-${pad(d)}`, wd = new Date(y, m - 1, d).getDay();
    if (c.closed[ds]) { days.push({ d, ds, wd, closed: true, times: [] }); continue; }
    const blocked = c.blocked[ds] || [], bk = booked[ds] || new Set(), full = new Set([...((c.full || {})[ds] || []), ...bk]);
    const base = [...(c.weekly[wd] || []), ...(c.extra[ds] || [])].filter(t => !blocked.includes(t));
    const all = sortT([...base, ...bk]); // 有人預約的時間就算不在固定時段裡，也劃掉顯示
    days.push({ d, ds, wd, times: all.map(t => ({ t, x: full.has(t) })) });
  }
  return { y, m, first: new Date(y, m - 1, 1).getDay(), days, wk: (c.weekly[1] || []), we: (c.weekly[6] || c.weekly[0] || []) };
}
async function drawPoster(ym, fade) {
  const { img } = await posterLoad(), D = posterMonthData(ym), { W, H } = POSTER;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  const INK = "#314863", TEXT = "#4b647d", MUTED = "#7d8ea0", PINK = "#d79a82", PINK2 = "#cd876d";
  // 背景：照片鋪滿＋一層淡粉
  if (img.naturalWidth) { const s = Math.max(W / img.naturalWidth, H / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s; g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih); }
  const ov = g.createLinearGradient(0, 0, 0, H); ov.addColorStop(0, "rgba(255,244,238,.80)"); ov.addColorStop(1, "rgba(255,246,240,.84)"); g.fillStyle = ov; g.fillRect(0, 0, W, H);
  // 標題
  g.textBaseline = "middle"; g.textAlign = "left";
  g.font = '40px "ChenYuluoyan"'; const w1 = g.measureText("寵物溝通師").width; g.font = '56px "ChenYuluoyan"'; const w2 = g.measureText("Yura").width;
  let x0 = (W - w1 - 10 - w2) / 2;
  g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = .8; g.font = '40px "ChenYuluoyan"'; g.fillText("寵物溝通師", x0, 80); g.strokeText("寵物溝通師", x0, 80);
  g.fillStyle = PINK; g.font = '56px "ChenYuluoyan"'; g.fillText("Yura", x0 + w1 + 10, 74);
  g.textAlign = "center"; g.fillStyle = INK; g.lineWidth = 1.2; g.font = '76px "ChenYuluoyan"';
  const title = `${D.m} 月可預約時段`; g.fillText(title, W / 2, 150); g.strokeText(title, W / 2, 150);
  const dv = g.createLinearGradient(W / 2 - 80, 0, W / 2 + 80, 0); dv.addColorStop(0, "rgba(215,154,130,0)"); dv.addColorStop(.5, PINK); dv.addColorStop(1, "rgba(215,154,130,0)");
  g.fillStyle = dv; g.fillRect(W / 2 - 80, 204, 160, 3);
  // 白色大框
  const BX = 52, BY = 226, BW = W - 104, BB = 1138;
  g.save(); g.shadowColor = "rgba(120,92,72,.12)"; g.shadowBlur = 40; g.shadowOffsetY = 18;
  g.fillStyle = "rgba(255,250,246,.93)"; g.beginPath(); g.roundRect(BX, BY, BW, BB - BY, 32); g.fill(); g.restore();
  // 星期
  const IX = BX + 18, IW = BW - 36, GAP = 7, CW = (IW - GAP * 6) / 7;
  g.font = 'bold 24px "Iansui"'; ["日", "一", "二", "三", "四", "五", "六"].forEach((t, i) => { g.fillStyle = i === 0 || i === 6 ? PINK2 : MUTED; g.fillText(t, IX + i * (CW + GAP) + CW / 2, 258); });
  // 格子
  const rows = Math.ceil((D.first + D.days.length) / 7), GT = 276, GB = BB - 18, RG = 8, CH = (GB - GT - RG * (rows - 1)) / rows;
  const today = todayStr();
  D.days.forEach((d, i) => {
    const p = D.first + i, col = p % 7, row = Math.floor(p / 7), x = IX + col * (CW + GAP), y = GT + row * (CH + RG), we = col === 0 || col === 6;
    g.save(); if (fade && d.ds < today) g.globalAlpha = .32;
    g.fillStyle = we ? "#fff6f0" : "#fff"; g.strokeStyle = "rgba(215,154,130,.25)"; g.lineWidth = 1;
    g.beginPath(); g.roundRect(x + .5, y + .5, CW - 1, CH - 1, 16); g.fill(); g.stroke();
    const six = rows > 5, dy = six ? 17 : 21, ty0 = six ? 39 : 48; // 6 排的月份格子比較矮，字往上收一點
    g.textAlign = "center"; g.fillStyle = INK; g.font = `bold ${six ? 20 : 23}px "Iansui"`; g.fillText(String(d.d), x + CW / 2, y + dy);
    if (d.closed) { g.fillStyle = MUTED; g.font = '18px "Iansui"'; g.fillText("公休", x + CW / 2, y + ty0 + 2); }
    else if (!(fade && d.ds < today)) {
      const n = d.times.length, step = n ? Math.min(24.5, (CH - ty0 - 4) / n) : 0, fs = step < 19 ? 16 : step < 22 ? 17 : 18;
      d.times.forEach((t, j) => {
        const ty = y + ty0 + j * step;
        g.font = `${we && !t.x ? "bold " : ""}${fs}px "Iansui"`; g.fillStyle = t.x ? "#b9bfca" : we ? PINK2 : TEXT;
        g.fillText(t.t, x + CW / 2, ty);
        if (t.x) { const tw = g.measureText(t.t).width; g.fillRect(x + CW / 2 - tw / 2, ty, tw, 2); }
      });
    }
    g.restore();
  });
  // 下面的說明
  g.textAlign = "left"; g.font = '22px "Iansui"';
  const line = (y, parts) => { g.fillStyle = PINK; g.fillText("✦", 62, y); let x = 92; parts.forEach(([t, st]) => { g.font = `${st === "b" ? "bold " : ""}22px "Iansui"`; g.fillStyle = st === "b" ? INK : st === "x" ? "#b9bfca" : TEXT; g.fillText(t, x, y); const tw = g.measureText(t).width; if (st === "x") g.fillRect(x, y, tw, 2); x += tw; }); };
  line(1172, [["平日", "b"], [` ${D.wk.join("・")}　`, ""], ["週末", "b"], [` ${D.we.join("・")}`, ""]]);
  line(1208, [["時段先約先排，", ""], ["劃掉的時間", "x"], ["是已經有人預約了", ""]]);
  g.font = '25px "Iansui"'; g.fillStyle = MUTED; g.fillText("線上預約・選時段・傳到 LINE", 52, 1298);
  g.textAlign = "right"; g.font = 'bold 25px "Iansui"'; g.fillStyle = PINK2; g.fillText("yura-pet.github.io/yura-pet", W - 52, 1298);
  return cv;
}
const posterDlg = $("#posterDlg");
async function renderPosterPreview() {
  const ym = $("#posterMonth").value; $("#posterBox").innerHTML = `<div class="empty">畫圖中…（第一次要載入字體，會比較久）</div>`;
  const cv = await drawPoster(ym, $("#posterFade").checked);
  posterURL = cv.toDataURL("image/png");
  $("#posterBox").innerHTML = `<img src="${posterURL}" alt="${+ym.slice(5)} 月可預約時段">`;
}
$("#posterOpen").onclick = () => {
  const d = new Date(), opts = [0, 1, 2, 3].map(k => { const t = new Date(d.getFullYear(), d.getMonth() + k, 1); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`; });
  $("#posterMonth").innerHTML = opts.map(v => `<option value="${v}">${+v.slice(0, 4)} 年 ${+v.slice(5)} 月</option>`).join("");
  $("#posterFade").checked = false;
  posterDlg.showModal(); renderPosterPreview().catch(e => { $("#posterBox").innerHTML = `<div class="empty">畫圖失敗：${esc(e.message)}</div>`; });
};
$("#posterMonth").onchange = $("#posterFade").onchange = () => renderPosterPreview().catch(e => toast(e.message));
$("#posterForm").onsubmit = e => e.preventDefault();
$("#posterDl").onclick = async () => {
  if (!posterURL) return;
  const blob = await (await fetch(posterURL)).blob(), url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = `yura-${$("#posterMonth").value}.png`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

function renderPresets() {
  const box = $("#presetBox"); if (!box) return;
  const done = cfg().presets || {};
  const todo = PRESETS.filter(p => !done[p.id]);
  box.innerHTML = todo.map(p => `<div class="panel" style="border:2px solid var(--pink, #d79a82)"><div class="sec-head"><h3>✨ ${esc(p.title)}</h3></div>
    <ul class="muted small">${p.lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
    <button class="btn primary" type="button" data-preset="${p.id}">一鍵套用</button></div>`).join("");
  box.querySelectorAll("[data-preset]").forEach(b => b.onclick = async () => {
    const p = PRESETS.find(x => x.id === b.dataset.preset); if (!p || !confirm(`套用「${p.title}」？`)) return;
    const c = cfg(); await saveCfg({ ...p.apply(c), presets: { ...(c.presets || {}), [p.id]: Date.now() } }, `已套用「${p.title}」✨`);
  });
}
function renderSlots() {
  renderPresets();
  const c = cfg(), order = [1, 2, 3, 4, 5, 6, 0];
  $("#weekly").innerHTML = order.map(wd => `<div class="wk-row"><b>週${WD[wd]}</b><div class="tchips">
    ${(c.weekly[wd] || []).map(t => `<span class="tchip">${t}<button type="button" data-wkdel="${wd}|${t}" aria-label="刪除">✕</button></span>`).join("")}
    ${timeSelect(`data-wkadd="${wd}"`, c.weekly[wd] || [])}
    ${(c.weekly[wd] || []).length ? "" : `<span class="muted small">公休</span>`}</div></div>`).join("");
  $("#weekly").querySelectorAll("[data-wkdel]").forEach(b => b.onclick = () => {
    const [wd, t] = b.dataset.wkdel.split("|"); const w = { ...cfg().weekly }; w[wd] = (w[wd] || []).filter(x => x !== t);
    saveCfg({ weekly: w }, `週${WD[wd]} 已移除 ${t}`);
  });
  $("#weekly").querySelectorAll("[data-wkadd]").forEach(sel => sel.onchange = () => {
    if (!sel.value) return; const wd = sel.dataset.wkadd; const w = { ...cfg().weekly }; w[wd] = sortT([...(w[wd] || []), sel.value]);
    saveCfg({ weekly: w }, `週${WD[wd]} 已加開 ${sel.value}`);
  });
  const t = todayStr();
  const dates = [...new Set([...Object.keys(c.closed), ...Object.keys(c.extra), ...Object.keys(c.blocked), ...Object.keys(c.full || {})])].filter(d => d >= t).sort();
  $("#specialList").innerHTML = dates.length ? dates.map(d => {
    const x = dayTimes(d);
    const parts = [x.closed ? "🚫 公休" : "", x.extra.length ? `＋加開 ${x.extra.join("、")}` : "", x.blocked.length ? `拿掉 ${x.blocked.join("、")}` : "", x.full.length ? `約滿 ${x.full.join("、")}` : ""].filter(Boolean);
    return `<div class="sp-row" data-goday="${d}"><b>${dLabel(d)}</b><span>${parts.join("｜")}</span></div>`;
  }).join("") : `<div class="empty">沒有特別設定，全部照每週固定時段</div>`;
}

function renderDayCtl() {
  const box = $("#dayCtl"); if (!box) return;
  const x = dayTimes(selDay), past = selDay < todayStr();
  if (past) { box.innerHTML = ""; return; }
  const c = cfg();
  const openTxt = x.closed ? "" : (x.open.length ? `客人可以選：${x.open.join("、")}` : "這天沒有可預約的時段");
  box.innerHTML = `
    <div class="dc-top">
      ${x.closed ? `<button class="btn small" type="button" id="dcOpen">↩ 取消公休</button>` : `<button class="btn small off" type="button" id="dcClose">🚫 設為公休</button>`}
      <span class="muted small">${esc(openTxt)}</span>
    </div>
    ${x.closed ? `<div class="closed-note">這天是公休，客人看不到任何時段。</div>` : `
    <div class="dc-box">
      <h4>這天的固定時段（週${WD[parseYmd(selDay).getDay()]}）</h4>
      <div class="tchips">${x.base.length ? x.base.map(t => `<span class="tchip ${x.blocked.includes(t) ? "block" : ""} ${x.taken.includes(t) || x.full.includes(t) ? "taken" : ""}">${t}${x.taken.includes(t) ? "・已約" : x.full.includes(t) ? "・約滿" : ""}</span>`).join("") : `<span class="muted small">沒有固定時段</span>`}</div>
    </div>
    <div class="dc-box extra">
      <h4>＋ 本日加開時段（除了固定時段之外，額外多開放的時間）</h4>
      <div class="tchips">${x.extra.map(t => `<span class="tchip extra">${t}<button type="button" data-exdel="${t}" aria-label="取消加開">✕</button></span>`).join("")}
        ${timeSelect('id="dcExtra"', [...x.base, ...x.extra], "＋ 加開時段")}</div>
    </div>
    <div class="dc-box block">
      <h4>🚫 本日封鎖時段（臨時抽掉單一時段，其他時段照常開放）</h4>
      <div class="tchips">${x.blocked.map(t => `<span class="tchip block">${t}<button type="button" data-bldel="${t}" aria-label="取消封鎖">✕</button></span>`).join("")}
        ${x.base.filter(t => !x.blocked.includes(t)).length ? `<select class="tadd" id="dcBlock"><option value="">＋ 封鎖時段</option>${x.base.filter(t => !x.blocked.includes(t)).map(t => `<option>${t}</option>`).join("")}</select>` : ""}</div>
    </div>
    <div class="dc-box">
      <h4>✖ 標示已約滿（客人看到劃掉、寫「已約滿」）</h4>
      <div class="tchips">${x.full.map(t => `<span class="tchip block">${t}<button type="button" data-fudel="${t}" aria-label="取消約滿">✕</button></span>`).join("")}
        ${[...x.base, ...x.extra].filter(t => !x.full.includes(t) && !x.blocked.includes(t)).length ? `<select class="tadd" id="dcFull"><option value="">＋ 約滿時段</option>${sortT([...x.base, ...x.extra]).filter(t => !x.full.includes(t) && !x.blocked.includes(t)).map(t => `<option>${t}</option>`).join("")}</select>` : ""}</div>
      <small class="hint">已經登記在後台的預約，時段會自動變成已約滿，不用另外標。</small>
    </div>`}`;
  const d = selDay;
  const set = (k, v) => { const o = { ...(c[k] || {}) }; o[d] = v; return { [k]: o }; };
  $("#dcClose") && ($("#dcClose").onclick = () => saveCfg(set("closed", true), `${dLabel(d)} 設為公休`));
  $("#dcOpen") && ($("#dcOpen").onclick = () => saveCfg(set("closed", false), `${dLabel(d)} 已取消公休`));
  $("#dcExtra") && ($("#dcExtra").onchange = e => e.target.value && saveCfg(set("extra", sortT([...(c.extra[d] || []), e.target.value])), `${dLabel(d)} 加開 ${e.target.value}`));
  $("#dcBlock") && ($("#dcBlock").onchange = e => e.target.value && saveCfg(set("blocked", sortT([...(c.blocked[d] || []), e.target.value])), `${dLabel(d)} 封鎖 ${e.target.value}`));
  box.querySelectorAll("[data-exdel]").forEach(b => b.onclick = () => saveCfg(set("extra", (c.extra[d] || []).filter(t => t !== b.dataset.exdel)), "已取消加開"));
  $("#dcFull") && ($("#dcFull").onchange = e => e.target.value && saveCfg(set("full", sortT([...((c.full || {})[d] || []), e.target.value])), `${dLabel(d)} ${e.target.value} 標示已約滿`));
  box.querySelectorAll("[data-fudel]").forEach(b => b.onclick = () => saveCfg(set("full", ((c.full || {})[d] || []).filter(t => t !== b.dataset.fudel)), "已取消約滿"));
  box.querySelectorAll("[data-bldel]").forEach(b => b.onclick = () => saveCfg(set("blocked", (c.blocked[d] || []).filter(t => t !== b.dataset.bldel)), "已取消封鎖"));
}

// ================= 網站預約（待確認） =================
function renderPending() {
  const list = DB.bookings.filter(b => b.status === "pending").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  $("#pendingPanel").classList.toggle("hidden", !list.length);
  $("#pendingCnt").textContent = list.length ? `${list.length} 筆` : "";
  $("#pendingList").innerHTML = list.map(b => rowHtml(b, true)).join("");
  const tb = document.querySelector('.tab[data-tab="day"]');
  if (tb) { let c = tb.querySelector(".tab-cnt"); if (!c) { c = document.createElement("span"); c.className = "tab-cnt alert"; tb.append(c); }
    c.textContent = list.length; c.classList.toggle("hidden", !list.length); }
}

// ================= LINE 對話 =================
async function linkLineUsers() {
  for (const u of DB.lineUsers.filter(x => !x.customerId && x.email)) {
    const c = DB.customers.find(x => (x.contact || "").trim().toLowerCase() === u.email);
    if (c) await put("lineUsers", { ...u, customerId: c.id });
  }
}
function fmtTs(ts) { const d = new Date(+ts); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
async function loadChat(userIds) {
  if (mode !== "cloud") return `<div class="empty">本機模式沒有 LINE 訊息</div>`;
  const { fs, db } = F;
  let msgs = [], photos = {};
  for (const uid of userIds) {
    const [m, p] = await Promise.all([
      fs.getDocs(fs.query(fs.collection(db, "lineMessages"), fs.where("userId", "==", uid))),
      fs.getDocs(fs.query(fs.collection(db, "photos"), fs.where("lineUserId", "==", uid)))
    ]);
    msgs.push(...m.docs.map(d => ({ ...d.data(), id: d.id })));
    p.docs.forEach(d => photos[d.id] = d.data().data);
  }
  msgs.sort((a, b) => (+a.ts) - (+b.ts));
  if (!msgs.length) return `<div class="empty">還沒有訊息</div>`;
  let lastDay = "";
  return msgs.map(m => {
    const day = fmtTs(m.ts).split(" ")[0], sep = day !== lastDay ? `<div class="day-sep">${day}</div>` : ""; lastDay = day;
    const body = m.photoId && photos[m.photoId] ? `<img src="${photos[m.photoId]}" data-lineimg alt="客人傳的照片">`
      : esc(m.text || "");
    return `${sep}<div class="bubble">${body}${m.driveUrl ? `<a href="${esc(m.driveUrl)}" target="_blank" rel="noopener">看原圖（雲端硬碟）</a>` : ""}<small>${fmtTs(m.ts).split(" ")[1]}</small></div>`;
  }).join("");
}
function renderLineList() {
  const cnt = DB.lineUsers.filter(u => u.id !== "_test" && !u.customerId).length;
  const lc = $("#lineCnt"); if (lc) { lc.textContent = cnt; lc.classList.toggle("hidden", !cnt); }
  if (tab !== "line") return;
  const q = ($("#lineSearch").value || "").trim().toLowerCase();
  const list = DB.lineUsers.filter(u => !q || [u.name, u.lastText, u.email].join(" ").toLowerCase().includes(q))
    .sort((a, b) => (+b.lastAt || 0) - (+a.lastAt || 0));
  $("#lineList").innerHTML = list.length ? list.map(u => {
    const c = DB.customers.find(x => x.id === u.customerId);
    return `<div class="crow" data-lineuser="${esc(u.id)}">
      ${u.picture ? `<img class="lrow-pic" src="${esc(u.picture)}" alt="">` : `<div class="avatar">${esc((u.name || "?").slice(0, 1))}</div>`}
      <div class="cn"><b>${esc(u.name || "（沒有名稱）")}</b>${c ? `<span class="tag">👤 ${esc(c.name)}</span>` : `<span class="tag">還沒對應客人</span>`}
        <div>${esc(u.lastText || "")}</div></div>
      <div class="visits"><span>${u.lastAt ? fmtTs(u.lastAt) : ""}</span></div></div>`;
  }).join("") : `<div class="empty">還沒有 LINE 訊息。設定好 LINE 連線後，客人傳的訊息會出現在這裡。</div>`;
}
let lineOpen = null;
async function openLine(u) {
  lineOpen = u;
  $("#lineTitle").textContent = `💬 ${u.name || "LINE 客人"}`;
  $("#lineCust").innerHTML = `<option value="">（還沒對應）</option>` + [...DB.customers].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
    .map(c => `<option value="${c.id}" ${c.id === u.customerId ? "selected" : ""}>${esc(c.name)}${c.contact ? "（" + esc(c.contact) + "）" : ""}</option>`).join("") + `<option value="__new">＋ 用這個 LINE 名稱建立新客人</option>`;
  $("#lineMsgs").innerHTML = `<div class="empty">讀取中…</div>`;
  $("#lineDlg").showModal();
  $("#lineMsgs").innerHTML = await loadChat([u.id]);
}
$("#lineCust").onchange = async e => {
  let cid = e.target.value;
  if (cid === "__new") {
    const c = { id: uid(), name: lineOpen.name || "LINE 客人", source: "", contact: lineOpen.email || "", note: "", createdAt: Date.now() };
    await put("customers", c); cid = c.id;
    $("#lineCust").insertAdjacentHTML("afterbegin", `<option value="${c.id}">${esc(c.name)}</option>`); $("#lineCust").value = c.id;
  }
  lineOpen = { ...lineOpen, customerId: cid };
  await put("lineUsers", lineOpen); toast(cid ? "已對應客人 ✨" : "已取消對應");
};
document.addEventListener("click", e => { const im = e.target.closest("[data-lineimg]"); if (im) { phOpen = null; $("#photoBig").src = im.src; $("#photoDlg").showModal(); } });
$("#lineSearch").oninput = renderLineList;
$("#lineRefresh").onclick = () => loadAll().catch(err => toast(err.message));

// ================= 似顏繪排程 =================
function dueInfo(a) {
  if (!a.due) return { text: "完成日未定", cls: "" };
  const days = Math.round((parseYmd(a.due) - parseYmd(todayStr())) / 86400e3);
  if (a.status === "shipped") return { text: `完成日 ${dLabel(a.due)}`, cls: "" };
  if (days < 0) return { text: `已超過 ${-days} 天（${dLabel(a.due)}）`, cls: "late" };
  if (days === 0) return { text: `今天要完成（${dLabel(a.due)}）`, cls: "soon" };
  return { text: `還有 ${days} 天（${dLabel(a.due)}）`, cls: days <= 3 ? "soon" : "" };
}
function renderArts() {
  const open = DB.arts.filter(a => a.status !== "shipped").length;
  const c = $("#artCnt"); c.textContent = open; c.classList.toggle("hidden", !open);
  if (tab !== "arts") return;
  $("#artSum").innerHTML = ART_ORDER.map(k => `<span>${ART_STATUS[k]}<b>${DB.arts.filter(a => a.status === k).length}</b></span>`).join("");
  const sortDue = (x, y) => (x.due || "9999").localeCompare(y.due || "9999");
  $("#artBoard").innerHTML = ART_ORDER.map((k, i) => {
    let list = DB.arts.filter(a => a.status === k).sort(sortDue);
    if (k === "shipped") list = list.sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)).slice(0, 12);
    return `<div class="art-col"><h4>${ART_STATUS[k]} <em>${DB.arts.filter(a => a.status === k).length}</em></h4>
      ${list.map(a => { const d = dueInfo(a); return `<div class="acard" data-art="${a.id}">
        <b>🎨 ${esc(a.pet)}｜${esc(a.customerName)}</b>
        <div class="due ${d.cls}">${d.text}</div>
        <div class="meta">${esc(a.frame || "畫框未選")}${a.photos ? "・✔ 照片已收到" : "・照片還沒收到"}</div>
        ${a.tracking ? `<div class="meta">物流：${esc(a.tracking)}</div>` : ""}
        <div class="acts">${i > 0 ? `<button class="btn" type="button" data-artmove="${a.id}" data-dir="-1">←</button>` : ""}${i < ART_ORDER.length - 1 ? `<button class="btn soft" type="button" data-artmove="${a.id}" data-dir="1">${ART_STATUS[ART_ORDER[i + 1]]} →</button>` : ""}</div>
      </div>`; }).join("") || `<div class="empty">沒有</div>`}
    </div>`;
  }).join("");
}
let editingArt = null;
const artDlg = $("#artDlg");
function fillArtDate(due) {
  const y0 = new Date().getFullYear(), d = due ? parseYmd(due) : null;
  $("#a_y").innerHTML = `<option value="">未定</option>` + [y0 - 1, y0, y0 + 1, y0 + 2].map(y => `<option value="${y}" ${d && d.getFullYear() === y ? "selected" : ""}>${y} 年</option>`).join("");
  $("#a_m").innerHTML = `<option value="">月</option>` + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${d && d.getMonth() === i ? "selected" : ""}>${i + 1} 月</option>`).join("");
  fillArtDays(d ? d.getDate() : 0);
}
function fillArtDays(keep) {
  const y = +$("#a_y").value, m = +$("#a_m").value;
  if (!y || !m) { $("#a_d").innerHTML = `<option value="">日</option>`; return; }
  const n = new Date(y, m, 0).getDate(), cur = Math.min(keep || +$("#a_d").value || 0, n);
  $("#a_d").innerHTML = `<option value="">日</option>` + Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${i + 1 === cur ? "selected" : ""}>${i + 1} 日（${WD[new Date(y, m - 1, i + 1).getDay()]}）</option>`).join("");
}
$("#a_y").onchange = () => fillArtDays(); $("#a_m").onchange = () => fillArtDays();
function openArt(a, preset = {}) {
  editingArt = a ? { ...a } : null;
  const x = a || { status: "queue", ...preset };
  $("#artTitle").textContent = a ? `🎨 ${a.pet} 的似顏繪` : "新增似顏繪";
  $("#a_customer").value = x.customerName || ""; $("#a_pet").value = x.pet || "";
  $("#a_status").innerHTML = ART_ORDER.map(k => `<option value="${k}" ${k === x.status ? "selected" : ""}>${ART_STATUS[k]}</option>`).join("");
  $("#a_frame").innerHTML = opts(FRAMES, x.frame, "還沒選");
  fillArtDate(x.due || "");
  $("#a_photos").checked = !!x.photos;
  $("#a_address").value = x.address || ""; $("#a_tracking").value = x.tracking || ""; $("#a_note").value = x.note || "";
  const bk = x.bookingId && DB.bookings.find(b => b.id === x.bookingId);
  $("#a_from").textContent = bk ? `來自預約：${dLabel(bk.date)} ${bk.time}｜${bk.service}` : "";
  $("#artDel").classList.toggle("hidden", !a);
  artDlg.showModal();
}
$("#artForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("#a_customer").value.trim(), pet = $("#a_pet").value.trim();
  if (!name || !pet) return toast("請填寫客人和寵物名字");
  const y = $("#a_y").value, m = $("#a_m").value, d = $("#a_d").value;
  if ((y || m || d) && !(y && m && d)) return toast("預計完成日請選完整的年、月、日，或都選「未定」");
  const c = findCustomerByName(name);
  const a = { ...(editingArt || { id: uid(), createdAt: Date.now() }), customerName: name, customerId: c ? c.id : (editingArt && editingArt.customerId) || "",
    pet, status: $("#a_status").value, frame: $("#a_frame").value, due: y ? `${y}-${pad(m)}-${pad(d)}` : "",
    photos: $("#a_photos").checked, address: $("#a_address").value.trim(), tracking: $("#a_tracking").value.trim(), note: $("#a_note").value.trim() };
  artDlg.close();
  try { await put("arts", a); toast("似顏繪排程已儲存 🎨"); } catch {}
};
$("#artDel").onclick = async () => {
  if (!editingArt || !confirm(`刪除「${editingArt.pet}」的似顏繪排程？`)) return;
  artDlg.close(); await del("arts", editingArt.id); toast("已刪除");
};
$("#artAdd").onclick = () => openArt(null);
async function moveArt(id, dir) {
  const a = DB.arts.find(x => x.id === id); if (!a) return;
  const i = ART_ORDER.indexOf(a.status) + dir;
  if (i < 0 || i >= ART_ORDER.length) return;
  try { await put("arts", { ...a, status: ART_ORDER[i] }); toast(`「${a.pet}」→ ${ART_STATUS[ART_ORDER[i]]}`); } catch {}
}

// ================= 溝通紀錄＋案例 =================
const REC_TAGS = ["想念", "生氣", "吃醋", "搬家", "新成員", "生病", "最後的話", "感謝", "愧疚"];
const CONSENT = { ask: "還沒問", yes: "同意分享", no: "不同意分享" };
const canRecord = b => !b.deletedAt && ["booked", "done"].includes(b.status) && /^\d{4}-\d{2}-\d{2}$/.test(b.date || "")
  && (b.date < todayStr() || (b.date === todayStr() && b.status === "done"));
// 每一題四格（舊紀錄的 a＝毛孩說，照樣讀得到）
const REC_FIELDS = [
  { k: "q", label: "主人想問", ph: "例：牠為什麼最近都不吃飯？", rows: 2 },
  { k: "feel", label: "Yura 的體感", ph: "例：肩膀抽痛、心口悶悶的", rows: 2 },
  { k: "a", label: "毛孩說", ph: "毛孩說的話…", rows: 3 },
  { k: "reply", label: "主人的回應", ph: "例：主人說牠上週剛看過醫生", rows: 2 }
];
const itemFilled = x => !!x && REC_FIELDS.some(f => (x[f.k] || "").trim());
const hasRecord = b => !!(b.record && ((b.record.items || []).some(itemFilled) || ["summary", "background", "quote"].some(k => (b.record[k] || "").trim())));
const svcShort = s => String(s || "").split("｜").pop().replace(/（[^）]*）/g, "").trim() || String(s || "");
const petLabel = p => p.name + ((p.species || p.sex) ? `（${[p.species, p.sex].filter(Boolean).join("，")}）` : "");
const slashDate = s => { const [y, m, d] = s.split("-"); return `${y}/${+m}/${+d}`; };
const daysSince = s => Math.round((parseYmd(todayStr()) - parseYmd(s)) / 864e5);
function petsFromBooking(b) {
  const fromNote = [...String(b.note || "").matchAll(/^寵物 \d+：([^（\n]+)(?:（([^）]*)）)?/gm)]
    .map(m => { const pt = (m[2] || "").split("・"); return { name: m[1].trim(), species: pt[0] || "", sex: /^[公母]$/.test(pt[1] || "") ? pt[1] : "" }; });
  const list = fromNote.length ? fromNote : String(b.pet || "").split(/[、,，/]/).map(x => x.trim()).filter(Boolean).map(name => ({ name, species: "", sex: "" }));
  const olds = [...DB.bookings, ...(DB.trash || [])].filter(x => x.id !== b.id && b.customerId && x.customerId === b.customerId && x.record).flatMap(x => x.record.pets || []);
  return (list.length ? list : [{ name: "", species: "", sex: "" }]).map(p => {
    const o = olds.find(q => q.name === p.name); // 補一次就記住
    return o ? { name: p.name, species: p.species || o.species || "", sex: p.sex || o.sex || "" } : p;
  });
}
const allTags = () => [...new Set([...REC_TAGS, ...DB.bookings.flatMap(b => (b.record && b.record.tags) || [])])];


// ---- 📋 整份貼上：把整理好的文字分進各格 ----
const PASTE_LABELS = [
  { re: /^背景$/, to: "background" },
  { re: /^(主人想問|主人問|主人的問題|問題)$/, to: "q" },
  { re: /^((Yura|溝通師|CC)\s*的?\s*體感|體感)$/i, to: "feel" },
  { re: /^(毛孩說|毛孩回覆|毛孩回答)$/, to: "a" },
  { re: /^(主人的?回應(／補充)?|主人的?補充|主人回覆)$/, to: "reply" },
  { re: /^(最揪心的一句話|揪心的一句話|金句)$/, to: "quote" },
  { re: /^(一句話重點|重點)$/, to: "summary" },
  { re: /^關鍵字$/, to: "tags" },
  { re: /^(分享同意|同不同意分享|同意分享)$/, to: "consent" }
];
const LABEL_WORDS = "背景|主人想問|主人問|主人的問題|(?:Yura|溝通師|CC)\\s*的?\\s*體感|毛孩說|毛孩回覆|毛孩回答|主人的?回應(?:／補充)?|主人的?補充|主人回覆|最揪心的一句話|揪心的一句話|金句|一句話重點|關鍵字|分享同意";
// 從 LINE、預覽畫面複製時換行常被吃掉：標籤出現在句子中間也先切開（標籤後面可以帶「（小咪）」）
const MID_LABEL = new RegExp(`[ \\t　]+(?=(?:第\\s*\\d+\\s*題[：:]?\\s*|\\d+\\s*[.、．)]\\s*)?(?:${LABEL_WORDS})\\s*(?:（[^）]{1,12}）)?\\s*[：:])`, "gi");
function parsePaste(text) {
  const out = { background: "", quote: "", summary: "", tags: null, consent: null, items: [] };
  let cur = null, field = null;
  const join = (o, v) => (o && v ? `${o}\n${v}` : o || v);
  const ITEM = ["q", "feel", "a", "reply"];
  String(text || "").replace(/\r/g, "").replace(MID_LABEL, "\n").split("\n").forEach(raw => {
    let line = raw.trim();
    if (!line || /^[-─—=＝_*]{3,}$/.test(line) || /^#+\s/.test(line)) return;
    line = line.replace(/^(第\s*\d+\s*題[：:]?\s*|\d+\s*[.、．)]\s*|[-•・*]\s+)/, "").trim();
    if (!line) return;
    const m = /^([^：:]{1,20})[：:]\s*(.*)$/.exec(line);
    if (m) {
      let label = m[1].replace(/\*/g, "").trim(), pet = "";
      const pm = /^(.*?)\s*（([^）]{1,12})）$/.exec(label); if (pm) { label = pm[1].trim(); pet = pm[2].trim(); }
      const hit = PASTE_LABELS.find(l => l.re.test(label));
      if (hit) {
        const val = m[2].trim(), k = hit.to;
        if (ITEM.includes(k)) {
          if (k === "q" || !cur || (cur[k] || "").trim()) { cur = { pet: "", q: "", feel: "", a: "", reply: "" }; out.items.push(cur); }
          cur[k] = val; if (pet && !cur.pet) cur.pet = pet;
        } else if (k === "tags") out.tags = val.split(/[、,，\s#]+/).map(x => x.trim()).filter(Boolean);
        else if (k === "consent") out.consent = /不/.test(val) ? "no" : /(可以|同意|好|yes)/i.test(val) ? "yes" : "ask";
        else out[k] = join(out[k], val);
        field = k; return;
      }
    }
    if (!field || field === "tags" || field === "consent") return; // 開頭沒標籤的字（例如日期、標題）略過
    if (ITEM.includes(field)) cur[field] = join(cur[field], line); else out[field] = join(out[field], line);
  });
  out.items = out.items.filter(itemFilled);
  return out;
}

function aiText(b) {
  const r = b.record, pets = r.pets || [], multi = pets.length > 1;
  const out = [`日期：${slashDate(b.date)}`, `毛孩：${pets.map(petLabel).join("、")}`, `服務：${svcShort(b.service)}`];
  if ((r.background || "").trim()) out.push(`背景：${r.background.trim()}`);
  if ((r.quote || "").trim()) out.push(`最揪心的一句話：${r.quote.trim()}`);
  out.push(`重點：${(r.summary || "").trim()}`, `關鍵字：${(r.tags || []).join("、")}`);
  (r.items || []).filter(itemFilled).forEach((x, i) => {
    out.push("", `第 ${i + 1} 題`);
    REC_FIELDS.forEach(f => { const v = (x[f.k] || "").trim(); if (v) out.push(`${f.label}${f.k === "q" && multi && x.pet ? `（${x.pet}）` : ""}：${v}`); });
  });
  return out.join("\n");
}
const PASTE_GUIDE = `請幫我把下面的寵物溝通內容（LINE 截圖、逐字稿或筆記）整理成這個格式，只輸出整理好的文字，不要加其他說明：

背景：（這次溝通前的狀況，一兩句）
最揪心的一句話：（毛孩最打動人的一句話，原話）
一句話重點：（整場溝通最重要的發現，一句話）
關鍵字：（用頓號分開，例如：想念、搬家、吃醋）
分享同意：還沒問

主人想問：（第一題的問題）
Yura 的體感：（溝通時身體或情緒的感受，沒有就整行刪掉）
毛孩說：（毛孩的回答，盡量保留原話）
主人的回應：（主人聽完的反應或補充，沒有就整行刪掉）

主人想問：（第二題…）
毛孩說：…

規則：
1. 每一題都從「主人想問：」開始，有幾題就寫幾組。
2. 一次溝通好幾隻毛孩時，寫成「主人想問（小白）：…」，括號裡放這題問的是哪一隻。
3. 不要寫客人的名字、電話、LINE、Email 或住址，毛孩名字可以。
4. 毛孩說的話盡量保留原本的說法，不要改寫成太文謅謅。`;

async function copyPlain(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.append(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; } catch { return false; }
}
async function saveRecord(id, rec) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  const r = { ...rec, updatedAt: Date.now() };
  b.record = r; persistLocal(); render();
  if (mode === "cloud") {
    setSync("儲存中…");
    try { await F.fs.updateDoc(F.fs.doc(F.db, "bookings", id), { record: clean(r) }); setSync("已同步 " + nowHM()); }
    catch (e) { setSync("⚠️ 儲存失敗"); toast("溝通紀錄儲存失敗：" + e.message); throw e; }
  }
}

let recId = null, recDraft = null;
const recDlg = $("#recDlg");
$("#recForm").onsubmit = e => e.preventDefault(); // 按 Enter 不要關掉視窗
function openRecord(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  recId = id;
  if (hasRecord(b)) recView(); else recEdit();
  if (!recDlg.open) recDlg.showModal();
}
function recHead(b) {
  return `<div class="rec-meta">${esc(dLabel(b.date))} ${esc(b.time || "")}・${esc(svcShort(b.service))}<small>客人：${esc(custName(b))}</small></div>`;
}
function recView() {
  const b = DB.bookings.find(x => x.id === recId); if (!b) return recDlg.close();
  const r = b.record || {}, multi = (r.pets || []).length > 1;
  $("#recTitle").textContent = `📝 ${(r.pets || []).map(p => p.name).join("、") || b.pet}`;
  $("#recBody").innerHTML = `${recHead(b)}
    <div class="rec-pets">${(r.pets || []).map(p => `<span class="rec-chip">${esc(petLabel(p))}</span>`).join("")}</div>
    ${r.background ? `<div class="rec-bg"><b>背景</b>${esc(r.background)}</div>` : ""}
    ${r.quote ? `<div class="rec-quote">「${esc(r.quote)}」</div>` : ""}
    ${r.summary ? `<div class="rec-sum">💡 ${esc(r.summary)}</div>` : ""}
    <div class="rec-tags">${(r.tags || []).map(t => `<span class="rec-chip on">${esc(t)}</span>`).join("")}<span class="rec-consent c-${r.consent || "ask"}">${CONSENT[r.consent || "ask"]}</span></div>
    ${(r.items || []).filter(itemFilled).map((x, i) => `<div class="rec-qa">
      <div class="rec-qn">第 ${i + 1} 題${multi && x.pet ? `・${esc(x.pet)}` : ""}</div>
      ${REC_FIELDS.filter(f => (x[f.k] || "").trim()).map(f => `<div class="rec-line rec-${f.k}"><b>${f.label}</b>${esc(x[f.k])}</div>`).join("")}</div>`).join("") || `<div class="empty">還沒有問答</div>`}
    ${r.updatedAt ? `<small class="muted">最後更新：${fmtTs(r.updatedAt)}</small>` : ""}`;
  $("#recFoot").innerHTML = `<button class="btn" type="button" id="recEditBtn">✏️ 編輯</button><span class="spacer"></span>
    <button class="btn primary" type="button" id="recCopy">📋 複製給 AI</button>`;
  $("#recEditBtn").onclick = () => recEdit();
  $("#recCopy").onclick = async () => toast(await copyPlain(aiText(b)) ? "已複製（只有毛孩資料，沒有客人資料）✨" : "複製失敗");
}
function recEdit() {
  const b = DB.bookings.find(x => x.id === recId); if (!b) return recDlg.close();
  const r = b.record ? JSON.parse(JSON.stringify(b.record)) : {};
  const blank = () => ({ pet: "", q: "", feel: "", a: "", reply: "" });
  recDraft = {
    pets: (r.pets && r.pets.length) ? r.pets : petsFromBooking(b),
    items: (r.items && r.items.length) ? r.items.map(x => ({ ...blank(), ...x })) : [blank()],
    background: r.background || "", quote: r.quote || "", summary: r.summary || "", tags: r.tags || [], consent: r.consent || "ask", pasteOpen: false
  };
  $("#recTitle").textContent = `📝 ${hasRecord(b) ? "編輯" : "填寫"}溝通紀錄`;
  drawRecEdit(b);
  $("#recFoot").innerHTML = `<button class="btn" type="button" id="recCancel">取消</button><span class="spacer"></span>
    <button class="btn primary" type="button" id="recSave">儲存</button>`;
  $("#recCancel").onclick = () => { if (hasRecord(b)) recView(); else recDlg.close(); };
  $("#recSave").onclick = async () => {
    syncRecDraft();
    const d = recDraft;
    const rec = {
      pets: d.pets.map(p => ({ name: p.name.trim(), species: p.species.trim(), sex: p.sex })).filter(p => p.name),
      items: d.items.map(x => ({ pet: x.pet || "", q: x.q.trim(), feel: x.feel.trim(), a: x.a.trim(), reply: x.reply.trim() })).filter(itemFilled),
      background: d.background.trim(), quote: d.quote.trim(), summary: d.summary.trim(), tags: d.tags, consent: d.consent
    };
    if (!rec.items.length && !rec.summary && !rec.background && !rec.quote) return toast("至少填一題問答，或一句話重點");
    if (!rec.pets.length) return toast("請填毛孩名字");
    try { await saveRecord(recId, rec); toast("溝通紀錄已儲存 ✨"); recView(); } catch {}
  };
}
function syncRecDraft() {
  const body = $("#recBody");
  body.querySelectorAll("[data-pf]").forEach(el => { recDraft.pets[+el.dataset.i][el.dataset.pf] = el.value; });
  body.querySelectorAll("[data-if]").forEach(el => { recDraft.items[+el.dataset.i][el.dataset.if] = el.value; });
  ["summary", "background", "quote"].forEach(k => { const el = body.querySelector(`[data-rf="${k}"]`); if (el) recDraft[k] = el.value; });
  const c = body.querySelector("input[name=recConsent]:checked"); if (c) recDraft.consent = c.value;
  const pt = $("#recPasteText"); if (pt) recDraft.pasteText = pt.value;
}
function drawRecEdit(b) {
  const d = recDraft, multi = d.pets.length > 1;
  const petOpts = sel => `<option value="">（哪一隻）</option>` + d.pets.filter(p => p.name.trim()).map(p => `<option ${p.name === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  const tags = [...new Set([...allTags(), ...d.tags])];
  $("#recBody").innerHTML = `${recHead(b)}
    <div class="rec-paste">${d.pasteOpen ? `
      <label class="fld"><span>📋 把整理好的文字整份貼在這裡</span>
        <textarea id="recPasteText" rows="7" placeholder="每一行開頭寫「主人想問：」「Yura 的體感：」「毛孩說：」「主人的回應：」，還有「背景：」「最揪心的一句話：」「一句話重點：」「關鍵字：」">${esc(d.pasteText || "")}</textarea>
        <small class="hint">會自動分到下面各格，分好之後檢查一下再按「儲存」。</small></label>
      <div class="rec-paste-btns"><button class="btn small" type="button" id="recPasteCancel">收起來</button><button class="btn small primary" type="button" id="recPasteGo">自動分格</button></div>`
      : `<button class="btn small rec-paste-open" type="button" id="recPasteOpen">📋 整份貼上</button>`}</div>
    <div class="rec-sec"><h4>毛孩</h4>
      ${d.pets.map((p, i) => `<div class="rec-pet">
        <input type="text" data-pf="name" data-i="${i}" value="${esc(p.name)}" placeholder="名字">
        <input type="text" data-pf="species" data-i="${i}" value="${esc(p.species)}" list="dl_species" placeholder="物種（狗、貓…）">
        <select data-pf="sex" data-i="${i}"><option value="">性別</option><option ${p.sex === "公" ? "selected" : ""}>公</option><option ${p.sex === "母" ? "selected" : ""}>母</option></select>
        ${d.pets.length > 1 ? `<button class="btn small" type="button" data-petdel="${i}" aria-label="移除">✕</button>` : ""}</div>`).join("")}
      <button class="btn small" type="button" id="recAddPet">＋ 加一隻</button></div>
    <div class="rec-sec"><h4>背景</h4><textarea rows="2" data-rf="background" placeholder="例：剛搬家兩週，貓咪一直躲在床底">${esc(d.background)}</textarea></div>
    <div class="rec-sec"><h4>問答</h4>
      ${d.items.map((x, i) => `<div class="rec-item">
        <div class="rec-item-head"><b>第 ${i + 1} 題</b>${multi ? `<select data-if="pet" data-i="${i}">${petOpts(x.pet)}</select>` : ""}<span class="spacer"></span>
          <button class="btn small" type="button" data-imv="${i}|-1" ${i === 0 ? "disabled" : ""} aria-label="上移">⬆</button>
          <button class="btn small" type="button" data-imv="${i}|1" ${i === d.items.length - 1 ? "disabled" : ""} aria-label="下移">⬇</button>
          <button class="btn small" type="button" data-idel="${i}" aria-label="刪除這題">🗑</button></div>
        ${REC_FIELDS.map(f => `<label class="fld rec-f-${f.k}"><span>${f.label}</span><textarea rows="${f.rows}" data-if="${f.k}" data-i="${i}" placeholder="${esc(f.ph)}">${esc(x[f.k] || "")}</textarea></label>`).join("")}</div>`).join("")}
      <button class="btn small" type="button" id="recAddItem">＋ 加一題</button></div>
    <div class="rec-sec"><h4>最揪心的一句話</h4><input type="text" data-rf="quote" value="${esc(d.quote)}" placeholder="毛孩最打動人的那一句，拍短影片很好用"></div>
    <div class="rec-sec"><h4>一句話重點</h4><input type="text" data-rf="summary" value="${esc(d.summary)}" placeholder="例：牠不是不愛新成員，是怕自己被取代"></div>
    <div class="rec-sec"><h4>關鍵字</h4>
      <div class="rec-tags">${tags.map(t => `<button type="button" class="rec-chip ${d.tags.includes(t) ? "on" : ""}" data-rtag="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <div class="rec-newtag"><input type="text" id="recNewTag" placeholder="自己打新的關鍵字"><button class="btn small" type="button" id="recAddTag">加入</button></div></div>
    <div class="rec-sec"><h4>分享同意</h4><div class="rec-consents">${Object.entries(CONSENT).map(([k, v]) => `<label><input type="radio" name="recConsent" value="${k}" ${d.consent === k ? "checked" : ""}> ${v}</label>`).join("")}</div></div>`;
  const body = $("#recBody"), redraw = () => { const y = body.scrollTop; drawRecEdit(b); body.scrollTop = y; };
  const blank = () => ({ pet: "", q: "", feel: "", a: "", reply: "" });
  if ($("#recPasteOpen")) $("#recPasteOpen").onclick = () => { syncRecDraft(); d.pasteOpen = true; redraw(); $("#recPasteText").focus(); };
  if ($("#recPasteCancel")) $("#recPasteCancel").onclick = () => { syncRecDraft(); d.pasteOpen = false; redraw(); };
  if ($("#recPasteGo")) $("#recPasteGo").onclick = () => {
    syncRecDraft();
    const pz = parsePaste(d.pasteText);
    if (!pz.items.length && !pz.background && !pz.summary && !pz.quote) return toast("看不出內容：每一行開頭要寫「主人想問：」「毛孩說：」這類的字");
    if (pz.items.length && d.items.some(itemFilled) && !confirm("下面已經有題目了，要用貼上的內容換掉嗎？")) return;
    if (pz.items.length) d.items = pz.items.map(x => ({ ...blank(), ...x }));
    ["background", "quote", "summary"].forEach(k => { if (pz[k]) d[k] = pz[k]; });
    if (pz.tags) d.tags = [...new Set([...d.tags, ...pz.tags])];
    if (pz.consent) d.consent = pz.consent;
    // 貼上的題目寫了「（小咪）」但上面還沒有這隻毛孩，就幫忙加上
    pz.items.forEach(x => { if (x.pet && !d.pets.some(p => p.name === x.pet)) { const e = d.pets.findIndex(p => !p.name.trim()); if (e >= 0) d.pets[e].name = x.pet; else d.pets.push({ name: x.pet, species: "", sex: "" }); } });
    d.pasteOpen = false; d.pasteText = ""; redraw();
    toast(`已分好 ${pz.items.length} 題，檢查一下再按「儲存」✨`);
  };
  $("#recAddPet").onclick = () => { syncRecDraft(); d.pets.push({ name: "", species: "", sex: "" }); redraw(); };
  body.querySelectorAll("[data-petdel]").forEach(bt => bt.onclick = () => { syncRecDraft(); d.pets.splice(+bt.dataset.petdel, 1); redraw(); });
  $("#recAddItem").onclick = () => { syncRecDraft(); d.items.push(blank()); redraw(); const t = body.querySelectorAll('[data-if="q"]'); t[t.length - 1].focus(); };
  body.querySelectorAll("[data-idel]").forEach(bt => bt.onclick = () => { syncRecDraft(); d.items.splice(+bt.dataset.idel, 1); if (!d.items.length) d.items.push(blank()); redraw(); });
  body.querySelectorAll("[data-imv]").forEach(bt => bt.onclick = () => {
    syncRecDraft(); const [i, dir] = bt.dataset.imv.split("|").map(Number), j = i + dir;
    if (j < 0 || j >= d.items.length) return; [d.items[i], d.items[j]] = [d.items[j], d.items[i]]; redraw();
  });
  body.querySelectorAll("[data-rtag]").forEach(bt => bt.onclick = () => {
    const t = bt.dataset.rtag; d.tags = d.tags.includes(t) ? d.tags.filter(x => x !== t) : [...d.tags, t]; bt.classList.toggle("on", d.tags.includes(t));
  });
  const addTag = () => { syncRecDraft(); const v = $("#recNewTag").value.trim().replace(/^#/, "").slice(0, 20); if (!v) return; if (!d.tags.includes(v)) d.tags.push(v); redraw(); };
  $("#recAddTag").onclick = addTag;
  $("#recNewTag").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addTag(); } };
}

// ---- 案例分頁 ----
function renderCases() {
  const since = ymd(new Date(parseYmd(todayStr()).getTime() - 14 * 864e5));
  const todo = DB.bookings.filter(b => canRecord(b) && !hasRecord(b) && b.date >= since).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const cc = $("#caseCnt"); cc.textContent = todo.length; cc.classList.toggle("hidden", !todo.length);
  if (tab !== "cases") return;
  $("#todoCnt").textContent = todo.length ? `${todo.length} 筆` : "";
  $("#todoList").innerHTML = todo.length ? todo.map(b => {
    const n = daysSince(b.date);
    return `<div class="crow trow case-row" data-rec="${b.id}"><div class="cn"><b>${esc(b.pet)}</b> <small class="muted">${esc(custName(b))}</small>
      <div>${esc(dLabel(b.date))} ${esc(b.time || "")}・${esc(svcShort(b.service))}</div></div>
      <span class="todo-days ${n >= 3 ? "late" : ""}">${n === 0 ? "今天溝通完" : `溝通完 ${n} 天`}</span></div>`;
  }).join("") : `<div class="empty">都整理好了 👍</div>`;

  const recs = DB.bookings.filter(b => hasRecord(b));
  const keep = (id, opts) => { const el = $(id), v = el.value; el.innerHTML = opts; if ([...el.options].some(o => o.value === v)) el.value = v; return el.value; };
  const months = [...new Set(recs.map(b => b.date.slice(0, 7)))].sort().reverse();
  const mon = keep("#cMonth", `<option value="">全部月份</option>` + months.map(m => `<option value="${m}">${+m.slice(0, 4)} 年 ${+m.slice(5)} 月</option>`).join(""));
  const days = mon ? [...new Set(recs.filter(b => b.date.startsWith(mon)).map(b => b.date))].sort() : [];
  $("#cDay").disabled = !mon;
  const day = keep("#cDay", `<option value="">${mon ? "整個月" : "（先選月份）"}</option>` + days.map(d => `<option value="${d}">${dLabel(d)}</option>`).join(""));
  const svc = keep("#cSvc", `<option value="">全部服務</option>` + [...new Set(recs.map(b => svcShort(b.service)))].sort().map(s => `<option>${esc(s)}</option>`).join(""));
  const sp = keep("#cSpecies", `<option value="">全部物種</option>` + [...new Set(recs.flatMap(b => (b.record.pets || []).map(p => p.species)).filter(Boolean))].sort().map(s => `<option>${esc(s)}</option>`).join(""));
  const tg = keep("#cTag", `<option value="">全部關鍵字</option>` + [...new Set(recs.flatMap(b => b.record.tags || []))].map(s => `<option>${esc(s)}</option>`).join(""));
  const q = $("#cSearch").value.trim().toLowerCase(), share = $("#cShare").checked;
  const list = recs.filter(b => {
    const r = b.record;
    if (mon && !b.date.startsWith(mon)) return false;
    if (day && b.date !== day) return false;
    if (svc && svcShort(b.service) !== svc) return false;
    if (sp && !(r.pets || []).some(p => p.species === sp)) return false;
    if (tg && !(r.tags || []).includes(tg)) return false;
    if (share && r.consent !== "yes") return false;
    if (q) {
      const hay = [r.summary, r.background, r.quote, ...(r.pets || []).map(p => p.name), b.pet, ...(r.items || []).flatMap(x => [x.q, x.feel, x.a, x.reply])].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  $("#caseTotal").textContent = `${list.length} 筆`;
  $("#caseList").innerHTML = list.length ? list.map(b => {
    const r = b.record;
    return `<div class="crow trow case-row" data-rec="${b.id}"><div class="cn">
      <b>${esc((r.pets || []).map(p => p.name).join("、") || b.pet)}</b> <small class="muted">${esc(custName(b))}</small>
      <div>${esc(dLabel(b.date))}・${esc(svcShort(b.service))}${(r.pets || []).some(p => p.species) ? "・" + esc([...new Set(r.pets.map(p => p.species).filter(Boolean))].join("、")) : ""}</div>
      ${r.summary ? `<div class="rec-sum-line">💡 ${esc(r.summary)}</div>` : ""}
      ${r.quote ? `<div class="rec-quote-line">「${esc(r.quote)}」</div>` : ""}
      <div class="rec-tags">${(r.tags || []).map(t => `<span class="rec-chip on">${esc(t)}</span>`).join("")}</div></div>
      <span class="rec-consent c-${r.consent || "ask"}">${CONSENT[r.consent || "ask"]}</span></div>`;
  }).join("") : `<div class="empty">${recs.length ? "沒有符合的案例" : "還沒有溝通紀錄。到「待整理」點一筆開始填吧 📝"}</div>`;
}
["#cMonth", "#cDay", "#cSvc", "#cSpecies", "#cTag", "#cShare"].forEach(id => $(id).onchange = () => { if (id === "#cMonth") $("#cDay").value = ""; renderCases(); });
$("#cSearch").oninput = renderCases;
$("#caseGuide").onclick = async () => toast(await copyPlain(PASTE_GUIDE) ? "已複製整理說明：貼給其他 AI，再附上 LINE 截圖或逐字稿 ✨" : "複製失敗");


// ================= 💌 回饋・陪跑班候補（另外讀：Firebase 規則還沒更新也不影響其他功能）=================
const SITE = "https://yura-pet.github.io/yura-pet/";
let EX = { feedback: [], reviews: [], waitlist: [], denied: false, loaded: false };
async function loadExtra() {
  if (mode !== "cloud") return;
  const { fs, db } = F; let denied = false;
  const get = async k => { try { return (await fs.getDocs(fs.collection(db, k))).docs.map(d => ({ ...d.data(), id: d.id })); } catch (e) { if (e.code === "permission-denied") denied = true; return []; } };
  const [feedback, reviews, waitlist] = await Promise.all(["feedback", "reviews", "waitlist"].map(get));
  EX = { feedback, reviews, waitlist, denied, loaded: true };
  const n = feedback.filter(f => !f.seen).length, c = $("#fbCnt");
  if (c) { c.textContent = n; c.classList.toggle("hidden", !n); }
  if (tab === "fb") renderFeedback();
}
const kindCode = b => /離世/.test(b.service || "") ? "d" : /找寵/.test(b.service || "") ? "s" : "g";
const fbLink = b => `${SITE}feedback.html?b=${encodeURIComponent(b.id)}&p=${encodeURIComponent((b.pet || "").split(/[、,，]/)[0])}&k=${kindCode(b)}`;
async function copyPlain2(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch {} a.remove(); return ok; } }
const ago = ms => { const d = Math.floor((Date.now() - ms) / 86400e3); return d < 1 ? `${Math.max(1, Math.floor((Date.now() - ms) / 3600e3))} 小時前` : `${d} 天前`; };
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400e3);
// 超度、生辰資料（存在備註裡的這幾行）
const SECRET_RE = /^(主人身分證字號|主人出生年月日、時間|主人聯絡電話)：.*$/gm;
const hasSecret = b => /^(主人身分證字號|主人出生年月日、時間)：/m.test(b.note || "");

function renderCare() {
  const box = $("#careBox"); if (!box) return;
  const t = todayStr();
  // ⑤ 收款：客人說已匯款 → 一鍵收到；送出超過 24 小時還沒匯款 → 提醒或放出時段
  const said = DB.bookings.filter(b => active(b) && payOf(b) && pay(b).st !== "paid").sort(byTime);
  const late = DB.bookings.filter(b => b.web && ["pending", "booked"].includes(b.status) && !payOf(b) && !b.balancePaid && b.createdAt && Date.now() - b.createdAt > 24 * 3600e3 && b.date >= t).sort((a, b) => a.createdAt - b.createdAt);
  // ⑥ 溝通完 7 到 21 天、還沒關心過
  const care = DB.bookings.filter(b => ["booked", "done"].includes(b.status) && !b.followedAt && /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") && b.date < t && daysBetween(b.date, t) >= 5 && daysBetween(b.date, t) <= 21 && !/^加購|聊天服務/.test(b.service || "")).sort(byTime);
  // ⑧ 超度、生辰資料：溝通完 7 天以上可以清掉
  const sec = DB.bookings.filter(b => hasSecret(b) && (b.status === "cancelled" || (b.date < t && daysBetween(b.date, t) >= 7)));
  const who = b => `<b>${esc(b.pet)}｜${esc(custName(b))}</b>`;
  const panel = (title, hint, rows) => rows ? `<div class="panel care"><div class="sec-head"><h3>${title}</h3></div><p class="muted small">${hint}</p>${rows}</div>` : "";
  box.innerHTML =
    panel("💰 客人說已匯款，等你對帳", "對到帳了就按「收到了」，會標成已付清；如果是待確認的預約，也會一起改成已預約。",
      said.map(b => { const r = payOf(b); return `<div class="row"><div class="who">${who(b)}<div>${dLabel(b.date)} ${esc(b.time)}・匯款人 ${esc(r.payer)}・後五碼 <b>${esc(r.last5)}</b>・${money(r.amount)}</div></div>
        <div class="amt"><button class="btn small paid" type="button" data-gotpay="${b.id}">收到了</button></div></div>`; }).join("")) +
    panel("⏳ 送出超過 24 小時，還沒匯款", "可以複製提醒訊息貼到 LINE；客人不約了，就按「取消並放出時段」。",
      late.map(b => `<div class="row"><div class="who">${who(b)}<div>${dLabel(b.date)} ${esc(b.time)}・${ago(b.createdAt)}送出</div></div>
        <div class="amt"><button class="btn small" type="button" data-remindpay="${b.id}">複製提醒</button><br><button class="btn small" type="button" data-release="${b.id}">取消並放出時段</button></div></div>`).join("")) +
    panel("💬 溝通完 5 天以上，關心一下", "複製關心訊息貼到 LINE（裡面附回饋表連結）。傳了就按「關心過了」，這筆就不會再出現。",
      care.map(b => `<div class="row"><div class="who">${who(b)}<div>${dLabel(b.date)} 溝通・${esc(b.service || "")}</div></div>
        <div class="amt"><button class="btn small primary" type="button" data-care="${b.id}">複製訊息</button><br><button class="btn small" type="button" data-cared="${b.id}">關心過了</button></div></div>`).join("")) +
    panel("🧹 可以清掉的超度・生辰資料", "這些預約的備註裡有主人的身分證字號、生辰或電話。超度或占卜都完成了，就可以按「清掉」，只會刪這幾行，其他內容不動。刪了就救不回來，按之前會再問你一次。",
      sec.map(b => `<div class="row"><div class="who">${who(b)}<div>${dLabel(b.date)}・${esc(b.service || "")}</div></div>
        <div class="amt"><button class="btn small" type="button" data-wipe="${b.id}">清掉</button></div></div>`).join(""));
}

async function gotPay(id) {
  const b = DB.bookings.find(x => x.id === id), r = b && payOf(b); if (!b) return;
  const nb = { ...b };
  if (num(nb.total) === null) nb.total = num(r.amount);
  if (!confirm(`「${nb.pet}」收到 ${money(nb.total)} 了嗎？\n會標成已付清${nb.status === "pending" ? "，狀態改成已預約" : ""}。`)) return;
  nb.depositPaid = (num(nb.deposit) || 0) > 0; nb.balancePaid = true; nb.paidAt = todayStr();
  if (nb.status === "pending") nb.status = "booked";
  try { await put("bookings", nb); toast("已收款 ✔"); } catch {}
}
async function remindPay(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  const t = `${custName(b)}你好，我是 Yura 🐾\n${b.pet} ${dLabel(b.date)} ${b.time} 的溝通時段幫你保留著，完成付款後預約就成功了。\n如果時間不方便或改變主意，也直接跟我說就好，我再把時段開放給其他人 🙏`;
  toast(await copyPlain2(t) ? "已複製提醒訊息，貼到 LINE 就可以了" : "複製失敗");
}
async function release(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  if (!confirm(`取消「${b.pet}」${dLabel(b.date)} ${b.time} 的預約，並把這個時段重新開放給其他客人？`)) return;
  try { await put("bookings", { ...b, status: "cancelled" }); toast("已取消，時段重新開放了"); } catch {}
}
async function copyCare(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  const d = /離世/.test(b.service || "");
  if (b.fbSentAt) { // 隔天已經用 LINE 傳過回饋表，這次只關心、不再附連結
    const t0 = d ? `${custName(b)}你好，我是 Yura 🕊️\n和${b.pet}溝通完一陣子了，想問問你最近還好嗎？` : `${custName(b)}你好，我是 Yura 🐾\n和${b.pet}溝通完一週了，想問問牠最近還好嗎？有沒有什麼變化？`;
    return toast(await copyPlain2(t0) ? "已複製關心訊息，貼到 LINE 就可以了" : "複製失敗");
  }
  const t = d ? `${custName(b)}你好，我是 Yura 🕊️\n和${b.pet}溝通完一陣子了，想問問你最近還好嗎？\n如果方便，想請你花一分鐘告訴我這次溝通的感覺，幫助我做得更好：\n${fbLink(b)}`
    : `${custName(b)}你好，我是 Yura 🐾\n和${b.pet}溝通完幾天了，想問問牠最近還好嗎？有沒有什麼變化？\n如果方便，也想請你花一分鐘填一下回饋，幫助我做得更好：\n${fbLink(b)}`;
  toast(await copyPlain2(t) ? "已複製關心訊息，貼到 LINE 就可以了" : "複製失敗");
}
async function cared(id) { const b = DB.bookings.find(x => x.id === id); if (b) try { await put("bookings", { ...b, followedAt: Date.now() }); toast("已記下 ✔"); } catch {} }
async function wipe(id) {
  const b = DB.bookings.find(x => x.id === id); if (!b) return;
  const lines = (b.note || "").match(SECRET_RE) || [];
  if (!confirm(`要清掉「${b.pet}」備註裡的這 ${lines.length} 行嗎？清掉就救不回來。\n\n${lines.map(l => l.split("：")[0]).join("\n")}`)) return;
  const note = (b.note || "").replace(SECRET_RE, "").replace(/\n{3,}/g, "\n\n").trim() + `\n（身分證、生辰、電話已於 ${todayStr()} 清除）`;
  try { await put("bookings", { ...b, note }); toast("清掉了 ✔"); } catch {}
}

// ---- 💌 回饋分頁 ----
function renderFeedback() {
  const box = $("#fbList"); if (!box) return;
  $("#fbRules").classList.toggle("hidden", !EX.denied);
  const onSite = new Set(EX.reviews.map(r => r.fromId));
  const list = [...EX.feedback].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $("#fbTotal").textContent = list.length ? `${list.length} 則・放上網站 ${EX.reviews.length} 則` : "";
  box.innerHTML = list.length ? list.map(f => `<div class="row fb ${f.seen ? "" : "new"}"><div class="who">
      <b>${esc(f.pet || "（沒寫名字）")}</b> <span class="tag">${esc(f.kind || "")}</span> <span class="stars-s">${"★".repeat(f.stars || 0)}</span>
      <div>${esc(f.change || "")}・${f.createdAt ? dLabel(ymd(new Date(f.createdAt))) : ""}${f.manual ? "・自己加的" : ""}</div>
      <div class="fb-text">${esc(f.text)}</div>
      <div class="small ${f.share === "yes" ? "" : "muted"}">${f.share === "yes" ? "✅ 客人同意公開（只寫毛孩名字）" : "🔒 不公開，只給你看"}</div></div>
    <div class="amt">${f.share === "yes" ? (onSite.has(f.id) ? `<button class="btn small" type="button" data-unsite="${f.id}">從網站拿下</button>` : `<button class="btn small primary" type="button" data-site="${f.id}">放上網站</button>`) : ""}
      ${f.seen ? "" : `<br><button class="btn small" type="button" data-fbseen="${f.id}">看過了</button>`}</div></div>`).join("")
    : `<div class="empty">還沒有回饋。溝通完一週，到「📅 預約」的「關心一下」複製訊息給客人，回饋就會出現在這裡。</div>`;
  const w = [...EX.waitlist].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), cnt = {};
  w.forEach(x => String(x.issues || "").split("、").filter(Boolean).forEach(k => cnt[k] = (cnt[k] || 0) + 1));
  $("#wlTotal").textContent = w.length ? `${w.length} 人` : "";
  $("#wlStat").innerHTML = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="tag">${esc(k)} ${n}</span>`).join(" ");
  $("#wlList").innerHTML = w.length ? w.map(x => `<div class="row"><div class="who"><b>${esc(x.name)}</b> <span class="tag">${esc(x.contact)}</span>
      <div>${esc(x.pet || "")}${x.pet ? "・" : ""}${esc(x.issues || "")}</div>${x.more ? `<div class="fb-text">${esc(x.more)}</div>` : ""}</div>
      <div class="amt small muted">${x.createdAt ? dLabel(ymd(new Date(x.createdAt))) : ""}</div></div>`).join("")
    : `<div class="empty">還沒有人登記。把連結放到 IG 精選或限動，有人登記就會出現在這裡。</div>`;
}
async function exPut(kind, item) { await F.fs.setDoc(F.fs.doc(F.db, kind, item.id), clean(item)); }
async function toSite(id) {
  const f = EX.feedback.find(x => x.id === id); if (!f) return;
  const text = prompt("放上網站的文字（可以刪短一點，70 字以內最好看）：", f.text);
  if (text === null || !text.trim()) return;
  const r = { id: "r_" + f.id, fromId: f.id, text: text.trim().slice(0, 300), pet: f.pet || "", kind: f.kind || "", order: 99, createdAt: Date.now() };
  try { await exPut("reviews", r); EX.reviews.push(r); renderFeedback(); toast("放上網站了 ✨"); } catch (e) { toast("失敗：" + (e.code === "permission-denied" ? "要先更新 Firebase 規則" : e.message)); }
}
async function offSite(id) {
  const r = EX.reviews.find(x => x.fromId === id); if (!r) return;
  if (!confirm("把這則回饋從網站拿下來？（回饋本身還會留著）")) return;
  try { await F.fs.deleteDoc(F.fs.doc(F.db, "reviews", r.id)); EX.reviews = EX.reviews.filter(x => x !== r); renderFeedback(); toast("已從網站拿下"); } catch (e) { toast("失敗：" + e.message); }
}
async function fbSeen(id) { const f = EX.feedback.find(x => x.id === id); if (!f) return; f.seen = true; try { await exPut("feedback", f); } catch {} loadExtra(); }
$("#fbAdd").onclick = async () => {
  const pet = prompt("毛孩名字："); if (!pet) return;
  const text = prompt("客人說的話（從 LINE 複製過來）："); if (!text) return;
  const kind = prompt("服務類型（寵物溝通／離世溝通／找寵）：", "寵物溝通") || "寵物溝通";
  if (!confirm("這位客人同意把這段話放在網站上嗎？（只寫毛孩名字）\n按「確定」= 同意公開，按「取消」= 只存起來不公開")) {
    const f = { id: uid(), pet: pet.trim(), kind, stars: 5, change: "", text: text.trim(), share: "no", manual: true, seen: true, createdAt: Date.now() };
    try { await exPut("feedback", f); toast("已存起來（不公開）"); loadExtra(); } catch (e) { toast("失敗：" + e.message); } return;
  }
  const f = { id: uid(), pet: pet.trim(), kind, stars: 5, change: "", text: text.trim(), share: "yes", manual: true, seen: true, createdAt: Date.now() };
  try { await exPut("feedback", f); EX.feedback.push(f); await toSite(f.id); } catch (e) { toast("失敗：" + (e.code === "permission-denied" ? "要先更新 Firebase 規則" : e.message)); }
};
$("#fbCopyForm").onclick = async () => toast(await copyPlain2(SITE + "feedback.html") ? "已複製回饋表連結" : "複製失敗");
$("#wlCopy").onclick = async () => toast(await copyPlain2(SITE + "waitlist.html?from=陪跑班") ? "已複製候補登記連結" : "複製失敗");
document.addEventListener("click", e => {
  const g = e.target.closest("[data-gotpay],[data-remindpay],[data-release],[data-care],[data-cared],[data-wipe],[data-site],[data-unsite],[data-fbseen],[data-fblink]"); if (!g) return;
  e.stopPropagation(); const d = g.dataset;
  if (d.gotpay) gotPay(d.gotpay); else if (d.remindpay) remindPay(d.remindpay); else if (d.release) release(d.release);
  else if (d.care) copyCare(d.care); else if (d.cared) cared(d.cared); else if (d.wipe) wipe(d.wipe);
  else if (d.site) toSite(d.site); else if (d.unsite) offSite(d.unsite); else if (d.fbseen) fbSeen(d.fbseen);
  else if (d.fblink) { const b = DB.bookings.find(x => x.id === d.fblink); if (b) copyPlain2(fbLink(b)).then(ok => toast(ok ? "已複製這位客人的回饋表連結" : "複製失敗")); }
}, true);

// ================= 事件 =================
document.addEventListener("click", e => {
  const rc = e.target.closest("[data-rec]"); if (rc) { e.stopPropagation(); return openRecord(rc.dataset.rec); }
  const am = e.target.closest("[data-artmove]"); if (am) { e.stopPropagation(); return moveArt(am.dataset.artmove, +am.dataset.dir); }
  const ac = e.target.closest("[data-art]"); if (ac) { const a = DB.arts.find(x => x.id === ac.dataset.art); if (a) openArt(a); return; }
  const pa = e.target.closest("[data-payall]"); if (pa) { e.stopPropagation(); return quickPayAll(pa.dataset.payall); }
  const bk = e.target.closest("[data-bk]"); if (bk) { const b = DB.bookings.find(x => x.id === bk.dataset.bk); if (b) { if (custDlg.open) custDlg.close(); openBooking(b); } return; }
  const lu = e.target.closest("[data-lineuser]"); if (lu) { const u = DB.lineUsers.find(x => x.id === lu.dataset.lineuser); if (u) openLine(u); return; }
  const cu = e.target.closest("[data-cust]"); if (cu) { const c = DB.customers.find(x => x.id === cu.dataset.cust); if (c) openCustomer(c); return; }
  const gd = e.target.closest("[data-goday]");
  if (gd) { selDay = gd.dataset.goday; const dd = parseYmd(selDay); view = new Date(dd.getFullYear(), dd.getMonth(), 1); switchTab("day"); $("#tab-day").scrollIntoView({ behavior: "smooth" }); return; }
  const dy = e.target.closest("[data-day]");
  if (dy) {
    const same = selDay === dy.dataset.day;
    selDay = dy.dataset.day;
    if (tab !== "day") switchTab("day");
    render();
    if (same && !DB.bookings.some(b => b.date === selDay)) openBooking(null, { date: selDay });
    else $("#tab-day").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (e.target.closest("[data-close]")) { e.target.closest("dialog").close(); return; }
  if (!e.target.closest(".menu")) $("#menuPop").classList.add("hidden");
});
$("#addBtn").onclick = () => openBooking(null, { date: selDay });
$("#dayAdd").onclick = () => openBooking(null, { date: selDay });
$("#prevM").onclick = () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); renderCal(); };
$("#nextM").onclick = () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); renderCal(); };
$("#goToday").onclick = () => { const d = new Date(); view = new Date(d.getFullYear(), d.getMonth(), 1); selDay = todayStr(); render(); };
function switchTab(t) {
  tab = t;
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x.dataset.tab === t));
  ["day", "customers", "cases", "arts", "line", "slots", "stats", "fb"].forEach(k => $("#tab-" + k).classList.toggle("hidden", k !== t));
  if (t === "stats") fillStatMonth();
  render();
}
document.querySelectorAll(".tab").forEach(x => x.onclick = () => switchTab(x.dataset.tab));
$("#custSearch").oninput = renderCustomers; $("#custSort").onchange = renderCustomers;
$("#statMonth").onchange = renderStats;
document.querySelectorAll("#statRange button").forEach(bt => bt.onclick = () => {
  statRange = bt.dataset.r; document.querySelectorAll("#statRange button").forEach(x => x.classList.toggle("on", x === bt)); fillStatMonth(); renderStats();
});
// 手機左右滑動切換月份
let tx = null;
$("#calGrid").addEventListener("touchstart", e => tx = e.touches[0].clientX, { passive: true });
$("#calGrid").addEventListener("touchend", e => { if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 60) (dx < 0 ? $("#nextM") : $("#prevM")).click(); });

// 選單
$("#menuBtn").onclick = () => $("#menuPop").classList.toggle("hidden");
$("#mRefresh").onclick = () => { $("#menuPop").classList.add("hidden"); loadAll().catch(e => toast(e.message)); };
$("#mLogout").onclick = async () => { ls.del(CACHE_KEY); if (F) await F.auth.signOut(F.au); location.reload(); };
$("#mExport").onclick = () => {
  $("#menuPop").classList.add("hidden");
  const blob = new Blob([JSON.stringify(DB, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `yura-備份-${todayStr()}.json`; a.click();
};
$("#mImport").onclick = () => { $("#menuPop").classList.add("hidden"); $("#importFile").click(); };
$("#importFile").onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = "";
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.bookings) || !Array.isArray(d.customers)) throw new Error("檔案格式不對");
    d.arts ||= [];
    if (!confirm(`匯入 ${d.customers.length} 位客人、${d.bookings.length} 筆預約、${d.arts.length} 筆似顏繪？（相同的資料會被覆蓋）`)) return;
    if (true) { await importAll(d); }
    else { for (const k of ["bookings", "customers", "arts"]) (d[k] || []).forEach(x => { const i = DB[k].findIndex(y => y.id === x.id); i >= 0 ? DB[k][i] = x : DB[k].push(x); }); persistLocal(); render(); }
    toast("匯入完成");
  } catch (err) { toast("匯入失敗：" + err.message); }
};

// 多裝置：回到畫面或每 2 分鐘自動同步
document.addEventListener("visibilitychange", () => { if (!document.hidden && mode === "cloud" && F && F.au.currentUser && !bkDlg.open && !custDlg.open && !$("#artDlg").open) loadAll().catch(() => {}); });
setInterval(() => { if (!document.hidden && mode === "cloud" && F && F.au.currentUser && !bkDlg.open && !custDlg.open && !$("#artDlg").open) loadAll().catch(() => {}); }, 120000);
setInterval(renderToday, 60000);

boot();
})();
