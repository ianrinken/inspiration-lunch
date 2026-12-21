/* Copies only the files the public site needs into dist/. Everything else
 * in the project (the .env with private keys, tests, dev server, notes) is
 * never published. Netlify runs this before each deploy. */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "dist");
const FILES = [
  "index.html", "admin.html", "admin.js", "privacy.html", "style.css", "app.js", "data.js", "shared.js", "handbooks.js", "i18n.js", "handbooks-es.js",
  "sw.js", "manifest.webmanifest", "favicon.ico", "apple-touch-icon.png", "apple-touch-icon-precomposed.png",
  "robots.txt", "_headers", "sitemap.xml", "pages.js", "pages.css", "support.html", "support.js",
  // Search Console HTML verification and the IndexNow key: must stay at the site root, forever.
  "google52a0144fd80c6bd9.html", "BingSiteAuth.xml", "1df1ad4e5fd206fe5b77b0fbb4428733.txt",
];
const DIRS = ["icons"];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
for (const d of DIRS) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
// Each release gets its own offline-cache name, a fingerprint of the
// published files, so installed phones move to the new version together
// (see sw.js). Same files, same name: a rebuild alone changes nothing.
{
  const hash = require("crypto").createHash("sha256");
  for (const f of FILES.filter((x) => x !== "sw.js").sort()) hash.update(f).update(fs.readFileSync(path.join(OUT, f)));
  const sw = fs.readFileSync(path.join(OUT, "sw.js"), "utf8");
  // The helper's own code counts too, so a change to it alone is a new release.
  hash.update("sw.js").update(sw);
  const stamp = hash.digest("hex").slice(0, 10);
  if (!sw.includes('const CACHE = "sfp-shell-v1";')) throw new Error("sw.js: cache name not found, cannot stamp the release");
  fs.writeFileSync(path.join(OUT, "sw.js"), sw.replace('const CACHE = "sfp-shell-v1";', `const CACHE = "sfp-shell-${stamp}";`));
}
// One public page per school, plus the sitemap that lists them.
const pages = require("./pages.js").write(OUT);
// Safety net: refuse to publish anything that looks like a secret.
for (const f of fs.readdirSync(OUT, { recursive: true })) {
  if (/(^|\/)\.env|\.pem$|\.key$/.test(String(f))) throw new Error(`refusing to publish ${f}`);
}
console.log(`dist/: ${FILES.length} files + ${DIRS.join(", ")} + ${pages} school pages`);
