// Converts uBlock Origin's bundled scriptlets (js/resources/scriptlets.js, uBO 1.77) to adblock-rust Resource JSON.
// requiresTrust -> permission 1 (Folio marks its lists as trusted, like uBO trusts its own lists).
// ISOLATED-world scriptlets (remove-node-text = rmnt, replace-node-text = rpnt, href-sanitizer, cookie/storage setters)
// are included and run in the page's MAIN world, as Brave runs them: they only use DOM APIs. Skipping them (before
// 2026-11-27) silently dropped 380 site fixes, YouTube's anti-adblock fix among them.
// Optional 3rd argument: an existing JSON to merge into (its entries win), so an older uBO only ADDS what is missing.
import { pathToFileURL } from "node:url";
const [, , resDir, out, mergeInto] = process.argv;
const { builtinScriptlets } = await import(pathToFileURL(resDir + "/scriptlets.js").href);
const fs = await import("node:fs");
const list = [];
let skipped = 0;
for (const s of builtinScriptlets) {
  const src = s.fn.toString();
  const isHelper = s.name.endsWith(".fn");
  // Scriptlets must be plain named functions (the engine calls them by name). Helpers may also be classes or async
  // functions (jsonpath.fn, arglist-parser.fn, range-parser.fn...): skipping those (before 2026-11-27) broke every
  // scriptlet depending on them, YouTube's trusted-edit-inbound-object and nostif among them.
  const ok = isHelper ? /^(async\s+)?(function\s+[^\s(]+\s*\(|class\s+\w+)/.test(src) : /^function\s+[^\s(]+\s*\(/.test(src);
  if (!ok) { skipped++; continue; }
  list.push({
    name: s.name,
    aliases: (s.aliases || []).filter(a => a !== s.name),
    kind: { mime: isHelper ? "fn/javascript" : "application/javascript" },
    content: Buffer.from(src).toString("base64"),
    ...(s.dependencies?.length ? { dependencies: s.dependencies } : {}),
    ...(s.requiresTrust ? { permission: 1 } : {}),
  });
}
if (mergeInto) {
  const base = JSON.parse(fs.readFileSync(mergeInto, "utf8"));
  const have = new Set(base.map(r => r.name));
  for (const r of list) if (!have.has(r.name)) base.push(r);
  list.length = 0; list.push(...base);
}
fs.writeFileSync(out, JSON.stringify(list));
console.log(`converted ${list.length}, skipped ${skipped}, trusted ${list.filter(r => r.permission).length}`);
console.log(["set-constant.js","set.js","json-prune.js","trusted-replace-xhr-response.js","trusted-rpfr.js","json-edit-fetch-response.js"].map(n => n + ":" + list.some(r => r.name === n || r.aliases.includes(n))).join(" "));
