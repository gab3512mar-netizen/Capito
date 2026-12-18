import { STYLE, json, clean, parseJSON, allow, runAI, calc, norm, leaks, NIVEAUX, MATIERES, estLycee, matiereLabel } from "../../lib/shared.js";

function valider(e, mat) {
  if (!e || typeof e.enonce !== "string" || !e.enonce.trim()) return null;
  const enonce = e.enonce.trim().slice(0, 400);
  const rep = String(e.reponse ?? "").trim();
  const langue = mat === "francais" || mat === "anglais";
  if (e.type === "nombre" && !langue) {
    const v = calc(e.calcul), r = calc(rep);
    if (isNaN(v) || isNaN(r) || Math.abs(v - r) > 1e-6) return null; // la réponse doit être confirmée par un vrai calcul
    if (leaks(enonce, r)) return null;                                // la réponse ne doit pas être dans l’énoncé
    return { type: "nombre", enonce, rep: String(r) };
  }
  if (e.type === "choix" && langue) {
    const ch = Array.isArray(e.choix) ? e.choix.map(x => String(x).trim().slice(0, 200)).filter(Boolean) : [];
    const L = rep.toUpperCase();
    if (ch.length !== 3 || !/^[ABC]$/.test(L) || new Set(ch.map(norm)).size !== 3) return null;
    return { type: "choix", enonce, choix: ch, rep: L };
  }
  if (e.type === "texte" && !langue) {
    if (!norm(rep) || rep.length > 20 || norm(enonce).includes(norm(rep))) return null;
    return { type: "texte", enonce, rep };
  }
  return null;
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
    ? "Chaque exercice est un QCM : type \"choix\", un énoncé court, un tableau \"choix\" de 3 propositions (sans lettre devant) et \"reponse\" = la lettre A, B ou C de la bonne proposition. Une seule proposition est vraiment correcte. Répartis les bonnes réponses sur des lettres différentes."
    : "Chaque exercice a une réponse unique et courte : soit type \"nombre\" (reponse = un seul nombre entier ou décimal exact, sans unité, sans arrondi ; \"calcul\" = expression avec uniquement des chiffres et + - * / ^ ( ) . et sqrt( ) qui donne exactement ce nombre, par exemple sqrt(5^2+12^2) ; la réponse doit tomber juste, par exemple une racine carrée d’un carré parfait), soit type \"texte\" (reponse = un seul mot ou une courte suite sans espace, par exemple 1011 ; pas de phrase). Précise l’unité attendue dans l’énoncé.";
  const prompt = "Matière : " + matiereLabel(mat, level) + "\nNotion : " + notion + "\nNiveau : " + NIVEAUX[level] + " (programme français)" +
    (estLycee(level) ? "\nNiveau lycée : mots du programme autorisés." : "") +
    "\nCrée 3 exercices d’entraînement sur cette notion, du plus facile au plus difficile. Énoncés courts et clairs, SANS la correction et SANS la réponse. " + regles +
    " Vérifie que chaque réponse est juste." +
    "\nRéponds UNIQUEMENT avec ce JSON : {\"exercices\":[{\"enonce\":\"\",\"type\":\"\",\"choix\":[],\"reponse\":\"\",\"calcul\":\"\"}]}";

  let ok = [], tot = 0;
  try {
    for (let i = 0; i < 2 && ok.length < 3; i++) {
      const r = parseJSON(await runAI(env, [{ role: "system", content: STYLE }, { role: "user", content: prompt }], 900));
      for (const e of (r && Array.isArray(r.exercices) ? r.exercices : [])) {
        tot++;
        const v = valider(e, mat);
        if (v && !ok.some(o => norm(o.enonce) === norm(v.enonce))) ok.push(v);
      }
    }
  } catch { return json({ code: "ai", why: "ex-ia" }, 502); }
  ok = ok.slice(0, 3);
  if (ok.length < 1) return json({ code: "ai", why: tot ? "ex-" + ok.length + "/" + tot : "ex-vide" }, 502);

  const id = crypto.randomUUID();
  await env.KV.put("x:" + id, JSON.stringify(ok.map(v => ({ type: v.type, rep: v.rep, enonce: v.enonce }))), { expirationTtl: 7200 });
  return json({ id, exercices: ok.map((v, n) => ({ n, type: v.type, enonce: v.enonce, choix: v.choix || null })) });
}
