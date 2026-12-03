/* 共用工具：LIFF 初始化、呼叫後端、GPS 定位 */
(function () {
  const MODE_INFO = {
    GPS_QR: { name: 'GPS 自動 + QR 備援', tag: '最推薦', icon: '🔄', desc: '打開頁面即自動定位簽到；室內訊號弱時可改掃 QR Code 或輸入 4 碼驗證碼。' },
    GPS:    { name: '純 GPS 自動簽到', tag: '免投影・免掃碼', icon: '🛰️', desc: '進入設定半徑範圍內開啟頁面自動報到，也可在 LINE 聊天室「傳送位置」簽到。' },
    QR_GPS: { name: 'QR + GPS 雙重驗證', tag: '防遠端代簽', icon: '🔒', desc: '掃碼或輸入驗證碼時，同步以 Haversine 公式比對手機 GPS 是否在會場半徑內。' },
    QR:     { name: '經典純 QR 模式', tag: '免開手機定位', icon: '📷', desc: 'LINE 內建相機掃碼 + 4 位數現場驗證碼雙重核銷，不需 GPS 定位權限。' }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function param(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  const USE_LINE = !(window.CONFIG && CONFIG.USE_LINE === false);
  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} }
  };
  // 每個瀏覽器一組固定裝置 ID，用來偵測「同一支手機替多人簽到」
  function deviceId() {
    let d = store.get('ck_dev');
    if (!d) { d = 'D' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); store.set('ck_dev', d); }
    return d;
  }

  /** 前端頁面網址：LINE 模式用 LIFF 網址，免 LINE 模式用目前網站網址 */
  function pageUrl(path, query) {
    const base = USE_LINE ? 'https://liff.line.me/' + CONFIG.LIFF_ID + (path ? '/' + path : '')
                          : new URL(path || './', location.href).href;
    return base + (query ? '?' + query : '');
  }

  async function init() {
    if (!window.CONFIG || /請填入/.test(CONFIG.GAS_URL) || (USE_LINE && /請填入/.test(CONFIG.LIFF_ID))) {
      throw new Error('尚未設定 config.js 的 ' + (USE_LINE ? 'LIFF_ID 與 ' : '') + 'GAS_URL');
    }
    if (!USE_LINE) {
      // 免 LINE 模式：以替身物件取代 LIFF，頁面其餘程式不必改
      window.liff = {
        isInClient: () => false, isLoggedIn: () => true, closeWindow() { history.back(); },
        isApiAvailable: () => false, openWindow: ({ url }) => window.open(url, '_blank')
      };
      deviceId();
      return;
    }
    await liff.init({ liffId: CONFIG.LIFF_ID });
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: location.href });
      return new Promise(() => {}); // 等待跳轉
    }
  }

  function relogin() {
    try { liff.logout(); } catch (e) {}
    liff.login({ redirectUri: location.href });
  }

  async function api(action, data, retried) {
    const auth = { action, deviceId: deviceId() };
    if (USE_LINE) {
      auth.idToken = liff.getIDToken();
      if (!auth.idToken) { relogin(); throw new Error('登入資訊遺失，重新登入中…'); }
    } else {
      auth.deviceKey = store.get('ck_key');
      auth.adminPass = store.get('ck_admin');
    }
    let res;
    try {
      // 不加自訂 header（text/plain），避免 CORS 預檢
      res = await fetch(CONFIG.GAS_URL, { method: 'POST', body: JSON.stringify(Object.assign(auth, data || {})) });
    } catch (e) {
      throw new Error('網路連線失敗，請稍後再試');
    }
    const j = await res.json();
    if (j.code === 'EXPIRED') { relogin(); throw new Error('登入逾時，重新登入中…'); }
    if (j.code === 'ADMINPASS' && !retried) {
      const pw = prompt(store.get('ck_admin') ? '管理密碼錯誤，請重新輸入' : '請輸入主辦人管理密碼');
      if (pw) { store.set('ck_admin', pw); return api(action, data, true); }
    }
    if (action === 'bind' && j.ok && j.deviceKey) store.set('ck_key', j.deviceKey);
    return j;
  }

  /** 免 LINE 模式：登出此裝置（清除記住的身分） */
  function forget() { store.set('ck_key', ''); store.set('ck_admin', ''); }

  /**
   * 取得 GPS：持續監聽最多 maxMs 毫秒，精準度達 goodAcc 公尺即提早回傳，否則回傳最佳一筆
   */
  function getGps({ maxMs = 10000, goodAcc = 30, onUpdate } = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('此裝置不支援定位'));
      let best = null, done = false, watchId;
      const finish = (err) => {
        if (done) return; done = true;
        navigator.geolocation.clearWatch(watchId);
        clearTimeout(timer);
        best ? resolve(best) : reject(err || new Error('定位逾時，請到窗邊或室外再試'));
      };
      const timer = setTimeout(() => finish(), maxMs);
      watchId = navigator.geolocation.watchPosition(pos => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy) };
        if (!best || p.acc < best.acc) best = p;
        onUpdate && onUpdate(best);
        if (p.acc <= goodAcc) finish();
      }, err => {
        const msg = err.code === 1 ? '未允許定位權限。請在手機設定中允許 LINE 使用位置資訊' :
                    err.code === 2 ? '目前無法取得位置訊號' : '定位逾時';
        if (!best) finish(new Error(msg));
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: maxMs });
    });
  }

  /** 以 LINE 內建掃描器掃 QR，回傳 { token, m } */
  async function scanQr() {
    if (!USE_LINE) throw new Error('請用手機內建相機掃描投影幕上的 QR Code，會自動開啟簽到頁');
    if (!liff.isInClient() || !liff.scanCodeV2) throw new Error('請在 LINE App 內開啟，或直接用 LINE 相機掃描現場 QR Code');
    const r = await liff.scanCodeV2();
    const v = (r && r.value) || '';
    let token = '', m = '';
    try {
      const u = new URL(v);
      let q = u.searchParams;
      if (q.get('liff.state')) q = new URLSearchParams(q.get('liff.state').replace(/^[^?]*\?/, ''));
      token = q.get('t') || ''; m = q.get('m') || '';
    } catch (e) { token = v.trim(); }
    if (!token) throw new Error('這不是本系統的簽到 QR Code');
    return { token, m };
  }

  function toast(msg, ms = 2500) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  window.App = { MODE_INFO, USE_LINE, esc, param, init, api, getGps, scanQr, toast, relogin, forget, pageUrl };
})();
