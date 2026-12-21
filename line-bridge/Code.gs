/**
 * Yura｜LINE@ 訊息 → 預約管理後台
 * 客人在 LINE 官方帳號傳的文字和照片，會自動存進 Firebase（後台的「💬 LINE」）
 *
 * 設定方式（照 Claude 的步驟做）：
 *   1. 專案設定 → 指令碼屬性：
 *        LINE_TOKEN = LINE Developers 的 Channel access token（長期）
 *        HOOK_KEY   = 一串密碼（要跟 LINE Webhook 網址後面的 ?key= 一樣）
 *   2. 執行一次 setup 函式，允許權限
 *   3. 部署 → 新增部署作業 → 網頁應用程式（執行身分：我；存取權：所有人）
 *
 * 新預約通知（有人在網站預約、填匯款資料，就傳 LINE 給你）：
 *   1. 指令碼屬性再加一個 ADMIN_USER_ID = LINE Developers → Basic settings 最下面的「Your user ID」
 *   2. 執行一次 notifySetup 函式，允許權限 → 你的 LINE 會收到「設定完成」
 *
 * 用 LINE 通知客人（預約資訊卡片＋溝通前一天提醒），不寄 Email：
 *   1. 先執行 cardPreview → 範例卡片、前一天提醒、溝通完 5 天的回饋表訊息，會傳到你自己的 LINE（要有 ADMIN_USER_ID）
 *   2. 內容 OK，再執行 lineCardOn 開始對客人用；想停就執行 lineCardOff
 *   ※ 改了 doPost 相關的程式，要「部署 → 管理部署作業 → 編輯 → 版本選新版本 → 部署」才會生效
 *
 * 改用 Lark 通知（新預約、預約前提醒、每天早上的行程＋待辦）：
 *   1. 指令碼屬性加 LARK_WEBHOOK = Lark 群組「自訂機器人」的 Webhook 網址
 *   2. 執行一次 larkSetup 函式 → Lark 會收到「設定完成」
 *   可以調整（不填就用預設）：REMIND_MIN = 預約前幾分鐘提醒，可以寫好幾個（預設 30,15）
 *                              BRIEF_TIME = 早上幾點傳行程（預設 08:00）
 *                              PLAN_REMIND_MIN = 行程表的事情前幾分鐘提醒（預設 5，填 0 就不提醒）
 *                              ALSO_LINE  = yes 的話 LINE 也照樣通知
 */
var PROJECT = 'yura-booking';
var FS = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/';
var MAX_PHOTO = 700000; // 存進後台的照片大小上限（太大的只存在雲端硬碟）

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

// ---- LINE 會把訊息送到這裡 ----
function doPost(e) {
  try {
    if (!prop('HOOK_KEY') || !e || !e.parameter || e.parameter.key !== prop('HOOK_KEY')) return out({ ok: false });
    var body = JSON.parse((e.postData && e.postData.contents) || '{}');
    (body.events || []).forEach(function (ev) { try { handle(ev); } catch (err) { console.error(err); } });
  } catch (err) { console.error(err); }
  return out({ ok: true });
}
function doGet() { return out({ ok: true, service: 'Yura LINE bridge' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle(ev) {
  if (ev.type !== 'message' || !ev.source || ev.source.type !== 'user') return;
  var uid = ev.source.userId, m = ev.message, ts = ev.timestamp || Date.now();
  var profile = getProfile(uid);
  var msg = { userId: uid, type: m.type, ts: ts, createdAt: Date.now(), name: profile.displayName || '' };

  if (m.type === 'text') msg.text = String(m.text || '').slice(0, 5000);
  else if (m.type === 'image') {
    var blob = lineContent(m.id, false);
    if (blob) {
      var file = saveToDrive(blob, profile.displayName || uid, ts);
      msg.driveUrl = file.getUrl();
      var small = lineContent(m.id, true) || blob; // 縮圖
      var bytes = small.getBytes();
      var data = 'data:' + (small.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(bytes);
      if (data.length < MAX_PHOTO * 1.4) {
        var pid = 'line_' + m.id;
        fsSet('photos/' + pid, { lineUserId: uid, data: data, createdAt: Date.now(), lineMsgId: m.id });
        msg.photoId = pid;
      }
    }
    msg.text = '［照片］';
  } else if (m.type === 'sticker') msg.text = '［貼圖］';
  else if (m.type === 'video') msg.text = '［影片］';
  else if (m.type === 'audio') msg.text = '［語音］';
  else if (m.type === 'file') msg.text = '［檔案］' + (m.fileName || '');
  else if (m.type === 'location') msg.text = '［位置］' + (m.address || '');
  else msg.text = '［' + m.type + '］';

  fsSet('lineMessages/' + m.id, msg);
  // 從客人貼的預約資料抓 Email，用來對應後台的客人
  var em = (msg.text || '').match(/Email[：:]\s*([^\s]+@[^\s]+)/);
  var user = { name: profile.displayName || '', picture: profile.pictureUrl || '', lastAt: ts, lastText: (msg.text || '').slice(0, 80) };
  if (em) user.email = em[1].toLowerCase();
  fsUpdate('lineUsers/' + uid, user);
  // 客人從預約頁按「傳到 LINE」傳來的預約資料 → 回一張預約資訊卡片
  if (m.type === 'text' && ev.replyToken) { try { bookingCard_(uid, msg.text, ev.replyToken); } catch (err) { console.error(err); } }
}

// ---- LINE API ----
function getProfile(uid) {
  try {
    var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + uid, { headers: { Authorization: 'Bearer ' + prop('LINE_TOKEN') }, muteHttpExceptions: true });
    return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : {};
  } catch (e) { return {}; }
}
function lineContent(id, preview) {
  var url = 'https://api-data.line.me/v2/bot/message/' + id + '/content' + (preview ? '/preview' : '');
  var r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + prop('LINE_TOKEN') }, muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? r.getBlob() : null;
}

// ---- Google 雲端硬碟（原圖備份，只有你看得到）----
function saveToDrive(blob, who, ts) {
  var root = folder_(DriveApp.getRootFolder(), 'Yura LINE 照片');
  var sub = folder_(root, String(who).replace(/[\\/]/g, '_'));
  var d = Utilities.formatDate(new Date(ts), 'Asia/Taipei', 'yyyyMMdd_HHmmss');
  return sub.createFile(blob.setName(d + '.jpg'));
}
function folder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }

// ---- Firestore（用你的 Google 帳號權限寫入）----
function fsSet(path, obj) { return fsWrite(path, obj, null); }
function fsUpdate(path, obj) { return fsWrite(path, obj, Object.keys(obj)); }
function fsWrite(path, obj, mask) {
  var url = FS + path + (mask ? '?' + mask.map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&') : '');
  var r = UrlFetchApp.fetch(url, {
    method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT },
    payload: JSON.stringify({ fields: toFields(obj) })
  });
  if (r.getResponseCode() >= 300) throw new Error('Firestore ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  return r;
}
function toFields(o) {
  var f = {};
  Object.keys(o).forEach(function (k) {
    var v = o[k];
    if (v === null || v === undefined) f[k] = { nullValue: null };
    else if (typeof v === 'number') f[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else if (typeof v === 'boolean') f[k] = { booleanValue: v };
    else f[k] = { stringValue: String(v) };
  });
  return f;
}

// ---- 第一次設定時執行：測試能不能寫進後台 ----
function setup() {
  if (!prop('LINE_TOKEN')) throw new Error('還沒設定指令碼屬性 LINE_TOKEN');
  if (!prop('HOOK_KEY')) throw new Error('還沒設定指令碼屬性 HOOK_KEY');
  folder_(DriveApp.getRootFolder(), 'Yura LINE 照片');
  fsUpdate('lineUsers/_test', { name: '連線測試（可以刪除）', lastAt: Date.now(), lastText: '設定成功 🎉' });
  Logger.log('✅ 設定成功！可以去部署了');
}

// ================= 新預約通知 =================
var MANAGER_URL = 'https://yura-pet.github.io/yura-pet/manager/';

// 第一次執行：把現有的預約標成「已通知」、傳一則測試訊息、設定每分鐘檢查一次
function notifySetup() {
  if (!prop('LINE_TOKEN')) throw new Error('還沒設定指令碼屬性 LINE_TOKEN');
  if (!prop('ADMIN_USER_ID')) throw new Error('還沒設定指令碼屬性 ADMIN_USER_ID（LINE Developers → Basic settings →「Your user ID」）');
  checkNew_(true);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'checkNew') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkNew').timeBased().everyMinutes(1).create();
  pushToMe_('✅ 預約通知設定完成！\n之後有人在網站預約、或填了匯款資料，我都會在這裡通知你 🔔');
  Logger.log('✅ 設定完成！你的 LINE 應該收到一則訊息了');
}

// 每分鐘自動執行：新預約、預約前提醒、早安行程
function checkNew() {
  checkNew_(false);
  if (prop('LINE_CARD') === 'yes') {
    try { lineRemind_(); } catch (e) { console.error(e); }
    try { if (new Date().getMinutes() % 10 === 5) lineFeedback_(); } catch (e) { console.error(e); } // 每 10 分鐘看一次就好
  }
  if (toLine_()) { // 改傳 LINE 後：只傳「有新預約」；想要預約前提醒就執行 alertsRemindOn
    if (prop('REMIND_ON_LINE') === 'yes') { try { remind_(); } catch (e) { console.error(e); } }
  } else if (prop('LARK_WEBHOOK')) {
    try { remind_(); } catch (e) { console.error(e); }
    try { maybeBrief_(); } catch (e) { console.error(e); }
    try { remindPlans_(); } catch (e) { console.error(e); }
    try { if (new Date().getMinutes() % 10 === 0) unpaid_(); } catch (e) { console.error(e); } // 每 10 分鐘看一次就好
  }
}

function checkNew_(silent) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var since = Date.now() - 3 * 86400000;
    fsRecent_('bookings', since).forEach(function (b) {
      if (!b.web || b.notifiedAt) return;
      if (!silent) notify_(['🔔 有新的網站預約！', '',
        '毛孩：' + (b.pet || ''), '項目：' + (b.service || ''), '時間：' + (b.date || '') + ' ' + (b.time || ''),
        '方式：' + (b.method || ''), 'Email：' + (b.contact || ''), '', '到後台確認 👉 ' + MANAGER_URL].join('\n'));
      fsUpdate('bookings/' + b._id, { notifiedAt: Date.now() });
    });
    fsRecent_('payments', since).forEach(function (p) {
      if (p.notifiedAt) return;
      if (!silent && !toLine_()) notify_(['💰 客人說已經匯款了', '',
        '匯款人：' + (p.payer || ''), '帳號後五碼：' + (p.last5 || ''), '金額：NT$' + Number(p.amount || 0).toLocaleString('en-US'),
        '', '對帳後到後台按「付清」👉 ' + MANAGER_URL].join('\n'));
      fsUpdate('payments/' + p._id, { notifiedAt: Date.now() });
    });
  } finally { lock.releaseLock(); }
}

function pushToMe_(text) {
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop('LINE_TOKEN') },
    payload: JSON.stringify({ to: prop('ADMIN_USER_ID'), messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
  if (r.getResponseCode() >= 300) throw new Error('LINE ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
}

// 讀最近建立的資料（createdAt >= since）
function fsRecent_(col, since) {
  var r = UrlFetchApp.fetch(FS.replace(/\/$/, '') + ':runQuery', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT },
    payload: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], limit: 100,
      where: { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(since) } } } } })
  });
  if (r.getResponseCode() >= 300) throw new Error('Firestore ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).filter(function (x) { return x.document; }).map(function (x) {
    var o = fromFields_(x.document.fields || {}); o._id = x.document.name.split('/').pop(); return o;
  });
}
function fromFields_(f) {
  var o = {};
  Object.keys(f).forEach(function (k) {
    var v = f[k];
    if ('stringValue' in v) o[k] = v.stringValue;
    else if ('integerValue' in v) o[k] = Number(v.integerValue);
    else if ('doubleValue' in v) o[k] = v.doubleValue;
    else if ('booleanValue' in v) o[k] = v.booleanValue;
    else if ('mapValue' in v) o[k] = fromFields_(v.mapValue.fields || {});
    else if ('arrayValue' in v) o[k] = (v.arrayValue.values || []).map(function (x) { return fromFields_({ v: x }).v; });
    else o[k] = null;
  });
  return o;
}

// ================= Lark 通知 =================
// 有設定 LARK_WEBHOOK：傳到 Lark（ALSO_LINE=yes 才另外傳 LINE）；沒有：照舊傳 LINE
function toLine_() { return prop('NOTIFY_TO') === 'line' && !!prop('ADMIN_USER_ID'); }
function notify_(text) {
  if (toLine_()) { pushToMe_(text); return; } // 改成全部傳到你的 LINE（執行 alertsToLine）
  if (prop('LARK_WEBHOOK')) {
    postLark_(text);
    if (prop('ALSO_LINE') === 'yes' && prop('ADMIN_USER_ID')) pushToMe_(text);
  } else if (prop('ADMIN_USER_ID')) pushToMe_(text);
}
function postLark_(text) {
  var r = UrlFetchApp.fetch(prop('LARK_WEBHOOK'), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ msg_type: 'text', content: { text: '【Yura】' + String(text).slice(0, 4000) } })
  });
  var body = {}; try { body = JSON.parse(r.getContentText()); } catch (e) {}
  if (r.getResponseCode() >= 300 || (body.code && body.code !== 0)) throw new Error('Lark ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
}

// 給你自己的提醒改成：只有「有新預約」傳到你的 LINE，其他到後台看；Lark 不再收到（只留預約，省官方 LINE 的則數）
function alertsToLine() {
  if (!prop('ADMIN_USER_ID')) throw new Error('還沒設定指令碼屬性 ADMIN_USER_ID（LINE Developers → Basic settings →「Your user ID」）');
  var sp = PropertiesService.getScriptProperties();
  sp.setProperty('NOTIFY_TO', 'line');
  sp.setProperty('PLAN_REMIND_MIN', '0'); // 行程表每件事開始前的提醒關掉（省官方 LINE 的則數）
  pushToMe_('✅ 之後有客人在網站預約，會在這裡通知你。\n匯款、行程、待辦這些請到後台看，Lark 也不會再收到了。');
  Logger.log('✅ 改好了，你的 LINE 應該收到一則訊息');
}
// 想在 LINE 也收到「預約前 30、15 分鐘」的提醒就執行這個；不要了就執行 alertsRemindOff
function alertsRemindOn() { PropertiesService.getScriptProperties().setProperty('REMIND_ON_LINE', 'yes'); Logger.log('✅ 預約前提醒會傳到 LINE'); }
function alertsRemindOff() { PropertiesService.getScriptProperties().setProperty('REMIND_ON_LINE', 'no'); Logger.log('已關掉預約前提醒'); }
// 想改回 Lark 就執行這個
function alertsToLark() { PropertiesService.getScriptProperties().setProperty('NOTIFY_TO', 'lark'); Logger.log('已改回 Lark'); }

// 第一次執行：傳一則測試訊息到 Lark，並確認每分鐘的檢查有在跑
function larkSetup() {
  if (!prop('LARK_WEBHOOK')) throw new Error('還沒設定指令碼屬性 LARK_WEBHOOK（Lark 自訂機器人的 Webhook 網址）');
  checkNew_(true); // 之前的預約不要再通知一次
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'checkNew') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkNew').timeBased().everyMinutes(1).create();
  postLark_(['✅ Lark 通知設定完成！', '',
    '🔔 有人在網站預約、填匯款資料，會馬上通知你',
    '⏰ 每場預約開始前 ' + remindMins_().join('、') + ' 分鐘提醒你',
    '💸 客人網站預約超過 24 小時還沒付款，提醒你一次',
    '📌 行程表裡有時間的事，開始前 ' + planMin_() + ' 分鐘提醒你',
    '☀️ 每天早上 ' + briefTime_() + ' 傳今天的行程和待辦事項'].join('\n'));
  Logger.log('✅ 設定完成！Lark 應該收到一則訊息了');
}
// 想立刻看看早安行程長什麼樣子，可以執行這個
function larkBriefNow() { postLark_(briefText_()); }

// 預約前幾分鐘提醒（由大到小），例如 [30, 15]
function remindMins_() {
  var l = String(prop('REMIND_MIN') || '30,15').split(/[,，、\s]+/).map(function (x) { return parseInt(x, 10); })
    .filter(function (n) { return n > 0 && n <= 180; });
  l = l.filter(function (n, i) { return l.indexOf(n) === i; }).sort(function (a, b) { return b - a; });
  return l.length ? l : [30, 15];
}
function briefTime_() { var t = prop('BRIEF_TIME'); return /^\d{2}:\d{2}$/.test(t) ? t : '08:00'; }
function twNow_() { var d = new Date(); return { date: Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd'), hm: Utilities.formatDate(d, 'Asia/Taipei', 'HH:mm'), ms: d.getTime() }; }
function slotMs_(date, time) { return new Date(date + 'T' + time + ':00+08:00').getTime(); }
var WD_ = ['日', '一', '二', '三', '四', '五', '六'];
function dLabel_(date) { var p = date.split('-'); return (+p[1]) + '/' + (+p[2]) + '（' + WD_[new Date(date + 'T12:00:00+08:00').getUTCDay()] + '）'; }
function svcShort_(s) { s = String(s || ''); return s.split('｜').pop().replace(/（[^）]*）/g, '').trim() || s; }
var LIVE_ = { booked: 1, pending: 1 };

// ⏰ 預約前提醒
// 用「還剩幾分鐘 ≤ 30」判斷、記下發過哪一次，排程晚一點跑也不會漏、不會重複
function remind_() {
  var now = twNow_(), mins = remindMins_();
  fsWhereEq_('bookings', 'date', now.date).forEach(function (b) {
    if (b.deletedAt || !LIVE_[b.status] || !/^\d{2}:\d{2}$/.test(b.time || '')) return;
    var left = slotMs_(b.date, b.time) - now.ms, key = b.date + ' ' + b.time;
    if (left <= 0) return;
    var sent = String(b.remindedFor || '').split(','), due = mins.filter(function (m) { return left <= m * 60000; });
    var todo = due.filter(function (m) { return sent.indexOf(key + '@' + m) < 0; });
    if (!todo.length) return;
    // 錯過 30 分鐘那次（例如剛好 14 分鐘才跑到），只發最近的一次，30 分鐘那次也記成發過
    notify_(['⏰ ' + Math.ceil(left / 60000) + ' 分鐘後有預約', '',
      b.time + '　' + (b.pet || '') + '｜' + (b.customerName || ''),
      svcShort_(b.service) + (b.method ? '・' + b.method : '') + (b.status === 'pending' ? '（還沒確認）' : ''),
      '', '後台 👉 ' + MANAGER_URL].join('\n'));
    var keep = sent.filter(function (x) { return x.indexOf(key + '@') === 0; });
    fsUpdate('bookings/' + b._id, { remindedFor: keep.concat(due.map(function (m) { return key + '@' + m; })).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(',') });
  });
}

// 💸 客人網站預約超過 24 小時：還沒填匯款資料、也還沒付清 → 提醒一次
function unpaid_() {
  var now = Date.now(), since = now - 14 * 86400000;
  var paid = {}; fsRecent_('payments', since).forEach(function (p) { paid[p._id] = 1; });
  fsRecent_('bookings', since).forEach(function (b) {
    if (!b.web || b.deletedAt || !LIVE_[b.status] || b.balancePaid || b.unpaidRemindedAt || paid[b._id]) return;
    if (now - Number(b.createdAt || now) < 24 * 3600000) return;
    notify_(['💸 預約超過 24 小時還沒付款', '',
      (b.pet || '') + '｜' + (b.customerName || ''),
      '預約：' + (b.date ? dLabel_(b.date) : '') + ' ' + (b.time || '') + '｜' + svcShort_(b.service),
      'Email：' + (b.contact || ''), '', '可以在 LINE 提醒客人匯款，或到後台處理 👉 ' + MANAGER_URL].join('\n'));
    fsUpdate('bookings/' + b._id, { unpaidRemindedAt: Date.now() });
  });
}

// ☀️ 每天早上的行程＋待辦
function maybeBrief_() {
  var now = twNow_(), sp = PropertiesService.getScriptProperties();
  if (now.hm < briefTime_() || sp.getProperty('LAST_BRIEF') === now.date) return;
  sp.setProperty('LAST_BRIEF', now.date);
  notify_(briefText_());
}
function briefText_() {
  var now = twNow_(), all = fsAll_('bookings').filter(function (b) { return !b.deletedAt; });
  var today = all.filter(function (b) { return b.date === now.date && LIVE_[b.status]; })
    .sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); });
  var out = ['☀️ 早安！今天 ' + dLabel_(now.date) + '的行程', ''];
  if (today.length) {
    out.push('🗓 今天的預約（' + today.length + '）');
    today.forEach(function (b) {
      out.push('・' + b.time + '　' + (b.pet || '') + '｜' + (b.customerName || '') + '｜' + svcShort_(b.service) + (b.method ? '・' + b.method : '') + (b.status === 'pending' ? '（還沒確認）' : ''));
    });
  } else out.push('🗓 今天沒有預約');

  var plans = plansToday_(now.date, true), evs = plans.filter(function (p) { return !p.todo; });
  var tds = plans.filter(function (p) { return p.todo && !p.done; }), late = overdueTodos_(now.date);
  out.push('');
  if (evs.length) {
    out.push('📌 我的行程（' + evs.length + '）');
    evs.forEach(function (p) {
      out.push('・' + (p.time || '這天內') + '　' + (p.title || '') + (PLAN_KIND_[p.kind] ? '［' + PLAN_KIND_[p.kind] + '］' : '') + (p.note ? '｜' + String(p.note).slice(0, 60) : ''));
    });
  } else out.push('📌 行程表今天沒有安排' + (today.length || tds.length ? '' : '，好好休息 🌿'));
  if (tds.length || late.length) {
    out.push('', '○ 今天的待辦（' + (tds.length + late.length) + '）');
    tds.forEach(function (p) { out.push('・' + (p.time ? p.time + '　' : '') + p.title + (p.note ? '｜' + String(p.note).slice(0, 60) : '')); });
    late.forEach(function (p) { out.push('・' + p.title + '（' + dLabel_(p.date) + ' 還沒做完）'); });
  }

  var todo = [];
  var pending = all.filter(function (b) { return b.status === 'pending'; });
  if (pending.length) todo.push('🔔 待確認的網站預約：' + pending.length + ' 筆');
  var pays = fsAll_('payments').filter(function (p) {
    var b = all.filter(function (x) { return x._id === p._id; })[0];
    return b && !b.balancePaid && b.status !== 'cancelled';
  });
  if (pays.length) todo.push('💰 客人說已匯款、等你對帳：' + pays.length + ' 筆');
  var unpaid = all.filter(function (b) { return (b.status === 'booked' || b.status === 'done') && Number(b.total) > 0 && !b.balancePaid; });
  if (unpaid.length) todo.push('💸 還沒收齊款項：' + unpaid.length + ' 筆');
  var since = Utilities.formatDate(new Date(now.ms - 14 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var recTodo = all.filter(function (b) {
    return (b.status === 'booked' || b.status === 'done') && b.date >= since && (b.date < now.date || (b.date === now.date && b.status === 'done')) && !b.record;
  });
  if (recTodo.length) todo.push('📝 溝通紀錄待整理：' + recTodo.length + ' 筆');
  var arts = fsAll_('arts').filter(function (a) { return a.status && a.status !== 'shipped'; });
  if (arts.length) {
    var due = arts.filter(function (a) { return a.due; }).sort(function (a, b) { return String(a.due).localeCompare(String(b.due)); })[0];
    todo.push('🎨 似顏繪進行中：' + arts.length + ' 筆' + (due ? '（最近交件：' + dLabel_(due.due) + ' ' + (due.pet || '') + '）' : ''));
  }
  out.push('', '✅ 後台待處理');
  if (todo.length) todo.forEach(function (t) { out.push('・' + t); }); else out.push('・都處理好了 👍');
  out.push('', '後台 👉 ' + MANAGER_URL);
  return out.join('\n');
}

// ---- Firestore 讀取 ----
function fsRun_(query) {
  var r = UrlFetchApp.fetch(FS.replace(/\/$/, '') + ':runQuery', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT },
    payload: JSON.stringify({ structuredQuery: query })
  });
  if (r.getResponseCode() >= 300) throw new Error('Firestore ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).filter(function (x) { return x.document; }).map(function (x) {
    var o = fromFields_(x.document.fields || {}); o._id = x.document.name.split('/').pop(); return o;
  });
}
function fsWhereEq_(col, field, val) {
  return fsRun_({ from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: val } } } });
}
function fsAll_(col) { return fsRun_({ from: [{ collectionId: col }], limit: 2000 }); }

// ================= 行程表（schedule 頁的 plans）=================
var PLAN_KIND_ = { work: '工作・發文', life: '生活', art: '畫畫', big: '大日子' };
function planMin_() { var v = prop('PLAN_REMIND_MIN'); if (v === '0') return 0; var n = parseInt(v, 10); return n > 0 && n <= 120 ? n : 5; }
// 今天的行程：只有這天的＋會重複的（每天、每週幾），照時間排；有時間的在前面
function plansToday_(date, fresh) {
  var cache = CacheService.getScriptCache(), ck = 'plans_' + date, hit = !fresh && cache.get(ck);
  var list;
  if (hit) list = JSON.parse(hit);
  else {
    var once = fsWhereEq_('plans', 'date', date).filter(function (p) { return !p.repeat; });
    var rep = fsRun_({ from: [{ collectionId: 'plans' }], where: { fieldFilter: { field: { fieldPath: 'repeat' }, op: 'IN',
      value: { arrayValue: { values: [{ stringValue: 'daily' }, { stringValue: 'weekly' }, { stringValue: 'monthly' }] } } } } });
    var wd = new Date(date + 'T12:00:00+08:00').getUTCDay(), dom = +date.slice(8);
    rep = rep.filter(function (p) {
      if (!p.date || date < p.date || (p.until && date > p.until) || (p.skip && p.skip[date])) return false;
      if (p.repeat === 'monthly') return +String(p.date).slice(8) === dom;
      return p.repeat === 'daily' || (p.wd || []).map(Number).indexOf(wd) >= 0;
    });
    // 待辦打勾做完的不提醒（重複的待辦每天各自打勾）
    list = once.concat(rep).map(function (p) {
      return { id: p._id, title: p.title || '', time: String(p.time || '').trim(), kind: p.kind || '', note: p.note || '',
        todo: !!p.todo, done: !!(p.repeat ? (p.doneDates && p.doneDates[date]) : p.done) };
    });
    cache.put(ck, JSON.stringify(list), 300); // 5 分鐘內不用重讀，省 Firebase 讀取次數
  }
  var t = function (p) { var m = p.time.match(/^(\d{1,2})[:：](\d{2})/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '99:99'; };
  return list.sort(function (a, b) { return t(a).localeCompare(t(b)); });
}
// 📌 行程開始前幾分鐘提醒（只傳 Lark）
function remindPlans_() {
  var min = planMin_(); if (!min) return;
  var now = twNow_(), sp = PropertiesService.getScriptProperties();
  var st = {}; try { st = JSON.parse(sp.getProperty('PLAN_REMINDED') || '{}'); } catch (e) {}
  if (st.date !== now.date) st = { date: now.date, keys: [] };
  var changed = false;
  plansToday_(now.date, false).forEach(function (p) {
    if (p.done) return;
    var m = p.time.match(/^(\d{1,2})[:：](\d{2})/); if (!m) return;
    var hm = ('0' + m[1]).slice(-2) + ':' + m[2], key = p.id + '@' + hm;
    var left = slotMs_(now.date, hm) - now.ms;
    if (left <= 0 || left > min * 60000 || st.keys.indexOf(key) >= 0) return;
    notify_([(p.todo ? '○ ' : '📌 ') + Math.ceil(left / 60000) + ' 分鐘後：' + p.title, hm + (p.note ? '｜' + String(p.note).slice(0, 100) : '')].join('\n'));
    st.keys.push(key); changed = true;
  });
  if (changed) sp.setProperty('PLAN_REMINDED', JSON.stringify(st));
}
// 之前沒做完的待辦（不重複、有日期、日期在今天以前）
function overdueTodos_(date) {
  return fsRun_({ from: [{ collectionId: 'plans' }], where: { fieldFilter: { field: { fieldPath: 'todo' }, op: 'EQUAL', value: { booleanValue: true } } } })
    .filter(function (p) { return !p.repeat && p.date && p.date < date && !p.done; })
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
}


// ================= 用 LINE 通知客人（預約資訊卡片＋前一天提醒）=================
var BANK_NAME = '台新銀行（812）';
var BANK_ACCT = '28881004893882';
var CARD_BRAND = "Yura｜會畫畫的寵物溝通師";
// 顏色：米色紙感底、藍色外框、棕色字、淡黃色螢光筆底（照 Yura 的品牌風格）
var C_BLUE = '#5C86B5', C_INK = '#5A3E2B', C_MUTED = '#9A7B63', C_BG = '#F6EEE1', C_PAPER = '#FFFBF3', C_HL = '#FFF1B8', C_LINE = '#C9D8EA';

function fsGet_(path) {
  var r = UrlFetchApp.fetch(FS + path, { muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT } });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() >= 300) throw new Error('Firestore ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  var d = JSON.parse(r.getContentText()); var o = fromFields_(d.fields || {}); o._id = d.name.split('/').pop(); return o;
}
function lineApi_(path, body) {
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + path, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop('LINE_TOKEN') }, payload: JSON.stringify(body) });
  if (r.getResponseCode() >= 300) throw new Error('LINE ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
}
function amountOf_(b) {
  if (Number(b.total) > 0) return 'NT$' + Number(b.total).toLocaleString('en-US');
  var m = String(b.note || '').match(/預估金額：(NT\$[\d,]+)/); return m ? m[1] : '以 Yura 確認為準';
}
function svcLine_(b) { return svcShort_(b.service) + (b.method ? '／' + b.method : ''); }
function row_(label, value) {
  return { type: 'box', layout: 'baseline', spacing: 'md', contents: [
    { type: 'text', text: label, size: 'sm', color: C_MUTED, flex: 2 },
    { type: 'text', text: String(value || '—'), size: 'sm', color: C_INK, weight: 'bold', wrap: true, flex: 5 }] };
}
function cardOf_(b) {
  var dt = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date.replace(/-/g, '/') + '（' + WD_[new Date(b.date + 'T12:00:00+08:00').getUTCDay()] + '）' : '待安排';
  var tiny = function (t) { return { type: 'text', text: t, size: 'xs', color: C_MUTED, wrap: true }; };
  var sep = { type: 'separator', margin: 'lg', color: C_LINE };
  return { type: 'flex', altText: '🐾 預約資訊確認：' + dt + ' ' + (b.time || ''), contents: {
    type: 'bubble',
    styles: { body: { backgroundColor: C_BG }, footer: { backgroundColor: C_BG } },
    body: { type: 'box', layout: 'vertical', paddingAll: '14px', contents: [
      { type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '16px', cornerRadius: '16px',
        borderWidth: '2px', borderColor: C_BLUE, backgroundColor: C_PAPER, contents: [
        { type: 'text', text: '🐾 預約資訊確認', weight: 'bold', size: 'lg', color: C_INK },
        { type: 'text', text: CARD_BRAND, size: 'xs', color: C_BLUE },
        sep,
        row_('🐾 毛孩', b.pet), row_('📅 日期', dt), row_('⏰ 時間', b.time), row_('📋 項目', svcLine_(b)), row_('💰 金額', amountOf_(b)),
        sep,
        { type: 'text', text: '🏦 匯款資訊', size: 'sm', color: C_MUTED, margin: 'lg' },
        { type: 'text', text: BANK_NAME, size: 'sm', color: C_INK },
        { type: 'box', layout: 'vertical', backgroundColor: C_HL, cornerRadius: '6px', paddingAll: '6px', contents: [
          { type: 'text', text: BANK_ACCT, size: 'xl', weight: 'bold', color: C_INK }] },
        sep,
        { type: 'box', layout: 'vertical', spacing: 'sm', margin: 'lg', contents: [
          tiny('我確認時間後會在這裡回覆你，完成全額付款，才算預約成功 ✨'),
          tiny('匯款後，請回傳：匯款金額、帳號末五碼'),
          tiny('收到後我會盡快為你確認，謝謝你 🤍')] }] }] },
    footer: { type: 'box', layout: 'vertical', paddingTop: '0px', contents: [
      { type: 'button', style: 'primary', color: C_BLUE, height: 'sm',
        action: { type: 'clipboard', label: '📋 一鍵複製帳號', clipboardText: BANK_ACCT } }] } } };
}
function remindText_(b) {
  return '🐾 提醒你，明天 ' + dLabel_(b.date) + ' ' + b.time + ' 是' + (b.pet || '毛孩') + '的寵物溝通～\n\n'
    + '溝通前可以先把想問的問題整理好，最重要的放前面。\n'
    + '當天我會在這裡跟你聯絡，臨時有狀況請盡早告訴我 🙏\n\nYura';
}

// 客人傳來的預約資料裡有「預約編號：#xxxx」→ 對應網站預約，回卡片，記下客人的 LINE
function bookingCard_(uid, text, replyToken) {
  if (prop('LINE_CARD') !== 'yes' && uid !== prop('ADMIN_USER_ID')) return; // 還沒開：只有你自己測試時會回
  var m = String(text || '').match(/預約編號[：:]\s*#?([A-Za-z0-9]{12,40})/); if (!m) return;
  var b = fsGet_('bookings/' + m[1]); if (!b || b.deletedAt || !b.web) return;
  if (b.lineUserId && b.lineUserId !== uid) return; // 別人的預約，不回
  if (!b.lineUserId) fsUpdate('bookings/' + b._id, { lineUserId: uid });
  lineApi_('reply', { replyToken: replyToken, messages: [cardOf_(b)] });
}
// 每分鐘的檢查會跑：早上 10 點後，提醒明天已確認、有 LINE 的客人
function lineRemind_() {
  var now = twNow_(); if (now.hm < '10:00') return;
  var tmr = Utilities.formatDate(new Date(now.ms + 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  fsWhereEq_('bookings', 'date', tmr).forEach(function (b) {
    if (b.deletedAt || b.status !== 'booked' || b.lineRemindAt || !b.lineUserId || !/^\d{2}:\d{2}$/.test(b.time || '')) return;
    lineApi_('push', { to: b.lineUserId, messages: [{ type: 'text', text: remindText_(b) }] });
    fsUpdate('bookings/' + b._id, { lineRemindAt: Date.now() });
  });
}

// 溝通完 5 天後：預約改成「已完成」（音檔給了）的客人，中午 12 點後傳回饋表連結（只傳一次）
var SITE_URL = 'https://yura-pet.github.io/yura-pet/';
function fbLink_(b) {
  var k = /離世/.test(b.service || '') ? 'd' : /找寵/.test(b.service || '') ? 's' : 'g';
  return SITE_URL + 'feedback.html?b=' + encodeURIComponent(b._id || '') + '&p=' + encodeURIComponent(String(b.pet || '').split(/[、,，]/)[0]) + '&k=' + k;
}
function fbText_(b) {
  return '你好，我是 Yura 🐾\n' + '和' + (b.pet || '毛孩') + '溝通完幾天了，牠最近還好嗎？\n\n'
    + '想請你花一分鐘，告訴我這次溝通的感覺，可以幫我做得更好：\n' + fbLink_(b) + '\n\n謝謝你 🤍';
}
function lineFeedback_() {
  var now = twNow_(); if (now.hm < '12:00') return;
  var since = Utilities.formatDate(new Date(now.ms - 20 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var day5 = Utilities.formatDate(new Date(now.ms - 5 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  fsRun_({ from: [{ collectionId: 'bookings' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'done' } } } })
    .forEach(function (b) {
      if (b.deletedAt || b.fbSentAt || !b.lineUserId || !b.date || b.date < since || b.date > day5) return;
      lineApi_('push', { to: b.lineUserId, messages: [{ type: 'text', text: fbText_(b) }] });
      fsUpdate('bookings/' + b._id, { fbSentAt: Date.now() });
    });
}

// 先看看：範例卡片和範例提醒傳到你自己的 LINE（不會傳給客人）
function cardPreview() {
  if (!prop('ADMIN_USER_ID')) throw new Error('還沒設定指令碼屬性 ADMIN_USER_ID（LINE Developers → Basic settings →「Your user ID」）');
  var tmr = Utilities.formatDate(new Date(Date.now() + 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var demo = { pet: '豆豆', service: '一般寵物溝通｜單寵溝通（1 隻）', method: '照片＋語音', date: tmr, time: '19:00', note: '預估金額：NT$2,680' };
  demo._id = 'demo';
  lineApi_('push', { to: prop('ADMIN_USER_ID'), messages: [cardOf_(demo), { type: 'text', text: '【範例：前一天提醒】' + remindText_(demo) },
    { type: 'text', text: '【範例：溝通完 5 天的回饋表】' + fbText_(demo) }] });
  Logger.log('✅ 範例卡片、前一天提醒、回饋表訊息傳到你的 LINE 了，去看看');
}
function lineCardOn() { PropertiesService.getScriptProperties().setProperty('LINE_CARD', 'yes'); Logger.log('✅ 開始用 LINE 卡片和提醒通知客人了'); }
function lineCardOff() { PropertiesService.getScriptProperties().setProperty('LINE_CARD', 'no'); Logger.log('已停止用 LINE 通知客人'); }
// 停掉以前的 Email（已經不寄了，留著這個開關以防萬一）
function mailOff() { PropertiesService.getScriptProperties().setProperty('CLIENT_MAIL', 'no'); Logger.log('已停止寄信給客人'); }
