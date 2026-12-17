import { STYLE, json, clean, parseJSON, allow, runAI, arith, leaks, looksLikeExercise, NIVEAUX, MATIERES, estLycee } from "../../lib/shared.js";

const MODES = {
  normal: "Explication normale.",
  autrement: "Explique avec une autre approche et un autre exemple que l’explication précédente.",
  simple: "Encore plus simple : mots du quotidien, phrases très courtes, comme pour un enfant de 10 ans."
};

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  const notion = clean(b.notion, 80);
  const level = NIVEAUX[b.level] ? b.level : "4e";
  const mat = MATIERES[b.matiere] ? b.matiere : "maths";
  const mode = MODES[b.mode] ? b.mode : "normal";
  if (!notion) return json({ code: "bad" }, 400);

  // Cache partagé : la même notion demandée par plusieurs élèves ne coûte qu'une fois
  const ex = looksLikeExercise(notion);
  const res = arith(notion);
  const key = "e4:" + mat + ":" + level + ":" + mode + ":" + notion.toLowerCase();
  const cacheable = mode !== "autrement" && !ex;
  if (cacheable) {
    const hit = await env.KV.get(key, "json");
    if (hit) return json(hit);
  }

  const gate = await allow(env, request);
  if (gate !== "ok") return json({ code: gate }, 429);

  const prev = mode === "autrement" ? clean(b.previous, 300) : "";
  const base = "Matière : " + MATIERES[mat] + "\nNotion : " + notion + "\nNiveau : " + NIVEAUX[level] + " (programme français)" + (estLycee(level) ? "\nNiveau lycée : tu peux utiliser le vocabulaire du programme, mais explique chaque mot nouveau." : "") + "\nConsigne : " + MODES[mode] +
    (prev ? "\nExplication précédente : " + prev : "") +
    (ex ? "\nATTENTION : ce que l’élève a tapé est un exercice ou une question, pas une notion de cours. Ne donne PAS la réponse. Trouve la notion qui est derrière (par exemple « l’addition ») et explique-la avec D’AUTRES nombres que ceux de l’élève." + (res !== null ? " N’écris JAMAIS le nombre " + res + " dans ta réponse : choisis un exemple dont le résultat est différent." : "") : "") +
    "\nDonne l’idée en UNE phrase, puis un exemple résolu pas à pas avec TES propres nombres ou phrases (3 à 5 étapes courtes). Chaque étape est concrète : un calcul avec les vrais nombres, ou l’analyse d’une vraie phrase. La DERNIÈRE étape donne le résultat final chiffré. Vérifie que ton exemple est juste. Termine par l’erreur classique en une phrase." +
    "\nRéponds UNIQUEMENT avec ce JSON : {\"titre\":\"\",\"idee\":\"\",\"etapes\":[\"\"],\"erreur\":\"\"}";

  let r = null;
  try {
    for (let i = 0; i < 2; i++) {
      const extra = i ? "\nTa réponse précédente donnait la réponse de l’élève. Recommence avec d’autres nombres." : "";
      r = parseJSON(await runAI(env, [{ role: "system", content: STYLE }, { role: "user", content: base + extra }], 700));
      if (r && typeof r.idee === "string" && Array.isArray(r.etapes) && !leaks(JSON.stringify(r), res)) break;
      if (i) r = leaks(JSON.stringify(r || {}), res) ? "exo" : null;
    }
  } catch { return json({ code: "ai" }, 502); }
  if (r === "exo") return json({ code: "exo" }, 422);
  if (!r || typeof r.idee !== "string" || !Array.isArray(r.etapes)) return json({ code: "ai" }, 502);

  const out = {
    titre: String(r.titre || notion).slice(0, 120),
    idee: String(r.idee).slice(0, 400),
    etapes: r.etapes.slice(0, 6).map(x => String(x).slice(0, 300)),
    erreur: String(r.erreur || "").slice(0, 300),
    note: ex ? "Tu as tapé un exercice. On t’explique la notion avec d’autres nombres : c’est à toi de faire ton exercice." : ""
  };
  if (cacheable) await env.KV.put(key, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 7 });
  return json(out);
}
