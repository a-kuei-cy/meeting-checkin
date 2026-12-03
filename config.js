// ====== 部署時只需修改這個檔案 ======
window.CONFIG = {
  // true：使用 LINE（LIFF）登入；false：免 LINE 模式（網頁輸入姓名＋末 3 碼，記住此裝置）
  // ※ 需與 Apps Script 指令碼屬性 AUTH_MODE 一致（true → LINE 或 BOTH；false → WEB 或 BOTH）
  USE_LINE: false,
  // LINE Developers → LINE Login 頻道 → LIFF 分頁的 LIFF ID（免 LINE 模式可不填）
  LIFF_ID: '請填入LIFF_ID',
  // Google Apps Script「部署為網頁應用程式」後取得的網址（結尾為 /exec）
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyOSqtZie5ymQg2_78GiS22yGABTPmVpgBwkfRpFB09DftBzbuK9Q-KHPxvHlWwFz8vPA/exec',
  // 學校名稱（顯示於頁首）
  SCHOOL_NAME: '學校智慧會議簽到系統'
};
