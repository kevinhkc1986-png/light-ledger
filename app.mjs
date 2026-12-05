import { amount, totals, csv, validate, today, now, uid } from "./core.mjs";
import { update, snapshots } from "./db.mjs";
import * as drive from "./drive.mjs";
const $ = (q) => document.querySelector(q),
  main = $("main"),
  pages = ["記帳", "明細", "統計", "設定"],
  kinds = { expense: "支出", income: "收入", transfer: "轉帳" };
let s = await update(),
  page = 0,
  month = today().slice(0, 7),
  search = "",
  timer,
  edit = null,
  more = false,
  limit = 60,
  snaps = [];
const VERSION = "1.1.0";
const fresh = () => ({
  type: "expense",
  expression: "",
  categoryId: "",
  accountId: s.accounts.filter((a) => !a.archived).sort((a, b) => a.sortOrder - b.sortOrder)[0]?.id || "",
  toAccountId: "",
  date: today(),
  note: "",
});
let d = fresh();
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const btn = (label, action, val = "", cls = "") =>
  '<button class="' + cls + '" data-a="' + action + '" data-v="' + esc(val) + '">' + esc(label) + "</button>";
const money = (x) => "＄" + x.toLocaleString("zh-TW");
const name = (id) => [...s.accounts, ...s.categories].find((x) => x.id === id)?.name || "";
const sorted = (arr) => arr.slice().sort((a, b) => a.sortOrder - b.sortOrder);
const options = (arr, id) =>
  arr
    .map(
      (x) =>
        '<option value="' +
        esc(x.id) +
        '" ' +
        (x.id === id ? "selected" : "") +
        ">" +
        esc(x.name) +
        "</option>",
    )
    .join("");
function tell(msg, undo) {
  clearTimeout(timer);
  $("#notice").innerHTML = esc(msg) + (undo ? " " + btn("復原", "undo", "", "undo") : "");
  if (undo) $("#notice button").onclick = guard(undo);
  timer = setTimeout(() => ($("#notice").textContent = ""), 5000);
}
const guard =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      tell(e.message);
    }
  };
async function save(fn) {
  s = await update(fn, s.settings.revision);
  render();
}
function bar(value, max) {
  const p = max ? (Number(value) * 100) / Number(max) : 0;
  return (
    '<div class="bar"><i style="width:' +
    Math.min(100, p) +
    "%;background:" +
    (p >= 100 ? "#cb5254" : p >= 80 ? "#cb972a" : "var(--accent)") +
    '"></i></div>'
  );
}
function progress(id, t) {
  const b = s.budgets.find((x) => x.categoryId === id),
    v = id ? t.cats[id] || 0n : t.expense;
  return (
    '<div class="line"><span>' +
    esc(id ? name(id) : Number(d.date.slice(5, 7)) + " 月已花") +
    "</span><b>" +
    money(v) +
    (b ? " / " + money(b.amount) : "") +
    "</b></div>" +
    (b ? bar(v, b.amount) + "<small>已用 " + Math.round((Number(v) * 100) / b.amount) + "%</small>" : "")
  );
}
function entry() {
  const t = totals(s, d.date.slice(0, 7));
  const active = sorted(s.accounts).filter((x) => !x.archived || [d.accountId, d.toAccountId].includes(x.id));
  const cats = sorted(s.categories)
    .filter((c) => c.kind === d.type && (!c.archived || c.id === d.categoryId))
    .sort((a, b) => b.useCount - a.useCount);
  return (
    "<section>" +
    progress(null, t) +
    (d.categoryId && s.budgets.some((b) => b.categoryId === d.categoryId) ? progress(d.categoryId, t) : "") +
    "</section>" +
    backupRow() +
    "<section>" +
    (edit
      ? '<h2 class="line">編輯明細<span>' +
        btn("刪除這筆", "del", edit, "danger") +
        btn("取消", "cancel") +
        "</span></h2>"
      : "") +
    '<div class="row">' +
    Object.entries(kinds)
      .map(([v, k]) => btn(k, "kind", v, d.type === v ? "on" : ""))
      .join("") +
    '</div><div class="amount">＄ ' +
    esc(d.expression || "0") +
    "</div>" +
    (d.type === "transfer"
      ? ""
      : '<div class="cats">' +
        (more || cats.length <= 8 ? cats : cats.slice(0, 7))
          .map((c) => btn(c.icon + " " + c.name, "cat", c.id, d.categoryId === c.id ? "on" : ""))
          .join("") +
        (!more && cats.length > 8 ? btn("⋯ 更多", "more") : "") +
        "</div>") +
    '<div class="row"><label>' +
    (d.type === "transfer" ? "轉出帳戶" : "帳戶") +
    '<select id="accountId">' +
    options(active, d.accountId) +
    "</select></label>" +
    (d.type === "transfer"
      ? '<label>轉入帳戶<select id="toAccountId"><option value="">請選擇</option>' +
        options(
          active.filter((x) => x.id !== d.accountId),
          d.toAccountId,
        ) +
        "</select></label>"
      : "") +
    '<label>日期<input type="date" id="date" value="' +
    esc(d.date) +
    '"></label></div><label>備註<input id="note" placeholder="選填" value="' +
    esc(d.note) +
    '"></label><div class="keys">' +
    ["7", "8", "9", "⌫", "4", "5", "6", "+", "1", "2", "3", "−", "00", "0", "清除", "✓"]
      .map((v) => btn(v, "key", v, v === "✓" ? "save" : ""))
      .join("") +
    "</div></section>"
  );
}
function backupRow() {
  if (!drive.due(s)) return "";
  const last = drive.lastBackup(),
    err = drive.lastError(),
    days = last ? Math.floor((Date.now() - last) / 86400000) : -1,
    when = days < 0 ? "尚未備份過" : days < 1 ? "上次不到 1 天前" : "上次 " + days + " 天前";
  return (
    '<div class="backup-row' +
    (drive.overdue() ? " warn" : "") +
    '" role="status"><span>' +
    esc(err ? "備份失敗：" + err : "📤 該備份了・" + when) +
    "</span>" +
    (navigator.onLine
      ? btn(err ? "重試" : "備份", "backupNow", "", "save")
      : "<button disabled>離線中，連上網路再備份</button>") +
    "</div>"
  );
}
function shift(m, n) {
  const [y, k] = m.split("-").map(Number);
  return today(new Date(y, k - 1 + n, 1)).slice(0, 7);
}
const monthNav = () =>
  '<div class="line">' + btn("‹", "month", "-1") + "<b>" + month + "</b>" + btn("›", "month", "1") + "</div>";
function rows() {
  const all = s.transactions
    .filter((t) => !t.deletedAt && t.date.startsWith(month) && t.note.includes(search))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const sums = {};
  for (const t of all) sums[t.date] = (sums[t.date] || 0n) + (t.type === "expense" ? BigInt(t.amount) : 0n);
  let date = "";
  return (
    all
      .slice(0, limit)
      .map((t) => {
        const h =
          t.date === date
            ? ""
            : "<h2>" +
              t.date +
              "（" +
              "日一二三四五六"[new Date(t.date + "T12:00:00").getDay()] +
              "） · 支出 " +
              money(sums[t.date]) +
              "</h2>";
        date = t.date;
        return (
          h +
          '<div class="item">' +
          btn(
            (t.type === "transfer"
              ? "⇄ 轉帳"
              : (s.categories.find((c) => c.id === t.categoryId)?.icon || "") + " " + name(t.categoryId)) +
              " · " +
              name(t.accountId) +
              (t.toAccountId ? " → " + name(t.toAccountId) : "") +
              "　" +
              { expense: "−", income: "+", transfer: "" }[t.type] +
              money(t.amount) +
              " " +
              t.note,
            "edit",
            t.id,
          ) +
          btn("刪除", "del", t.id, "swipe-del") +
          "</div>"
        );
      })
      .join("") + (all.length > limit ? btn("更多明細", "next") : "") || "<p>本月沒有符合的明細。</p>"
  );
}
function categoryChart(t) {
  const budgets = new Map(s.budgets.filter((b) => b.categoryId).map((b) => [b.categoryId, BigInt(b.amount)]));
  const ids = [...new Set([...Object.keys(t.cats), ...budgets.keys()])].sort((a, b) =>
    Number((t.cats[b] || 0n) - (t.cats[a] || 0n)),
  );
  const max = ids.reduce((m, id) => Math.max(m, Number(t.cats[id] || 0n), Number(budgets.get(id) || 0n)), 1);
  return (
    ids
      .map((id) => {
        const spent = t.cats[id] || 0n,
          cap = budgets.get(id);
        const marker = cap
          ? '<i class="budget-line" style="left:' + (Number(cap) * 100) / max + '%"></i>'
          : "";
        return (
          '<p class="line">' +
          esc(name(id)) +
          "<b>" +
          money(spent) +
          '</b></p><div class="chart-track"><i class="chart-fill" style="width:' +
          (Number(spent) * 100) / max +
          '%"></i>' +
          marker +
          "</div>" +
          (cap ? "<small>預算線 " + money(cap) + "</small>" : "")
        );
      })
      .join("") || "<p>本月尚無分類支出。</p>"
  );
}
function stats() {
  const t = totals(s, month),
    p = totals(s, shift(month, -1));
  return (
    monthNav() +
    "<section>" +
    [
      ["expense", "支出"],
      ["income", "收入"],
      ["net", "結餘"],
    ]
      .map(
        ([k, label]) =>
          '<p class="line"><b>' +
          label +
          " " +
          money(t[k]) +
          "</b><small>較上月 " +
          money(t[k] - p[k]) +
          "</small></p>",
      )
      .join("") +
    "</section><section><h2>分類支出</h2>" +
    categoryChart(t) +
    "</section><section><h2>帳戶餘額</h2>" +
    s.accounts
      .map((a) => '<p class="line">' + esc(a.name) + "<b>" + money(t.balances[a.id]) + "</b></p>")
      .join("") +
    "</section>"
  );
}
function management(k) {
  return (
    sorted(s[k])
      .map(
        (x) =>
          "<div>" +
          esc((x.icon || "") + " " + x.name + (x.archived ? "（封存）" : "")) +
          btn("編輯", "manage", x.id) +
          btn("↑", "up", x.id) +
          btn(x.archived ? "啟用" : "封存", "archive", x.id) +
          "</div>",
      )
      .join("") + btn("新增", "manage", k)
  );
}
function settings() {
  const group = (n, b) => "<details><summary>" + n + "</summary>" + b + "</details>";
  return (
    group("帳戶管理", management("accounts")) +
    group("分類管理", management("categories")) +
    group(
      "每月預算",
      '<select id="budgetCat"><option value="">每月總預算</option>' +
        options(
          s.categories.filter((c) => c.kind === "expense" && !c.archived),
          "",
        ) +
        "</select>" +
        btn("設定金額", "budget") +
        s.budgets
          .map((b) => "<p>" + esc(name(b.categoryId) || "每月總預算") + " " + money(b.amount) + "</p>")
          .join(""),
    ) +
    group(
      "匯出與還原",
      btn("下載 CSV", "csv") +
        btn("下載 JSON", "json") +
        btn("分享 JSON", "share") +
        '<label>匯入 JSON<input type="file" id="import" accept=".json,application/json"></label>' +
        "<h2>還原前快照</h2><p><small>每次還原前自動保存，保留最近 3 份。</small></p>" +
        (snaps
          .map(
            (x) =>
              '<p class="line">' +
              esc(
                new Date(x.at).toLocaleString("zh-TW") +
                  "・" +
                  x.ledger.transactions.filter((t) => !t.deletedAt).length +
                  " 筆",
              ) +
              btn("回復", "snapshot", x.id) +
              "</p>",
          )
          .join("") || "<p>目前沒有快照。</p>"),
    ) +
    group(
      "Google Drive 備份",
      "<p>" +
        esc(drive.status()) +
        "</p>" +
        btn("連結／重新授權", "connect") +
        btn("立即備份", "backup") +
        btn("從 Drive 還原", "remote"),
    ) +
    group(
      "最近刪除",
      s.transactions
        .filter((t) => t.deletedAt)
        .map(
          (t) =>
            "<p>" +
            esc(t.date + " " + name(t.categoryId) + " " + money(t.amount) + " " + t.note) +
            btn("還原", "recover", t.id) +
            "</p>",
        )
        .join("") || "<p>沒有已刪除的帳。</p>",
    ) +
    group("關於", "<p>輕記帳 " + VERSION + ' · <a href="./CHANGELOG.md">更新紀錄</a></p>')
  );
}
function render() {
  main.innerHTML =
    (page ? "<h1>" + pages[page] + "</h1>" : "") +
    [
      entry,
      () =>
        monthNav() +
        '<label>搜尋備註<input id="search" value="' +
        esc(search) +
        '"></label><section id="rows">' +
        rows() +
        "</section>",
      stats,
      settings,
    ][page]();
  $("nav").innerHTML = pages.map((p, i) => btn(p, "page", i, page === i ? "on" : "")).join("");
}
function download(data, type, file) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const json = () => JSON.stringify(s, null, 2);
// 通用對話框：回傳 { value, data }；按取消或 Esc 時 value 為空字串。
function dialog(title, body, okLabel) {
  return new Promise((resolve) => {
    const box = document.createElement("dialog");
    box.innerHTML =
      '<form method="dialog"><h2>' +
      esc(title) +
      "</h2>" +
      body +
      '<div class="row"><button value="" formnovalidate>取消</button>' +
      (okLabel ? '<button value="ok" class="save">' + esc(okLabel) + "</button>" : "") +
      "</div></form>";
    document.body.append(box);
    box.addEventListener("close", () => {
      const value = box.returnValue,
        data = new FormData(box.querySelector("form"));
      box.remove();
      resolve({ value, data });
    });
    box.showModal();
  });
}
async function loadSnaps() {
  snaps = await snapshots();
}
async function restore(raw) {
  const candidate = validate(JSON.parse(raw)),
    live = candidate.transactions.filter((t) => !t.deletedAt),
    dates = live.map((t) => t.date).sort(),
    rev = s.settings.revision;
  const { value } = await dialog(
    "還原預覽",
    "<p>" +
      live.length +
      " 筆帳、" +
      candidate.accounts.length +
      " 個帳戶，日期 " +
      esc(dates.length ? dates[0] + " 至 " + dates.at(-1) : "無") +
      "。</p><p><small>覆蓋前會自動把目前的帳存成「還原前快照」。選錯的話，到設定 → 匯出與還原 → 還原前快照，就能回復。</small></p>",
    "覆蓋目前帳本",
  );
  if (value !== "ok") return;
  s = await update(() => structuredClone(candidate), rev, { snapshot: true });
  await loadSnaps();
  edit = null;
  d = fresh();
  render();
  tell("已還原帳本");
}
async function form(k, existing) {
  const x = existing || {},
    acc = k === "accounts",
    body = acc
      ? '<label>名稱<input name="name" required maxlength="30" value="' +
        esc(x.name) +
        '"></label><label>類型<select name="type">' +
        [
          ["cash", "現金"],
          ["bank", "銀行"],
          ["credit", "信用卡"],
        ]
          .map(
            ([v, l]) =>
              '<option value="' +
              v +
              '"' +
              ((x.type || "cash") === v ? " selected" : "") +
              ">" +
              l +
              "</option>",
          )
          .join("") +
        '</select></label><label>期初餘額<input name="opening" inputmode="numeric" pattern="[0-9]*" maxlength="15" value="' +
        Math.abs(x.openingBalance || 0) +
        '"></label><label class="check"><input type="checkbox" name="debt"' +
        ((x.openingBalance || 0) < 0 ? " checked" : "") +
        ">這是欠款（例如信用卡未繳金額）</label>"
      : '<label>名稱<input name="name" required maxlength="20" value="' +
        esc(x.name) +
        '"></label><label>種類<select name="kind"' +
        (existing ? " disabled" : "") +
        ">" +
        [
          ["expense", "支出"],
          ["income", "收入"],
        ]
          .map(
            ([v, l]) =>
              '<option value="' +
              v +
              '"' +
              ((x.kind || "expense") === v ? " selected" : "") +
              ">" +
              l +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        (existing ? "<small>已建立的分類不能改種類。</small>" : "") +
        '<label>圖示（一個 emoji）<input name="icon" required maxlength="8" value="' +
        esc(x.icon || "▫️") +
        '"></label>';
  const { value, data } = await dialog((existing ? "編輯" : "新增") + (acc ? "帳戶" : "分類"), body, "儲存");
  if (value !== "ok") return null;
  const out = { name: String(data.get("name")).trim() };
  if (!out.name) throw Error("請輸入名稱");
  if (acc) {
    const raw = String(data.get("opening") || "0").trim() || "0";
    if (!/^\d{1,15}$/.test(raw)) throw Error("期初餘額請輸入整數");
    out.type = data.get("type");
    out.openingBalance = Number(raw) * (data.get("debt") ? -1 : 1);
  } else {
    out.kind = existing ? x.kind : data.get("kind");
    out.icon = String(data.get("icon")).trim() || "▫️";
  }
  return out;
}
document.addEventListener("input", (e) => {
  const { id, value } = e.target;
  if (id === "search") {
    search = value;
    limit = 60;
    $("#rows").innerHTML = rows();
  } else if (id in d) {
    d[id] = value;
    if (id === "accountId" && d.toAccountId === value) d.toAccountId = "";
    if (id === "accountId" || id === "date") render();
  }
});
document.addEventListener(
  "change",
  guard(async (e) => {
    if (e.target.id === "import" && e.target.files[0]) {
      const file = e.target.files[0];
      e.target.value = "";
      await restore(await file.text());
    }
  }),
);
async function record() {
  const v = amount(d.expression),
    old = s.transactions.find((t) => t.id === edit),
    time = now(),
    t = {
      id: edit || uid(),
      type: d.type,
      amount: v,
      categoryId: d.type === "transfer" ? null : d.categoryId,
      accountId: d.accountId,
      toAccountId: d.type === "transfer" ? d.toAccountId : null,
      date: d.date,
      note: d.note,
      createdAt: old?.createdAt || time,
      updatedAt: time,
      deletedAt: null,
    };
  if (!t.accountId || (!t.categoryId && t.type !== "transfer")) throw Error("請選擇帳戶與分類");
  if (t.type === "transfer" && (!t.toAccountId || t.toAccountId === t.accountId))
    throw Error("請選擇不同的轉入帳戶");
  await save((x) => {
    if (old) x.transactions[x.transactions.findIndex((r) => r.id === edit)] = t;
    else x.transactions.push(t);
    if (t.categoryId) {
      x.settings.lastAccountByCategory[t.categoryId] = t.accountId;
      x.categories.find((c) => c.id === t.categoryId).useCount++;
    }
  });
  page = edit ? 1 : 0;
  edit = null;
  d = fresh();
  render();
  tell("已記 " + (name(t.categoryId) || "轉帳") + " " + money(v), async () => {
    await save((x) => {
      const i = x.transactions.findIndex((r) => r.id === t.id);
      if (x.transactions[i].updatedAt !== time) throw Error("這筆帳已變更");
      if (old) x.transactions[i] = old;
      else x.transactions[i].deletedAt = now();
    });
    tell("已復原");
  });
}
async function manage(action, v) {
  const k = v === "accounts" || s.accounts.some((x) => x.id === v) ? "accounts" : "categories",
    existing = s[k].find((x) => x.id === v),
    x = structuredClone(existing || { id: uid(), archived: false, sortOrder: s[k].length });
  if (action === "up") {
    const order = sorted(s[k]),
      i = order.findIndex((x) => x.id === v);
    if (i < 1) return;
    [order[i], order[i - 1]] = [order[i - 1], order[i]];
    await save((z) => z[k].forEach((a) => (a.sortOrder = order.findIndex((b) => b.id === a.id))));
    return;
  }
  if (action === "archive") x.archived = !x.archived;
  else {
    const values = await form(k, existing);
    if (!values) return;
    Object.assign(x, values);
    if (k === "accounts") {
      x.createdAt = x.createdAt || now();
      x.updatedAt = now();
    } else x.useCount = x.useCount || 0;
  }
  await save((z) => {
    if (existing)
      Object.assign(
        z[k].find((a) => a.id === v),
        x,
      );
    else z[k].push(x);
  });
  if (!edit) d = fresh();
}
document.addEventListener(
  "click",
  guard(async (e) => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const { a, v } = b.dataset;
    switch (a) {
      case "page":
        page = Number(v);
        if (page === 3) await loadSnaps();
        break;
      case "kind":
        d.type = v;
        d.categoryId = "";
        more = false;
        break;
      case "more":
        more = true;
        break;
      case "cat":
        d.categoryId = v;
        const last = s.settings.lastAccountByCategory[v];
        if (s.accounts.some((x) => x.id === last && !x.archived)) d.accountId = last;
        break;
      case "key":
        if (v === "✓") {
          await record();
          return;
        }
        d.expression =
          v === "清除"
            ? ""
            : v === "⌫"
              ? d.expression.slice(0, -1)
              : (d.expression + (v === "−" ? "-" : v)).slice(0, 100);
        break;
      case "month":
        month = shift(month, Number(v));
        limit = 60;
        break;
      case "next":
        limit += 60;
        break;
      case "edit": {
        if (b.parentElement.classList.contains("open")) {
          b.parentElement.classList.remove("open");
          return;
        }
        const t = s.transactions.find((t) => t.id === v);
        d = { ...t, expression: String(t.amount) };
        edit = v;
        page = 0;
        more = true;
        break;
      }
      case "cancel":
        edit = null;
        d = fresh();
        page = 1;
        break;
      case "del":
      case "recover": {
        const mark = (deleted) =>
          save((z) => {
            const t = z.transactions.find((x) => x.id === v);
            t.deletedAt = deleted ? now() : null;
            t.updatedAt = now();
          });
        if (a === "del" && edit === v) {
          edit = null;
          d = fresh();
          page = 1;
        }
        await mark(a === "del");
        if (a === "del")
          tell("已刪除", async () => {
            await mark(false);
            tell("已復原");
          });
        else tell("已還原");
        return;
      }
      case "snapshot": {
        const x = snaps.find((x) => x.id === v);
        if (x) await restore(JSON.stringify(x.ledger));
        return;
      }
      case "backupNow":
        try {
          await drive.backupNow(s);
          tell("備份完成");
        } finally {
          render();
        }
        return;
      case "manage":
      case "archive":
      case "up":
        await manage(a, v);
        return;
      case "budget": {
        const id = $("#budgetCat").value || null,
          budget = s.budgets.find((b) => b.categoryId === id),
          raw = prompt("每月預算（輸入 0 取消）", String(budget?.amount || 0));
        if (raw === null) return;
        const val = raw === "0" ? 0 : amount(raw);
        await save((z) => {
          z.budgets = z.budgets.filter((b) => b.categoryId !== id);
          if (val) z.budgets.push({ id: budget?.id || uid(), categoryId: id, amount: val });
        });
        return;
      }
      case "csv":
        download(csv(s), "text/csv;charset=utf-8", "輕記帳.csv");
        return;
      case "json":
        download(json(), "application/json", "輕記帳-" + uid() + ".json");
        return;
      case "share": {
        const file = new File([json()], "輕記帳.json", { type: "application/json" });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
        else download(json(), "application/json", file.name);
        return;
      }
      case "connect":
        await drive.connect();
        break;
      case "backup":
        await drive.backup(s);
        tell("備份完成");
        break;
      case "remote": {
        const files = await drive.list();
        if (!files.length) throw Error("沒有備份");
        const { value } = await dialog(
          "從 Google Drive 還原",
          '<p><small>選一份備份，下一步會先顯示預覽。</small></p><div class="pick">' +
            files
              .map(
                (f) =>
                  '<button value="' +
                  esc(f.id) +
                  '">' +
                  esc(new Date(f.createdTime).toLocaleString("zh-TW")) +
                  "</button>",
              )
              .join("") +
            "</div>",
        );
        if (value) await restore(await drive.read(value));
        return;
      }
      default:
        return;
    }
    render();
  }),
);
// 明細往左滑：露出刪除按鈕（不直接刪除）；往右滑或點該列收起。
let touch;
main.addEventListener(
  "touchstart",
  (e) => {
    const item = e.target.closest(".item");
    touch = item && [item, e.touches[0].clientX, e.touches[0].clientY];
  },
  { passive: true },
);
main.addEventListener("touchend", (e) => {
  if (!touch) return;
  const [item, x, y] = touch,
    dx = x - e.changedTouches[0].clientX,
    dy = Math.abs(y - e.changedTouches[0].clientY);
  touch = null;
  if (dy > 40) return;
  if (dx > 60) {
    for (const o of main.querySelectorAll(".item.open")) if (o !== item) o.classList.remove("open");
    item.classList.add("open");
  } else if (dx < -40) item.classList.remove("open");
});
addEventListener("online", () => page === 0 && render());
addEventListener("offline", () => page === 0 && render());
async function foreground() {
  s = await update();
  drive.preload();
  await drive.auto(s);
  render();
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) guard(foreground)();
});
render();
guard(foreground)();
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) {
  const r = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  function offer() {
    if (!r.waiting || !navigator.serviceWorker.controller) return;
    $("#update").innerHTML = "<button>有新版本，點此更新</button>";
    $("#update button").onclick = () => {
      navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
      r.waiting.postMessage("activate");
    };
  }
  offer();
  r.onupdatefound = () => {
    const w = r.installing;
    w.onstatechange = offer;
  };
  r.update().catch(() => {});
}
