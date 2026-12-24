// 服務項目、方案、必讀重點與表單欄位
// 改價格或改文字只要改這個檔案就可以了。

// 套組方案（溝通＋似顏繪）的 key 都以 -art 結尾
export const isBundle = key => /-art$/.test(key || "");
// 套組價 = 溝通價 + 1000；劃掉的原價 = 溝通價 + 1500（單獨委託手繪），所以每個套組都省 500
const BUNDLE_EXTRA = 1000;
const ART_ALONE = 1500;
function withBundles(plans, skip = []) {
  const out = plans.map(p => ({ ...p }));
  out.forEach(p => delete p.bundlePrice);
  // 套組不重複顯示一般說明

  plans.filter(p => !skip.includes(p.key)).forEach(p => out.push({
    key: p.key + "-art", label: p.label + "＋似顏繪", meta: p.meta, // 「含畫框、含運費」寫在套組標題下，不重複
    price: p.bundlePrice || p.price + BUNDLE_EXTRA, orig: p.price + ART_ALONE, bundle: true,
    includes: p.includes, info: p.info
  }));
  return out;
}

const ART_FIELDS = [
  { key: "artFrame", label: "似顏繪畫框款式", type: "select", required: true,
    options: ["大一點的框｜壓克力胡桃木", "小一點的框｜玻璃胡桃木", "小一點的框｜玻璃原木色"],
    image: "images/illustration/frame-options.jpg",
    imageNote: "上排中間：小框・玻璃胡桃木｜上排左右：小框・玻璃原木色｜下排三個：大框・壓克力胡桃木",
    hint: "手繪似顏繪含畫框與運費，完成後寄送實體作品。會依照片與 Yura 的畫風創作，交稿後即結案，不提供修改。",
    showIf: s => isBundle(s.plan) }
];

// 加時（10 或 15 分鐘，只能選一個）
const EXT_ADDONS = [
  { key: "ext10", label: "加時 10 分鐘", price: 500, hint: "溝通延長 10 分鐘，可以多問一些問題。" },
  { key: "ext15", label: "加時 15 分鐘", price: 700, hint: "溝通延長 15 分鐘，可以多問一些問題。" }
];

// 找寵：單溝通可以一次找好幾隻（最多 3 隻，只能選一個；單溝通＋奇門遁甲不能加）
const PET_EXTRA = 1680; // 每多一隻的價錢
const PET_ADDONS = [
  { key: "pet2", group: "pets", label: "🐾 加 1 隻（共 2 隻）", price: PET_EXTRA },
  { key: "pet3", group: "pets", label: "🐾 加 2 隻（共 3 隻）", price: PET_EXTRA * 2 }
];
// 找寵套組（溝通＋似顏繪）加隻時，每多一幅似顏繪 +1,500
const IS_ART = st => /-art$/.test(st.plan || "");
const ART_MORE = [
  { key: "art2", group: "artx", showIf: IS_ART, label: "🎨 多 1 幅似顏繪", price: 1500 },
  { key: "art3", group: "artx", showIf: IS_ART, label: "🎨 多 2 幅似顏繪", price: 3000 }
];
// 這兩組在預約頁用下拉選數量（同組只能選一個）
export const ADDON_SELECTS = {
  pets: { title: "🐾 要一起找幾隻", hint: "每多 1 隻 +NT$1,680、多 20 分鐘，最多 3 隻", none: "只找 1 隻", short: { pet2: "加 1 隻（共 2 隻）", pet3: "加 2 隻（共 3 隻）" } },
  dpets: { title: "🐾 要一起溝通幾隻", hint: "每多 1 隻 +NT$2,200，最多 3 隻", none: "只溝通 1 隻", short: { dpet2: "加 1 隻（共 2 隻）", dpet3: "加 2 隻（共 3 隻）" } },
  artx: { title: "🎨 要多畫幾幅似顏繪", hint: "套組已含 1 幅；每多 1 幅 +NT$1,500，含畫框、含運費。每幅畫框想要不一樣的話，送出後在 LINE 跟我說", none: "不用，1 幅就好", short: { art2: "多 1 幅", art3: "多 2 幅" } }
};
// 離世：每多一隻 +2,200（最多 3 隻）
const DEC_PET_ADDONS = [
  { key: "dpet2", group: "dpets", label: "🐾 加 1 隻（共 2 隻）", price: 2200 },
  { key: "dpet3", group: "dpets", label: "🐾 加 2 隻（共 3 隻）", price: 4400 }
];
const MORE_DEC = st => !!(st.addons && (st.addons.has("dpet2") || st.addons.has("dpet3")));
const MORE_PETS = st => !!(st.addons && (st.addons.has("pet2") || st.addons.has("pet3")));

// 溝通結束後直接用 LINE 語音聊天（不是溝通，只能選一個，最多 10 分鐘）
const CHAT_HINT = "溝通完直接用 LINE 語音跟 Yura 聊（不是溝通，不會再跟毛孩連線）。";
const CHAT_ADDONS = [
  { key: "chat5", label: "溝通後語音聊天 5 分鐘", price: 200, hint: CHAT_HINT },
  { key: "chat10", label: "溝通後語音聊天 10 分鐘", price: 350, hint: CHAT_HINT }
];

// 離世溝通裡有選超度的方案（只要超度、溝通＋超度、溝通＋超度＋似顏繪）
const HAS_SALV = st => /^salvation/.test(st.plan || ""); // 選了「離世溝通＋超度」或「單獨超度」
const SALV_ALONE = st => st.plan === "salvationAlone"; // 單獨超度（不含溝通，例如之前已經做過離世溝通）
const NOT_ALONE = st => !SALV_ALONE(st);

// 超度做完會拿到的東西
const SALV_GETS = ["道長的返圖", "針對懺悔書，道長給的一段簡短溝通內容與狀況回報", "超度之後的轉世方向（要真的送走了才有）", "道長為毛孩進行點燈儀式"];

// ---- 加購：由老師、道長進行的項目（客人自己選）----
const has = k => st => !!(st.addons && st.addons.has(k));
const PLAN_QIMEN = st => /^qimen/.test(st.plan || ""); // 找寵方案「單溝通＋奇門遁甲」
const NEED_OWNER = st => PLAN_QIMEN(st) || HAS_SALV(st) || has("life")(st); // 占卦、超度都需要主人的資料
const ADD_CHAODU = { key: "chaodu", label: "🕯️ 動物超度", price: 5000, info: [
  ["適合", ["毛孩離世，想把牠好好送走"]],
  ["你會拿到", ["一頁超度報告", "超度之後的轉世方向（要真的送走了才有）", "超度符或點燈（看當次安排）"]],
  ["要準備", ["給牠的一封信（懺悔信、原諒信、感謝信都可以）", "貢品另外自費：溝通時會先問小動物需不需要元寶、蓮花等，問清楚再跟你說"]],
  ["完成時間", ["要等道長排日子，無法固定"]]] };
// 單獨超度：沒有溝通，貢品由 Yura 自己去問小動物
const CHAODU_ALONE_INFO = ADD_CHAODU.info.map(([t, items]) => [t, t === "要準備"
  ? ["給牠的一封信（懺悔信、原諒信、感謝信都可以）", "貢品另外自費：Yura 會負責去問小動物需不需要元寶、蓮花等，問清楚再跟你說"] : items]);
const ADD_LIFE = { key: "life", label: "🔮 生死與轉世確認", price: 666, info: [
  ["適合", ["走失或送養後沒消息，想知道牠還在不在", "新來的這隻，想知道是不是以前那隻回來了"]],
  ["做法二選一", ["奇門遁甲：想要道長多講一些、心裡需要安慰", "打聖杯：只想知道是或否"]],
  ["你會拿到", ["一頁確認報告"]]] };
const ADD_QIMEN = { key: "qimen", label: "🧭 奇門遁甲占卦（找寵線索）", price: 3000, info: [
  ["適合", ["毛孩走失，要把牠找回來", "大部分走失直接做這項就好，不用先做生死確認", "遇到天災意外、或在車多人多的地方走失，建議再加購「生死與轉世確認」"]],
  ["你會拿到", ["一份找寵線索：方位、環境、怎麼找", "線索在找到牠以前都能用"]]] };
const ADD_FU = { key: "fu", label: "⚡ 陽五雷符", price: 1500, info: [
  ["適合", ["鎮宅", "護身", "求財", "求桃花"]],
  ["你會拿到", ["一張符，寄到你給的地址", "時效一年"]],
  ["完成時間", ["看道長排程，無法固定"]]] };
const TEACHER_NOTE = "🪞 超度、生死與轉世確認、奇門遁甲、陽五雷符由老師與道長進行，完成時間要等道長排日子，無法固定；全額付款後才會開始。";
// 主人資料（加購超度、生死與轉世確認、奇門遁甲時才需要）
const OWNER_FIELDS = [
  { key: "ownerNote", type: "note", showIf: NEED_OWNER,
    text: "🔮 為什麼需要主人的資料？占卦、超度都要先知道你是誰：在卦象裡，毛孩就像是你的家人，所以要用主人的姓名、出生年月日與時間來起卦。資料只會用在這次。" },
  { key: "ownerName", label: "主人姓名", type: "text", required: true, showIf: NEED_OWNER },
  { key: "ownerBirth", label: "主人出生年月日、時間", type: "text", required: true, placeholder: "例：1990/05/20 早上 8 點（時間不知道可填不確定）", showIf: NEED_OWNER },
  { key: "ownerGender", label: "主人性別", type: "select", required: true, options: ["女", "男"], showIf: NEED_OWNER },
  { key: "ownerCity", label: "主人目前在哪個城市", type: "text", required: true, placeholder: "例：台中市", showIf: NEED_OWNER }
];
// 找寵：奇門遁甲方案的主人資料先不放預約頁，Yura 之後在 LINE 另外跟客人要；生死與轉世確認仍要填
const OWNER_FIELDS_SEARCH = OWNER_FIELDS.map(f => ({ ...f, showIf: has("life") }));
const LIFE_FIELDS = [
  { key: "lifeWhat", label: "生死與轉世確認：想確認什麼", type: "select", required: true, showIf: has("life"),
    options: ["生死：牠還在不在", "轉世：新來的這隻是不是以前那隻回來了"] },
  { key: "lifeHow", label: "生死與轉世確認：選哪種做法", type: "select", required: true, showIf: has("life"),
    options: ["奇門遁甲（想要道長多講一些、心裡需要安慰）", "打聖杯（只想知道是或否）"] }
];
const FU_FIELDS = [
  { key: "fuUse", label: "陽五雷符：想求什麼", type: "select", required: true, showIf: has("fu"), options: ["鎮宅", "護身", "求財", "求桃花"] },
  { key: "fuName", label: "陽五雷符：收件人姓名", type: "text", required: true, showIf: has("fu") },
  { key: "fuPhone", label: "陽五雷符：收件人手機", type: "tel", required: true, showIf: has("fu") },
  { key: "fuAddress", label: "陽五雷符：寄送地址", type: "text", required: true, showIf: has("fu") }
];

export const SERVICES = {
  general: {
    key: "general",
    kicker: "01｜毛孩在身邊",
    name: "一般寵物溝通",
    icon: "🐾",
    short: "想了解毛孩的情緒、需求、想法，或某些行為背後的原因。",
    detailUrl: "guide-general.html",
    slot: "required",
    plans: withBundles([
      { key: "single", label: "單寵溝通（1 隻）", meta: "20 分鐘", price: 1680, includes: ["提供錄音或文字紀錄"] },
      { key: "double", label: "多寵溝通（2 隻）", meta: "共 30 分鐘", price: 2380, includes: ["提供錄音或文字紀錄"] },
      { key: "triple", label: "三寵溝通（3 隻）", meta: "共 40 分鐘", price: 3080, includes: ["提供錄音或文字紀錄"] }
    ]),
    methods: ["視訊", "照片＋語音", "照片＋文字"],
    methodHint: "視訊與語音都會提供錄音紀錄；文字適合想慢慢閱讀、反覆查看的人。",
    addons: [
      ...ART_MORE, ADD_LIFE, ADD_FU,
      { key: "urgent", label: "⏰ 緊急溝通", price: 1000, hint: "需要盡快安排時使用。" },
      ...EXT_ADDONS,
      ...CHAT_ADDONS
    ],
    mustKnow: [
      "溝通是「理解與協調」，不是控制或命令；毛孩不一定會立刻變乖，後續仍需要主人一起配合調整。",
      "健康相關問題，我能接收到的是牠的主觀感受，不等同醫療診斷，仍需要搭配獸醫評估。",
      "必須由毛孩的「主要照顧者」本人預約；非主要照顧者因涉及隱私，一律不接。",
      "需完成「全額付款」才算預約成功；當天取消或未出席，不提供退款與兌換。"
    ],
    fields: [
      { key: "pets", type: "pets", label: "毛孩資料",
        count: s => ({ single: 1, double: 2, triple: 3 })[(s.plan || "single").replace(/-art$/, "")] || 1 },
      { key: "questions", label: "想詢問的內容", type: "textarea", required: true,
        placeholder: "建議 5～8 題，把最重要的放在前面", hint: "最重要的問題放前面，讓時間留給真正在意的事。" },
      { key: "message", label: "想對牠說的話", type: "textarea", placeholder: "可以留空" },
      ...ART_FIELDS,
      ...OWNER_FIELDS, ...LIFE_FIELDS, ...FU_FIELDS
    ],
    prepare: ["毛孩正面清晰照片（送出後回 LINE 傳給我）"],
    prepareIf: [[NEED_OWNER, ["毛孩正面清晰照片", "主人的自拍照（生死與轉世確認需要）", "以上照片請在送出後傳到 LINE 給我"]]]
  },

  deceased: {
    key: "deceased",
    kicker: "02｜毛孩已經離世",
    name: "離世寵物溝通",
    icon: "🕊️",
    short: "想把還放在心裡的話說完，理解、傳達，好好告別。",
    detailUrl: "guide-deceased.html",
    slot: "required",
    plans: withBundles([
      { key: "basic", label: "離世溝通", meta: "30 分鐘", price: 2200, includes: ["提供錄音或文字紀錄"] },
      { key: "salvation", label: "離世溝通＋超度", meta: "30 分鐘", price: 7200,
        desc: "超度要先靠溝通了解牠，再跟你解釋。", info: ADD_CHAODU.info,
        includes: ["提供錄音或文字紀錄"] },
      { key: "salvationAlone", label: "單獨超度", meta: "不含溝通", price: 5000, noSlot: true, noMethod: true,
        desc: "只要超度、不用再溝通（例如之前已經做過離世溝通）。", info: CHAODU_ALONE_INFO }
    ], ["salvationAlone"]),
    soloTitle: "不加似顏繪",
    methods: ["照片＋視訊", "照片＋語音", "照片＋文字"],
    methodHint: "視訊與語音都會同步錄音並提供錄音紀錄。",
    addons: [
      ...DEC_PET_ADDONS.map(a => ({ ...a, showIf: NOT_ALONE })), ...ART_MORE,
      ADD_LIFE, ADD_FU, // 超度放在方案「離世溝通＋超度」「單獨超度」
      ...EXT_ADDONS.map(a => ({ ...a, showIf: NOT_ALONE })),
      ...CHAT_ADDONS.map(a => ({ ...a, showIf: NOT_ALONE }))
    ],
    mustKnow: [
      "離世後記憶會逐漸模糊，這是正常的。請不要用生前細節反覆驗證我有沒有連上——如果一定需要這樣驗證，建議先不要預約。",
      "想要知道牠轉世後的方向，只有透過「超度」後才能準確推算；溝通時可以問牠意願；不能約定投胎轉世或託夢（因為這不是我能決定的，也不是牠能決定的，這牽扯到因果關係）。",
      "離世溝通的目的是理解、傳達與告別，不是隨時找牠聊天的管道。",
      "超度、確認轉世等服務需配合道長時間，會等比較久；一旦開始進行就不能反悔、不退款。",
      "必須由主要照顧者預約。需完成全額付款才算預約成功；當天取消或未出席不退款、不兌換。",
      "預約前，請一定要先看完下方的「離世寵物溝通詳細說明書」。每個方案內容不同，看完才知道自己適合選哪一個。"
    ],
    fields: [
      { key: "petName", label: "動物名字", type: "text", required: true },
      { key: "petInfo", label: "品種與年齡", type: "text", placeholder: "例：柴犬・離世時 12 歲", required: HAS_SALV },
      { key: "passedTime", label: "離世的日期時間", type: "text", required: true, placeholder: "例：2026 年 9 月初",
        hint: "選超度的話，請盡量寫到日期與時間，例如 2026/09/03 晚上 10 點。" },
      { key: "ceremony", label: "火化與法事是否已完成", type: "select", required: true,
        options: ["已完成", "尚未完成", "不確定"],
        hint: "如果最想了解的是轉世相關問題，建議在火化與法事完成之後再溝通，資訊會更完整穩定。" },
      { key: "morePets", label: "其他一起溝通的毛孩", type: "textarea", required: MORE_DEC, showIf: MORE_DEC,
        placeholder: "每隻寫：名字、品種與年齡、離世的日期時間" },
      { key: "questions", label: "想詢問的內容", type: "textarea", required: NOT_ALONE, showIf: NOT_ALONE, placeholder: "最重要的問題請放在前面" },
      { key: "salvationNote", type: "note", showIf: st => HAS_SALV(st) && NOT_ALONE(st),
        text: "🕯️【動物超度・請提供以下資料】老師會依照這些資料進行事前確認與儀式準備，資料只會用在這次的超度。溝通時我會問小動物需不需要元寶、蓮花或其他東西，問清楚再跟你說，貢品另外自費。" },
      { key: "salvationAloneNote", type: "note", showIf: SALV_ALONE,
        text: "🕯️【單獨超度・請提供以下資料】這個方案只有超度，不含溝通。老師會依照這些資料進行事前確認與儀式準備，資料只會用在這次的超度。小動物需不需要元寶、蓮花或其他東西，Yura 會負責去問牠，問清楚再跟你說，貢品另外自費。" },
      { key: "salvAgree", type: "agree", label: "超度須知（選了超度要每一條都勾選）", showIf: HAS_SALV, items: [
        "超度不是強制，沒有做也不代表對不起牠；這是儀式，不是寵物溝通。",
        "老師會先確認毛孩狀態，還沒準備好會先等待，完成時間無法固定。",
        "轉世推算只是推估，不能指定物種、不保證回到身邊；不能約定投胎轉世或託夢（因為這不是我能決定的，也不是牠能決定的，這牽扯到因果關係）。",
        "全額付款後才開始；儀式開始後不能反悔、不退款；需要的貢品（元寶、蓮花等）會先問清楚再跟你說，另外自費。"
      ] },
      { key: "howPassed", label: "怎麼走的", type: "textarea", required: true, showIf: HAS_SALV, placeholder: "例：腎衰竭，在家裡睡夢中離開" },
      { key: "message", label: "想對牠說的話（給牠的一封信）", type: "textarea", required: HAS_SALV,
        placeholder: "懺悔信、原諒信、感謝信都可以：想念、感謝、道歉、遺憾…都可以寫下來",
        hint: "不用很長，真實就好。選超度一定要寫；手寫的話，也可以拍照用 LINE 傳給我。" },
      ...OWNER_FIELDS,
      { key: "ownerIdNo", label: "主人身分證字號", type: "text", required: true, showIf: HAS_SALV, hint: "只有 Yura 看得到，只用在這次超度。" },
      { key: "ownerPhone", label: "主人聯絡電話", type: "tel", required: true, showIf: HAS_SALV },
      ...LIFE_FIELDS, ...FU_FIELDS,
      { key: "salvationAfter", type: "note", showIf: HAS_SALV,
        text: "📷 另外請附照片：動物的正面清晰照、主人的自拍照（信手寫的話也可以拍照），送出後用 LINE 傳給我。另外我這邊會再跟你確認：牠有沒有什麼執念、需不需要什麼貢品、你想不想一併燒什麼東西。" },
      ...ART_FIELDS
    ],
    prepare: ["動物的正面清晰照（送出後回 LINE 傳給我）", "一封想對牠說的懺悔信（建議）"],
    prepareIf: [[HAS_SALV, ["動物的正面清晰照、主人的自拍照（送出後回 LINE 傳給我）", "給牠的一封信（手寫的話可以拍照）"]], [NEED_OWNER, ["毛孩照片、主人的自拍照（送出後回 LINE 傳給我）"]]]
  },

  search: {
    key: "search",
    kicker: "03｜走失・失聯",
    name: "找寵服務",
    icon: "🧭",
    short: "毛孩走失、失聯，或想確認牠現在的狀態與方向。",
    detailUrl: "guide-search.html",
    slot: "optional",
    planNote: "💡 大部分走失，直接選「單溝通＋奇門遁甲」就好，不用先做生死確認；遇到天災意外、或在車多人多的地方走失，才建議加購「生死與轉世確認」先確認生死。",
    plans: withBundles([
      { key: "comm", label: "單溝通", meta: "20 分鐘・一次就結束", price: 1680,
        includes: ["感受牠的位置、周圍環境、身心狀態", "提供錄音或文字紀錄"] },
      { key: "qimen", label: "單溝通＋奇門遁甲", meta: "20 分鐘・一次就結束", price: 4680,
        desc: "道長起卦，我來解卦，教你怎麼看、怎麼去找。", info: ADD_QIMEN.info,
        includes: ["感受牠的位置、周圍環境、身心狀態", "提供錄音或文字紀錄"] }
    ]),
    methods: ["照片＋視訊", "照片＋語音", "照片＋文字"],
    methodHint: "視訊與語音都會同步錄音並提供錄音紀錄。",
    addons: [...PET_ADDONS, ...ART_MORE, ADD_LIFE, ADD_FU, ...CHAT_ADDONS], // 奇門遁甲已經在方案「單溝通＋奇門遁甲」裡，不再放加購
    mustKnow: [
      "預約前，請一定要先看完下方的「找寵服務事前說明書」，看完才知道要選哪個方案、要不要加購生死與轉世確認。",
      "找寵服務提供的是搜尋輔助資訊與方向，不保證一定尋回。",
      "毛孩會持續移動，溝通與卦象看到的是當下資訊，不是 GPS 精準定位。",
      "請一定要同步實際搜尋：外出尋找、張貼協尋、詢問附近住戶店家、調閱監視器。",
      "奇門遁甲、生死與轉世確認、陽五雷符都要配合道長時間，完成時間無法固定。",
      "全額付款後才會開始；服務開始後因已投入作業，不接受中途取消、不退款。"
    ],
    fields: [
      { key: "petName", label: "動物名字", type: "text", required: true },
      { key: "petInfo", label: "品種與年齡", type: "text", required: true, placeholder: "例：米克斯貓・3 歲" },
      { key: "chip", label: "有沒有晶片", type: "select", options: ["有", "沒有", "不確定"], required: true },
      { key: "health", label: "健康狀況", type: "select", options: ["健康", "有慢性病或需要吃藥", "年紀比較大", "受傷或身體不舒服", "不確定"] },
      { key: "lostTime", label: "走失的日期時間、到現在多久了", type: "text", required: true, placeholder: "例：11/16 晚上 10 點左右，到現在 5 天" },
      { key: "lostPlace", label: "走失地點", type: "text", required: true, placeholder: "盡量寫到路名或附近地標" },
      { key: "howLost", label: "怎麼走丟的", type: "textarea", required: true, placeholder: "例：開門拿外送時從門縫跑出去" },
      { key: "lastSeen", label: "最後一次確定看到牠", type: "textarea", required: true, placeholder: "時間、地點、當時的樣子" },
      { key: "morePets", label: "其他要一起找的毛孩", type: "textarea", required: MORE_PETS, showIf: MORE_PETS,
        placeholder: "每隻寫：名字、品種與年齡、有沒有晶片、走失時間地點（跟第 1 隻一樣可以寫「同上」）" },
      { key: "searched", label: "已經做過哪些搜尋（可複選）", type: "multi",
        options: ["附近找過", "張貼協尋海報", "社群發文（IG、FB、Threads）", "協尋社團／網站", "詢問附近住戶、店家", "調閱監視器", "通報收容所／動保處", "還沒開始找"] },
      ...ART_FIELDS,
      ...OWNER_FIELDS_SEARCH, ...LIFE_FIELDS, ...FU_FIELDS
    ],
    prepare: ["毛孩近期照片兩張（正面一張、全身一張）", "以上照片請在送出後傳到 LINE 給我"],
    prepareIf: [[has("life"), ["毛孩近期照片兩張（正面一張、全身一張）", "主人的自拍照（生死與轉世確認需要）", "以上照片請在送出後傳到 LINE 給我"]]]
  },

  illustration: {
    key: "illustration",
    kicker: "04｜溝通 × 似顏繪",
    name: "似顏繪委託",
    icon: "🎨",
    short: "把毛孩的樣子溫柔留下來。不只貓狗，特寵也可以（除了蟑螂）。",
    detailUrl: "illustration.html",
    slot: "none",
    plans: [
      { key: "hand", label: "手繪似顏繪", meta: "含畫框・含運費・寄送實體作品", price: 1500 }
    ],
    addons: [],
    mustKnow: [
      "所有插畫皆需完成付款後，才正式進入排單；完成時間依排單量而定，接單時會告知。",
      "作品會依照片與 Yura 的畫風創作，完成交稿後即結案，不提供修改。請確認能接受我的畫風再委託。",
      "若有指定日期、送禮或特殊需求，請務必在付款前提出。"
    ],
    fields: [
      { key: "petName", label: "毛孩名字", type: "text", required: true },
      { key: "petInfo", label: "毛孩種類", type: "text", placeholder: "例：玄鳳鸚鵡、比熊、倉鼠…" },
      { key: "frame", label: "畫框款式（手繪）", type: "select", required: true,
        options: ["大一點的框｜壓克力胡桃木", "小一點的框｜玻璃胡桃木", "小一點的框｜玻璃原木色"],
        image: "images/illustration/frame-options.jpg",
        imageNote: "上排中間：小框・玻璃胡桃木｜上排左右：小框・玻璃原木色｜下排三個：大框・壓克力胡桃木" },
      { key: "dueDate", label: "是否有指定完成日期", type: "text", placeholder: "沒有可填「無」" },
      { key: "note", label: "其他需求", type: "textarea", placeholder: "送禮、特殊構圖…可以留空" }
    ],
    prepare: ["光線清楚、五官看得清楚、毛色接近真實的照片，可以多給幾張不同角度（送出後回 LINE 傳給我）"]
  },
  chat: {
    key: "chat",
    kicker: "05｜溝通完還想聊聊",
    name: "語音聊天服務",
    icon: "💬",
    short: "想跟 Yura 聊聊毛孩、聊聊心情？用 LINE 語音聊天 5 或 10 分鐘（不是寵物溝通）。",
    detailUrl: "",
    slot: "required",
    plans: [
      { key: "c5", label: "語音聊天 5 分鐘", meta: "LINE 語音", price: 200, includes: ["LINE 語音 5 分鐘"] },
      { key: "c10", label: "語音聊天 10 分鐘", meta: "LINE 語音", price: 350, includes: ["LINE 語音 10 分鐘"] }
    ],
    methods: ["LINE 語音"],
    addons: [],
    mustKnow: [
      "聊天服務是跟 Yura 聊天，不是寵物溝通，聊天時不會再跟毛孩連線。想問毛孩新的問題，請另外預約溝通。",
      "只用 LINE 語音，最多 10 分鐘，不能加時；時間到就結束，沒用完不退、不保留到下次。",
      "需完成「全額付款」才算預約成功；當天取消或未出席，不提供退款與兌換。"
    ],
    fields: [
      { key: "petName", label: "毛孩名字", type: "text", placeholder: "可以留空" },
      { key: "topic", label: "想聊什麼", type: "textarea", placeholder: "可以留空，先讓我知道大概想聊的方向" }
    ],
    prepare: ["安靜、收訊好的地方，時間到了我會用 LINE 語音打給你"]
  }

};

export const SERVICE_ORDER = ["general", "deceased", "search"]; // 語音聊天只在溝通後加購，不單獨放 // 似顏繪不單獨賣：溝通可以單買，或選「溝通＋似顏繪套組」（比分開買省 500）

export const STATUS = {
  new:       { label: "待確認",        tone: "new",   desc: "已收到你的預約，Yura 會盡快回覆可安排的時間。" },
  confirmed: { label: "已排時段・待付款", tone: "warn",  desc: "時間已經幫你保留，完成全額付款後即預約成功。" },
  paid:      { label: "預約成功",      tone: "ok",    desc: "已完成付款，預約成功 ✨ 到時候見！" },
  done:      { label: "已完成",        tone: "done",  desc: "這次的服務已經完成，謝謝你。" },
  cancelled: { label: "已取消",        tone: "off",   desc: "這筆預約已取消，如有疑問請回 LINE 詢問。" }
};

export const money = n => "NT$" + Number(n || 0).toLocaleString("en-US");
