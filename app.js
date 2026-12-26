// Appli Français. Fonctionne d'abord en local, puis synchronise avec Supabase quand on est connecté.
const { url, key } = window.CONFIG;
const sb = window.supabase.createClient(url, key);
const F = window.FSRS, sched = F.fsrs(F.generatorParameters({ enable_fuzz: true, enable_short_term: false }));
const A = document.getElementById("app"), $ = (s, r = document) => r.querySelector(s);
const CAT = { G: "Grammaire", C: "Communiquer", V: "Vocabulaire et verbes" };
const REVIEW_MAX = 20, DOMAIN = "@appli-francais.invalid";
const VERSION = "2026-12-26 17h56";
const LOCAL = !!window.CONFIG.local; // version d'essai : ni compte ni rappels
let C, uid = null, login = "", D, R = null;
let ui = { v: "home", lv: "A1", cat: "", lx: "", rule: "", auth: "in", msg: null, busy: false, sync: "", update: false, fold: {} };

// ---------- Données locales et synchronisation
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fresh = () => ({ results: [], answers: [], cards: {}, q: [], run: null, name: "" });
const slot = () => "af1:" + (uid || "guest");
const save = () => { D.run = R; write(slot(), D); };
const open = () => { D = { ...fresh(), ...read(slot(), {}) }; R = D.run; };
const now = () => new Date().toISOString();
const push = (t, row) => { if (uid) D.q.push({ t, row: { ...row, user_id: uid } }); };
const CONFLICT = { cards: "user_id,card_id", answers: "id", lesson_results: "id" };
let flushing = null;
function flush() {
  if (!uid) return Promise.resolve(true);
  return flushing ||= (async () => {
    const me = uid;
    while (uid === me && D.q.length) {
      const t = D.q[0].t, batch = [];
      for (const o of D.q) { if (o.t !== t || batch.length >= 100) break; batch.push(o); }
      // Une même carte ne peut apparaître qu'une fois par envoi : on garde la dernière version.
      const rows = [...new Map(batch.map(o => [o.row.card_id || o.row.id, o.row])).values()];
      const { error } = await sb.from(t).upsert(rows, { onConflict: CONFLICT[t] });
      if (uid !== me) return false;
      if (error) { ui.sync = "wait"; return false; }
      D.q.splice(0, batch.length); save();
    }
    ui.sync = "ok"; return true;
  })().catch(() => { ui.sync = "wait"; return false; }).finally(() => { flushing = null; });
}
async function pull() {
  const me = uid;
  if (!me || !(await flush()) || uid !== me) return;
  const [r, a, c, p] = await Promise.all([
    sb.from("lesson_results").select("id,lesson_id,score,total,finished_at").order("finished_at", { ascending: false }).limit(1000),
    sb.from("answers").select("id,exercise_id,rule_id,lesson_id,correct,given,answered_at").order("answered_at", { ascending: false }).limit(800),
    sb.from("cards").select("card_id,due,fsrs").limit(1000),
    sb.from("profiles").select("display_name").maybeSingle()]);
  if (uid !== me || D.q.length || r.error || a.error || c.error) return;
  D.results = r.data.reverse(); D.answers = a.data.reverse();
  D.cards = Object.fromEntries(c.data.map(x => [x.card_id, { due: x.due, fsrs: x.fsrs }]));
  D.name = p.data?.display_name || ""; save();
}
async function setUser(user) {
  if ((user?.id || null) === uid) return;
  const guest = !uid && D ? D : null;
  uid = user?.id || null; login = (user?.email || "").replace(DOMAIN, ""); open();
  // Une progression commencée sans compte rejoint le compte.
  if (uid && guest && (guest.results.length || guest.answers.length)) {
    guest.results.forEach(x => { D.results.push(x); push("lesson_results", x); });
    guest.answers.forEach(x => { D.answers.push(x); push("answers", x); });
    for (const [id, c] of Object.entries(guest.cards)) if (!D.cards[id]) { D.cards[id] = c; push("cards", { card_id: id, ...c, updated_at: now() }); }
    R ||= guest.run; try { localStorage.removeItem("af1:guest"); } catch {}
  }
  save(); await pull();
}

// ---------- Révision espacée
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(4, 0, 0, 0); return d; };
function setCard(id, fsrs) { D.cards[id] = { due: new Date(fsrs.due).toISOString(), fsrs: JSON.parse(JSON.stringify(fsrs)) }; push("cards", { card_id: id, ...D.cards[id], updated_at: now() }); }
const addCard = id => { if (!D.cards[id]) setCard(id, { ...F.createEmptyCard(new Date()), due: tomorrow() }); };
const rate = (id, ok) => setCard(id, sched.next(D.cards[id].fsrs, new Date(), ok ? F.Rating.Good : F.Rating.Again).card);
const known = id => C.words[id] || (C.ex[id] && !C.ex[id].listen);
const due = () => Object.entries(D.cards).filter(([id, c]) => known(id) && new Date(c.due) <= new Date()).sort((a, b) => a[1].due < b[1].due ? -1 : 1).map(x => x[0]);

// ---------- Outils
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";");
const es = (t, tag = "p") => `<${tag} class="es" lang="es">${t}</${tag}>`;
const plain = s => s.toLowerCase().replace(/[’`´]/g, "'").replace(/œ/g, "oe").replace(/[.,!?;:«»"-]/g, " ").replace(/\s*'\s*/g, "'").replace(/\s+/g, " ").trim();
const bare = s => plain(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
// Son : vrais fichiers audio, chargés d'avance pour l'étape affichée.
const player = new Audio(), clips = new Map(); let playing = 0;
player.preload = "auto";
function preload(ids) { for (const id of ids) if (!clips.has(id)) { clips.set(id, null); fetch(`audio/${id}.mp3`).then(r => r.ok ? r.blob() : Promise.reject()).then(b => clips.set(id, URL.createObjectURL(b.type.startsWith("audio") ? b : new Blob([b], { type: "audio/mpeg" })))).catch(() => clips.delete(id)); } }
const hush = () => { playing++; player.pause(); };
function play(id, slow) {
  const n = ++playing; player.pause(); player.src = clips.get(id) || `audio/${id}.mp3`; player.playbackRate = player.defaultPlaybackRate = slow ? .75 : 1;
  const p = player.play(); if (p) p.catch(() => { if (n === playing) note("Le son n'a pas pu être lu. Vérifie ta connexion et le volume.", "No se pudo reproducir el audio. Revisa la conexión y el volumen."); });
}
let noteT; function note(f, e) { const t = $("#note"); t.innerHTML = `<p>${f}</p>${es(e)}`; t.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { t.hidden = true; }, 6000); }
const snd = (id, l = "Écouter", slow = 0, c = "ghost") => `<button class="${c} row" data-snd="${id}" ${slow ? 'data-slow="1"' : ""}>${spk} ${l}</button>`;
// Vibration : une courte si c'est juste, deux si c'est faux. iPhone n'a pas cette fonction : on passe par un interrupteur caché, sans garantie.
const buzz = ok => { try { if (navigator.vibrate) navigator.vibrate(ok ? 40 : [70, 60, 70]); else { const l = $("#haptic"); l.click(); if (!ok) setTimeout(() => l.click(), 130); } } catch {} };
const full = e => e.q && e.q.includes("___") ? e.q.replace("___", e.a[0]).replace("' ", "'") : e.a[0];
const unitOf = id => C.units.find(u => id.startsWith(u.id + "-"));
const ruleOf = id => unitOf(id).rules.find(r => r.id === id);
const kind = id => id === "review" ? "review" : id.split("-")[2][0];
function title(id) {
  if (id === "review") return ["Révisions du jour", "Repasos del día"];
  const k = kind(id); if (k === "r") { const r = ruleOf(id); return [r.fr, r.es]; }
  return k === "m" ? ["On mélange les règles", "Mezclamos las reglas"] : ["Bilan de l'unité", "Balance de la unidad"];
}
const done = id => D.results.some(r => r.lesson_id === id);
const path = () => C.units.flatMap(u => u.seq);
const upNext = () => path().find(id => !done(id));

// ---------- Séance
function start(id) {
  if (R && R.id === id && R.i < R.steps.length - 1) return go("run");
  let s = [];
  const cards = (max) => due().slice(0, max).map(c => ({ k: "card", c, p: 0 }));
  const X = (ids, p) => ids.map(x => ({ k: "ex", x, p }));
  if (id === "review") s = [...cards(40), { k: "end", p: 0 }];
  else if (kind(id) === "r") {
    const l = C.lessons[id];
    s = [...cards(REVIEW_MAX), { k: "words", p: 1 }, { k: "rule", p: 1 }, ...X(l.ex, 2), { k: "dialog", p: 3 }, ...X(l.lq, 3), { k: "write", p: 4 }, { k: "end", p: 4 }];
  } else {
    // Mélange : d'abord les exercices ratés la dernière fois, puis un tirage équilibré entre les règles.
    const u = unitOf(id), rules = u.rules.slice(0, id.endsWith("m1") ? 2 : 4), last = {};
    D.answers.forEach(a => last[a.exercise_id] = a.correct);
    const per = Math.ceil(14 / rules.length);
    const pick = rules.flatMap(r => shuffle(C.lessons[r.id].ex).sort((a, b) => (last[a] === false ? 0 : 1) - (last[b] === false ? 0 : 1)).slice(0, per));
    s = [...cards(REVIEW_MAX), ...X(shuffle(pick), 2), { k: "end", p: 2 }];
  }
  R = { id, steps: s, i: 0, good: 0, total: 0, miss: [] }; enter(); go("run");
}
function enter() {
  Object.assign(R, { pick: "", ord: [], txt: "", ok: null, accent: false, flip: false, model: false });
  const st = R.steps[R.i], e = st.x && C.ex[st.x];
  R.perm = e?.o ? shuffle(e.o.map((_, i) => i)) : [];
  if (e?.t === "order" && e.o.length > 1 && R.perm.every((x, i) => x === i)) R.perm.reverse();
  const nx = R.steps[R.i + 1];
  preload([st, nx].filter(Boolean).flatMap(x => x.k === "words" ? C.lessons[R.id].w : x.k === "dialog" ? [R.id + "-d"] : x.k === "write" ? [R.id + "-m"] : x.k === "card" ? [x.c] : x.k === "ex" && !C.ex[x.x].listen ? [x.x] : []));
  if (st.k === "end") finish();
}
function finish() {
  if (R.saved) return; R.saved = true;
  if (kind(R.id) === "r") C.lessons[R.id].w.forEach(addCard);
  if (R.total) { const row = { id: uuid(), lesson_id: R.id, score: R.good, total: R.total, finished_at: now() }; D.results.push(row); push("lesson_results", row); }
  save(); flush();
}
const given = e => e.t === "pick" ? R.pick : e.t === "order" ? (R.ord.length === e.o.length ? R.ord.map(x => e.o[x]).join(" ") : "") : R.txt.trim();
function check() {
  const st = R.steps[R.i], e = C.ex[st.x], a = given(e);
  if (!a || R.ok !== null) return;
  R.ok = e.a.some(x => bare(x) === bare(a));
  R.accent = R.ok && ["fill", "trad"].includes(e.t) && !e.a.some(x => plain(x) === plain(a));
  buzz(R.ok); R.total++; R.ok ? R.good++ : R.miss.push(e.id);
  const row = { id: uuid(), exercise_id: e.id, rule_id: e.rule, lesson_id: R.id, correct: R.ok, given: a.slice(0, 500), answered_at: now() };
  D.answers = [...D.answers, row].slice(-800); push("answers", row);
  if (!e.listen) { if (!R.ok) D.cards[e.id] ? rate(e.id, false) : addCard(e.id); }
  render("[data-a=next]"); $(".fb").scrollIntoView({ block: "nearest" }); flush();
}

// ---------- Vues
const spk = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/></svg>';
const ART = {
  "a1-3": '<circle cx="500" cy="80" r="62" fill="#aef6c7"/><path d="M0 172h640v48H0z" fill="#3e6259"/><path d="M0 172h640v8H0z" fill="#5b8266"/><ellipse cx="225" cy="186" rx="118" ry="13" fill="#212922" opacity=".5"/><ellipse cx="220" cy="178" rx="108" ry="13" fill="#f4fbf6"/><path d="M148 86h140c0 56-22 86-70 86s-70-30-70-86z" fill="#fff"/><path d="M252 86h36c0 56-22 86-70 86 26-14 34-44 34-86z" fill="#d9f7e4"/><path d="M284 100c40-8 44 44-8 44" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/><ellipse cx="218" cy="87" rx="70" ry="12" fill="#212922"/><path d="M190 62c-14-14 14-22 0-40M224 58c-14-14 14-22 0-40" fill="none" stroke="#aef6c7" stroke-width="7" stroke-linecap="round"/><ellipse cx="470" cy="186" rx="124" ry="10" fill="#212922" opacity=".5"/><path d="M352 172c-10-34 40-56 118-56s130 22 118 56c-4 12-232 12-236 0z" fill="#d8a35d"/><path d="M356 176c40 8 190 8 230 0 6-10 4-20-4-28-20 20-190 26-226 28z" fill="#b57f3e"/><path d="M406 126l22 26M452 118l22 28M500 118l20 28M546 128l14 22" stroke="#f3d6a4" stroke-width="9" stroke-linecap="round"/>',
  "a1-2": '<circle cx="110" cy="70" r="46" fill="#aef6c7"/><path d="M0 180h640v40H0z" fill="#5b8266"/><ellipse cx="330" cy="184" rx="190" ry="10" fill="#212922" opacity=".45"/><path d="M200 96h240v88H200z" fill="#f4fbf6"/><path d="M360 96h80v88h-80z" fill="#d9f7e4"/><path d="M176 100L320 18l144 82z" fill="#3e6259"/><path d="M320 18l144 82h-60z" fill="#2f4d45"/><path d="M296 124h48v60h-48z" fill="#d8a35d"/><circle cx="334" cy="156" r="4" fill="#212922"/><path d="M222 118h50v36h-50zM370 118h50v36h-50z" fill="#aef6c7"/><path d="M247 118v36M222 136h50M395 118v36M370 136h50" stroke="#294936" stroke-width="4"/><path d="M534 184v-40" stroke="#b57f3e" stroke-width="12"/><circle cx="534" cy="108" r="46" fill="#3e6259"/><circle cx="520" cy="96" r="26" fill="#5b8266"/>',
  "": '<path d="M0 190h640v30H0z" fill="#3e6259"/><path d="M100 24h220a24 24 0 0 1 24 24v66a24 24 0 0 1-24 24H176l-44 38 6-38h-38a24 24 0 0 1-24-24V48a24 24 0 0 1 24-24z" fill="#aef6c7"/><text x="210" y="98" font-size="48" font-weight="800" text-anchor="middle" fill="#212922">Bonjour</text><path d="M392 66h152a24 24 0 0 1 24 24v52a24 24 0 0 1-24 24h-20l8 34-46-34h-94a24 24 0 0 1-24-24V90a24 24 0 0 1 24-24z" fill="#f4fbf6"/><text x="468" y="130" font-size="42" font-weight="800" text-anchor="middle" fill="#294936">¡Hola!</text>' };
const art = id => `<svg viewBox="0 0 640 220" aria-hidden="true">${ART[id] || ART[""]}</svg>`;
const seg = (k, o, v) => `<div class="seg" role="group" aria-label="Choix">${o.map(([x, l]) => `<button data-set="${k}" data-val="${x}" aria-pressed="${x === v}">${l}</button>`).join("")}</div>`;
const chip = (k, [v, l]) => `<button class="chip" data-set="${k}" data-val="${v}" aria-pressed="${ui[k] === v}">${l}</button>`;
const how = ([f, e]) => `<div><h1 tabindex="-1" class="task">${f}</h1>${es(e)}</div>`;
const next = (l = "Continuer") => `<button class="btn" data-a="next">${l}</button>`;
const ruleBody = id => { const l = C.lessons[id]; return `<p>${l.x[0]}</p>${es(l.x[1])}<div class="forms">${l.f.map(r => `<div><b>${r[0]}</b>${r[1]}<p class="small">${r[2]}</p>${es(r[3])}</div>`).join("")}</div><div class="card"><h2>À retenir</h2><p>${l.trap[0]}</p>${es(l.trap[1])}</div>`; };
const missed = ids => ids.length ? `<ul class="list">${[...new Set(ids)].map(i => `<li>${esc(full(C.ex[i]))}</li>`).join("")}</ul>` : `<p>Aucune erreur, bravo.</p>${es("Ningún error, ¡enhorabuena!")}`;
function progress() {
    const seen = C.units.flatMap(u => u.rules).map(r => { const a = D.answers.filter(x => x.rule_id === r.id && !C.ex[x.exercise_id]?.listen).slice(-10); return [r, a.length, a.filter(x => x.correct).length]; }).filter(x => x[1]);
    const lessons = new Set(D.results.map(r => r.lesson_id)).size, words = Object.keys(D.cards).filter(i => C.words[i]).length, days = new Set(D.results.map(r => new Date(r.finished_at).toDateString())).size;
    return `<h2>Mes progrès</h2><div class="nums">${[[days, days > 1 ? "jours actifs" : "jour actif"], [lessons, lessons > 1 ? "séances différentes" : "séance"], [words, "mots appris"]].map(x => `<div class="card"><b>${x[0]}</b>${x[1]}</div>`).join("")}</div>${seen.length ? `<details class="fold" data-fold="rules" ${ui.fold.rules ? "open" : ""}><summary><h2>Mes règles</h2><p>${seen.length} règle${seen.length > 1 ? "s" : ""} travaillée${seen.length > 1 ? "s" : ""}</p>${es("Mis reglas")}</summary><div class="stack inner">${seen.map(([r, n, k]) => `<div><div class="row between"><b>${r.fr}</b><span>${k} sur ${n}</span></div>${es(r.es)}<div class="bar" aria-hidden="true"><i style="width:${k / n * 100}%"></i></div></div>`).join("")}<p class="small">Calcul sur tes 10 dernières réponses par règle.</p></div></details>` : `<p>Fais ta première séance pour voir tes règles ici.</p>${es("Haz tu primera sesión para ver aquí tus reglas.")}`}`;
}
const updateCard = () => ui.update ? `<div class="card row between"><div><h2>Nouvelle version disponible</h2>${es("Hay una nueva versión")}</div><button class="btn" data-a="update">Mettre à jour</button></div>` : "";
const V = {
  home() {
    const n = upNext(), resume = R && R.i > 0 && R.i < R.steps.length - 1 ? R.id : null, id = resume || n, d = due().length, u = id && id !== "review" ? unitOf(id) : null;
    const week = [...Array(7)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - 6 + i); return [x.toLocaleDateString("fr-FR", { weekday: "short" }).slice(0, 1).toUpperCase(), x.toLocaleDateString("fr-FR", { weekday: "long" }), D.results.some(r => new Date(r.finished_at).toDateString() === x.toDateString())]; });
    return `<section class="hero"><div class="wrap stack">${art(u?.id)}${id ? `<div><h1 tabindex="-1">${u ? u.fr : "Révisions"}</h1><p>${title(id)[0]}</p>${es(title(id)[1])}</div><div class="row"><button class="btn" data-start="${id}">${resume ? "Reprendre" : "Commencer"}</button><span>20 à 30 min</span></div>` : `<div><h1 tabindex="-1">Tu as fini les leçons disponibles</h1>${es("Has terminado las lecciones disponibles")}</div>`}</div></section>
<section class="wrap stack pad">${updateCard()}<div class="week" role="img" aria-label="Jours d'entraînement : ${week.filter(w => w[2]).map(w => w[1]).join(", ") || "aucun cette semaine"}">${week.map(w => `<span class="${w[2] ? "on" : ""}">${w[0]}</span>`).join("")}</div>
${d ? `<div class="card row between"><div><h2>${d} carte${d > 1 ? "s" : ""} à réviser</h2>${es("Tarjetas para repasar")}</div><button class="ghost" data-start="review">Réviser</button></div>` : ""}
${uid && !sub && canPush && Notification.permission === "default" || uid && IOS && !APP ? `<div class="card row between"><div><h2>Active tes rappels</h2>${es("Activa tus recordatorios")}</div><button class="ghost" data-v="account">Voir</button></div>` : ""}
<details class="fold" data-fold="path" ${ui.fold.path ? "open" : ""}><summary><h2>Le parcours</h2><p>${path().filter(done).length} séances sur ${path().length}</p>${es("El recorrido")}</summary><div class="stack inner">${seg("lv", [["A1", "A1"], ["A2", "A2"]], ui.lv)}<div>${C.units.filter(u => u.lv === ui.lv).map(u => { const k = u.seq.filter(done).length, st = !u.seq.length ? "" : k === u.seq.length ? "done" : u.seq.includes(n) ? "now" : ""; return `<div class="unit ${st}"><div class="dot" aria-hidden="true">${u.n}</div><details data-fold="${u.id}" ${ui.fold[u.id] ?? st === "now" ? "open" : ""}><summary><h3>${u.fr}</h3><p>${u.goal}</p>${es(u.goalEs)}<p class="small">${u.seq.length ? `${k} séance${k > 1 ? "s" : ""} sur ${u.seq.length}` : "Bientôt disponible"}</p></summary>${u.seq.length ? `<ol class="seq">${u.seq.map(s => `<li><button data-start="${s}"><span>${title(s)[0]}${es(title(s)[1], "span")}</span><b>${done(s) ? "Faite" : s === n ? "À faire" : ""}</b></button></li>`).join("")}</ol>` : `<ul>${u.rules.map(r => `<li>${r.fr}${es(r.es, "div")}</li>`).join("")}</ul>`}</details></div>`; }).join("")}</div></div></details>
${progress()}</section>`;
  },
  explore() {
    const L = C.units.filter(u => !ui.lx || u.lv === ui.lx).flatMap(u => u.rules.filter(r => !ui.cat || r.cat === ui.cat).map(r => [u, r]));
    return `<section class="wrap stack pad"><h1 tabindex="-1">Explorer les règles</h1><div class="row" role="group" aria-label="Niveau">${[["", "Tous"], ["A1", "A1"], ["A2", "A2"]].map(x => chip("lx", x)).join("")}</div><div class="row" role="group" aria-label="Catégorie">${[["", "Toutes"], ...Object.entries(CAT)].map(x => chip("cat", x)).join("")}</div><p role="status">${L.length} règles</p><ul class="list">${L.map(([u, r]) => { const b = `<span><b>${r.fr}</b>${es(r.es, "span")}<span class="small">${u.lv}, ${u.fr}${C.lessons[r.id] ? "" : " (bientôt)"}</span></span>`; return `<li>${C.lessons[r.id] ? `<button class="line" data-rule="${r.id}">${b}<span aria-hidden="true">›</span></button>` : b}</li>`; }).join("")}</ul></section>`;
  },
  rule() { const [f, e] = title(ui.rule); return `<section class="wrap stack pad"><div><button class="ghost" data-v="explore">Retour</button></div>${how([f, e])}${ruleBody(ui.rule)}<button class="btn" data-start="${ui.rule}">S'entraîner</button></section>`; },
  account() {
    const m = ui.msg ? `<div class="fb ${ui.msg[2] ? "" : "ko"}" role="alert"><p>${ui.msg[0]}</p>${es(ui.msg[1])}</div>` : "";
    if (LOCAL) return `<section class="wrap stack pad"><h1 tabindex="-1">Mon compte</h1><p>Ceci est la version d'essai : ta progression reste sur cet appareil. Les comptes et les rappels fonctionnent dans la version en ligne.</p>${es("Esta es la versión de prueba: tu progreso se queda en este dispositivo. Las cuentas y los recordatorios funcionan en la versión en línea.")}</section>`;
    if (uid) return `<section class="wrap stack pad"><h1 tabindex="-1">${esc(login)}</h1>${m}${remind()}<h2>Ma progression</h2><div><p role="status">${D.q.length ? "Des réponses attendent la connexion pour être envoyées." : "Ta progression est enregistrée en ligne."}</p>${es(D.q.length ? "Hay respuestas pendientes de enviar." : "Tu progreso está guardado en línea.")}</div><div class="row">${D.q.length ? '<button class="btn" data-a="resync">Envoyer maintenant</button>' : ""}<button class="ghost" data-a="out">Se déconnecter</button></div>${version()}</section>`;
    const up = ui.auth === "up";
    return `<section class="wrap stack pad"><h1 tabindex="-1">Mon compte</h1><p>Avec un compte, tu gardes ta progression sur tous tes appareils et tu reçois des rappels.</p>${es("Con una cuenta, guardas tu progreso en todos tus dispositivos y recibes recordatorios.")}${seg("auth", [["in", "Se connecter"], ["up", "Créer un compte"]], ui.auth)}<form id="auth-${ui.auth}" class="stack" method="post" action="./">${up ? `<div><label for="invite">Code d'invitation ${es("Código de invitación", "span")}</label><p id="ih" class="small">Il t'est donné par la personne qui t'invite. Rien n'est envoyé par courriel ni par SMS. ${es("Te lo da la persona que te invita. No se envía por correo ni por SMS.", "span")}</p><input id="invite" name="invite" aria-describedby="ih" value="${esc(ui.code || "")}" type="text" autocomplete="off" autocapitalize="characters" required></div>` : ""}<div><label for="username">Identifiant ${es("Usuario", "span")}</label>${up ? `<p id="uh" class="small">3 à 30 caractères : lettres sans accent, chiffres, tiret. ${es("De 3 a 30 caracteres: letras sin tilde, números, guion.", "span")}</p>` : ""}<input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required ${up ? 'minlength="3" maxlength="30" aria-describedby="uh"' : ""}></div><div><label for="password">Mot de passe ${es("Contraseña", "span")}</label>${up ? `<p id="ph" class="small">8 caractères minimum. ${es("Mínimo 8 caracteres.", "span")}</p>` : ""}<input id="password" name="password" type="password" autocomplete="${up ? "new-password" : "current-password"}" required ${up ? 'minlength="8" maxlength="72" aria-describedby="ph"' : ""}></div><div><button type="button" class="ghost" data-a="eye" aria-pressed="false">Afficher le mot de passe</button></div><p class="small">Quand ton téléphone le propose, accepte d'enregistrer l'identifiant et le mot de passe.</p>${es("Cuando el teléfono lo proponga, acepta guardar el usuario y la contraseña.")}${m}<button class="btn" type="submit">${up ? "Créer mon compte" : "Me connecter"}</button></form>${version()}</section>`;
  },
  run() {
    const st = R.steps[R.i], pc = R.i / Math.max(1, R.steps.length - 1) * 100;
    return `<section class="wrap stack pad"><div class="row between"><button class="ghost" data-v="home">Quitter</button><b>${["Révisions", "Découverte", "Exercices", "Écoute", "Production"][st.p]}</b></div><div class="bar" role="progressbar" aria-label="Avancement de la séance" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pc)}"><i style="width:${pc}%"></i></div>${K[st.k](st)}</section>`;
  } };
const HOW = { pick: ["Choisis la bonne réponse.", "Elige la respuesta correcta."], fill: ["Complète la phrase.", "Completa la frase."], order: ["Remets les mots dans l'ordre.", "Ordena las palabras."], trad: ["Traduis en français.", "Traduce al francés."] };
const hole = q => esc(q).replace("___", '<span aria-hidden="true">____</span><span class="vh">(mot à trouver)</span>');
const K = {
  card({ c }) {
    const w = C.words[c], e = C.ex[c], front = w ? w[1] : e.t === "order" ? R.perm.length ? "" : e.o.join(" / ") : e.q, back = w ? w[0] : full(e), sp = w || e.t === "trad";
    return `${how(w || e.t === "trad" ? ["Comment dit-on en français ?", "¿Cómo se dice en francés?"] : e.t === "order" ? ["Quelle est la phrase ?", "¿Cuál es la frase?"] : ["Quel mot manque ?", "¿Qué palabra falta?"])}<div class="card stack"><p class="q" ${sp ? 'lang="es"' : ""}>${e?.t === "order" ? esc([...e.o].sort((a, b) => a.localeCompare(b)).join(" / ")) : hole(front)}</p>${R.flip ? `<p class="q">${esc(back)}</p><div>${snd(c)}</div>` : ""}</div>${R.flip ? `<div class="row"><button class="ghost tall" data-card="0">À revoir</button><button class="btn" data-card="1">Je savais</button></div>` : `<button class="btn" data-a="flip">Voir la réponse</button>`}`;
  },
  words() { const W = C.lessons[R.id].w; return `${how(["Les mots du jour", "Las palabras del día"])}<div class="words">${W.map(i => { const [f, e] = C.words[i]; return `<button class="word" data-snd="${i}"><span><b>${f}</b><br>${es(e, "span")}</span>${spk}<span class="vh">Écouter</span></button>`; }).join("")}</div>${next()}`; },
  rule() { return `${how(title(R.id))}${ruleBody(R.id)}${next("J'ai compris")}`; },
  ex({ x }) {
    const e = C.ex[x], d = R.ok !== null, dis = d ? "disabled" : ""; let b = "";
    if (e.t === "pick") b = R.perm.map(i => `<button class="opt" data-pick="${esc(e.o[i])}" aria-pressed="${R.pick === e.o[i]}" ${dis}>${esc(e.o[i])}</button>`).join("");
    else if (e.t === "order") b = `<div class="slot row" role="group" aria-label="Ta phrase">${R.ord.map((i, n) => `<button class="ghost" data-un="${n}" ${dis}>${esc(e.o[i])}</button>`).join("")}</div><div class="row" role="group" aria-label="Mots disponibles">${R.perm.filter(i => !R.ord.includes(i)).map(i => `<button class="ghost" data-add="${i}">${esc(e.o[i])}</button>`).join("")}</div>`;
    else b = `<label for="ans" class="vh">Ta réponse</label><input type="text" id="ans" lang="fr" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(R.txt)}" ${d ? "readonly" : ""}>`;
    return `${how(HOW[e.t])}${e.q ? `<p class="q" ${e.t === "trad" ? 'lang="es"' : ""}>${hole(e.q)}</p>` : ""}<div class="stack tight">${b}</div><div role="status">${d ? `<div class="fb ${R.ok ? "" : "ko"}"><strong>${R.ok ? "C'est juste." : "Pas encore."}</strong>${R.ok && !R.accent ? "" : `<p>${R.accent ? "Attention aux accents : " : "Réponse : "}<b>${esc(full(e))}</b></p>`}<p>${e.why[0]}</p>${es(e.why[1])}${e.listen ? "" : `<div>${snd(e.id)}</div>`}</div>` : ""}</div>${d ? next() : `<button class="btn" data-a="check" ${given(e) ? "" : "disabled"}>Vérifier</button>`}`;
  },
  dialog() { const d = C.lessons[R.id].d; return `${how(["Écoute le dialogue.", "Escucha el diálogo."])}<div class="row">${snd(R.id + "-d", "Écouter", 0, "btn")}${snd(R.id + "-d", "Plus lentement", 1, "ghost tall")}</div><details><summary>Lire le texte ${es("Leer el texto", "span")}</summary><div class="stack tight">${d.map(x => `<p><b>${x[0]} :</b> ${x[1]}</p>`).join("")}</div></details>${next("Répondre aux questions")}`; },
  write() { const w = C.lessons[R.id].wr; return `${how([w[0], w[1]])}<label for="prod" class="vh">Ton texte</label><textarea id="prod" rows="4" lang="fr" spellcheck="false">${esc(R.txt)}</textarea>${R.model ? `<div class="fb"><strong>Un exemple</strong><p>${w[2]}</p><p>Compare avec ton texte, puis dis-le à voix haute.</p>${es("Compara con tu texto y luego dilo en voz alta.")}<div>${snd(R.id + "-m")}</div></div>${next("C'est fait")}` : `<button class="btn" data-a="model" ${R.txt.trim() ? "" : "disabled"}>Comparer avec un exemple</button>`}`; },
  end() { return `<div><h1 tabindex="-1">Séance terminée</h1>${es("Sesión terminada")}</div>${R.total ? `<div class="card"><p class="big">${R.good} / ${R.total}</p><p>bonnes réponses</p>${es("respuestas correctas")}</div><h2>À revoir</h2>${missed(R.miss)}` : ""}<button class="btn" data-a="close">Terminer</button>${uid || LOCAL ? "" : `<p>Crée un compte pour garder ta progression sur tous tes appareils.</p>${es("Crea una cuenta para guardar tu progreso en todos tus dispositivos.")}`}`; } };

// ---------- Rappels
const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
const APP = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let sub = null; // { endpoint, t1, t2 } quand les rappels sont actifs sur cet appareil
function remind() {
  const t = sub || { t1: "12:30", t2: "19:00" };
  let b;
  if (IOS && !APP) b = `<p>Sur iPhone, installe d'abord l'appli : dans Safari, touche Partager, puis « Sur l'écran d'accueil ». Ouvre-la ensuite depuis son icône et reviens ici.</p>${es("En iPhone, primero instala la app: en Safari, toca Compartir y luego «Añadir a pantalla de inicio». Ábrela desde su icono y vuelve aquí.")}`;
  else if (!canPush) b = `<p>Ce navigateur ne permet pas les rappels. Essaie avec Chrome sur Android, ou installe l'appli.</p>${es("Este navegador no permite recordatorios. Prueba con Chrome en Android o instala la app.")}`;
  else if (Notification.permission === "denied") b = `<p>Les notifications sont bloquées. Autorise-les dans les réglages de ton téléphone, puis reviens ici.</p>${es("Las notificaciones están bloqueadas. Permítelas en los ajustes del teléfono y vuelve aquí.")}`;
  else b = `<form id="remind" class="stack"><div class="times"><div><label for="t1">Premier rappel ${es("Primer aviso", "span")}</label><input id="t1" name="t1" type="time" required value="${t.t1.slice(0, 5)}"></div><div><label for="t2">Second rappel ${es("Segundo aviso", "span")}</label><input id="t2" name="t2" type="time" required value="${t.t2.slice(0, 5)}"></div></div><div class="row"><button class="btn" type="submit">${sub ? "Enregistrer les heures" : "Activer les rappels"}</button>${sub ? '<button type="button" class="ghost tall" data-a="unremind">Désactiver</button>' : ""}</div></form>`;
  return `<div class="card stack"><div><h2>Mes 2 rappels par jour</h2>${es("Mis 2 recordatorios al día")}</div><p role="status">${sub ? "Les rappels sont actifs sur cet appareil." : "Les rappels sont désactivés sur cet appareil."}</p>${b}</div>`;
}
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("sw")), 10000))]);
async function loadSub() {
  sub = null; if (LOCAL || !uid || !canPush) return;
  try {
    const p = await (await swReady()).pushManager.getSubscription(); if (!p || Notification.permission !== "granted") return;
    const { data } = await sb.from("push_subscriptions").select("endpoint,t1,t2").eq("endpoint", p.endpoint).maybeSingle(); sub = data || null;
  } catch {}
}
async function saveSub(t1, t2) {
  if (await Notification.requestPermission() !== "granted") return ["Tu dois autoriser les notifications pour recevoir les rappels.", "Tienes que permitir las notificaciones para recibir los avisos."];
  const reg = await swReady(), res = await fetch(url + "/functions/v1/push"); if (!res.ok) throw new Error("key");
  const k = (await res.json()).key, raw = Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt());
  let p = await reg.pushManager.getSubscription(); if (p && !sub) { await p.unsubscribe(); p = null; }
  p ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  const j = p.toJSON(), same = sub && sub.t1.slice(0, 5) === t1 && sub.t2.slice(0, 5) === t2;
  const { error } = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, user_id: uid, p256dh: j.keys.p256dh, auth: j.keys.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris", t1, t2, ...(same ? {} : { sent1: null, sent2: null }) }, { onConflict: "endpoint" });
  if (error) throw error;
  sub = { endpoint: j.endpoint, t1, t2 }; return null;
}
async function dropSub() {
  try { const p = canPush && await (await swReady()).pushManager.getSubscription(); if (p) { await sb.from("push_subscriptions").delete().eq("endpoint", p.endpoint); await p.unsubscribe(); } } catch {}
  sub = null;
}

// ---------- Mises à jour
async function checkUpdate() {
  if (LOCAL) return null;
  try { const v = (await (await fetch("version.json?" + Date.now(), { cache: "no-store" })).json()).version; ui.update = v !== VERSION; return ui.update; } catch { return null; }
}
const version = () => `<h2>Version de l'appli</h2><p class="small">Version ${VERSION}</p>${updateCard() || `<div><button class="ghost" data-a="look">Rechercher une mise à jour</button></div>`}`;

// ---------- Affichage et actions
let showEs = read("af1:es", true); ui.fold = read("af1:fold", {});
function render(focus) {
  document.body.classList.toggle("no-es", !showEs); $("#tr").setAttribute("aria-pressed", showEs);
  A.innerHTML = V[ui.v](); const tab = ui.v === "rule" ? "explore" : ui.v;
  document.querySelectorAll("nav button").forEach(b => b.dataset.v === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  $("nav").hidden = ui.v === "run"; save();
  if (focus === "top") { scrollTo(0, 0); $("h1", A)?.focus({ preventScroll: true }); } else if (focus) $(focus, A)?.focus();
}
const go = v => { hush(); if (v !== ui.v) ui.msg = null; ui.v = v; render("top"); };
const ACT = {
  flip() { R.flip = true; render("[data-card='1']"); }, check, model() { R.model = true; render("[data-a=next]"); },
  next() { R.i++; enter(); go("run"); }, close() { R = null; go("home"); },
  async look() { const u = await checkUpdate(); ui.msg = u ? null : u === false ? ["Tu as la dernière version.", "Tienes la última versión.", 1] : ERR.net; render("top"); },
  async update() {
    save(); try { const g = await navigator.serviceWorker?.getRegistration(); await g?.update(); for (const k of await caches.keys()) if (k.startsWith("francais-")) await caches.delete(k); } catch {}
    location.reload();
  },
  async resync() { await flush(); render(); },
  eye() { const f = $("#password"), b = $("[data-a=eye]"), on = f.type === "password"; f.type = on ? "text" : "password"; b.setAttribute("aria-pressed", on); b.textContent = on ? "Masquer le mot de passe" : "Afficher le mot de passe"; },
  async unremind() { await dropSub(); ui.msg = ["Rappels désactivés.", "Recordatorios desactivados.", 1]; render("top"); },
  async out() { if (D.q.length && !(await flush())) { ui.msg = ["Impossible d'envoyer tes dernières réponses. Reconnecte-toi à internet avant de te déconnecter.", "No se pudieron enviar tus últimas respuestas. Conéctate a internet antes de cerrar sesión."]; return render(); } const k = slot(); await dropSub(); await sb.auth.signOut({ scope: "local" }); await setUser(null); try { localStorage.removeItem(k); } catch {} go("account"); } };
document.addEventListener("click", ev => {
  const b = ev.target.closest("button"); if (!b || b.disabled || b.type === "submit" && b.form) return; const d = b.dataset;
  if (b.id === "tr") { showEs = !showEs; write("af1:es", showEs); render(); }
  else if (d.v) go(d.v); else if (d.snd) play(d.snd, d.slow); else if (d.a) ACT[d.a](); else if (d.start) start(d.start);
  else if (d.rule) { ui.rule = d.rule; go("rule"); }
  else if (d.set) { ui[d.set] = d.val; ui.msg = null; render(`[data-set="${d.set}"][data-val="${d.val}"]`); }
  else if (d.card) { rate(R.steps[R.i].c, d.card === "1"); ACT.next(); flush(); }
  else if (d.pick) { R.pick = d.pick; render(".opt[aria-pressed=true]"); }
  else if (d.add) { R.ord.push(+d.add); render(R.ord.length === R.perm.length ? "[data-a=check]" : "[data-add]"); }
  else if (d.un) { R.ord.splice(+d.un, 1); render("[data-add]"); }
});
document.addEventListener("click", ev => { const d = ev.target.closest("summary")?.parentElement, k = d?.dataset.fold; if (k) { ui.fold[k] = !d.open; write("af1:fold", ui.fold); } });
document.addEventListener("input", ev => { const t = ev.target; if (t.id !== "ans" && t.id !== "prod") return; R.txt = t.value; const b = $(t.id === "ans" ? "[data-a=check]" : "[data-a=model]", A); if (b) b.disabled = !R.txt.trim(); save(); });
document.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.id === "ans" && R.ok === null) { ev.preventDefault(); check(); } });
const ERR = { invite: ["Ce code d'invitation n'est pas valable.", "Este código de invitación no es válido."], exists: ["Cet identifiant est déjà pris. Choisis-en un autre.", "Este usuario ya existe. Elige otro."], weak: ["Ce mot de passe est trop simple. Choisis-en un plus long.", "Esta contraseña es demasiado simple. Elige una más larga."], invalid: ["Vérifie le code et le mot de passe.", "Revisa el código y la contraseña."], username: ["Cet identifiant n'est pas possible. Utilise des lettres sans accent, des chiffres ou un tiret.", "Este usuario no es válido. Usa letras sin tilde, números o guion."], bad: ["Identifiant ou mot de passe incorrect.", "Usuario o contraseña incorrectos."], net: ["Le service ne répond pas. Réessaie dans un instant.", "El servicio no responde. Inténtalo de nuevo en un momento."] };
document.addEventListener("submit", async ev => {
  ev.preventDefault(); if (ui.busy) return;
  const f = ev.target, v = Object.fromEntries(new FormData(f)), btn = $("[type=submit]", f); let err = null;
  ui.busy = true; btn.disabled = true; btn.textContent = "Un instant…";
  if (f.id === "remind") {
    try { err = await saveSub(v.t1, v.t2); } catch { err = ERR.net; }
    ui.busy = false; ui.msg = err || [`Rappels enregistrés : ${v.t1} et ${v.t2}.`, `Recordatorios guardados: ${v.t1} y ${v.t2}.`, 1];
    if (ui.v === "account") render("top"); return;
  }
  v.username = v.username.trim().toLowerCase();
  try {
    if (ui.auth === "up") { const { error } = await sb.functions.invoke("join", { body: v }); if (error) { let c = "net"; try { c = (await error.context.json()).code; } catch {} err = ERR[c] || ERR.net; } }
    if (!err) { const { data, error } = await sb.auth.signInWithPassword({ email: v.username + DOMAIN, password: v.password }); if (error) err = error.status === 400 ? ERR.bad : ERR.net; else await setUser(data.user); }
  } catch { err = ERR.net; }
  if (!err) {
    // Propose l'enregistrement : interface dédiée sur Chrome, vraie navigation pour Safari et les autres.
    if (window.PasswordCredential) try { await navigator.credentials.store(new PasswordCredential({ id: v.username, password: v.password })); } catch {}
    location.reload(); ui.v = "home"; return;
  }
  ui.busy = false; ui.msg = err; render(); for (const k of ["invite", "username"]) { const i = document.getElementById(k); if (i) i.value = v[k] || ""; } $("#password").focus();
});
addEventListener("online", () => flush());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkUpdate().then(u => { if (u && ui.v === "home") render(); });
  if (!document.hidden && uid && ui.v !== "run" && ui.v !== "account") pull().then(() => { if (ui.v === "home") render(); }); });

(async () => {
  try { C = await (await fetch("content/contenu.json")).json(); }
  catch { A.innerHTML = '<div class="wrap pad"><h1>Contenu indisponible</h1><p>Vérifie ta connexion, puis recharge la page.</p></div>'; return; }
  let user = null; try { user = (await sb.auth.getSession()).data.session?.user || null; } catch {}
  if (user) { uid = user.id; login = (user.email || "").replace(DOMAIN, ""); } open();
  // Une séance enregistrée avant une mise à jour du contenu peut ne plus exister.
  if (R && !R.steps?.every(s => s.x ? C.ex[s.x] : s.c ? known(s.c) && D.cards[s.c] : true)) R = null;
  const inv = /^#invite=([\w-]{4,40})$/.exec(location.hash);
  if (inv) { history.replaceState(null, "", location.pathname); if (!uid && !LOCAL) { ui.code = inv[1].toUpperCase(); ui.auth = "up"; ui.v = "account"; } }
  checkUpdate().then(u => { if (u && ui.v !== "run" && !ui.code) render(); });
  render(); if (uid) { pull().then(() => { if (ui.v === "home") render(); }); loadSub().then(() => { if (ui.v === "home" || ui.v === "account" && !ui.busy) render(); }); }
  sb.auth.onAuthStateChange((e, s) => { if (e === "SIGNED_OUT" && uid) setTimeout(() => setUser(null).then(() => go("home"))); });
})();
if (!LOCAL && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js");
