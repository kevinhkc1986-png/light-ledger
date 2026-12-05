import { initial, validate, uid, now } from "./core.mjs";
const conn = new Promise((resolve, reject) => {
  const r = indexedDB.open("light-ledger:" + new URL(".", location.href).pathname, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("ledger");
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
// 鍵 1：帳本本體；鍵 2：還原前快照（最新在前，最多 SNAPSHOT_LIMIT 份）。
export const SNAPSHOT_LIMIT = 3;
// options.snapshot：寫入前，在同一個交易裡把目前帳本存成「還原前快照」。
export async function update(change, expected, options = {}) {
  const db = await conn;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("ledger", "readwrite"),
      store = tx.objectStore("ledger"),
      req = store.get(1),
      snapReq = options.snapshot ? store.get(2) : null;
    let state, failure;
    (snapReq || req).onsuccess = () => {
      try {
        const old = req.result;
        state = old || initial();
        if (expected && state.settings.revision !== expected) throw Error("資料已在另一分頁變更，請重新操作");
        if (change) {
          if (snapReq && old) {
            const list = [{ id: uid(), at: now(), ledger: structuredClone(old) }, ...(snapReq.result || [])];
            store.put(list.slice(0, SNAPSHOT_LIMIT), 2);
          }
          state = change(state) || state;
          state.settings.revision = uid();
          validate(state);
        }
        if (change || !old) store.put(state, 1);
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(state);
    tx.onabort = () => reject(failure || tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
export async function snapshots() {
  const db = await conn;
  return new Promise((resolve, reject) => {
    const req = db.transaction("ledger").objectStore("ledger").get(2);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
