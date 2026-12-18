import { STYLE, json, clean, parseJSON, allow, runAI, arith, leaks, looksLikeExercise, NIVEAUX, MATIERES, estLycee, matiereLabel } from "../../lib/shared.js";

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
  const key = "e8:" + mat + ":" + level + ":" + mode + ":" + notion.toLowerCase();
  const cacheable = mode !== "autrement" && !ex;
  if (cacheable) {
    const hit = await env.KV.get(key, "json");
    if (hit) return json(hit);
  }

  const gate = await allow(env, request);
  if (gate !== "ok") return json({ code: gate }, 429);

  const prev = mode === "autrement" ? clean(b.previous, 300) : "";
  const info = mat === "techno" && estLycee(level);
  const exemple = info
    ? "Puis un exemple pas à pas (3 à 5 étapes courtes) avec un petit cas concret : quelques lignes de Python très simples, ou une conversion en binaire, ou un schéma de réseau expliqué avec des mots. Chaque étape est expliquée. La DERNIÈRE étape donne ce que le programme affiche ou le résultat obtenu. Vérifie ton exemple en l’exécutant dans ta tête : il doit être juste."
    : (mat === "maths" || mat === "techno")
    ? "Puis un exemple résolu pas à pas avec TES propres nombres (3 à 5 étapes courtes). Chaque étape montre le calcul avec les vrais nombres. La DERNIÈRE étape donne le résultat final chiffré. Vérifie que ton exemple est juste."
    : "Puis un exemple pas à pas (3 à 5 étapes courtes) avec UNE vraie phrase qui CONTIENT réellement la notion (pour une figure de style : une phrase qui en contient une, comme une métaphore ou une comparaison ; pour un temps ou une règle : une phrase correcte). Étapes : 1) la phrase, 2) ce qu’on repère, 3) pourquoi c’est bien cette notion, 4) ce qu’il faut retenir. Pas de « résultat chiffré ». Ne dis JAMAIS que l’exemple ne contient pas la notion. Chaque étape est une phrase complète terminée par un point. " + (mat === "anglais" ? "Donne la phrase d’exemple en anglais, puis sa traduction en français." : "Écris tout en français, sans phrase en anglais ni traduction.") + " Vérifie que ton exemple illustre vraiment la notion.";
  const base = "Matière : " + matiereLabel(mat, level) + "\nNotion : " + notion + "\nNiveau : " + NIVEAUX[level] + " (programme français)" + (estLycee(level) ? "\nNiveau lycée : tu peux utiliser le vocabulaire du programme, mais explique chaque mot nouveau." : "") + "\nConsigne : " + MODES[mode] +
    (prev ? "\nExplication précédente : " + prev : "") +
    (ex ? "\nATTENTION : ce que l’élève a tapé est un exercice ou une question, pas une notion de cours. Ne donne PAS la réponse. Trouve la notion qui est derrière (par exemple « l’addition ») et explique-la avec D’AUTRES nombres que ceux de l’élève." + (res !== null ? " N’écris JAMAIS le nombre " + res + " dans ta réponse : choisis un exemple dont le résultat est différent." : "") : "") +
    "\nDonne l’idée en UNE phrase, exacte et complète (pas de demi-vérité, et cohérente avec ton exemple). " + exemple +
    " Si la notion est très large (par exemple « les figures de style »), choisis UNE seule partie et dis-le dans l’idée (« Il en existe plusieurs ; voici la métaphore. »). Termine par l’erreur classique : UNE phrase précise qui montre l’erreur exacte et la bonne version (par exemple « on écrit X au lieu de Y »). Elle doit être vraie, fréquente chez les élèves, et ne contredire ni ton idée ni ton exemple." +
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
