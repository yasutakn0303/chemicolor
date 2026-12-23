// ================= ランキング＆報酬 =================
const SAVE_KEY = APP.saveKey;
// 予備（-bak）：起動のたびに、読めた記録の写しを残す。本体が読めない・ないときは予備から戻し、読めなかった中身は -broken に残す
const BAK_KEY = SAVE_KEY + "-bak";
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
const parseSave = raw => { try { const o = JSON.parse(raw); return o && o.players ? o : null; } catch (e) { return null; } };
let lastRaw = lsGet(SAVE_KEY);   // この画面が最後に読み書きした中身（ちがっていれば、ほかの画面が書きこんだ）
let S = parseSave(lastRaw);
if (S) lsSet(BAK_KEY, lastRaw);
else { if (lastRaw) lsSet(SAVE_KEY + "-broken", lastRaw); S = parseSave(lsGet(BAK_KEY)) || {players:{}, rank:{}, cur:null}; }
S.rank = S.rank || {};
const P = () => S.players[S.cur];
// ほかのタブ・画面が書いた記録を取りこむ（古い画面が、あとから登録した人の記録を消さないように）。
// keep：この画面のほうが新しいプレイヤー（保存の直前は、今遊んでいる人）
function syncS(keep) {
  const raw = lsGet(SAVE_KEY); if (!raw || raw === lastRaw) return;
  const o = parseSave(raw); if (!o) return;
  lastRaw = raw;
  Object.entries(o.players).forEach(([n, q]) => { const p = S.players[n];
    if (!p) S.players[n] = q;
    else if (n !== keep) { Object.keys(p).forEach(k => delete p[k]); Object.assign(p, q); } });   // 中身だけ入れかえる（開いている画面の p もそのまま使える）
  Object.entries(o.rank || {}).forEach(([id, L]) => { const seen = new Set();
    S.rank[id] = [...(S.rank[id] || []), ...L].filter(e => { const k = `${e.n}|${e.s}|${e.d}`; return !seen.has(k) && seen.add(k); }).sort((a, b) => b.s - a.s).slice(0, 30); });
}
let saveWarned = false;
function saveS() {
  syncS(S.cur); const raw = JSON.stringify(S);
  if (lsSet(SAVE_KEY, raw)) { lastRaw = raw; return; }
  if (saveWarned) return; saveWarned = true;   // 保存できない端末・設定では、だまって消えないように1回だけ知らせる
  const d = document.createElement("div"); d.className = "btoast"; d.textContent = "⚠️ この端末では記録を保存できません（空き容量・プライベートブラウズを確かめてね）";
  document.body.appendChild(d); setTimeout(() => d.remove(), 8000);
}
// ほかのタブが保存したとき・この画面にもどったときに、最新の記録にそろえる
addEventListener("storage", e => { if (e.key === SAVE_KEY) syncS(); });
const onShow = () => { if (document.visibilityState !== "visible") return; if (lsGet(SAVE_KEY)) syncS(); else if (Object.keys(S.players).length) saveS(); };
document.addEventListener("visibilitychange", onShow); addEventListener("pageshow", onShow);

// --- 以前の「有機版」（別ファイル）の記録を、総合版に一度だけ引き継ぐ（元の記録は消さない）
(function mergeOrganic() {
  if (S.mergedOrg) return;
  Object.values(S.players).forEach(p => { if (p.inv && !p.started) p.started = {inorg:1}; });
  let O = null; try { O = JSON.parse(localStorage.getItem("chemicolor-organic-v1")); } catch (e) {}
  S.mergedOrg = 1;
  if (O && O.players) {
    const add = (a, b) => { Object.entries(b || {}).forEach(([k, v]) => a[k] = (a[k] || 0) + v); return a; };
    for (const [n, q] of Object.entries(O.players)) {
      if (q.inv && !q.started) q.started = {org:1};
      const p = S.players[n];
      if (!p) { S.players[n] = q; continue; }
      ["coins", "xp", "plays", "earned"].forEach(k => p[k] = (p[k] || 0) + (q[k] || 0));
      p.streak = Math.max(p.streak || 0, q.streak || 0);
      p.badges = {...q.badges, ...p.badges}; p.best = p.best || {};
      Object.entries(q.best || {}).forEach(([k, v]) => p.best[k] = Math.max(p.best[k] || 0, v));
      if (q.inv) { p.inv = add(p.inv || {}, q.inv); p.made = add(p.made || {}, q.made); p.recipes = {...q.recipes, ...p.recipes}; p.started = {...q.started, ...p.started}; }
    }
    Object.entries(O.rank || {}).forEach(([id, L]) => S.rank[id] = [...(S.rank[id] || []), ...L].sort((a, b) => b.s - a.s).slice(0, 30));
  }
  saveS();
})();
// --- 分野（#org などの URL で指定できる。前回の分野を覚えておく）
if (FIELD_OF[location.hash.slice(1)]) S.field = location.hash.slice(1);
setField(S.field);
// 合成ラボ・ガチャは「無機・有機」共通のページ。開いている分野（ラボの分野）はメニューの分野とは別に覚える
const labFieldId = () => FIELD.hasLab ? FIELD.id : FIELD_OF[S.labField] && FIELD_OF[S.labField].hasLab ? S.labField : LAB_FIELDS[0].id;
const toLabField = () => { const id = labFieldId(); if (FIELD.id !== id) setField(id); S.labField = id; };
const toMenu = () => { slot = {}; setField(S.field); menu(); };
// ラボ・ガチャの上の「無機｜有機」タブ
const labFieldTabs = (p, key) => `<div class="ltabs">${LAB_FIELDS.map(f => `<button data-${key}="${f.id}" class="${f === FIELD ? "on" : ""}">${f.em} ${f.name}<small>${fieldDone(p, f)}/${f.RECIPES.length}</small></button>`).join("")}</div>`;

// --- 合言葉（4けた）。この端末に保存するのはハッシュだけ
const pinHash = (name, pin) => { let h = 2166136261; for (const c of `chemicolor|${name}|${pin}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const isReg = n => !!(S.players[n] && S.players[n].pin);
// クラス全体のランキングの送り先（未設定）。サーバーを決めたら submit / fetch を実装する
const CLASS_RANK = null;
// 合言葉を忘れたとき：先生用コード（build.py の TEACHER_CODE_SHA256）を入れると、合言葉を決め直せる
const TEACHER_HASH = "/*TEACHER_HASH*/";
// お試しセット：教員用コード（playtime.js の isStaff）を入れた端末では、各プレイヤーに1回だけ渡す
const TRIAL_GIFT = {mats:5, coins:2500};
function staffGift(p) {
  if (!isStaff() || p.trialGift) return false;
  ensureInv(p); new Set(LAB_FIELDS.flatMap(F => F.MATS.map(x => x.k))).forEach(k => { p.inv[k] = (p.inv[k] || 0) + TRIAL_GIFT.mats; });   // 無機・有機で同じ素材は1回だけ
  p.coins += TRIAL_GIFT.coins; p.trialGift = today(); saveS(); return true;
}
function giftToast() {
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box"><div style="font-size:40px">🎁</div><div style="font-weight:900">先生用のお試しセット</div>
    <div style="font-size:13px;margin:6px 0">全部の素材を ${TRIAL_GIFT.mats} 個ずつ＋🪙${TRIAL_GIFT.coins} を受け取りました</div><button class="btn" id="gtOk">OK</button></div>`;
  document.body.appendChild(m); bell([1046, 1318, 1568]); m.querySelector("#gtOk").onclick = () => { m.remove(); menu(); };
}
async function sha256(t) {
  if (!(window.crypto && crypto.subtle)) return "";
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const lvOfXp = xp => Math.floor(Math.sqrt(xp / 300)) + 1;
const xpFor = lv => (lv - 1) * (lv - 1) * 300;
let pts = 0, runMax = 0;

function newPlayer(name, pin) {
  S.players[name] = S.players[name] || {coins:0, xp:0, plays:0, badges:{}, best:{}, streak:0, lastDay:"", earned:0};
  if (pin) S.players[name].pin = pinHash(name, pin);
  ensureInv(S.players[name]);
  S.cur = name; saveS();
}

// --- スコア計算：基本点 × レベル倍率 ＋ 残り時間ボーナス ＋ コンボボーナス
function addPts(lv, LIMIT, t0) {
  if (AUTO) return;
  const remain = Math.max(0, LIMIT - (performance.now() - t0)) / LIMIT;
  const p = Math.round(100 * ({1:1, 2:1.2, 3:1.5}[lv]) + remain * 100 + (combo - 1) * 20);
  pts += p; runMax = Math.max(runMax, combo);
  const h = $("hud"); if (h) h.textContent = pts.toLocaleString() + " pt";
  const card = $("card") || $("sc"); if (!card) return;
  const r = card.getBoundingClientRect(), d = document.createElement("div");
  d.className = "ptsf"; d.textContent = "+" + p; d.style.left = r.left + r.width / 2 + "px"; d.style.top = r.top + 30 + "px";
  document.body.appendChild(d); setTimeout(() => d.remove(), 1000);
}
function hudOn() {
  if (!$("hud")) $("homeBtn").insertAdjacentHTML("beforebegin", `<span class="hud" id="hud"></span>`);
  $("hud").textContent = AUTO ? "" : "0 pt";
}

// --- バッジ（cat：マイページでの見出し）。test があるものは、記録を見て自動で判定する（autoBadges）
//     test がないものは、クリアした瞬間の出来事で判定する（finishRun など）
const madeN = p => Object.keys(p.made || {}).length;
const fieldUnits = id => p => FIELD_OF[id].CH.every(c => p.best[c.id]);
const fieldComp = id => p => FIELD_OF[id].RECIPES.every(r => p.recipes && p.recipes[r.id]);
const BADGES = [
  // プレイ
  {cat:"プレイ", id:"first",   e:"🌱", nm:"はじめの一歩",   tx:"初めてクリア"},
  {cat:"プレイ", id:"plays10", e:"🎮", nm:"常連さん",       tx:"10回プレイ",   test:p => p.plays >= 10},
  {cat:"プレイ", id:"plays30", e:"🕹️", nm:"化学好き",       tx:"30回プレイ",   test:p => p.plays >= 30},
  {cat:"プレイ", id:"plays100",e:"👹", nm:"化学の鬼",       tx:"100回プレイ",  test:p => p.plays >= 100},
  {cat:"プレイ", id:"lv5",     e:"⭐", nm:"Lv.5到達",       tx:"レベル5になる",  test:p => lvOfXp(p.xp) >= 5},
  {cat:"プレイ", id:"lv10",    e:"🌟", nm:"Lv.10到達",      tx:"レベル10になる", test:p => lvOfXp(p.xp) >= 10},
  {cat:"プレイ", id:"lv20",    e:"💫", nm:"Lv.20到達",      tx:"レベル20になる", test:p => lvOfXp(p.xp) >= 20},
  {cat:"プレイ", id:"streak3", e:"📅", nm:"3日連続",        tx:"3日連続ログイン",  test:p => p.streak >= 3},
  {cat:"プレイ", id:"streak7", e:"🗓️", nm:"1週間皆勤",      tx:"7日連続ログイン",  test:p => p.streak >= 7},
  {cat:"プレイ", id:"streak14",e:"📆", nm:"2週間皆勤",      tx:"14日連続ログイン", test:p => p.streak >= 14},
  {cat:"プレイ", id:"streak30",e:"🏆", nm:"30日皆勤",       tx:"30日連続ログイン", test:p => p.streak >= 30},
  // 記録
  {cat:"記録", id:"perfect", e:"👑", nm:"パーフェクト",   tx:"全問正解する"},
  {cat:"記録", id:"combo5",  e:"⚡", nm:"5コンボ",        tx:"5問連続正解"},
  {cat:"記録", id:"combo10", e:"🔥", nm:"コンボマスター", tx:"10問連続正解"},
  {cat:"記録", id:"score2k", e:"💯", nm:"2000点突破",     tx:"1回で2000点以上"},
  {cat:"記録", id:"score25", e:"🚀", nm:"2500点突破",     tx:"1回で2500点以上"},
  {cat:"記録", id:"sRank10", e:"🎯", nm:"Sランク10回",    tx:"Sランクを10回とる", test:p => (p.sCount || 0) >= 10},
  {cat:"記録", id:"sRank50", e:"🏹", nm:"Sランク50回",    tx:"Sランクを50回とる", test:p => (p.sCount || 0) >= 50},
  {cat:"記録", id:"sUnits8", e:"🎖️", nm:"Sランクコレクター", tx:"8つの単元でSランク", test:p => Object.keys(p.sUnits || {}).length >= 8},
  {cat:"記録", id:"top1",    e:"🥇", nm:"ランキング1位",  tx:"どれかの単元で1位"},
  {cat:"記録", id:"all",     e:"🗺️", nm:"全単元制覇",     tx:"どれかの分野の全単元をクリア", test:p => FIELDS.some(f => fieldUnits(f.id)(p))},
  {cat:"記録", id:"allInorg",e:"🧪", nm:"無機の旅人",     tx:"無機の全単元をクリア",   test:fieldUnits("inorg")},
  {cat:"記録", id:"allOrg",  e:"⚗️", nm:"有機の旅人",     tx:"有機の全単元をクリア",   test:fieldUnits("org")},
  {cat:"記録", id:"allPoly", e:"🧬", nm:"高分子の旅人",   tx:"高分子の全単元をクリア", test:fieldUnits("poly")},
  {cat:"記録", id:"allField",e:"🌍", nm:"3分野制覇",      tx:"無機・有機・高分子の全単元をクリア", test:p => FIELDS.every(f => fieldUnits(f.id)(p))},
  // コイン・ガチャ
  {cat:"コイン・ガチャ", id:"rich",    e:"🪙", nm:"コイン長者",   tx:"合計1000コイン獲得",  test:p => p.earned >= 1000},
  {cat:"コイン・ガチャ", id:"rich5k",  e:"💰", nm:"大金持ち",     tx:"合計5000コイン獲得",  test:p => p.earned >= 5000},
  {cat:"コイン・ガチャ", id:"rich20k", e:"🤑", nm:"コイン王",     tx:"合計20000コイン獲得", test:p => p.earned >= 20000},
  {cat:"コイン・ガチャ", id:"gacha1",  e:"🎁", nm:"はじめてのガチャ", tx:"ガチャを1回引く",  test:p => (p.pulls || 0) >= 1},
  {cat:"コイン・ガチャ", id:"gacha30", e:"🎰", nm:"ガチャ好き",   tx:"ガチャを30回引く",   test:p => (p.pulls || 0) >= 30},
  {cat:"コイン・ガチャ", id:"gacha100",e:"🎡", nm:"ガチャマスター", tx:"ガチャを100回引く", test:p => (p.pulls || 0) >= 100},
  {cat:"コイン・ガチャ", id:"sr1",     e:"✨", nm:"はじめてのSR", tx:"SR素材を引く",       test:p => (p.srGot || 0) >= 1},
  {cat:"コイン・ガチャ", id:"sr20",    e:"💎", nm:"SRコレクター", tx:"SR素材を20枚引く",   test:p => (p.srGot || 0) >= 20},
  {cat:"コイン・ガチャ", id:"hint1",   e:"🔍", nm:"ヒントで一歩", tx:"レシピのヒントを見る", test:p => (p.hintUsed || 0) >= 1},
  // 合成
  {cat:"合成", id:"craft1",   e:"⚗️", nm:"はじめての合成", tx:"物質を1つ合成"},
  {cat:"合成", id:"craft10",  e:"🧪", nm:"合成マスター",   tx:"10種類の物質を合成",  test:p => madeN(p) >= 10},
  {cat:"合成", id:"craft30",  e:"🔬", nm:"物質ハンター",   tx:"30種類の物質を合成",  test:p => madeN(p) >= 30},
  {cat:"合成", id:"craft80",  e:"📚", nm:"物質博士",       tx:"80種類の物質を合成",  test:p => madeN(p) >= 80},
  {cat:"合成", id:"crafts50", e:"🔁", nm:"合成50回",       tx:"合成を50回する",      test:p => (p.crafts || 0) >= 50},
  {cat:"合成", id:"crafts200",e:"🏭", nm:"合成工場",       tx:"合成を200回する",     test:p => (p.crafts || 0) >= 200},
  {cat:"合成", id:"self10",   e:"💡", nm:"ひらめき",       tx:"ヒントなしで10レシピ発見", test:p => (p.selfFound || 0) >= 10},
  {cat:"合成", id:"self50",   e:"🧠", nm:"ひらめきの天才", tx:"ヒントなしで50レシピ発見", test:p => (p.selfFound || 0) >= 50},
  {cat:"合成", id:"craftAll", e:"🏅", nm:"全レシピ発見",   tx:"無機か有機の全レシピを発見", test:p => LAB_FIELDS.some(f => fieldComp(f.id)(p))},
  {cat:"合成", id:"compInorg",e:"🥉", nm:"無機コンプリート",   tx:"無機の全レシピを発見",   test:fieldComp("inorg")},
  {cat:"合成", id:"compOrg",  e:"🥈", nm:"有機コンプリート",   tx:"有機の全レシピを発見",   test:fieldComp("org")},
  {cat:"合成", id:"compAll",  e:"🌈", nm:"全分野コンプリート", tx:"無機・有機の全レシピを発見", test:p => LAB_FIELDS.every(f => fieldComp(f.id)(p))},
  // 分野ごとの物質（src/data/*-lab.js の LAB_BADGES）
  ...FIELDS.flatMap(f => f.LAB_BADGES.map(b => ({cat:f.name, ...b}))),
];
// 記録から判定できるバッジをまとめてチェック（test(p, r) のように合成したレシピを使うものは合成のときだけ）
function autoBadges() { const p = P(); return unlock(BADGES.filter(b => b.test && b.test.length < 2 && !p.badges[b.id] && b.test(p)).map(b => b.id)); }
function badgeToast(list) {
  if (!list || !list.length) return;
  const d = document.createElement("div"); d.className = "btoast pop";
  d.innerHTML = `🎖️ バッジゲット！<br>${list.map(b => `${b.e} ${b.nm}`).join("<br>")}`;
  document.body.appendChild(d); bell([1318, 1568, 2093], .08); setTimeout(() => d.remove(), 2800);
}
function unlock(ids) { const p = P(), got = []; ids.forEach(id => { if (!p.badges[id]) { p.badges[id] = today(); got.push(BADGES.find(b => b.id === id)); } }); return got; }

// --- ランキング（この端末内）
function addRank(id, score) {
  const L = S.rank[id] = S.rank[id] || [];
  L.push({n:S.cur, s:score, d:today()});
  L.sort((a, b) => b.s - a.s); S.rank[id] = L.slice(0, 30);
  return S.rank[id].findIndex(e => e.n === S.cur && e.s === score) + 1;
}
function totalRank() {   // 今の分野の各単元のベストの合計（登録ユーザーのみ）
  return Object.entries(S.players).filter(([n]) => isReg(n)).map(([n, p]) => ({n, s:CH.reduce((a, c) => a + (p.best[c.id] || 0), 0)})).filter(e => e.s > 0).sort((a, b) => b.s - a.s);
}

// --- 1回分の精算
function finishRun() {
  const p = P(), n = Q.length, r = score === n ? "S" : score / n >= .7 ? "A" : "B";
  const prevBest = p.best[cur.id] || 0, newRec = pts > prevBest;
  if (newRec) p.best[cur.id] = pts;
  const pos = addRank(cur.id, pts);
  const coins = runCoins(pts, r);
  const lv0 = lvOfXp(p.xp);
  p.coins += coins; p.earned += coins; p.xp += pts; p.plays++;
  const ids = ["first"];
  if (r === "S") ids.push("perfect");
  if (runMax >= 5) ids.push("combo5"); if (runMax >= 10) ids.push("combo10");
  if (pts >= 2000) ids.push("score2k"); if (pts >= 2500) ids.push("score25");
  if (r === "S") { p.sCount = (p.sCount || 0) + 1; p.sUnits = {...p.sUnits, [cur.id]: 1}; }
  if (pos === 1) ids.push("top1");
  const mats = dropMats(r);
  const badges = [...unlock(ids), ...autoBadges()];
  saveS();
  return {r, pos, coins, newRec, prevBest, badges, mats, lvUp: lvOfXp(p.xp) > lv0 ? lvOfXp(p.xp) : 0};
}
function rewardPanel(R) {
  const p = P();
  return `<div class="card-share">
      <small>${FIELD.name}｜${cur.no} ${cur.title}｜${esc(S.cur)}</small>
      <div class="s">${pts.toLocaleString()} pt</div>
      <small>${score}/${Q.length}問正解・最大${runMax}コンボ・${today()}</small><br>
      ${R.newRec ? `<span class="newrec">NEW RECORD!</span>` : `<small>自己ベスト ${R.prevBest.toLocaleString()} pt</small>`}
    </div>
    <div class="rw">
      🏆 この端末のランキング <b>${R.pos}位</b>${isReg(S.cur) ? "" : `<small>（合言葉を登録すると表示）</small>`}<br>
      🪙 コイン <b>+${R.coins}</b>（所持 ${p.coins}）<br>
      🧪 素材ドロップ <b>${R.mats.map(m => m.nm).join("・")}</b><br>
      　→ 合成ラボで使おう<br>
      ⭐ EXP <b>+${pts}</b>${R.lvUp ? `　<span style="color:var(--pink);font-weight:900">レベルアップ！ Lv.${R.lvUp}</span>` : ""}
      ${R.badges.length ? `<br>🎖️ 新しいバッジ：${R.badges.map(b => `<b>${b.e}${b.nm}</b>`).join("、")}` : ""}
    </div>
    <div style="font-size:12px;color:var(--sub);font-weight:700">📸 この結果カードをスクショしてTeamsに投稿しよう！</div>`;
}

// --- 結果画面に報酬をはさむ
const _result = result, _swipeResult = swipeResult;
result = function () { _result(); afterRun(); };
swipeResult = function (l) { _swipeResult(l); afterRun(); };
function afterRun() {
  if (AUTO || !S.cur) return;
  const R = finishRun();
  $("res").querySelector(".score")?.remove(); $("res").querySelector(".title-b")?.remove();
  $("res").querySelector("h2").insertAdjacentHTML("afterend", `<div class="title-b pop">${R.r}ランク</div>${rewardPanel(R)}`);
  if (R.badges.length || R.lvUp) bell([1318, 1568, 2093, 2637], .08);
}

// --- 開始時のリセット
const _start = start;
start = function (ch) { pts = 0; runMax = 0; const r = _start(ch); hudOn(); return r; };
const _startSwipe = startSwipe;
startSwipe = function (ch) { pts = 0; runMax = 0; const r = _startSwipe(ch); hudOn(); return r; };

// --- メニュー拡張
const _menu = menu;
menu = function () {
  if (playLocked()) return;
  if (FIELD.id !== S.field && FIELD_OF[S.field]) setField(S.field);   // ラボで分野を切り替えたあとは、メニューの分野にもどす
  if (!S.cur || !S.players[S.cur]) return nameEntry();
  _menu();
  ensureInv(P());
  const p = P(), lv = lvOfXp(p.xp), pr = (p.xp - xpFor(lv)) / (xpFor(lv + 1) - xpFor(lv)) * 100;
  stage.querySelector(".logo").insertAdjacentHTML("beforebegin", `<div class="ftabs">${FIELDS.map(f => { ensureInv(p, f);
      // ラボのある分野はレシピのコンプ率、ない分野（高分子）は単元のクリア数
      const pc = f.hasLab ? Math.floor(fieldDone(p, f) / f.RECIPES.length * 100) : 0, cl = f.CH.filter(c => p.best[c.id]).length;
      return `<button data-f="${f.id}" class="${f === FIELD ? "on" : ""}"><span>${f.em}</span>${f.name}<small>${f.hasLab ? (pc === 100 ? "👑 COMP" : `コンプ ${pc}%`) : `クリア ${cl}/${f.CH.length}`}</small></button>`; }).join("")}</div>`);
  stage.querySelector(".ftabs").insertAdjacentHTML("beforebegin", `<div class="pbar">
      <div class="av">${["🧑‍🔬","⚗️","🧪","🔬","🌟"][Math.min(4, Math.floor((lv - 1) / 2))]}</div>
      <div class="nm2">${esc(S.cur)}<small>Lv.${lv}　次まで ${xpFor(lv + 1) - p.xp} EXP</small><div class="xpb"><i style="width:${pr}%"></i></div></div>
      <div class="coin">🪙 ${p.coins}</div></div>`);
  stage.querySelector(".chs").insertAdjacentHTML("afterend", `<div class="navs">
      <button class="nv" id="nRank"><span class="e">🏆</span>ランキング</button>
      <button class="nv" id="nGacha"><span class="e">🎁</span>素材ガチャ</button>
      <button class="nv" id="nLab"><span class="e">⚗️</span>合成ラボ<small>無機・有機</small></button>
      <button class="nv" id="nMy"><span class="e">🎖️</span>${FIELD.hasLab ? "バッジ・図鑑" : "バッジ"}</button></div>
    ${FIELD.hasLab ? "" : `<div class="note" style="margin-top:8px">🧬 高分子はクイズだけ。クリアすると無機・有機の素材がもらえるよ（合成ラボは無機・有機）</div>`}`);
  stage.querySelectorAll(".ftabs button").forEach(b => b.onclick = () => { setField(b.dataset.f); S.field = FIELD.id; saveS(); slot = {}; recTab = null; menu(); });
  $("nRank").onclick = () => ranking(cur && CH.includes(cur) ? cur.id : "total"); $("nGacha").onclick = gacha; $("nMy").onclick = () => mypage(); $("nLab").onclick = () => lab();
  stage.querySelectorAll(".cc").forEach(b => { const c = CH[+b.dataset.i], s = p.best[c.id]; if (s) { b.querySelector(".best")?.remove(); b.insertAdjacentHTML("afterbegin", `<span class="best">${s.toLocaleString()}pt</span>`); } });
  dailyBonus();
  if (staffGift(p)) giftToast();   // 教員用コードを入れた端末では、各プレイヤーに1回だけお試しセット
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

// ================= プレイヤー登録（ニックネーム＋4けたの合言葉） =================
function nameEntry(msg = "") {
  run++; $("hdr").style.display = "none"; $("tint").style.opacity = 0; syncS();
  const names = Object.keys(S.players);
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <div class="logo pop" style="font-size:32px">ケミカラ！</div>
    ${names.length ? `<h2>だれが遊ぶ？</h2>
      <div class="plist">${names.map(n => `<button class="pl" data-n="${esc(n)}">${isReg(n) ? "🔒" : "👤"} ${esc(n)}</button>`).join("")}</div>
      <div style="font-size:11px;color:var(--sub);margin-top:4px">🔒＝合言葉を登録ずみ</div>` : `<h2>ようこそ！</h2>`}
    <div class="lmsg">${msg}</div>
    <button class="btn" id="login">🔑 ログイン（登録ずみの人）</button>
    <button class="btn sub" id="reg">＋ 新しく登録する</button>
    <button class="hbtn" id="restore" style="margin-top:10px">📦 引き継ぎコードで記録をもどす</button>
    <div style="font-size:11px;color:var(--sub);margin-top:8px">記録はこの端末（このブラウザ）に保存されます。ほかの端末で遊ぶときは引き継ぎコードを使ってね</div>
  </div>`;
  stage.querySelectorAll(".pl").forEach(b => b.onclick = () => pinEntry(b.dataset.n));
  $("reg").onclick = () => regEntry(); $("login").onclick = () => loginEntry(); $("restore").onclick = () => restoreEntry();
}
const pinInput = (id, ph = "4けたの数字") => `<input class="inp pin" id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="${ph}" autocomplete="off">`;
const pinOk = v => /^\d{4}$/.test(v);
function regEntry(msg = "") {
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2>新しく登録</h2>
    <div class="flab">ニックネーム <small>（ランキングに出ます。本名はさけよう）</small></div>
    <input class="inp" id="nmIn" maxlength="8" placeholder="8文字まで" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <div class="flab">合言葉 <small>（4けたの数字。わすれないようにメモ！）</small></div>
    ${pinInput("pin1")}${pinInput("pin2", "もう一度")}
    <div class="lmsg" id="rmsg">${msg}</div>
    <button class="btn" id="ok">登録してはじめる</button>
    <button class="btn sub" id="bk">もどる</button></div>`;
  $("bk").onclick = () => nameEntry();
  $("ok").onclick = () => {
    syncS(); const n = $("nmIn").value.trim().slice(0, 8), a = $("pin1").value, b = $("pin2").value;
    const err = !n ? "ニックネームを入れてね" : S.players[n] ? "その名前はこの端末で使われています" : !pinOk(a) ? "合言葉は4けたの数字にしてね" : a !== b ? "合言葉が一致しません" : "";
    if (err) { $("rmsg").textContent = err; SE.ng(); return; }
    newPlayer(n, a); menu();
  };
}
function pinEntry(n) {
  const reg = isReg(n);
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2>${esc(n)}</h2>
    ${reg ? `<div class="flab">合言葉を入れてね</div>${pinInput("pin1")}`
      : `<div class="flab">合言葉（4けたの数字）を決めよう<br><small>登録するとランキングにのります</small></div>${pinInput("pin1")}${pinInput("pin2", "もう一度")}`}
    <div class="lmsg" id="rmsg"></div>
    <button class="btn" id="ok">${reg ? "はじめる" : "登録してはじめる"}</button>
    ${reg ? `<button class="hbtn" id="forgot" style="margin-top:10px">🔑 合言葉をわすれた</button>` : ""}
    <button class="btn sub" id="bk">もどる</button></div>`;
  $("pin1").focus();
  if (reg) $("forgot").onclick = () => pinReset(n);
  $("bk").onclick = () => nameEntry();
  const go = () => {
    const a = $("pin1").value;
    if (reg) {
      if (pinHash(n, a) !== S.players[n].pin) { $("rmsg").textContent = "合言葉がちがいます"; SE.ng(); $("pin1").value = ""; return; }
      newPlayer(n);
    } else {
      const err = !pinOk(a) ? "合言葉は4けたの数字にしてね" : a !== $("pin2").value ? "合言葉が一致しません" : "";
      if (err) { $("rmsg").textContent = err; SE.ng(); return; }
      newPlayer(n, a);
    }
    menu();
  };
  $("ok").onclick = go;
  stage.querySelectorAll(".pin").forEach(i => i.onkeydown = e => { if (e.key === "Enter") go(); });
}

// ---- ログイン：ニックネームと合言葉。この端末に記録がないときは、理由と引き継ぎコードを案内する
function loginEntry(msg = "") {
  run++; $("hdr").style.display = "none";
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2>🔑 ログイン</h2>
    <div class="flab">ニックネーム</div><input class="inp" id="lgName" maxlength="12" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="登録したニックネーム">
    <div class="flab">合言葉 <small>（4けたの数字）</small></div>${pinInput("lgPin")}
    <div class="lmsg" id="lgMsg">${msg}</div>
    <button class="btn" id="lgOk">ログイン</button><button class="btn sub" id="lgBk">もどる</button></div>`;
  $("lgName").focus(); $("lgBk").onclick = () => nameEntry();
  const go = () => {
    syncS(); const typed = $("lgName").value.trim(), a = $("lgPin").value.normalize("NFKC").trim();
    if (!typed) { $("lgMsg").textContent = "ニックネームを入れてね"; return; }
    // 大文字・小文字、全角・半角、前後の空白のちがいは同じ名前とみなす（iPad は先頭を自動で大文字にすることがある）
    const n = S.players[typed] ? typed : Object.keys(S.players).find(k => normName(k) === normName(typed));
    if (!n) return noRecord(typed);
    if (!isReg(n)) return pinEntry(n);
    if (pinHash(n, a) !== S.players[n].pin) {
      $("lgMsg").innerHTML = `合言葉がちがいます <button class="hbtn" id="lgForgot">🔑 合言葉をわすれた</button>`; SE.ng(); $("lgPin").value = "";
      $("lgForgot").onclick = () => pinReset(n); return;
    }
    newPlayer(n); menu();
  };
  $("lgOk").onclick = go;
  stage.querySelectorAll(".inp").forEach(i => i.onkeydown = e => { if (e.key === "Enter") go(); });
}
const normName = t => String(t).normalize("NFKC").trim().toLowerCase();
function noRecord(n) {
  const names = Object.keys(S.players);
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <div style="font-size:40px">🔍</div><h2>この端末には「${esc(n)}」の記録がありません</h2>
    <div class="note" style="text-align:left;font-size:13px;line-height:1.7">記録はサーバーではなく、<b>この端末のこのブラウザ</b>に保存されます。次のときは見つかりません。
      <ul style="margin:4px 0 0;padding-left:1.2em"><li>別の iPad やパソコンで登録した</li><li>Safari と、ホーム画面のアイコンを使い分けている（保存場所が別）</li>
      <li>Safari で 7日ほど開かなかった（Safari が自動で消すことがある）</li></ul>
      前に使っていた開き方で開くと、残っていることがあります。引き継ぎコードがあれば、ここでもどせます。</div>
    ${names.length ? `<div style="font-size:13px;margin:8px 0 2px">この端末にある名前：${names.map(x => `<button class="pl" data-n="${esc(x)}">${esc(x)}</button>`).join(" ")}</div>` : `<div style="font-size:13px;margin:8px 0 2px;color:var(--sub)">この端末には、まだ1人も登録されていません</div>`}
    <button class="btn" id="nrRe">📦 引き継ぎコードでもどす</button>
    <button class="btn sub" id="nrNew">＋ 「${esc(n)}」で新しく登録する</button>
    <button class="btn sub" id="nrBk">もどる</button></div>`;
  $("nrRe").onclick = () => restoreEntry(); $("nrBk").onclick = () => loginEntry(); $("nrNew").onclick = () => pinEntry(n);
  stage.querySelectorAll(".pl[data-n]").forEach(b => b.onclick = () => pinEntry(b.dataset.n));
}
// 引き継ぎコード：プレイヤーの記録を文字列にする（圧縮できる端末は圧縮）。合言葉がないともどせない
const b64u = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const bkSum = t => { let h = 2166136261; for (const c of "chemicolor-bk|" + t) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const streamBytes = async (bytes, S2) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(S2)).arrayBuffer());
async function makeCode(n) {
  const raw = new TextEncoder().encode(JSON.stringify({v: 1, n, d: S.players[n]}));
  let kind = "j", body = raw;
  try { if (window.CompressionStream) { body = await streamBytes(raw, new CompressionStream("deflate")); kind = "z"; } } catch (e) { body = raw; kind = "j"; }
  const t = b64u(body); return `CK1${kind}.${t}.${bkSum(t)}`;
}
async function readCode(code) {
  const m = code.replace(/\s/g, "").match(/^CK1([jz])\.([A-Za-z0-9_-]+)\.([0-9a-z]+)$/);
  if (!m || bkSum(m[2]) !== m[3]) throw "コードがまちがっているか、途中で切れています";
  let bytes = unb64u(m[2]);
  if (m[1] === "z") { if (!window.DecompressionStream) throw "この端末ではもどせません（iPadOS を新しくしてください）"; bytes = await streamBytes(bytes, new DecompressionStream("deflate")); }
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!o || !o.n || !o.d) throw "コードがまちがっています";
  return o;
}
async function exportCode() {
  const n = S.cur, code = await makeCode(n);
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box"><div style="font-size:36px">📦</div><div style="font-weight:900">「${esc(n)}」の引き継ぎコード</div>
    <div style="font-size:12px;color:var(--sub);margin:4px 0 8px">ほかの端末やホーム画面のアイコンで遊ぶとき、「引き継ぎコードで記録をもどす」に貼りつけます。<b>合言葉も必要</b>です。
      コードを作ったときの記録がもどります（そのあとの記録はふくまれません）</div>
    <textarea class="inp" id="bkTx" readonly style="height:90px;font-size:11px;word-break:break-all">${code}</textarea>
    <div class="lmsg" id="bkMsg"></div>
    <button class="btn" id="bkCp">コピーする</button><button class="btn sub" id="bkNo">とじる</button></div>`;
  document.body.appendChild(m);
  m.querySelector("#bkNo").onclick = () => m.remove();
  m.querySelector("#bkCp").onclick = async () => { const tx = m.querySelector("#bkTx"); tx.select();
    try { await navigator.clipboard.writeText(code); m.querySelector("#bkMsg").textContent = "コピーしました。メモや Teams などに貼って保管してね"; }
    catch (e) { m.querySelector("#bkMsg").textContent = "コードを長押しして「コピー」してください"; } };
}
function restoreEntry() {
  run++; $("hdr").style.display = "none";
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2>📦 引き継ぎコードで記録をもどす</h2>
    <div class="flab">引き継ぎコード</div><textarea class="inp" id="rsCode" style="height:90px;font-size:12px" placeholder="CK1… ではじまるコードを貼りつける"></textarea>
    <div class="flab">そのプレイヤーの合言葉 <small>（4けた）</small></div>${pinInput("rsPin")}
    <div class="lmsg" id="rsMsg"></div>
    <button class="btn" id="rsOk">もどす</button><button class="btn sub" id="rsBk">もどる</button></div>`;
  $("rsBk").onclick = () => nameEntry();
  $("rsOk").onclick = async () => {
    let o; try { o = await readCode($("rsCode").value); } catch (e) { $("rsMsg").textContent = typeof e === "string" ? e : "コードがまちがっています"; SE.ng(); return; }
    if (!o.d.pin || pinHash(o.n, $("rsPin").value) !== o.d.pin) { $("rsMsg").textContent = "合言葉がちがいます"; SE.ng(); $("rsPin").value = ""; return; }
    const put = () => { S.players[o.n] = o.d; S.cur = o.n; saveS(); bell([1046, 1318, 1568]); menu(); };
    if (!S.players[o.n]) return put();
    // この端末にも同じ名前がある：上書きしてよいか確かめる
    const m = document.createElement("div"); m.className = "modal";
    m.innerHTML = `<div class="box"><div style="font-weight:900">この端末にも「${esc(o.n)}」があります</div>
      <div style="font-size:13px;margin:6px 0">コードの記録（コイン ${o.d.coins || 0}）で、この端末の記録（コイン ${S.players[o.n].coins || 0}）を上書きしますか？</div>
      <button class="btn" id="ovOk">上書きする</button><button class="btn sub" id="ovNo">やめる</button></div>`;
    document.body.appendChild(m);
    m.querySelector("#ovNo").onclick = () => m.remove(); m.querySelector("#ovOk").onclick = () => { m.remove(); put(); };
  };
}
// Safari に「この記録を消さないで」とお願いする（ホーム画面のアプリでは消えにくい）
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

// 合言葉のリセット：先生に先生用コードを入れてもらい、新しい合言葉を決める（記録はそのまま）
let resetMiss = 0, resetLock = 0;
function pinReset(n) {
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2>🔑 合言葉のリセット</h2>
    <div style="font-weight:900">${esc(n)}</div>
    <div style="font-size:13px;color:var(--sub);margin:6px 0">先生に「先生用コード」を入れてもらおう。<br>記録（コイン・図鑑・バッジ）はそのまま残ります。</div>
    <div class="flab">先生用コード</div>
    <input class="inp" id="tc" type="password" autocomplete="off" autocapitalize="characters" placeholder="先生が入力">
    <div class="flab">新しい合言葉 <small>（4けたの数字）</small></div>
    ${pinInput("pin1")}${pinInput("pin2", "もう一度")}
    <div class="lmsg" id="rmsg"></div>
    <button class="btn" id="ok">リセットしてはじめる</button>
    <button class="btn sub" id="bk">もどる</button></div>`;
  $("tc").focus();
  $("bk").onclick = () => pinEntry(n);
  $("ok").onclick = async () => {
    if (Date.now() < resetLock) { $("rmsg").textContent = "しばらく待ってからもう一度"; return; }
    const code = $("tc").value.trim().toUpperCase(), a = $("pin1").value, b = $("pin2").value;
    const h = await sha256("chemicolor-teacher|" + code);
    if (!h) { $("rmsg").textContent = "この画面ではリセットできません（https のページで開いてください）"; return; }
    if (h !== TEACHER_HASH) {
      if (++resetMiss >= 5) { resetLock = Date.now() + 60000; resetMiss = 0; }
      $("rmsg").textContent = "先生用コードがちがいます"; SE.ng(); $("tc").value = ""; return;
    }
    const err = !pinOk(a) ? "合言葉は4けたの数字にしてね" : a !== b ? "合言葉が一致しません" : "";
    if (err) { $("rmsg").textContent = err; SE.ng(); return; }
    S.players[n].pin = pinHash(n, a); newPlayer(n); bell([1046, 1318, 1568]); menu();
  };
}

function dailyBonus() {
  const p = P(), t = today();
  if (p.lastDay === t) return;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yd = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
  p.streak = p.lastDay === yd ? p.streak + 1 : 1; p.lastDay = t;
  ensureInv(p);
  const bonus = loginCoins(p.streak); p.coins += bonus; p.earned += bonus;
  // おたすけ素材：まだ作っていないレシピがいちばん多く残っている分野へ
  const F = [...LAB_FIELDS].sort((a, b) => needNow(p, b).length - needNow(p, a).length)[0];
  const help = giveNeeded(p, F, loginHelp());
  const gift = p.streak % 7 === 0 ? pull("SR", F) : pull("R", F); p.inv[gift.k] = (p.inv[gift.k] || 0) + 1;
  const b = autoBadges();
  saveS();
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box"><div style="font-size:48px">🎁</div><h2 class="pop" style="margin:4px 0">ログインボーナス</h2>
    <div style="font-weight:900">${p.streak}日連続ログイン！</div>
    <div style="font-family:Quicksand;font-size:34px;color:var(--pink)">🪙 +${bonus}</div>
    <div style="font-weight:900;margin-top:4px">おまけ素材（${F.name}）：${gift.nm}（${gift.r}）</div>
    ${help.length ? `<div style="font-weight:900;margin-top:4px">🤝 おたすけ素材（${F.name}）：${help.map(x => x.nm).join("・")}</div>` : ""}
    <div style="font-size:12px;color:var(--sub)">毎日ログインすると素材が集まる！（7日ごとにSR素材）</div>
    ${b.length ? `<div style="margin-top:6px;font-weight:900">🎖️ バッジ「${b.map(x => x.nm).join("」「")}」ゲット！</div>` : ""}
    <button class="btn" id="mOk">うけとる</button></div>`;
  document.body.appendChild(m); bell([1046, 1318, 1568]);
  m.querySelector("#mOk").onclick = () => { m.remove(); menu(); };
}

// ================= ランキング（登録ユーザー） =================
function ranking(tab, mode = "local") {
  run++; $("hdr").style.display = "none"; $("tint").style.opacity = 0;
  const L = tab === "total" ? totalRank() : (S.rank[tab] || []).filter(e => isReg(e.n)).slice(0, 10);
  const medal = i => i < 3 ? `<span class="medal${i + 1}">${["🥇","🥈","🥉"][i]}</span>` : i + 1;
  stage.innerHTML = `<div class="panel">
    <h2 class="pop">🏆 ランキング <small style="font-size:14px">${FIELD.em}${FIELD.name}</small></h2>
    <div class="tog" style="margin:0 auto 10px"><button data-m="local" class="${mode === "local" ? "on" : ""}">この端末</button><button data-m="class" class="${mode === "class" ? "on" : ""}">クラス全体</button></div>
    <div class="tabs"><button data-t="total" class="${tab === "total" ? "on" : ""}">総合</button>${CH.map(c => `<button data-t="${c.id}" class="${tab === c.id ? "on" : ""}">${c.no}</button>`).join("")}</div>
    <div style="text-align:center;font-weight:900;font-size:14px;margin-bottom:4px">${tab === "total" ? `${FIELD.name}の各単元のベストの合計` : CH.find(c => c.id === tab).title}</div>
    ${mode === "class" ? `<div class="empty">🛠️ クラス全体のランキングは準備中です<br><small>先生が記録の送り先を設定すると、ここに表示されます</small></div>`
      : L.length ? `<table class="rk">${L.map((e, i) => `<tr class="${e.n === S.cur ? "me" : ""}"><td class="no">${medal(i)}</td><td>${esc(e.n)}${e.d ? `<br><small style="color:var(--sub)">${e.d}</small>` : ""}</td><td class="sc">${e.s.toLocaleString()}</td></tr>`).join("")}</table>`
      : `<div class="empty">まだ記録がありません</div>`}
    <div style="font-size:11px;color:var(--sub);text-align:center;margin-top:8px">※ 合言葉を登録したプレイヤーだけがのります${isReg(S.cur) ? "" : "（あなたはまだ未登録：プレイヤー切替から登録できます）"}</div>
    <button class="btn sub" id="bk">メニューへ</button></div>`;
  stage.querySelectorAll(".tabs button").forEach(b => b.onclick = () => ranking(b.dataset.t, mode));
  stage.querySelectorAll("[data-m]").forEach(b => b.onclick = () => ranking(tab, b.dataset.m));
  $("bk").onclick = menu;
}

// ================= 素材ガチャ（演出つき） =================
function gacha() {
  if (playLocked()) return;
  toLabField();
  run++; $("hdr").style.display = "none";
  const p = P(); ensureInv(p);
  const can = n => p.coins >= GACHA_COST * n;
  stage.innerHTML = `<div class="panel" style="text-align:center">
    <h2 class="pop">🎁 素材ガチャ</h2>
    ${labFieldTabs(p, "gfd")}
    <div style="font-size:13px;color:var(--sub);font-weight:700">1回で素材カードが${PER_PULL}枚！ ${FIELD.POOL_FROM.length ? "無機・有機の素材も出るよ" : `${FIELD.name}の素材が出るよ`}</div>
    <div class="gacha"><div class="machine" id="cap">🫧</div></div>
    <div class="coin" style="margin-bottom:6px">所持 🪙 <span id="cn">${p.coins}</span></div>
    <div style="display:flex;gap:8px"><button class="btn" id="p1">1回（🪙${GACHA_COST}）</button><button class="btn" id="p10" style="background:var(--lav);box-shadow:0 5px 0 #2557c9">10連（🪙${GACHA_COST * 10}）</button></div>
    <div style="font-size:11px;color:var(--sub);margin-top:8px">1枚ごとの確率：N 70%・R 22%・SR 7.9%・<b style="color:#d4a017">SSR 0.1%</b>（合成経路の終わりの物質がいきなり出る！）　／　10連はSR以上 1枚確定！　／　レシピでたくさん使う素材ほど出やすい</div>
    <button class="btn sub" id="lb">⚗️ 合成ラボへ</button>
    <button class="btn sub" id="bk">メニューへ</button></div>`;
  $("bk").onclick = toMenu; $("lb").onclick = () => lab();
  stage.querySelectorAll("[data-gfd]").forEach(b => b.onclick = () => { setField(b.dataset.gfd); S.labField = FIELD.id; saveS(); gacha(); });
  const upd = () => { $("cn").textContent = p.coins; [["p1", 1], ["p10", 10]].forEach(([id, n]) => { $(id).disabled = !can(n); $(id).style.opacity = can(n) ? 1 : .5; }); };
  upd();
  const go = async n => {
    if (!can(n)) return;
    p.coins -= GACHA_COST * n; upd(); $("p1").disabled = $("p10").disabled = true;
    const got = []; for (let i = 0; i < PER_PULL * n; i++) got.push(pull());
    if (n >= 10 && !got.some(m => rarAtLeast(m.r, "SR"))) got[got.length - 1] = pull("SR");
    got.sort((a, b) => RARS.indexOf(b.r) - RARS.indexOf(a.r));   // レアの高い順（SSR → SR → R → N）に出す
    got.forEach(m => { p.inv[m.k] = (p.inv[m.k] || 0) + 1; if (m.r === "SSR") p.made[m.k] = (p.made[m.k] || 0) + 1; });   // SSR の物質は図鑑にも入る
    p.pulls = (p.pulls || 0) + n; p.srGot = (p.srGot || 0) + got.filter(m => rarAtLeast(m.r, "SR")).length; p.ssrGot = (p.ssrGot || 0) + got.filter(m => m.r === "SSR").length;
    const b = autoBadges(); saveS();
    await gachaFx(got); upd(); badgeToast(b);
  };
  $("p1").onclick = () => go(1); $("p10").onclick = () => go(10);
}
const GACHA_FX = [
  {html:`<div class="orb">🫧</div>`, tx:"なにが出るかな…", sr:"…！？ 光り方がちがう！", se:[523, 587, 659, 698, 784]},
  {html:`<div class="gstage"><div class="gtube">🧪</div>${[0, 1, 2, 3, 4].map(i => `<i class="gbub" style="left:${30 + i * 14}%;animation-delay:${i * .22}s"></i>`).join("")}</div>`,
    tx:"試験管で調合中…", sr:"…！？ 液が金色に光っている！", se:[440, 494, 523, 587, 659]},
  {html:`<div class="gstage"><div class="gring"><div class="gspin">${["H", "C", "N", "O", "S", "Cl", "Na", "Fe"].map((e, i) => `<b style="transform:rotate(${i * 45}deg) translate(88px) rotate(${-i * 45}deg)">${e}</b>`).join("")}</div></div><div class="gatom">⚛️</div></div>`,
    tx:"元素が集まってくる…", sr:"…！？ 元素がかがやいている！", se:[659, 587, 523, 587, 659, 784]},
  // ---- 追加の10パターン
  {html:`<div class="gpat gburn"><div class="gfl">🔥</div><div class="gob">⚗️</div></div>`, tx:"バーナーで加熱中…", sr:"…！？ 炎が金色になった！", se:[392, 440, 494, 523, 587]},
  {html:`<div class="gpat gzap"><i class="gflash"></i><div class="gbolt">⚡</div><div class="gbolt b2">⚡</div></div>`, tx:"放電中…", sr:"…！？ 大放電！！", se:[880, 660, 990, 700, 1046]},
  {html:`<div class="gpat gflame"><div class="gglow"></div><div class="gfire">🔥</div></div>`, tx:"炎色反応で色が変わる…", sr:"…！？ 見たことのない色！", se:[523, 659, 587, 698, 784]},
  {html:`<div class="gpat gcry"><div class="gcr">💎</div></div>`, tx:"結晶が育っている…", sr:"…！？ 巨大な結晶ができた！", se:[784, 880, 988, 1046, 1175]},
  {html:`<div class="gpat gbk"><div class="gbeak"><i></i></div></div>`, tx:"ビーカーに注いでいる…", sr:"…！？ 液が金色にかがやいている！", se:[330, 392, 440, 523, 659]},
  {html:`<div class="gpat gmic"><div class="glens"><b>✦</b><b>✧</b><b>✦</b></div><div class="gms">🔬</div></div>`, tx:"顕微鏡でのぞいてみると…", sr:"…！？ キラキラした粒が見える！", se:[587, 659, 587, 784, 880]},
  {html:`<div class="gpat gcen"><div class="gspin2">🌀</div></div>`, tx:"遠心分離中…", sr:"…！？ 回転が止まらない！", se:[262, 330, 392, 523, 659, 784]},
  {html:`<div class="gpat gslot"><div class="gwin"><div class="greel">${["H", "He", "Li", "C", "N", "O", "Na", "Mg", "Al", "S", "Cl", "K", "Ca", "Fe", "Cu", "Ag", "H"].map(e => `<b>${e}</b>`).join("")}</div></div></div>`,
    tx:"元素スロット回転中…", sr:"…！？ 金色の元素がそろった！", se:[523, 523, 659, 659, 784]},
  {html:`<div class="gpat gfw">${[0, 1, 2, 3].map(i => `<i style="left:${15 + i * 22}%;animation-delay:${i * .25}s">🎆</i>`).join("")}</div>`, tx:"花火（炎色反応）が上がる…", sr:"…！？ 夜空が金色に！", se:[392, 523, 659, 784, 1046]},
  {html:`<div class="gpat gtit"><i class="gdr">💧</i><div class="gfk"></div></div>`, tx:"指示薬に1滴ずつ…", sr:"…！？ 色が一気に変わった！", se:[659, 659, 659, 880]},
];
// SR が出るときの「スーパー演出」（カードの前に入る）
async function superFx(fx, got, wait) {
  const ssr = got.filter(m => m.r === "SSR").length, n = got.filter(m => m.r === "SR").length + ssr;
  fx.classList.remove("go"); fx.classList.add("super"); if (ssr) fx.classList.add("ssr");
  // SSR はさらに特別：虹色の背景・「SSR!!!」・長めのファンファーレ
  fx.innerHTML = ssr ? `<div class="srx"><div class="srrays"></div><div class="srring"></div><div class="srring r2"></div><div class="srbig ssrbig">SSR!!!</div>
    <div class="srsub">超激レア物質${ssr > 1 ? ` ×${ssr}` : ""} 確定！！</div></div><div class="fx-skip">タップでスキップ</div>`
    : `<div class="srx"><div class="srrays"></div><div class="srring"></div><div class="srbig">SUPER<br>RARE!!</div>
    <div class="srsub">SR 素材${n > 1 ? ` ×${n}` : ""} 確定！</div></div><div class="fx-skip">タップでスキップ</div>`;
  if (ssr) bell([523, 659, 784, 1046, 784, 1046, 1318, 1568, 2093, 2637], .09, .06);
  bell([523, 659, 784, 1046, 1318, 1568, 2093], .07, .05);
  for (let i = 0; i < 4; i++) setTimeout(() => burst(fx.querySelector(".srx") || fx), 150 + i * 220);
  await wait(ssr ? 2200 : 1500);
  fx.classList.remove("super", "ssr");
}
async function gachaFx(got) {
  const sr = got.some(m => rarAtLeast(m.r, "SR")), rr = got.some(m => m.r === "R"), ssr = got.some(m => m.r === "SSR");
  const fx = document.createElement("div"); fx.className = "fx " + (sr ? "gold" : rr ? "blue" : "");
  // 演出は GACHA_FX からランダム
  const pat = GACHA_FX[Math.floor(Math.random() * GACHA_FX.length)];
  fx.innerHTML = `${pat.html}<div class="fxt">${sr ? pat.sr : pat.tx}</div><div class="fx-skip">タップでスキップ</div>`;
  document.body.appendChild(fx);
  let skip = false; fx.onclick = () => skip = true;
  const wait = async ms => { const t = performance.now(); while (!skip && performance.now() - t < ms) await sleep(30); };
  bell(pat.se, .1, .04); await wait(sr ? 1100 : 800);
  fx.classList.add("go"); if (!skip) bell([392, 523, 659, 784], .08, .04); await wait(sr ? 700 : 450);
  if (sr && !skip) await superFx(fx, got, wait);
  fx.innerHTML = `<div class="flashw"></div><div class="fxgrid" style="grid-template-columns:repeat(${got.length > 5 ? 5 : got.length},1fr)">${got.map((m, i) =>
    `<div class="fc ${m.r}" style="animation-delay:${skip ? 0 : i * (got.length > 10 ? 60 : 160)}ms">${itemCard(m.k)}</div>`).join("")}</div>
    <div class="fxt">${ssr ? "🌈 SSR ゲット！！ 🌈" : sr ? "✨ SR ゲット！ ✨" : "素材ゲット！"}</div><button class="btn" id="fxOk" style="max-width:260px">OK</button>`;
  sr ? bell([1046, 1318, 1568, 2093, 2637], .08) : SE.ok();
  if (sr) for (let i = 0; i < 3; i++) setTimeout(() => burst(fx.querySelector(".fxgrid")), i * 300);
  await new Promise(r => fx.querySelector("#fxOk").onclick = e => { e.stopPropagation(); fx.remove(); r(); });
}

// ================= 合成ラボ =================
// 材料は「何を使うか」だけをタップで選ぶ（係数は選ばなくてよい）。必要な枚数はレシピの係数どおりに自動で使う。
// 工業的製法など触媒が必要なレシピは、触媒（ガチャで出る）も選ばないと反応しない。
let slot = {}, recTab = null, labFilter = "all", recRar = "all", labQ = "";
// 素材リストの見た目（たたむ・小さく表示）はプレイヤーごとに覚える
const labUI = p => p.labUI || (p.labUI = {mat: 1, prod: 1, mini: 0});
// 検索：ひらがな・カタカナ・大文字小文字を区別しない（例：「えたのーる」「c2h5oh」）
const kana = t => t.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const normQ = t => kana(String(t).replace(/<[^>]+>/g, "").replace(/[₀-₉]/g, c => "0123456789"[c.charCodeAt(0) - 0x2080])).toLowerCase().replace(/\s/g, "");
function applyLabSearch() {
  const q = normQ(labQ);
  stage.querySelectorAll(".stk .st[data-k]").forEach(c => { const it = ITEM[c.dataset.k]; c.hidden = !!q && !normQ(it.nm + it.fm + it.k).includes(q); });
  stage.querySelectorAll(".lsec").forEach(sec => { const any = [...sec.querySelectorAll(".st[data-k]")].some(c => !c.hidden);
    sec.classList.toggle("open", !!q ? any : sec.dataset.open === "1"); sec.hidden = !!q && !any; });
  const none = $("lnone"); if (none) none.hidden = !q || [...stage.querySelectorAll(".stk .st[data-k]")].some(c => !c.hidden);
}
const canMake = (p, r) => Object.entries(r.inp).every(([k, n]) => (p.inv[k] || 0) >= n);
const keysOf = o => Object.keys(o).sort().join("+");
const isCat = (r, k) => r.inp[k] && r.out[k];                 // 両辺にある＝触媒
const needText = r => Object.entries(r.inp).map(([k, n]) => `${ITEM[k].fm} ×${n}`).join("・");
const LAB_FILTERS = [["all", "すべて"], ["気体", "気体"], ["液体", "液体"], ["水溶液", "水溶液"], ["固体", "固体"], ["cat", "触媒"]];
function lab(msg = "") {
  if (playLocked()) return;
  toLabField();
  run++; $("hdr").style.display = "none"; $("tint").style.opacity = 0;
  const p = P(); ensureInv(p); const ui = labUI(p);
  const hasSt = Object.keys(FIELD.STRUCTS || {}).length > 0; showStruct = hasSt && ui.st !== 0;   // 構造式（有機だけ。はじめは表示）
  const catKeys = new Set(RECIPES.flatMap(r => Object.keys(r.inp).filter(k => isCat(r, k))));
  const pass = k => labFilter === "all" || (labFilter === "cat" ? catKeys.has(k) : ITEM[k].st === labFilter && !catKeys.has(k));
  const owned = Object.keys(ITEM).filter(k => (p.inv[k] || 0) > 0 && FIELD.used.has(k) && pass(k));
  const mats = owned.filter(k => ITEM[k].mat), prods = owned.filter(k => !ITEM[k].mat);
  const found = RECIPES.filter(r => p.recipes[r.id]).length;
  const sel = Object.keys(slot);
  if (!LAB_TABS.includes(recTab)) recTab = LAB_TABS[0];
  // 同じ物質の作り方はとなりに並べる（物質が最初に出てくる順）
  const list = RECIPES.filter(r => recCat(r) === recTab && (recRar === "all" || r.rar === recRar)), first = {};
  list.forEach((r, i) => { const k = mainOf(r).k; if (!(k in first)) first[k] = i; });
  list.sort((a, b) => first[mainOf(a).k] - first[mainOf(b).k] || RECIPES.indexOf(a) - RECIPES.indexOf(b));
  const cards = ks => `<div class="stk big ${ui.mini ? "mini" : ""}">${ks.map(k => itemCard(k, p.inv[k], `data-k="${k}" role="button"`, true).replace('class="st', `class="st ${slot[k] ? "sel" : ""}`)).join("")}</div>`;
  stage.innerHTML = `<div class="panel wide">
    <h2 class="pop">⚗️ 合成ラボ</h2>
    ${labFieldTabs(p, "lfd")}
    <div class="flask" id="flask">${slotHTML()}</div>
    <div style="display:flex;gap:8px"><button class="btn" id="mix" ${sel.length ? "" : "disabled style='opacity:.5'"}>合成する！</button><button class="btn sub" id="clr" style="flex:none;width:96px;white-space:nowrap">クリア</button></div>
    <div id="lmsg" class="lmsg">${msg}</div>
    <div class="sec">もっている素材・物質 <small>（タップで選ぶ／ⓘで解説）</small></div>
    <div class="lsearch"><input class="inp" id="lq" type="search" placeholder="🔍 さがす（名前・化学式）" value="${esc(labQ)}" autocomplete="off">
      ${hasSt ? `<button class="lmini ${showStruct ? "on" : ""}" id="lst">⌬ 構造式</button>` : ""}<button class="lmini" id="lmini">${ui.mini ? "🔍 大きく" : "▦ 小さく"}</button></div>
    <div class="tabs">${LAB_FILTERS.map(([f, t]) => `<button data-lf="${f}" class="${labFilter === f ? "on" : ""}">${t}</button>`).join("")}</div>
    ${!owned.length ? `<div class="empty">この種類の素材はありません</div>` : ""}
    <div class="empty" id="lnone" hidden>見つかりません</div>
    ${[["mat", "🎁 ガチャの素材", mats], ["prod", "⚗️ つくった物質", prods]].filter(x => x[2].length).map(([id, t, ks]) =>
      `<div class="lsec ${ui[id] ? "open" : ""}" data-open="${ui[id] ? 1 : 0}" data-sec="${id}"><button class="sub3 tog" data-tg="${id}">${t}（${ks.length}）<span>${ui[id] ? "▲ たたむ" : "▼ ひらく"}</span></button>${ui[id] || labQ ? cards(ks) : ""}</div>`).join("")}
    <div class="sec">レシピ帳　${found}/${RECIPES.length}</div>
    <div class="rbar"><i style="width:${found / RECIPES.length * 100}%"></i></div>
    <div class="tabs">${LAB_TABS.map(t => `<button data-rt="${t}" class="${recTab === t ? "on" : ""}">${t} ${RECIPES.filter(r => recCat(r) === t && p.recipes[r.id]).length}/${RECIPES.filter(r => recCat(r) === t).length}</button>`).join("")}</div>
    <div class="tabs rars">${["all", ...RARS].map(x => { const L = RECIPES.filter(r => recCat(r) === recTab && (x === "all" || r.rar === x));
      return `<button data-rr="${x}" class="${recRar === x ? "on" : ""} ${x}">${x === "all" ? "すべて" : `${RAR_STAR[x]} ${x}`} ${L.filter(r => p.recipes[r.id]).length}/${L.length}</button>`; }).join("")}</div>
    <div class="rgrid">${list.map(r => recipeTile(p, r)).join("")}</div>
    ${!list.length ? `<div class="empty">このレア度のレシピはありません</div>` : ""}
    <div style="font-size:11px;color:var(--sub);margin-top:4px">タイルをタップ → 反応式・ヒント　／　▶ ＝ 今の材料で作れる　💡 ＝ ヒントを見た　／　R・SR ＝ レア素材を使うレシピ（発見ボーナスが多い）</div>
    <button class="btn sub" id="gc">🎁 素材ガチャへ</button>
    <button class="btn sub" id="bk">メニューへ</button>
    <div style="text-align:center;margin-top:10px"><button id="tdbg" class="tdbg">🔧 先生用${p.teacher ? "（確認モード）" : ""}</button></div></div>`;
  // 素材カード：タップで選ぶ／もう一度タップで外す。解説は ⓘ だけ（スクロールで開かないように長押しはやめた）
  const onCard = c => c.onclick = e => {
    const k = c.dataset.k;
    if (e.target.closest(".inf")) return showDetail(k);
    slot[k] ? delete slot[k] : slot[k] = 1; bell([880], .05, .04);
    refreshSlot();
  };
  stage.querySelectorAll(".stk .st[data-k]").forEach(onCard);
  refreshSlot();
  // たたんだ欄のカードは最初は作らない。検索を始めたら、その欄のカードを足す（入力欄は描き直さないので、日本語入力が切れない）
  const fillSecs = () => stage.querySelectorAll(".lsec").forEach(sec => { if (sec.querySelector(".stk")) return;
    sec.insertAdjacentHTML("beforeend", cards(sec.dataset.sec === "mat" ? mats : prods)); sec.querySelectorAll(".st[data-k]").forEach(onCard); });
  stage.querySelectorAll("[data-lf]").forEach(b => b.onclick = () => { labFilter = b.dataset.lf; const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; });
  stage.querySelectorAll("[data-rt]").forEach(b => b.onclick = () => { recTab = b.dataset.rt; const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; });
  stage.querySelectorAll("[data-rr]").forEach(b => b.onclick = () => { recRar = b.dataset.rr; const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; });
  stage.querySelectorAll("[data-lfd]").forEach(b => b.onclick = () => { setField(b.dataset.lfd); S.labField = FIELD.id; saveS(); slot = {}; recTab = null; labQ = ""; lab(); });
  stage.querySelectorAll("[data-tg]").forEach(b => b.onclick = () => { ui[b.dataset.tg] = ui[b.dataset.tg] ? 0 : 1; saveS(); const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; });
  $("lmini").onclick = () => { ui.mini = ui.mini ? 0 : 1; saveS(); const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; };
  if ($("lst")) $("lst").onclick = () => { ui.st = showStruct ? 0 : 1; saveS(); const y = stage.querySelector(".panel").scrollTop; lab(); stage.querySelector(".panel").scrollTop = y; };
  $("lq").oninput = e => { labQ = e.target.value; if (labQ) fillSecs(); applyLabSearch(); };
  applyLabSearch();
  stage.querySelectorAll(".rt[data-r]").forEach(b => b.onclick = () => recipeCard(RECIPES.find(x => x.id === b.dataset.r)));
  $("clr").onclick = () => { slot = {}; lab(); };
  $("bk").onclick = toMenu; $("gc").onclick = () => { slot = {}; gacha(); };
  $("mix").onclick = () => mix();
  $("tdbg").onclick = teacherTools;
}
// 材料の欄（フラスコ）と、選んだカードの印・「合成する！」ボタンだけを更新する
const slotHTML = () => { const sel = Object.keys(slot); return sel.length
  ? sel.map(k => `<button class="slot" data-k="${k}">${ITEM[k].fm}<small>${ITEM[k].nm}</small></button>`).join(`<span class="plus">＋</span>`)
  : `<span style="color:var(--sub);font-size:13px">使う素材をタップして選ぼう（係数は考えなくてOK）<br>例：N₂ と H₂ と 触媒を選ぶ → アンモニア</span>`; };
function refreshSlot() {
  const f = $("flask"); if (!f) return;
  f.innerHTML = slotHTML();
  f.querySelectorAll(".slot").forEach(b => b.onclick = () => { delete slot[b.dataset.k]; refreshSlot(); });
  stage.querySelectorAll(".stk .st[data-k]").forEach(c => c.classList.toggle("sel", !!slot[c.dataset.k]));
  const m = $("mix"), on = Object.keys(slot).length > 0; m.disabled = !on; m.style.opacity = on ? 1 : .5;
}
// ---- 先生用：合成ラボの確認（先生用コードを入れたプレイヤーだけ、素材を10個ずつにできる）
async function teacherTools() {
  const p = P(), m = document.createElement("div"); m.className = "modal";
  const fill = withProd => {
    LAB_FIELDS.forEach(F => [...F.MATS, ...(withProd ? F.PROD : [])].forEach(x => { p.inv[x.k] = Math.max(p.inv[x.k] || 0, 10); }));
    saveS(); m.remove(); bell([880, 1175]); lab(withProd ? "🔧 素材とつくれる物質を10個ずつにしました" : "🔧 素材を10個ずつにしました");
  };
  const tools = () => {
    m.innerHTML = `<div class="box"><div style="font-size:36px">🔧</div><div style="font-weight:900">先生用：合成ラボの確認</div>
      <div style="font-size:12px;color:var(--sub);margin:4px 0">${esc(S.cur)} だけに使えます（ほかの生徒の記録は変わりません）</div>
      <button class="btn" id="tf1">素材を10個ずつにする</button>
      <button class="btn sub" id="tf2">つくった物質も10個ずつ</button>
      <button class="btn sub" id="tfOff" style="font-size:13px">確認モードをやめる</button>
      <button class="btn sub" id="tfNo">とじる</button></div>`;
    m.querySelector("#tf1").onclick = () => fill(false);
    m.querySelector("#tf2").onclick = () => fill(true);
    m.querySelector("#tfOff").onclick = () => { delete p.teacher; saveS(); m.remove(); lab(); };
    m.querySelector("#tfNo").onclick = () => m.remove();
  };
  document.body.appendChild(m);
  if (p.teacher) return tools();
  m.innerHTML = `<div class="box"><div style="font-size:36px">🔧</div><div style="font-weight:900">先生用コードを入力</div>
    <input class="inp" id="tdc" type="password" autocomplete="off" autocapitalize="characters" placeholder="先生用コード">
    <div class="lmsg" id="tdm"></div>
    <button class="btn" id="tdOk">OK</button><button class="btn sub" id="tdNo">とじる</button></div>`;
  m.querySelector("#tdNo").onclick = () => m.remove();
  m.querySelector("#tdOk").onclick = async () => {
    if (Date.now() < resetLock) { m.querySelector("#tdm").textContent = "しばらく待ってからもう一度"; return; }
    const raw = m.querySelector("#tdc").value.trim(), code = raw.toUpperCase();
    const h = await sha256("chemicolor-teacher|" + code), hs = await sha256("chemicolor-staff|" + raw.toLowerCase());
    if (!h) { m.querySelector("#tdm").textContent = "https のページで開いてください"; return; }
    if (hs === STAFF_HASH) {
      // 教員用コード：この端末は時間の制限なし＋このプレイヤーに1回だけお試しセット
      try { localStorage.setItem(STAFF_KEY, hs); } catch (e) {}
      m.remove();
      if (staffGift(p)) return lab(`🎁 お試しセット：全部の素材を ${TRIAL_GIFT.mats} 個ずつ＋🪙${TRIAL_GIFT.coins} を受け取りました（時間の制限もなし）`);
      return lab("👩‍🏫 教員用コード：このプレイヤーはお試しセットを受け取りずみです（時間の制限はなし）");
    }
    if (h !== TEACHER_HASH) {
      if (++resetMiss >= 5) { resetLock = Date.now() + 60000; resetMiss = 0; }
      m.querySelector("#tdm").textContent = "先生用コードがちがいます"; SE.ng(); m.querySelector("#tdc").value = ""; return;
    }
    p.teacher = 1; saveS(); tools();
  };
}
// ---- レシピ帳：小さな正方形のタイル（発見済みは生成物の色、未発見は「？」）
const mainOf = mainItem;
// 同じ物質をつくるレシピ（作り方が2つ以上ある物質は、タイルに ①② の番号をつける）
const routesOf = r => r._routes;
const NUM = "①②③④⑤⑥⑦⑧⑨";
function recipeTile(p, r) {
  const it = mainOf(r), done = p.recipes[r.id], hinted = p.hints && p.hints[r.id], can = canMake(p, r);
  const rs = routesOf(r), no = rs.length > 1 ? `<span class="rn">${NUM[rs.indexOf(r)] || ""}</span>` : "";
  const rar = r.rar !== "N" ? `<span class="rrar ${r.rar}">${r.rar}</span>` : "";
  return done
    ? `<button class="rt ok rar-${r.rar}" data-r="${r.id}" style="--bg:${HEX[it.c] && !["白", "無色"].includes(it.c) ? pastel(it.c) : "#eef6ff"}">${no}${rar}${can ? `<span class="go">▶</span>` : ""}${showStruct && structOf(it.k) ? structImg(it.k, "sti rti") : `${dropS(it.c)}<b>${it.fm}</b>`}<small>${it.nm}</small></button>`
    : `<button class="rt ${hinted ? "hinted" : ""} rar-${r.rar}" data-r="${r.id}">${no}${rar}${hinted ? `<span class="go">💡</span>` : ""}<span class="q">？</span><small>${it.nm}</small></button>`;
}
// タイルをタップしたときの小さな画面
function recipeCard(r) {
  const p = P(), it = mainOf(r), done = p.recipes[r.id], hinted = p.hints && p.hints[r.id], can = canMake(p, r), routes = routesOf(r);
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box rcard">
    <div style="font-size:12px;color:var(--sub);font-weight:900">${done ? "✅ 発見ずみ" : hinted ? "💡 ヒントを見たレシピ" : "❓ まだ見つけていないレシピ"}　<span class="rpill ${r.rar}">${RAR_STAR[r.rar]} ${r.rar} レシピ</span></div>
    <div class="pop" style="font-size:20px;margin:4px 0">${it.nm}</div>
    ${done ? `<div class="eqbig">${eqHTML(r)}</div>`
      : hinted ? `<div class="eqbig">${Object.keys(r.inp).map(k => ITEM[k].fm).join(" ＋ ")} → ${it.fm}</div>`
      : `<div class="eqbig">${Object.keys(r.inp).map(() => "？").join(" ＋ ")} → ${it.fm}</div>`}
    ${done || hinted ? `<div>${condIcons(r)}</div>` : ""}
    <div class="hint" style="margin-top:8px">💡 ${r.hint}${done || hinted ? "" : `（材料 ${Object.keys(r.inp).length} 種類）`}</div>
    ${done ? `<ul class="rinfo">${it.info.map(t => `<li>${t}</li>`).join("")}</ul>` : ""}
    ${routes.length > 1 ? `<div class="routes"><b>${it.nm}の作り方 ${routes.length} 通り</b>（見つけた ${routes.filter(x => p.recipes[x.id]).length}）<small>　タップで切りかえ</small>
      ${routes.map((x, i) => { const known = p.recipes[x.id] || p.hints && p.hints[x.id];
        // ほかの作り方も、ここから開ける（見つけた・ヒントずみ → その作り方のカードへ／まだ → その場で材料を見る）
        return `<div class="rrow ${x === r ? "me" : ""}" ${x === r ? "" : `data-rt2="${x.id}"`}><span class="rtx">${NUM[i]} ${known ? `${sideHTML(x.inp)}　<small>${x.hint}</small>` : `？　<small>まだ見つけていない</small>`}</span>
          ${x !== r && !known ? `<button class="rbuy" data-rb="${x.id}">🔍 見る（🪙${HINT_COST}）</button>` : x !== r ? `<span class="rgo">▶</span>` : ""}</div>`; }).join("")}</div>` : ""}
    ${done || hinted ? `<div style="font-size:12px;color:var(--sub);font-weight:700;margin-top:6px">${can ? "今の材料で作れる！" : `材料が足りない（${needText(r)}）`}</div>
        ${can ? `<button class="btn" id="rcGo">⚗️ このレシピで合成する</button><button class="btn sub" id="rcSet">材料をセットするだけ</button>` : `<button class="btn" id="rcSet">⚗️ 材料をセット</button>`}`
      : `<button class="btn" id="rcHint" style="background:var(--sun);color:var(--ink);box-shadow:0 5px 0 #d9951a">🔍 材料を見る（🪙${HINT_COST}）</button>`}
    <button class="btn sub" id="rcNo">とじる</button></div>`;
  document.body.appendChild(m);
  m.querySelector("#rcNo").onclick = () => m.remove();
  if (m.querySelector("#rcSet")) m.querySelector("#rcSet").onclick = () => { m.remove();
    slot = Object.fromEntries(Object.keys(r.inp).map(k => [k, 1])); lab(can ? "" : `🤏 材料が足りない：${needText(r)} が必要`); stage.querySelector(".panel").scrollTop = 0; };
  if (m.querySelector("#rcHint")) m.querySelector("#rcHint").onclick = () => { m.remove(); buyHint(r); };
  // ほかの作り方へ
  m.querySelectorAll("[data-rb]").forEach(b => b.onclick = e => { e.stopPropagation(); m.remove(); buyHint(RECIPES.find(x => x.id === b.dataset.rb)); });
  m.querySelectorAll("[data-rt2]").forEach(b => b.onclick = () => { m.remove(); recipeCard(RECIPES.find(x => x.id === b.dataset.rt2)); });
  // 作れるときは、ボタン1つで材料をセットして合成まで
  if (m.querySelector("#rcGo")) m.querySelector("#rcGo").onclick = () => { m.remove(); slot = Object.fromEntries(Object.keys(r.inp).map(k => [k, 1])); mix(r); };
}
const HINT_COST = 50;
const outNames = r => Object.keys(r.out).filter(k => !ITEM[k].mat || Object.keys(r.out).length === 1).map(k => ITEM[k].nm).join(" ＋ ");
// ヒント：コイン50で、未発見レシピの材料を見せる（ほぼ答え）
function buyHint(r) {
  const p = P(), ok = p.coins >= HINT_COST;
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box"><div style="font-size:40px">🔍</div>
    <div style="font-weight:900">「${outNames(r)}」の材料を見る？</div>
    <div style="font-size:13px;color:var(--sub);margin-top:4px">🪙${HINT_COST} 使います（所持 🪙${p.coins}）</div>
    ${ok ? `<button class="btn" id="hOk">見る（🪙${HINT_COST}）</button>` : `<div class="lmsg">コインが足りません。クイズで集めよう</div>`}
    <button class="btn sub" id="hNo">やめる</button></div>`;
  document.body.appendChild(m);
  m.querySelector("#hNo").onclick = () => m.remove();
  if (ok) m.querySelector("#hOk").onclick = () => {
    p.coins -= HINT_COST; p.hints = p.hints || {}; p.hints[r.id] = today(); p.hintUsed = (p.hintUsed || 0) + 1;
    const b = autoBadges(); saveS(); m.remove(); bell([880, 1175]);
    // 見たレシピの材料を、そのまま材料の欄にセットする（さがさなくてよい）
    slot = Object.fromEntries(Object.keys(r.inp).map(k => [k, 1]));
    lab(`🔍 ${Object.keys(r.inp).map(k => ITEM[k].fm).join(" ＋ ")} → ${outNames(r)}　${canMake(p, r) ? "材料をセットしました。「合成する！」を押そう" : `材料をセットしました（足りない：${needText(r)} が必要）`}`);
    stage.querySelector(".panel").scrollTop = 0; badgeToast(b);
  };
}
// 同じ材料の組み合わせで条件がちがうレシピ（例：エタノール＋濃硫酸の 130℃／170℃）は、どちらで反応させるか選ぶ
function pickCond(cands) {
  return new Promise(res => {
    const m = document.createElement("div"); m.className = "modal";
    m.innerHTML = `<div class="box"><div style="font-size:36px">🌡️</div><div style="font-weight:900">どの条件で反応させる？</div>
      ${cands.map((r, i) => `<button class="btn ${i ? "sub" : ""}" data-i="${i}">${r.hint}</button>`).join("")}
      <button class="btn sub" data-i="-1">やめる</button></div>`;
    document.body.appendChild(m);
    m.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { m.remove(); res(cands[+b.dataset.i] || null); });
  });
}
async function mix(fixed) {
  const p = P(), key = keysOf(slot);
  const cands = fixed ? [fixed] : RECIPES.filter(x => keysOf(x.inp) === key);
  let r = cands.length > 1 ? await pickCond(cands) : cands[0];
  if (cands.length > 1 && !r) return lab();
  if (!r) {
    // 触媒を入れわすれている？（触媒を除くと材料が一致するレシピがある）
    const noCat = RECIPES.find(x => keysOf(Object.fromEntries(Object.keys(x.inp).filter(k => !isCat(x, k)).map(k => [k, 1]))) === key && Object.keys(x.inp).some(k => isCat(x, k)));
    SE.ng();
    return lab(noCat ? `⚗️ 組み合わせは合ってる！ でもこの反応には触媒が必要みたい…` : `💨 反応しなかった… 組み合わせを変えてみよう`);
  }
  if (!canMake(p, r)) { SE.ng(); return lab(`🤏 材料が足りない：${needText(r)} が必要（係数の数だけカードを使う）`); }
  const used = {...r.inp};
  Object.entries(r.inp).forEach(([k, n]) => p.inv[k] -= n);
  Object.entries(r.out).forEach(([k, n]) => { p.inv[k] = (p.inv[k] || 0) + n; if (!isCat(r, k)) p.made[k] = (p.made[k] || 0) + n; });   // 触媒はもどるだけなので「つくった」に数えない
  const first = !p.recipes[r.id]; p.recipes[r.id] = today();
  p.crafts = (p.crafts || 0) + 1; if (first && !(p.hints && p.hints[r.id])) p.selfFound = (p.selfFound || 0) + 1;
  const fb = FIND_BONUS[r.rar];   // はじめての発見ボーナス：レア度が高いほど多い
  if (first) { p.coins += fb; p.earned += fb; }
  const ids = ["craft1"];
  LAB_BADGES.forEach(b => { if (b.test(p, r)) ids.push(b.id); });
  const b = [...unlock(ids), ...autoBadges()]; saveS(); slot = {};
  await mixFx(r, used, first);
  // 結果：係数つきの反応式と解説
  const main = mainOf(r).k, prods = [main, ...Object.keys(r.out).filter(k => k !== main && !ITEM[k].mat && !isCat(r, k))];
  const again = canMake(p, r), cats = Object.keys(r.inp).filter(k => isCat(r, k));
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="box res-box">${first ? `<div class="newtag pop">NEW!</div>` : ""}
    <div class="pop" style="font-size:22px;color:var(--pink)">${first ? "新しい物質を発見！" : "合成成功！"}</div>
    <div class="eqbig">${eqHTML(r)}</div>
    <div style="font-size:12px;color:var(--sub);font-weight:700">使ったカード：${needText(r)}${cats.length ? `（${cats.map(k => ITEM[k].fm).join("・")} は触媒なので戻ってくる）` : ""}</div>
    <div class="flipin">${detailHTML(main)}</div>
    ${prods.slice(1).map(k => `<div class="sub2">＋ ${ITEM[k].nm}（${ITEM[k].c}）もできた</div>`).join("")}
    <div><span class="rpill ${r.rar}">${RAR_STAR[r.rar]} ${r.rar} レシピ</span></div>
    ${first ? `<div class="bonus">はじめての発見ボーナス 🪙+${fb}${r.rar !== "N" ? `（${r.rar}）` : ""}</div>` : ""}
    ${b.length ? `<div class="bonus">🎖️ バッジ「${b.map(x => x.nm).join("」「")}」ゲット！</div>` : ""}
    <div style="display:flex;gap:8px">${again ? `<button class="btn" id="mAgain" style="font-size:15px;white-space:nowrap">もう一度つくる</button>` : ""}<button class="btn ${again ? "sub" : ""}" id="mOk" style="font-size:15px;white-space:nowrap">ラボにもどる</button></div></div>`;
  document.body.appendChild(m);
  m.querySelector("#mOk").onclick = () => { m.remove(); lab(); };
  if (again) m.querySelector("#mAgain").onclick = () => { m.remove(); slot = Object.fromEntries(Object.keys(r.inp).map(k => [k, 1])); mix(r); };
}

// ================= マイページ（バッジ・図鑑） =================
function mypage(tab = "badge") {
  run++; $("hdr").style.display = "none";
  const p = P(); ensureInv(p);
  const bn = BADGES.filter(b => p.badges[b.id]).length;   // なくなったバッジ（無機ラボの「有機デビュー」など）は数えない
  const book = c => PROD.filter(x => x.cat === c), cnt = c => book(c).filter(x => p.made[x.k]).length;
  stage.innerHTML = `<div class="panel">
    <h2 class="pop">${esc(S.cur)} のコレクション <small style="font-size:14px">${FIELD.em}${FIELD.name}</small></h2>
    <div class="tabs"><button data-t="badge" class="${tab === "badge" ? "on" : ""}">バッジ ${bn}/${BADGES.length}</button>
      ${LAB_TABS.map(t => `<button data-t="${t}" class="${tab === t ? "on" : ""}">${t} ${cnt(t)}/${book(t).length}</button>`).join("")}
      ${FIELD.hasLab ? `<button data-t="mat" class="${tab === "mat" ? "on" : ""}">素材</button>` : ""}</div>
    ${tab === "badge" ? [...new Set(BADGES.map(b => b.cat))].map(c => { const L = BADGES.filter(b => b.cat === c);
        return `<div class="sec">${c}　${L.filter(b => p.badges[b.id]).length}/${L.length}</div><div class="bgs">${L.map(b => `<div class="bg ${p.badges[b.id] ? "" : "lock"}"><span class="e">${b.e}</span>${b.nm}<br><span style="font-weight:500;color:var(--sub)">${b.tx}</span></div>`).join("")}</div>`; }).join("")
      : tab === "mat" ? `<div class="stk">${POOL.map(x => itemCard(x.k, p.inv[x.k] || 0, `data-d="${x.k}" role="button"`)).join("")}</div>`
      : `<div class="stk">${book(tab).map(x => p.made[x.k] ? itemCard(x.k, null, `data-d="${x.k}" role="button"`) : `<div class="st no">?</div>`).join("")}</div>`}
    ${tab !== "badge" ? `<div style="font-size:11px;color:var(--sub);margin-top:6px">カードをタップすると解説が見られます</div>` : ""}
    <div style="display:flex;gap:8px;margin-top:6px"><button class="btn sub" id="sw" style="font-size:13px">プレイヤー切替</button><button class="btn sub" id="bkc" style="font-size:13px">📦 引き継ぎコード</button><button class="btn sub" id="bk">メニューへ</button></div></div>`;
  stage.querySelectorAll(".tabs button").forEach(b => b.onclick = () => mypage(b.dataset.t));
  stage.querySelectorAll("[data-d]").forEach(c => c.onclick = () => showDetail(c.dataset.d));
  $("bk").onclick = menu; $("sw").onclick = () => { S.cur = null; saveS(); nameEntry(); }; $("bkc").onclick = exportCode;
}
