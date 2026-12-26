// Assemble et vérifie le contenu : node scripts/build-content.mjs
import { writeFileSync } from "node:fs";
import P from "../content/programme.mjs";
import L from "../content/lecons-a1.mjs";
const units = [], lessons = {}, ex = {}, words = {};
const bad = [];
for (const lv of ["A1", "A2"]) P[lv].forEach((u, i) => {
  const id = `${lv.toLowerCase()}-${i + 1}`, src = L[id];
  const rules = u[3].map((r, n) => ({ id: `${id}-r${n + 1}`, cat: r[0], fr: r[1], es: r[2] }));
  units.push({ id, lv, n: i + 1, fr: u[0], goal: u[1], goalEs: u[2], rules, seq: src ? [1, 2].flatMap(k => [`${id}-r${2 * k - 1}`, `${id}-r${2 * k}`, `${id}-m${k}`]).concat(`${id}-b`) : [] });
  if (!src) return;
  if (src.length !== 4) bad.push(`${id} : ${src.length} leçons`);
  src.forEach((l, n) => {
    const rid = rules[n].id, all = [], lq = [];
    const add = (t, key, o, list = all) => {
      const x = { id: `${rid}-${t}${key + 1}`, rule: rid, why: l.why, ...o };
      if (!x.a?.length) bad.push(x.id + " sans réponse");
      if (x.o && x.t === "pick" && !x.a.every(a => x.o.includes(a))) bad.push(x.id + " réponse absente des choix");
      if (x.o && new Set(x.o).size !== x.o.length && x.t === "pick") bad.push(x.id + " choix en double");
      if (["pick", "fill"].includes(x.t) && list === all && (x.q.match(/___/g) || []).length !== 1) bad.push(x.id + " sans trou");
      ex[x.id] = x; list.push(x.id);
    };
    l.pick.forEach((p, k) => add("p", k, { t: "pick", q: p[0], o: p[1], a: [p[2]], ...(p[3] && { why: [p[3], p[4]] }) }));
    l.fill.forEach((p, k) => add("f", k, { t: "fill", q: p[0], a: p[1], ...(p[2] && { why: [p[2], p[3]] }) }));
    l.ord.forEach((p, k) => add("o", k, { t: "order", o: p[0].split("|"), a: [p[0].replace(/\|/g, " ").replace(/' /g, "'"), ...(p[1] || [])] }));
    l.tr.forEach((p, k) => add("t", k, { t: "trad", q: p[0], a: p[1] }));
    l.lq.forEach((p, k) => { const said = l.d.map(d => d[1]).join(" "); add("l", k, { t: "pick", listen: 1, q: p[0], o: p[1], a: [p[2]], why: ["Relis le dialogue pour vérifier.", "Vuelve a leer el diálogo para comprobarlo."] }, lq); });
    const wid = l.w.map((w, k) => { const k2 = `${rid}-w${k + 1}`; words[k2] = w; return k2; });
    lessons[rid] = { w: wid, x: l.x, f: l.f, trap: l.trap, ex: all, d: l.d, lq, wr: l.wr };
  });
});
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
writeFileSync(new URL("../content/contenu.json", import.meta.url), JSON.stringify({ units, lessons, ex, words }));
console.log(`${units.length} unités, ${units.flatMap(u => u.rules).length} règles, ${Object.keys(lessons).length} leçons, ${Object.keys(ex).length} exercices, ${Object.keys(words).length} mots`);
