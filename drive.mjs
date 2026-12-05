const prefix = "ledger:" + new URL(".", location.href).pathname + ":",
  get = (k) => localStorage.getItem(prefix + k),
  set = (k, v) => localStorage.setItem(prefix + k, v);
const scope = "https://www.googleapis.com/auth/drive.file",
  base = "https://www.googleapis.com/drive/v3/files",
  folder = "application/vnd.google-apps.folder";
let token = "",
  expiry = 0,
  loading,
  busy = false,
  detail = "";
export const valid = () => !!token && Date.now() + 5000 < expiry;
export const overdue = () =>
  !!get("client") && Date.now() - Number(get("last") || get("linked") || Date.now()) > 7 * 86400000;
export const status = () =>
  [
    valid() ? "已授權" : get("client") ? "需重新授權" : "尚未連結",
    get("last") ? "上次備份 " + new Date(+get("last")).toLocaleString() : "尚無成功備份",
    detail,
  ]
    .filter(Boolean)
    .join(" · ");
export const linked = () => !!get("client");
export const lastBackup = () => Number(get("last")) || 0;
export const lastError = () => detail;
// 首頁備份列：已連結、帳本有變動、距上次成功備份滿 24 小時。
export const due = (s) =>
  linked() && get("revision") !== s.settings.revision && Date.now() - lastBackup() >= 86400000;
// 先載入 Google 授權程式，讓使用者按下按鈕時能立刻開啟授權視窗，避免被瀏覽器擋下。
export function preload() {
  if (linked() && navigator.onLine) loadGsi().catch(() => {});
}
function loadGsi() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  return (loading ??= new Promise((ok, no) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client";
    sc.onload = ok;
    sc.onerror = () => {
      loading = null;
      no(Error("無法載入 Google 授權"));
    };
    document.head.append(sc);
  }));
}
// ask=true：詢問 Client ID（設定頁「連結／重新授權」）；ask=false：沿用已存的 Client ID（首頁一鍵備份）。
export async function connect(ask = true) {
  const client = ask ? prompt("Google OAuth Web Client ID", get("client") || "") : get("client");
  if (!client) return false;
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(client)) throw Error("Client ID 格式有誤");
  await loadGsi();
  await new Promise((ok, no) =>
    google.accounts.oauth2
      .initTokenClient({
        client_id: client,
        scope,
        include_granted_scopes: false,
        callback: (r) => {
          if (!r.access_token || !google.accounts.oauth2.hasGrantedAllScopes(r, scope))
            return no(Error("授權未完成"));
          token = r.access_token;
          expiry = Date.now() + Number(r.expires_in) * 1000;
          set("client", client);
          if (!get("linked")) set("linked", Date.now());
          detail = "";
          ok();
        },
        error_callback: () => no(Error("授權視窗已關閉或遭阻擋")),
      })
      .requestAccessToken({ prompt: "" }),
  );
  return true;
}
// 首頁「備份」按鈕：授權有效就直接上傳，失效就先授權再上傳。
export async function backupNow(s) {
  if (!navigator.onLine) throw Error("離線中，連上網路再備份");
  try {
    if (!valid() && !(await connect(false))) throw Error("請先到設定連結 Google Drive");
  } catch (e) {
    detail = e.message;
    throw e;
  }
  await backup(s);
}
async function request(url, init = {}) {
  if (!valid()) throw Error("需重新授權");
  const r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: "Bearer " + token } });
  if (r.status === 401) {
    token = "";
    throw Error("需重新授權");
  }
  if (!r.ok) throw Error("Drive 作業失敗（" + r.status + "）");
  return r;
}
async function query(q) {
  let pageToken = "",
    out = [];
  do {
    const params = new URLSearchParams({
      q: "trashed = false and " + q,
      fields: "nextPageToken,files(id,name,createdTime)",
      pageSize: "1000",
      spaces: "drive",
      ...(pageToken ? { pageToken } : {}),
    });
    const j = await (await request(base + "?" + params)).json();
    out.push(...j.files);
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}
const marker = (k) => "appProperties has { key='lightLedger' and value='" + k + "' }";
async function dir(k, parent, create) {
  const found = await query(marker(k) + " and mimeType='" + folder + "' and '" + parent + "' in parents");
  if (found.length) return found.sort((a, b) => a.id.localeCompare(b.id))[0].id;
  if (!create) return null;
  const r = await request(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: k === "root" ? "輕記帳備份" : "舊版",
      mimeType: folder,
      parents: [parent],
      appProperties: { lightLedger: k },
    }),
  });
  return (await r.json()).id;
}
const contents = (id) => query("'" + id + "' in parents and " + marker("snapshot"));
const newest = (arr) =>
  arr.sort((a, b) => b.createdTime.localeCompare(a.createdTime) || b.id.localeCompare(a.id));
export async function list() {
  const root = await dir("root", "root", false);
  if (!root) return [];
  const old = await dir("archive", root, false);
  return newest([...(await contents(root)), ...(old ? await contents(old) : [])]);
}
export async function read(id) {
  if (!(await list()).some((f) => f.id === id)) throw Error("備份不存在");
  return (await request(base + "/" + encodeURIComponent(id) + "?alt=media")).text();
}
export async function backup(s) {
  if (busy) throw Error("備份進行中");
  busy = true;
  try {
    const root = await dir("root", "root", true),
      key = crypto.randomUUID(),
      boundary = "ledger_" + key,
      meta = {
        name: "ledger-backup-" + new Date().toISOString().replaceAll(":", "-") + "-" + key + ".json",
        parents: [root],
        appProperties: { lightLedger: "snapshot" },
      };
    const body =
      "--" +
      boundary +
      "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(meta) +
      "\r\n--" +
      boundary +
      "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(s) +
      "\r\n--" +
      boundary +
      "--";
    await request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + boundary },
      body,
    });
    const extras = newest(await contents(root)).slice(30);
    if (extras.length) {
      const old = await dir("archive", root, true);
      for (const f of extras)
        await request(base + "/" + f.id + "?addParents=" + old + "&removeParents=" + root, {
          method: "PATCH",
        });
    }
    set("last", Date.now());
    set("revision", s.settings.revision);
    detail = "";
  } catch (e) {
    detail = e.message;
    throw e;
  } finally {
    busy = false;
  }
}
export async function auto(s) {
  if (
    valid() &&
    navigator.onLine &&
    get("revision") !== s.settings.revision &&
    Date.now() - Number(get("last")) >= 86400000 &&
    !busy
  ) {
    try {
      await backup(s);
    } catch {}
  }
}
