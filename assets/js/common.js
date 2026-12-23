import { isDemo, rememberFrom, listReviews } from "./db.js?v=20261223q";
import { CONFIG } from "./config.js?v=20261223q";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function chrome(active, { cta = true } = {}) {
  rememberFrom();
  const links = [
    ["index.html", "服務總覽", "home"],
    ["about.html", "認識 Yura", "about"],
    ["illustration.html", "似顏繪", "illustration", "hide-sm"]
  ];
  const nav = document.createElement("nav");
  nav.className = "nav";
  nav.innerHTML = `<div class="nav-in">
    <a class="nav-brand" href="index.html"><small>寵物溝通師</small>Yura</a>
    ${links.map(([h, t, k, c = ""]) => `<a class="nl ${c} ${k === active ? "on" : ""}" href="${h}">${t}</a>`).join("")}
    ${cta ? `<a class="btn primary" href="book.html">立即預約</a>` : ""}
  </div>`;
  document.body.prepend(nav);
  if (isDemo && !CONFIG.lineMode) {
    const bar = document.createElement("div");
    bar.className = "demo-bar";
    bar.innerHTML = `示範模式：資料只存在這台裝置的瀏覽器裡，尚未連接正式資料庫。設定方式見 <a href="https://github.com/yura-pet/yura-pet/blob/main/SETUP.md" target="_blank" rel="noopener">SETUP.md</a>`;
    document.body.prepend(bar);
  }
  const f = document.createElement("footer");
  f.className = "footer";
  f.innerHTML = `<div><a href="index.html">服務總覽</a>·<a href="about.html">認識 Yura</a>·<a href="illustration.html">似顏繪</a>·<a href="book.html">線上預約</a>·<a href="https://www.instagram.com/yura_vvvvvv/" target="_blank" rel="noopener">Instagram</a></div>© Yura Pet Communication`;
  (document.querySelector(".wrap") || document.body).append(f);
}

let tt;
export function toast(msg) {
  let el = document.querySelector(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; document.body.append(el); }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(tt);
  tt = setTimeout(() => el.classList.remove("show"), 2600);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement("textarea");
    t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.focus(); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    t.remove(); return ok;
  }
}

// LINE 連結：有網址用網址，只有 ID 就組成加好友連結
export function lineHref(s) {
  if (s.lineUrl) return s.lineUrl;
  if (s.lineId) return "https://line.me/R/ti/p/" + encodeURIComponent(s.lineId.startsWith("@") ? s.lineId : "@" + s.lineId);
  return "";
}

// 開啟 LINE 官方帳號聊天室，並自動帶入要傳的文字（需要 LINE ID，例如 @yura）
export function lineMessageHref(s, text) {
  if (!s.lineId) return "";
  const id = s.lineId.startsWith("@") ? s.lineId : "@" + s.lineId;
  return `https://line.me/R/oaMessage/${encodeURIComponent(id)}/?${encodeURIComponent(text)}`;
}

// 客人回饋：網站設定檔裡的（config.js reviews）＋後台按「放上網站」的
// mode "carousel"：一次一則、自動輪播（首頁）；mode "row"：全部排成一列，左右滑（預約頁）
export async function showReviews(el, { mode = "carousel", title = "客人怎麼說" } = {}) {
  if (!el) return;
  // 先用網站設定檔裡的回饋馬上顯示；後台的回饋讀到了再一起顯示（最多等 4 秒）
  const local = CONFIG.defaults.reviews || [];
  if (local.length && !el.dataset.rvDone) drawReviews(el, local, mode, title);
  const timeout = new Promise(r => setTimeout(() => r([]), 4000));
  const fromDb = await Promise.race([(showReviews.cache ||= listReviews()), timeout]);
  if (!fromDb.length) { if (!local.length) el.classList.add("hidden"); return; }
  drawReviews(el, [...local, ...fromDb], mode, title);
}
function drawReviews(el, all, mode, title) {
  el.dataset.rvDone = "1";
  clearInterval(el._rvTimer);
  const seen = new Set(), list = [];
  all.forEach(r => { const k = String(r.text || "").trim(); if (k && !seen.has(k)) { seen.add(k); list.push(r); } });
  if (!list.length) { el.classList.add("hidden"); return; }
  const cap = r => `${esc(r.pet || "")}的家長${r.kind ? "・" + esc(r.kind) : ""}`;
  const cards = list.map(r => `<figure class="rv"><blockquote>「${esc(String(r.text).trim())}」</blockquote><figcaption>— ${cap(r)}</figcaption></figure>`).join("");
  if (mode === "row") {
    el.innerHTML = `<div class="rv-label">💬 ${esc(title)}</div><div class="rv-row">${cards}</div>`;
  } else {
    el.innerHTML = `<div class="rv-head"><h2 class="section-title">${esc(title)}</h2></div>
      <div class="rv-row rv-car">${cards}</div>
      <div class="rv-dots">${list.map((_, i) => `<button type="button" aria-label="第 ${i + 1} 則" data-i="${i}"></button>`).join("")}</div>`;
    const row = el.querySelector(".rv-car"), dots = [...el.querySelectorAll(".rv-dots button")];
    const cur = () => Math.round(row.scrollLeft / row.clientWidth);
    const mark = () => dots.forEach((d, i) => d.classList.toggle("on", i === cur()));
    const go = i => row.scrollTo({ left: i * row.clientWidth, behavior: "smooth" });
    dots.forEach(d => d.onclick = () => { go(+d.dataset.i); hold(); });
    row.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
    let pause = 0; const hold = () => pause = Date.now() + 8000;
    row.addEventListener("touchstart", hold, { passive: true }); row.addEventListener("mouseenter", hold);
    el._rvTimer = setInterval(() => { if (Date.now() > pause && !document.hidden) go((cur() + 1) % list.length); }, 5000);
    mark();
  }
  el.classList.remove("hidden");
}
