import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";

const root = resolve(".agents/skills");
const manifestPath = join(root, "skills-manifest.json");

function fail(message) {
  console.error(`Agent skills verification failed: ${message}`);
  process.exit(1);
}

if (!existsSync(manifestPath)) fail("skills-manifest.json is missing");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (!Array.isArray(manifest.skills) || !Array.isArray(manifest.files)) {
  fail("manifest must contain skills[] and files[]");
}

const expected = new Map(manifest.files.map((file) => [file.path, file.gitBlobSha]));
const skillDirectories = readdirSync(root).filter((entry) => {
  const absolute = join(root, entry);
  return statSync(absolute).isDirectory();
});
for (const skill of skillDirectories) {
  const skillFile = join(root, skill, "SKILL.md");
  if (!existsSync(skillFile)) fail(`missing ${skill}/SKILL.md`);
  const content = readFileSync(skillFile, "utf8");
  const frontmatter = content.match(/^---\\r?\\n([\\s\\S]*?)\\r?\\n---/);
  if (!frontmatter) fail(`missing YAML frontmatter: ${skill}/SKILL.md`);
  const name = frontmatter[1].match(/^name:\\s*["']?([^"'\\r\\n]+)["']?\\s*$/m)?.[1];
  if (name !== skill) fail(`skill name mismatch in ${skill}/SKILL.md (found: ${name ?? "none"})`);
}

const actual = new Set();

function walk(directory, skillName) {
  for (const entry of readdirSync(directory)) {
    const absolute = join(directory, entry);
    const stat = statSync(absolute);
    if (stat.isDirectory()) walk(absolute, skillName);
    else if (stat.isFile()) {
      const rel = relative(root, absolute).split(sep).join("/");
      actual.add(rel);
    }
  }
}

for (const skill of manifest.skills) {
  const skillDir = join(root, skill);
  if (!existsSync(join(skillDir, "SKILL.md"))) fail(`missing ${skill}/SKILL.md`);
  walk(skillDir, skill);
}

for (const path of expected.keys()) {
  if (!actual.has(path)) fail(`missing file: ${path}`);
}
for (const path of actual) {
  if (!expected.has(path)) fail(`unexpected file not tracked by manifest: ${path}`);
}

for (const [path, expectedSha] of expected) {
  const bytes = readFileSync(join(root, path));
  const header = Buffer.from(`blob ${bytes.length}\0`);
  const actualSha = createHash("sha1").update(header).update(bytes).digest("hex");
  if (actualSha !== expectedSha) fail(`upstream hash mismatch: ${path}`);
}

console.log(`OK: ${manifest.skills.length} skills, ${manifest.files.length} files; all files match upstream commit ${manifest.sourceCommit}.`);
