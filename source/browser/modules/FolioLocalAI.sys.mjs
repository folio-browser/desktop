/* AI models that run on this computer, for Folio agents (0.5.2b, Sammy 2026-12-22: "agents should not only support claude, in fact,
 * any local ai model can work"). Ollama is spoken to in its own language (that is the only way to give it enough memory for a web
 * page); LM Studio, llama.cpp, Jan and anything else with an OpenAI-style address go through /v1/chat/completions.
 * The model only gets words and Folio's tools: every step goes through FolioClaude.call(), so the same tabs-of-its-own rule and the
 * same "ask the person before posting" gate hold as for Claude (FolioAgents.guard). Nothing leaves the computer.
 * Prefs: folio.agents.local = addresses to look at; folio.agents.context = how much a model may hold in mind, in tokens. */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FolioClaude: "resource:///modules/FolioClaude.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PLACES = "http://127.0.0.1:11434 http://127.0.0.1:1234 http://127.0.0.1:8080 http://127.0.0.1:1337";
const TURNS = 90;          // steps before a run that goes nowhere is ended
const RESULT_CHARS = 9000; // the most of one page a small model gets at once
// Fewer tools = a small model picks the right one more often. No pictures: most local models can't see.
const SKIP = new Set(["tabs_list", "steps", "hover", "screenshot"]);

async function json(url, body, ms = 2500) {
  const ac = new AbortController(), t = lazy.setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, credentials: "omit", cache: "no-store", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; } finally { lazy.clearTimeout(t); }
}

export const FolioLocalAI = {
  models: [], // [{id: "ollama|http://…|name", name, base, api}]

  /** Every model on this computer that can use tools. */
  async find() {
    const bases = Services.prefs.getStringPref("folio.agents.local", PLACES).split(/\s+/).filter(b => /^https?:\/\//.test(b)).map(b => b.replace(/\/+$/, ""));
    const found = await Promise.all(bases.map(async base => {
      const o = await json(base + "/api/tags");
      if (Array.isArray(o?.models)) {
        const can = await Promise.all(o.models.map(async m => {
          const caps = (await json(base + "/api/show", { model: m.name }, 5000))?.capabilities;
          return !caps || caps.includes("tools") ? { id: `ollama|${base}|${m.name}`, name: m.name.replace(/:latest$/, ""), base, api: "ollama", model: m.name } : null;
        }));
        return can.filter(Boolean);
      }
      const v = await json(base + "/v1/models");
      return Array.isArray(v?.data) ? v.data.filter(m => m?.id && !/embed|whisper|tts/i.test(m.id)).map(m => ({ id: `openai|${base}|${m.id}`, name: String(m.id).split("/").pop().replace(/\.gguf$/i, ""), base, api: "openai", model: m.id })) : [];
    }));
    return (this.models = found.flat());
  },
  parse(id) { const [api, base, ...rest] = String(id || "").split("|"); return rest.length ? { id, api, base, model: rest.join("|"), name: rest.join("|").split("/").pop().replace(/:latest$/, "") } : null; },

  tools(list) { return list.filter(t => !SKIP.has(t.name)).map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } })); },

  /** One answer of the model: {text, calls: [{id, name, args}]}. Streamed, so a slow computer never runs into a timeout halfway. */
  async say(m, messages, tools, signal, ctx) {
    const ollama = m.api === "ollama";
    const body = ollama ? { model: m.model, messages, tools, stream: true, options: { num_ctx: ctx, temperature: 0.3 } } : { model: m.model, messages, tools, stream: true, temperature: 0.3 };
    const r = await fetch(m.base + (ollama ? "/api/chat" : "/v1/chat/completions"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal, credentials: "omit", cache: "no-store" });
    if (!r.ok) { let e = ""; try { const t = await r.text(); try { const j = JSON.parse(t); e = j.error?.message || j.error || t; } catch (x) { e = t; } } catch (x) {} throw new Error(String(e || "HTTP " + r.status).slice(0, 300)); }
    let text = "", buf = "", wrong = "";
    const calls = [], read = r.body.getReader(), dec = new TextDecoder();
    const line = l => {
      l = l.trim(); if (!ollama) { if (!l.startsWith("data:")) return; l = l.slice(5).trim(); }
      if (!l || l === "[DONE]") return;
      let j; try { j = JSON.parse(l); } catch (e) { return; }
      if (j.error) { wrong = String(j.error.message || j.error); return; }
      const d = ollama ? j.message : j.choices?.[0]?.delta;
      if (!d) return;
      if (typeof d.content === "string") text += d.content;
      for (const c of d.tool_calls || []) {
        if (ollama) calls.push({ id: c.id || "c" + calls.length, name: c.function?.name, args: c.function?.arguments });
        else {
          const at = calls[c.index ?? calls.length - 1] || (calls[c.index ?? calls.length] = { id: c.id || "c" + (c.index ?? 0), name: "", args: "" });
          if (c.function?.name) at.name += c.function.name;
          if (c.function?.arguments) at.args += typeof c.function.arguments === "string" ? c.function.arguments : JSON.stringify(c.function.arguments);
        }
      }
    };
    for (;;) {
      const { done, value } = await read.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); }
    }
    line(buf);
    if (wrong) throw new Error(wrong.slice(0, 300));
    text = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
    // some models write the call as text instead of making it
    if (!calls.length) for (const x of text.matchAll(/<tool_call>\s*(\{[\s\S]*?\})\s*(?:<\/tool_call>|$)/g)) { try { const j = JSON.parse(x[1]); calls.push({ id: "t" + calls.length, name: j.name, args: j.arguments || j.parameters || {} }); } catch (e) {} }
    text = text.replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g, "").trim();
    return { text, calls: calls.filter(c => c?.name).map(c => { let a = c.args; if (typeof a === "string") { try { a = JSON.parse(a || "{}"); } catch (e) { a = null; } } return { ...c, args: a }; }) };
  },

  /** Old pages are what fills a small model's memory: they go first, newest last, and it can read a page again. */
  trim(messages, ctx, fixed) {
    const room = ctx * 3 - fixed, size = () => messages.reduce((n, m) => n + (m.content?.length || 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0), 0);
    let over = size() - room;
    const olds = messages.filter(m => m.role === "tool" && m.content.length > 200);
    for (const m of olds.slice(0, -1)) { if (over <= 0) return; over -= m.content.length - 60; m.content = "[an older result, cut to save room; read it again if needed]"; }
    if (over > 0 && olds.length) { const l = olds.at(-1), keep = Math.max(1500, l.content.length - over - 60); if (keep < l.content.length) l.content = l.content.slice(0, keep) + "\n[cut: it was too long. Use find to get to a part of it]"; }
  },

  /** Does a whole job. Returns the report; throws when the model can't be used. */
  async work(run, brain, prompt, list) {
    const m = this.parse(brain), ac = new AbortController(), tools = this.tools(list);
    if (!m) throw new Error("this model isn't there any more");
    run.proc = { kill: () => ac.abort() };
    const ctx = Math.max(4096, Services.prefs.getIntPref("folio.agents.context", 16384)), names = new Set(tools.map(t => t.function.name));
    const cut = prompt.lastIndexOf("The job:\n");
    const messages = [{ role: "system", content: prompt.slice(0, cut) + "\n\nHow to work: call one tool at a time and look at its answer before the next. First tab_open, then read_page to get the [ref] of buttons and fields, then click or type with those refs. After a click that changes the page, read it again: old refs are gone. When the job is done, or can't be done, answer with the report and no tool." }, { role: "user", content: prompt.slice(cut) }];
    const fixed = JSON.stringify(tools).length + 3000;
    let same = 0, last = "", nudged = 0;
    for (let turn = 0; turn < TURNS; turn++) {
      if (run.ended) return "";
      this.trim(messages, ctx, fixed);
      const { text, calls } = await this.say(m, messages, tools, ac.signal, ctx);
      if (run.ended) return "";
      if (text) { run.say = text; run.changed?.(); }
      if (!calls.length) {
        // small models like to announce a step instead of doing it
        if (nudged < 2 && (!text || !run.steps.length || /\b(let me|i will|i'll|next,? i|now i)\b[^.]*[.:]?\s*$/i.test(text))) { nudged++; messages.push({ role: "assistant", content: text || "…" }, { role: "user", content: "Go on: do it with the tools. If the job is finished, answer with the report." }); continue; }
        return text;
      }
      messages.push({ role: "assistant", content: text, tool_calls: calls.map(c => ({ id: c.id, type: "function", function: { name: c.name, arguments: m.api === "ollama" ? c.args || {} : JSON.stringify(c.args || {}) } })) });
      for (const c of calls) {
        let out;
        if (!names.has(c.name)) out = `There is no tool "${c.name}". Use one of: ${[...names].join(", ")}.`;
        else if (!c.args || typeof c.args !== "object") out = "The arguments weren't valid JSON. Try again.";
        else {
          const a = this.tidy(c.args, run), sig = c.name + JSON.stringify({ ...a, why: "" });
          same = sig === last ? same + 1 : 0; last = sig;
          if (same >= 3 && c.name !== "wait") out = "You did exactly this several times and nothing changed. Read the page and try something else, or finish with your report.";
          else {
            const res = await lazy.FolioClaude.call(c.name, a, run);
            out = (res.isError ? "Error: " : "") + (res.content || []).map(x => (x.type === "text" ? x.text : "[picture]")).join("\n");
          }
          if (same >= 7) return (run.say ? run.say + "\n\n" : "") + "It got stuck on the same step, so Folio ended the job.";
        }
        if (out.length > RESULT_CHARS) out = out.slice(0, RESULT_CHARS) + "\n[cut: there is more. Use find, or read_page with offset]";
        messages.push(m.api === "ollama" ? { role: "tool", content: out, tool_name: c.name } : { role: "tool", content: out, tool_call_id: c.id });
        if (run.ended) return "";
      }
    }
    return "It took too many steps, so Folio ended the job." + (run.say ? "\n\n" + run.say : "");
  },
  /** Small slips that would only waste a step: "3" for 3, "[12]" for 12, a missing tab when there is only one. */
  tidy(args, run) {
    const a = { ...args };
    if (typeof a.tab === "string" && /^\d+$/.test(a.tab.trim())) a.tab = Number(a.tab);
    if (a.tab === undefined && run.tabs.size === 1) a.tab = [...run.tabs][0];
    if (typeof a.ref === "number") a.ref = String(a.ref);
    if (typeof a.ref === "string") a.ref = a.ref.trim().replace(/^\[?(?:ref=)?|\]$/g, "");
    for (const k of ["submit", "clear", "interactive", "double", "show"]) if (typeof a[k] === "string") a[k] = a[k] === "true";
    return a;
  },
};
