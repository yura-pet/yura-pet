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

// 每分鐘自動執行
function checkNew() { checkNew_(false); }

function checkNew_(silent) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    var since = Date.now() - 3 * 86400000;
    fsRecent_('bookings', since).forEach(function (b) {
      if (!b.web || b.notifiedAt) return;
      if (!silent) pushToMe_(['🔔 有新的網站預約！', '',
        '毛孩：' + (b.pet || ''), '項目：' + (b.service || ''), '時間：' + (b.date || '') + ' ' + (b.time || ''),
        '方式：' + (b.method || ''), 'Email：' + (b.contact || ''), '', '到後台確認 👉 ' + MANAGER_URL].join('\n'));
      fsUpdate('bookings/' + b._id, { notifiedAt: Date.now() });
    });
    fsRecent_('payments', since).forEach(function (p) {
      if (p.notifiedAt) return;
      if (!silent) pushToMe_(['💰 客人說已經匯款了', '',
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
    else o[k] = null;
  });
  return o;
}
