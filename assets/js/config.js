// =====================================================
//  Yura 預約系統｜網站設定檔
//  只要把 Firebase 專案的設定貼進下面的 firebase 區塊，
//  網站就會自動從「示範模式」切換成「正式模式」。
//  詳細步驟請看 SETUP.md
// =====================================================
export const CONFIG = {
  // ↓↓↓ Firebase 設定（預約網站和「Yura 預約管理」後台共用）↓↓↓
  firebase: {
    apiKey: "AIzaSyCvgeU4v83KrE1lcd-alYYyb8Xat002Quw",
    authDomain: "yura-booking.firebaseapp.com",
    projectId: "yura-booking",
    storageBucket: "yura-booking.firebasestorage.app",
    messagingSenderId: "699695113608",
    appId: "1:699695113608:web:022555a78bf9e0ce1f063d"
  },
  // ↑↑↑ 已連上 Firebase 專案 yura-booking ↑↑↑

  // true = 還沒接資料庫時，預約資料只透過「傳到 LINE」交給 Yura（不顯示示範模式提示）
  lineMode: true,


  // 後台還沒設定前的預設值（之後可以在後台「網站設定」修改）
  defaults: {
    lineUrl: "https://lin.ee/pYoY3ar",   // LINE 官方帳號加好友連結
    lineId: "@052mhzeh",               // LINE 官方帳號 ID（用來自動帶入預約資料）
    bookingOpen: true,
    // 固定開放的預約時段：平日（一～五）和週末（六、日）
    weekdayTimes: ["14:00", "15:00", "19:00", "20:00"], // 2026/12/7 起不開早上 11:00
    weekendTimes: ["19:00", "20:00"],
    // 個別星期幾的固定時段（0 = 週日 … 5 = 週五）：週五 15:00 以後才開放
    weekdayOverride: {
      5: ["15:00", "19:00", "20:00"]
    },
    // 已約滿的時段：表單上會劃掉、不能選（格式："日期": ["時間"]）
    // 直接拿掉、不顯示的時段（格式同上）
    hiddenSlots: {
      "2026-12-01": ["11:00", "14:00", "15:00"],
      "2026-12-07": ["11:00", "14:00", "15:00"]
    },
    fullSlots: {
      "2026-11-24": ["20:00"],
      "2026-11-25": ["11:00", "14:00", "15:00", "19:00", "20:00"],
      "2026-11-27": ["20:00"],
      "2027-01-22": ["19:00", "20:00"],
      "2027-01-23": ["11:00", "14:00", "15:00", "19:00", "20:00"],
      "2027-01-24": ["11:00", "14:00", "15:00", "19:00", "20:00"]
    },
    // 預約表單「看到哪支影片？」的建議選項（客人也可以自己打字）
    videoHints: ["小饞的故事", "kiyo 和書醬", "Kumo", "客人回饋", "精選動態", "不記得了"],
    closedMessage: "目前暫停開放線上預約，請先到 LINE 詢問 🙏",
    announcement: "",
    // 匯款資訊：客人送出預約後會直接看到
    bank: {
      name: "台新銀行",
      code: "812",
      account: "28881004893882",
      richart: "https://mobile.richart.tw/TSDIB_RichartWeb/RC04/RC040300?token=8A0B4681297A93B4DC6FB4D553667015"
    },
    paymentInfo: "時間確認後，我會在 LINE 提供付款資訊。完成全額付款後，才視為預約成功 ✨"
  }
};
