#!/usr/bin/env node
// 連携フォルダを生成する。src/tool.ts の入出力の定義から pomerado.json を生成し、
// deployment.json / mcp.mjs / mcp.json / README.md を書く。
// ランタイム（pomerado）は連携フォルダの親など、Nodeの解決範囲に入っている前提。
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--force") opt.force = true;
  else if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i];
}
const fail = (msg) => { console.error(`error: ${msg}`); process.exit(1); };

for (const key of ["dir", "name", "url", "intent", "effect"])
  if (!opt[key]) fail(`--${key} is required`);
if (!/^[a-z][a-z0-9_]{0,63}$/.test(opt.name))
  fail("name must start with a lowercase letter and use lowercase letters, digits, underscores");
if (!["read", "write"].includes(opt.effect)) fail("--effect must be read or write");
let url;
try { url = new URL(opt.url); } catch { fail("--url is not a URL"); }
if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
  fail("--url must be http(s) without credentials");

const dir = resolve(opt.dir);
const entry = opt.entry ?? "src/tool.ts";
if (!existsSync(join(dir, entry))) fail(`entrypoint not found: ${join(dir, entry)}`);

// 入出力の定義を読み、スキーマを生成する。pomerado/runtime は連携フォルダ側の
// node_modules から解決させるため、エントリーファイルの場所を起点に探す。
let runtimeRoot = dir;
while (!existsSync(join(runtimeRoot, "node_modules/pomerado/package.json"))) {
  const parent = dirname(runtimeRoot);
  if (parent === runtimeRoot)
    fail("pomerado package not found; run `npm install pomerado` in the integrations parent folder");
  runtimeRoot = parent;
}
const { contractJsonSchema } = await import(
  pathToFileURL(join(runtimeRoot, "node_modules/pomerado/dist/typescript/src/browser/index.js")).href
);
const op = (await import(pathToFileURL(join(dir, entry)).href)).default;
if (!op || typeof op !== "object" || !op.input || !op.output)
  fail("entrypoint must default-export a defineOperation/defineHttpOperation result");
if (op.name && op.name !== opt.name)
  console.error(`warning: operation name "${op.name}" differs from --name "${opt.name}"`);

const srcDir = join(dir, dirname(entry));
const files = readdirSync(srcDir, { recursive: true })
  .filter((f) => typeof f === "string" && /\.(ts|mts|js|mjs)$/.test(f))
  .map((f) => `${dirname(entry)}/${f.split("\\").join("/")}`)
  .sort();
if (!files.includes(entry)) files.push(entry);

const mcpCli = pathToFileURL(
  join(runtimeRoot, "node_modules/pomerado/dist/typescript/src/standalone/mcp-cli.js")).href;
const launcher = `import { fileURLToPath } from 'node:url';
const runtime = process.argv[2];
if (!runtime) throw new Error('Start this integration with the command and arguments in its mcp.json.');
const { startMcpCli } = await import(runtime);
startMcpCli(['serve', '--artifact', fileURLToPath(new URL('.', import.meta.url))]);
`;
const command = [process.execPath, join(dir, "mcp.mjs"), mcpCli]
  .map((v) => `'${v.replaceAll("'", "'\\''")}'`).join(" ");

const outputs = {
  "pomerado.json": JSON.stringify({
    entrypoint: entry,
    files,
    inputSchema: contractJsonSchema(op.input),
    outputSchema: contractJsonSchema(op.output),
  }, null, 2) + "\n",
  "deployment.json": JSON.stringify({
    name: opt.name,
    description: opt.description ?? opt.intent,
    request: { url: opt.url, intent: opt.intent, effect: opt.effect },
  }, null, 2) + "\n",
  "mcp.mjs": launcher,
  "mcp.json": JSON.stringify({
    mcpServers: { [opt.name]: { command: process.execPath, args: [join(dir, "mcp.mjs"), mcpCli] } },
  }, null, 2) + "\n",
  "README.md": `# ${opt.name}

${opt.intent}

This integration runs on your computer as a local MCP stdio server.
It was authored by an agent with the pomerado-agent-mint skill and runs on the
Pomerado runtime (npm package \`pomerado\`). Running it makes no model request
and needs no model API key. Authority: \`${opt.effect}\`. Site: ${opt.url}

## Add it to your MCP client

- Claude Code

  \`\`\`sh
  claude mcp add ${opt.name} -- ${command}
  \`\`\`

- Codex

  \`\`\`sh
  codex mcp add ${opt.name} -- ${command}
  \`\`\`

- Gemini CLI

  \`\`\`sh
  gemini mcp add ${opt.name} ${command}
  \`\`\`

- Cursor, VS Code, Claude Desktop and other clients that read an mcpServers
  JSON file take the entry from mcp.json.

## Call it

Call ${opt.name} with its discovered input schema (arguments under \`input\`).
Each call starts at the site root of the URL in deployment.json and opens any
deeper page itself. A call that needs an answer or more time returns a job ID;
continue it with get_job / provide_input / cancel_job and never repeat a
possible write to poll it.${opt.effect === "write" ? "\nSend an idempotency_key with each write so a repeated call writes nothing twice." : ""}

## Paths

mcp.json names your current Node and Pomerado installation. If you move
either, or this directory, re-run the skill's scaffold script.
Edits to src/ are not re-reviewed at run time; review and re-test after editing.
`,
};

mkdirSync(dir, { recursive: true });
for (const [name, content] of Object.entries(outputs)) {
  const path = join(dir, name);
  if (existsSync(path) && !opt.force) fail(`${name} already exists (use --force to overwrite)`);
  writeFileSync(path, content);
  console.log(`wrote ${name}`);
}
console.log(`done: ${dir}`);
