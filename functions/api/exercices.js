import { STYLE, json, clean, parseJSON, allow, runAI, calc, norm, leaks, NIVEAUX, MATIERES, estLycee, matiereLabel } from "../../lib/shared.js";

// Lit un champ même si l’IA l’a écrit autrement (« réponse », « answer »…) ou sous forme d’objet
function champ(e, noms) {
  for (const k of Object.keys(e || {})) {
    if (noms.includes(norm(k))) {
      const v = e[k];
      return (v !== null && typeof v === "object") ? JSON.stringify(v) : String(v ?? "").trim();
    }
  }
  return "";
}
const REPONSE = ["reponse", "answer", "solution", "resultat", "correction", "corrige", "bonnereponse"];
const CALCUL = ["calcul", "calculation", "expression", "operation", "formule"];

// Nettoie une expression écrite « à la main » par l’IA : ×, ÷, ², etc.
function expr(s) {
  const parts = String(s ?? "").split("=").map(x => x.trim()).filter(Boolean);
  const best = parts.sort((a, b) => b.length - a.length)[0] || "";
  return best.replace(/(\d)\s*[x×·]\s*(?=[\d(√])/gi, "$1*").replace(/÷/g, "/").replace(/²/g, "^2").replace(/³/g, "^3").replace(/[−–]/g, "-");
}
function nombreDe(s) {
  let v = calc(expr(s));
  if (isNaN(v)) { const m = String(s ?? "").replace(",", ".").match(/-?\d+(?:\.\d+)?/); v = m ? parseFloat(m[0]) : NaN; }
  return v;
}
function typeDe(e, langue) {
  const t = norm(e.type);
  if (/choix|qcm|mcq/.test(t)) return "choix";
  if (/texte|text|mot/.test(t)) return "texte";
  if (/nomb|num|calc|entier|decim/.test(t)) return "nombre";
  if (Array.isArray(e.choix) && e.choix.length >= 3) return "choix";
  return langue ? "choix" : (e.calcul ? "nombre" : "texte");
}

// Renvoie l’exercice valide, ou un petit mot qui dit pourquoi il est refusé
function valider(e, mat) {
  if (!e || typeof e.enonce !== "string" || !e.enonce.trim()) return "enonce";
  const enonce = e.enonce.trim().slice(0, 400);
  const rep = champ(e, REPONSE);
  const calcul = champ(e, CALCUL);
  const langue = mat === "francais" || mat === "anglais";
  const type = typeDe(e, langue);
  if (langue !== (type === "choix")) return "type";
  if (type === "nombre") {
    let r = nombreDe(rep);
    const v = nombreDe(calcul);
    if (!isNaN(r) && leaks(enonce, r)) return "fuite";                       // la réponse ne doit pas être dans l’énoncé
    if (!isNaN(r) && !isNaN(v) && Math.abs(v - r) <= 1e-6) return { type: "nombre", enonce, rep: String(r) }; // confirmée par le calcul
    if (!isNaN(r)) return { type: "nombre", enonce, rep: String(r), verifier: true };                          // à confirmer par une résolution indépendante
    if (!isNaN(v)) return { type: "nombre", enonce, rep: String(v), verifier: true };                          // réponse absente : on part du calcul
    return { type: "nombre", enonce, rep: null, double: true };                                                // ni réponse ni calcul : deux résolutions indépendantes
  }
  if (type === "choix") {
    const ch = (Array.isArray(e.choix) ? e.choix : (Array.isArray(e.choices) ? e.choices : [])).map(x => String(x).trim().replace(/^[A-D]\s*[.):\-]\s*/i, "").slice(0, 200)).filter(Boolean);
    if (ch.length < 3 || ch.length > 4 || new Set(ch.map(norm)).size !== ch.length) return "choix";
    const lettres = "ABCD".slice(0, ch.length);
    let L = "";
    const m = rep.match(/^\(?([A-D])\)?(?:[.):\s]|$)/i);   // « B », « B. », « b) »…
    if (m) L = m[1].toUpperCase();
    else { const k = ch.findIndex(c => norm(c) === norm(rep.replace(/^[A-D]\s*[.):\-]\s*/i, ""))); if (k >= 0) L = lettres[k]; } // l’IA a donné le texte de la bonne réponse
    if (!L || !lettres.includes(L)) return "lettre";
    return { type: "choix", enonce, choix: ch, rep: L };
  }
  if (!norm(rep) || rep.length > 20) return "texte";
  if (norm(enonce).includes(norm(rep))) return "fuite";
  return { type: "texte", enonce, rep };
}

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  const notion = clean(b.notion, 80);
  const level = NIVEAUX[b.level] ? b.level : "4e";
  const mat = MATIERES[b.matiere] ? b.matiere : "maths";
  if (!notion) return json({ code: "bad" }, 400);

  const gate = await allow(env, request);
  if (gate !== "ok") return json({ code: gate }, 429);

  const langue = mat === "francais" || mat === "anglais";
  const regles = langue
    ? "Chaque exercice est un QCM : type \"choix\", un énoncé court, un tableau \"choix\" de 3 propositions (sans lettre devant) et \"reponse\" = UNIQUEMENT la lettre A, B ou C de la bonne proposition (une seule lettre). Une seule proposition est vraiment correcte. Répartis les bonnes réponses sur des lettres différentes."
    : "Le champ \"type\" vaut exactement \"nombre\", \"choix\" ou \"texte\". Chaque exercice a une réponse unique et courte : soit type \"nombre\" (reponse = UNIQUEMENT un nombre entier ou décimal exact, sans unité ni texte, sans arrondi ; \"calcul\" = expression avec uniquement des chiffres et + - * / ^ ( ) . et sqrt( ) qui donne exactement ce nombre, par exemple sqrt(5^2+12^2) ; la réponse doit tomber juste, par exemple une racine carrée d’un carré parfait), soit type \"texte\" (reponse = un seul mot ou une courte suite sans espace, par exemple 1011 ; pas de phrase). Précise l’unité attendue dans l’énoncé.";
  const prompt = "Matière : " + matiereLabel(mat, level) + "\nNotion : " + notion + "\nNiveau : " + NIVEAUX[level] + " (programme français)" +
    (estLycee(level) ? "\nNiveau lycée : mots du programme autorisés." : "") +
    "\nCrée 3 exercices d’entraînement sur cette notion, du plus facile au plus difficile. Énoncés courts et clairs, SANS la correction et SANS la réponse. " + regles +
    " Vérifie que chaque réponse est juste." +
    "\nLes clés JSON sont exactement : enonce, type, choix, reponse, calcul (sans accent, en minuscules)." +
    "\nRéponds UNIQUEMENT avec ce JSON : {\"exercices\":[{\"enonce\":\"\",\"type\":\"\",\"choix\":[],\"reponse\":\"\",\"calcul\":\"\"}]}";

  let ok = [], tot = 0, solves = 0;
  const raisons = {};
  try {
    for (let i = 0; i < 2 && ok.length < 3; i++) {
      const r = parseJSON(await runAI(env, [{ role: "system", content: STYLE }, { role: "user", content: prompt }], 900, i ? 0.6 : 0.2));
      for (const e of (r && Array.isArray(r.exercices) ? r.exercices : [])) {
        tot++;
        const v = valider(e, mat);
        if (typeof v === "string") { raisons[v] = (raisons[v] || 0) + 1; continue; }
        if (ok.some(o => norm(o.enonce) === norm(v.enonce))) continue;
        if (v.verifier || v.double) {
          const need = v.double ? 2 : 1;
          if (solves + need > 5) { raisons.limite = (raisons.limite || 0) + 1; continue; }
          solves += need;
          const resoudre = async (temp) => nombreDe(await runAI(env, [{ role: "system", content: "Tu résous des exercices. Réponds UNIQUEMENT par le nombre final, sans unité ni phrase." }, { role: "user", content: v.enonce }], 30, temp));
          const s1 = await resoudre(0);
          let cle = NaN;
          if (v.double) { const s2 = await resoudre(0.7); if (!isNaN(s1) && !isNaN(s2) && Math.abs(s1 - s2) <= 1e-6) cle = s1; }
          else if (!isNaN(s1) && Math.abs(s1 - parseFloat(v.rep)) <= 1e-6) cle = s1;
          if (isNaN(cle)) { raisons.solveur = (raisons.solveur || 0) + 1; continue; }
          if (leaks(v.enonce, cle)) { raisons.fuite = (raisons.fuite || 0) + 1; continue; }
          v.rep = String(cle);
        }
        ok.push(v);
      }
    }
  } catch { return json({ code: "ai", why: "ex-ia" }, 502); }
  ok = ok.slice(0, 3);
  if (ok.length < 1) return json({ code: "ai", why: tot ? "ex-" + ok.length + "/" + tot + "-" + Object.entries(raisons).map(([k, n]) => k + n).join(",") : "ex-vide" }, 502);

  const id = crypto.randomUUID();
  await env.KV.put("x:" + id, JSON.stringify(ok.map(v => ({ type: v.type, rep: v.rep, enonce: v.enonce }))), { expirationTtl: 7200 });
  return json({ id, exercices: ok.map((v, n) => ({ n, type: v.type, enonce: v.enonce, choix: v.choix || null })) });
}
