<h1 align="center">pomerado-agent-mint</h1>

<p align="center">APIの無いWebサイトをMCPサーバー化する連携を、OpenAI APIキーなしでエージェント自身が生成するスキル</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="https://nodejs.org/"><img alt="Node 24.21+ <25" src="https://img.shields.io/badge/node-24.21%2B%20%3C25-339933?logo=nodedotjs&logoColor=white"></a>
  <a href="https://ko-fi.com/rel_fix"><img alt="Ko-fiで寄付する" src="https://img.shields.io/badge/Ko--fi-%E5%AF%84%E4%BB%98%E3%81%99%E3%82%8B-FF5E5B?logo=kofi&logoColor=white"></a>
  <a href="https://ofuse.me/f9357f40"><img alt="OFUSEで応援する" src="https://img.shields.io/badge/OFUSE-%E5%BF%9C%E6%8F%B4%E3%81%99%E3%82%8B-FF8C42"></a>
</p>

ランタイムと生成物の形式は [Pomerado](https://github.com/Pomerado/pomerado)（MIT）の
npmパッケージ `pomerado` を借ります。

> [!IMPORTANT]
> 本スキルはPomerado公式のものではありません。Pomeradoの生成（mint）は
> OpenAIモデルで連携を作成しレビューしますが、本スキルではその工程を、利用中の
> エージェント（Muse、Claude Code、Codexなど）自身が行います。
> 生成した連携の実行は毎回同じ手順で動作し、モデル呼び出しもAPIキーも要りません。

```mermaid
flowchart LR
  A[サイト探索] --> B[src/tool.ts 実装]
  B --> C[自己レビュー]
  C --> D[scaffold.mjs で生成]
  D --> E[check.mjs + 実際の呼び出し]
  E --> F[MCPクライアントへ登録]
```

## 目次

- [使用場面](#使用場面)
- [特徴](#特徴)
- [使い方](#使い方)
- [構成](#構成)
- [注意](#注意)
- [開発の応援](#開発の応援)
- [ライセンス](#ライセンス)

## 使用場面

「このサイトをMCP化して」「APIが無いサイトの情報をツールとして呼び出せるようにして」
と頼まれたとき、対象サイトと作業（読み取り／書き込み）が決まっている場合に使います。
ログインと資格情報の扱いが要る連携は対象外です。

## 特徴

- サイトを探索し、読み取り専用または書き込みの連携を `src/tool.ts` として実装する
- `pomerado.json` / `deployment.json` / `mcp.mjs` / `mcp.json` を生成し、
  そのままMCPサーバーとして登録できる連携フォルダにする
- MCPとしての起動確認（ツールの登録・read/write表示）をスクリプトで確かめる
- 生成にも実行にもモデルAPIキーが要らない

向いていないもの：ログインと資格情報の扱いが要る連携（公式mintのレビュー範囲）、
サイト変更の自動修復やbot対策ブラウザ（Pomerado Cloudの機能）。

## 使い方

前提：Node 24.21以降（24系）、macOSまたはLinux。

1. 本スキルをエージェントのスキルのインストール先へ入れる
   （例：Museなら `~/workspace/custom-skills/pomerado-agent-mint/`、Claude Codeなら `~/.claude/skills/pomerado-agent-mint/`）。
2. 連携を置く親フォルダでランタイムを入れる。

   ```sh
   mkdir -p pomerado-integrations && cd pomerado-integrations
   npm init -y
   npm install pomerado
   npx playwright install chromium
   ```

3. エージェントへ頼む。

   > pomerado-agent-mintで、https://example.com の見出しを読む
   > 読み取り専用の連携 example_reader を作って

4. エージェントが探索・実装・自己レビューを行い、同梱スクリプトで生成して確認する。

   ```sh
   node <スキルフォルダ>/scripts/scaffold.mjs \
     --dir pomerado-integrations/example_reader \
     --name example_reader \
     --url https://example.com/ \
     --intent "Read the main heading" \
     --effect read
   node <スキルフォルダ>/scripts/check.mjs pomerado-integrations/example_reader
   cd pomerado-integrations
   npx pomerado run --artifact example_reader --url https://example.com/
   ```

5. 連携フォルダの `README.md` にある登録コマンドで、MCPクライアントへ登録する。

同梱の `examples/example_reader/src/tool.ts` が最小のサンプルです。

## 構成

| ファイル | 役割 |
|---|---|
| `SKILL.md` | エージェント向け手順（探索・実装・自己レビュー・確認・登録） |
| `references/authoring.md` | `src/tool.ts` の書き方（ブラウザ型／HTTP型／write型） |
| `scripts/scaffold.mjs` | 連携フォルダの生成（スキーマ・登録ファイル） |
| `scripts/check.mjs` | MCP起動とツール登録の確認 |
| `examples/example_reader/` | 最小のサンプル（見出しの読み取り） |

## 注意

- 連携のソースを編集したら、自己レビューと動作確認をやり直してください。
  実行時に再レビューは行われません。
- `mcp.json` は現在のNodeとランタイムの場所を指します。移動したら
  `scaffold.mjs --force` で作り直してください。
- 大量・高速の自動操作は避け、通常利用の範囲に収めてください。
  CAPTCHAやアクセス制限が出たら止めてください。

## 開発の応援

役に立ったら、開発の応援をいただけると助かります。

[![Ko-fiで寄付する](https://img.shields.io/badge/Ko--fi-%E5%AF%84%E4%BB%98%E3%81%99%E3%82%8B-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/rel_fix)
[![OFUSEで応援する](https://img.shields.io/badge/OFUSE-%E5%BF%9C%E6%8F%B4%E3%81%99%E3%82%8B-FF8C42)](https://ofuse.me/f9357f40)

## ライセンス

MIT。ランタイムのPomeradoもMITであり、著作権表示は [NOTICE](NOTICE) にあります。
