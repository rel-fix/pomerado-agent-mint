#!/usr/bin/env node
// 連携をMCPサーバーとして起動し、ツールが登録されることを確かめる。
// ブラウザもモデルAPIキーも使わない。実際の呼び出しは pomerado run で行う。
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dir = resolve(process.argv[2] ?? ".");
const deployment = JSON.parse(readFileSync(join(dir, "deployment.json"), "utf8"));
const cfg = JSON.parse(readFileSync(join(dir, "mcp.json"), "utf8")).mcpServers[deployment.name];
if (!cfg) { console.error(`error: mcp.json has no server named ${deployment.name}`); process.exit(1); }

const child = spawn(cfg.command, cfg.args, {
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, OPENAI_API_KEY: "" },
});
let buf = "";
const pending = new Map();
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  }
});
const send = (id, method, params) => new Promise((r, reject) => {
  pending.set(id, r);
  setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 30000);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});

try {
  const init = await send(1, "initialize", {
    protocolVersion: "2025-03-26", capabilities: {},
    clientInfo: { name: "pomerado-agent-mint-check", version: "0" },
  });
  console.log(`server: ${init.result?.serverInfo?.name} ${init.result?.serverInfo?.version}`);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const tools = (await send(2, "tools/list", {})).result.tools;
  console.log(`tools: ${tools.map((t) => t.name).join(", ")}`);
  const tool = tools.find((t) => t.name === deployment.name);
  if (!tool) { console.error(`error: tool ${deployment.name} is not registered`); process.exit(1); }
  const readOnly = tool.annotations?.readOnlyHint === true;
  const expected = deployment.request.effect === "read";
  console.log(`readOnlyHint: ${readOnly} (effect: ${deployment.request.effect})`);
  if (readOnly !== expected) { console.error("error: readOnlyHint does not match effect"); process.exit(1); }
  console.log("ok");
} finally {
  child.kill();
}
