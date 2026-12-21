import { json, limite } from "../../lib/shared.js";

function egal(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function onRequestPost({ request, env }) {
  const t = env.ADMIN_TOKEN;
  if (!t || t.length < 20) return json({ code: "off" }, 503);
  let b; try { b = await request.json(); } catch { return json({ code: "bad" }, 400); }
  if (!(await limite(env, request, "adf", 10, false))) return json({ code: "limit" }, 429);
  if (typeof b.token !== "string" || !egal(b.token, t)) {
    await limite(env, request, "adf", 10);
    return json({ code: "non" }, 401);
  }

  if (b.action === "supprimer") {
    if (!/^[rm]:[0-9]+-[0-9a-f]{8}$/.test(b.key || "")) return json({ code: "bad" }, 400);
    await env.KV.delete(b.key);
    return json({ ok: true });
  }
  if (b.action === "purger") {
    if (!/^e\d+:(maths|francais|anglais|techno):(6e|5e|4e|3e|2de|1re|Tle):(normal|simple|autrement):/.test(b.key || "")) return json({ code: "bad" }, 400);
    await env.KV.delete(b.key);
    return json({ ok: true });
  }

  const l = await env.KV.list({ prefix: "r:", limit: 1000 });
  const keys = l.keys.map(k => k.name).slice(-20).reverse();
  const signalements = await Promise.all(keys.map(async k => ({ key: k, ...(await env.KV.get(k, "json")) })));
  const lm = await env.KV.list({ prefix: "m:", limit: 1000 });
  const mkeys = lm.keys.map(k => k.name).slice(-20).reverse();
  const messages = await Promise.all(mkeys.map(async k => ({ key: k, ...(await env.KV.get(k, "json")) })));
  const stats = (await env.KV.get("stats:v1", "json")) || {};
  const avis = Object.entries(stats).map(([k, v]) => ({ sujet: k, oui: v.oui, non: v.non }))
    .sort((a, c) => c.non - a.non || (c.oui + c.non) - (a.oui + a.non)).slice(0, 40);
  return json({ signalements, messages, avis, total: l.keys.length, totalMessages: lm.keys.length });
}
