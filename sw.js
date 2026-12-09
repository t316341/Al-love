// SynDay service worker：負責顯示通知、點通知打開 App
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'SynDay';
  const tag = d.tag || 'synday';
  e.waitUntil((async () => {
    // 有角色頭像的話，通知圖示改用角色頭像（Android 等支援的裝置）
    let icon = 'icon-192.png';
    const m = /^av:([^:]+):/.exec(tag);
    if (m) { try { const map = await Promise.race([getAvatars(), new Promise((r) => setTimeout(() => r(null), 1500))]); if (map && map[m[1]]) icon = map[m[1]]; } catch (err) {} }
    const opt = {
      body: d.body || '有人傳訊息給你',
      tag,
      icon,
      badge: 'icon-192.png',
      data: { url: d.url || './' },
    };
    // 來電：一直留在畫面上、震動、有「接聽」「拒接」按鈕（iPhone 不支援按鈕，點通知就會打開來電畫面）
    if (/:call:/.test(tag)) {
      opt.requireInteraction = true;
      opt.renotify = true;
      opt.vibrate = [600, 300, 600, 300, 600, 300, 600];
      opt.actions = [{ action: 'ans', title: '接聽' }, { action: 'dec', title: '拒接' }];
    }
    await self.registration.showNotification(title, opt);
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || './';
  const u = new URL(raw, self.registration.scope);
  const callId = u.searchParams.get('call');
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // 按「拒接」：不用打開 App，記下來，下次打開 App 時處理
    if (callId && e.action === 'dec') {
      if (list.length) { for (const c of list) c.postMessage({ type: 'call', id: callId, a: 'dec' }); return; }
      await addCallAct({ id: callId, a: 'dec' });
      return;
    }
    if (callId && e.action === 'ans') u.searchParams.set('a', 'ans');
    for (const c of list) {
      if ('focus' in c) {
        try { await c.focus(); } catch (err) {}
        if (callId) c.postMessage({ type: 'call', id: callId, a: e.action === 'ans' ? 'ans' : '' });
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(u.href);
  })());
});

// 從 App 的資料庫讀出角色頭像（App 開著時會先存好縮圖）
function openDB() {
  return new Promise((res) => {
    const r = indexedDB.open('jiaoseq', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
    r.onerror = () => res(null);
    r.onsuccess = () => res(r.result);
  });
}
async function getAvatars() {
  const db = await openDB();
  if (!db) return null;
  return new Promise((res) => {
    try {
      const q = db.transaction('kv').objectStore('kv').get('pushav');
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    } catch (err) { res(null); }
  });
}
// 記下在通知上按的「拒接」
async function addCallAct(act) {
  const db = await openDB();
  if (!db) return;
  await new Promise((res) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      const st = tx.objectStore('kv');
      const q = st.get('callact');
      q.onsuccess = () => { const arr = Array.isArray(q.result) ? q.result : []; arr.push(act); st.put(arr.slice(-20), 'callact'); };
      tx.oncomplete = res; tx.onerror = res;
    } catch (err) { res(); }
  });
}
