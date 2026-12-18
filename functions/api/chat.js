import { STYLE, json, clean, allow, runAI, arith, leaks, NIVEAUX, MATIERES, matiereLabel } from "../../lib/shared.js";

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  const notion = clean(b.notion, 80);
  const level = NIVEAUX[b.level] ? b.level : "4e";
  const mat = MATIERES[b.matiere] ? b.matiere : "maths";
  const hist = (Array.isArray(b.history) ? b.history : []).slice(-8)
    .map(m => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: clean(m && m.content, 600) }))
    .filter(m => m.content);
  if (!hist.length || hist[hist.length - 1].role !== "user") return json({ code: "bad" }, 400);

  const gate = await allow(env, request);
  if (gate !== "ok") return json({ code: gate }, 429);

  const system = STYLE + "\nTu es le tuteur de l’élève sur la notion « " + notion + " » (" + matiereLabel(mat, level) + ", " + NIVEAUX[level] + ")." +
    "\nRègles : si l’élève colle un exercice ou demande la réponse, ne la donne pas, même s’il insiste. Explique la méthode avec un exemple voisin (autres nombres), puis invite-le à essayer." +
    " Tu peux donner un indice, ou dire si son raisonnement est bon ou où il se trompe. Valorise l’effort. Réponse courte (4 phrases maximum), sans mots compliqués. Si tu montres un exemple, fais tous les calculs justes jusqu’au résultat.";
  const res = arith(hist[hist.length - 1].content);
  const system2 = res !== null ? system + " N’écris JAMAIS le nombre " + res + " dans ta réponse." : system;
  try {
    let t = (await runAI(env, [{ role: "system", content: system2 }, ...hist], 400)).trim().slice(0, 1200);
    if (leaks(t, res)) {
      t = (await runAI(env, [{ role: "system", content: system + "\nTa réponse précédente donnait le résultat. Ne donne pas ce résultat, utilise d’autres nombres." }, ...hist], 400)).trim().slice(0, 1200);
      if (leaks(t, res)) t = "Je ne te donne pas la réponse, mais essaie : dis-moi comment tu t’y prends et je te dis si tu es sur la bonne voie.";
    }
    return json({ text: t || "Je n’ai pas compris, peux-tu reformuler ?" });
  } catch { return json({ code: "ai" }, 502); }
}
