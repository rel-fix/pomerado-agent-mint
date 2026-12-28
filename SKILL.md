---
name: pomerado-agent-mint
description: Use when APIの無いWebサイトをMCPサーバー化する連携（integration）を、Pomeradoの生成（mint）が使うOpenAI APIキーなしで作るとき。生成役とレビュー役をエージェント自身が担い、ランタイムと生成物形式だけをnpmのpomeradoパッケージから借りる。サイト探索、src/tool.tsの実装、pomerado.json／deployment.json／mcp.jsonの生成、MCPとしての動作確認、クライアントへの登録まで。website to MCP, mint an integration without an OpenAI key, Pomerado runtime.
license: MIT
compatibility: Node 24.21以降（Node 24系）、macOSまたはLinux。ランタイムとしてnpmのpomeradoパッケージとPlaywright Chromiumが必要。生成にも実行にもモデルAPIキーは不要。
---

# Pomerado連携をエージェント自身で生成する

Pomerado（https://github.com/Pomerado/pomerado、MIT）は、Webサイト向けの連携を
生成する工程（mint）でOpenAIモデルを使う。本スキルはその生成役とレビュー役を
いま作業しているエージェント自身に置き換える。借りるのはランタイム
（npmの `pomerado` パッケージ）と生成物の形式だけであり、Pomerado公式の
スキルではない。

生成物は連携フォルダ1つで、中身は次のとおり。以降の実行は毎回同じ手順で動作し、
モデル呼び出しもAPIキーも要らない。

```text
<連携名>/
├── src/tool.ts       連携本体（defineOperation）
├── pomerado.json     エントリーポイント・ファイル一覧・入出力スキーマ
├── deployment.json   名前・説明・URL・意図・read/write
├── mcp.mjs           ランタイムを起動するランチャー
├── mcp.json          MCPサーバー登録（mcpServers形式）
└── README.md         登録コマンドと注意
```

## 前提の確認

1. Nodeが24.21以降の24系であること（`node --version`）。
2. 連携を置く親フォルダでランタイムを入れる。連携フォルダはこの親の下に作る。
   `src/tool.ts` の `pomerado/runtime` と `effect` は親の `node_modules` から解決される。

```sh
mkdir -p pomerado-integrations && cd pomerado-integrations
npm init -y
npm install pomerado
npx playwright install chromium   # Linuxでシステムライブラリが足りなければ --with-deps
```

3. 対象サイトと作業を決める。読み取りだけなら `read`、フォーム送信・予約・
   購入のようにサイト側を変えるなら `write`。迷ったら利用者に確認し、
   `write` は明示の了承を得てからにする。

## 手順

### 1. サイトを探索する

自分のブラウザツールで対象ページを開き、次を実際に確認する。推測で
セレクタやURLを書かない。

- 開始URLと、目的の情報・操作までの遷移（検索、リンク、ページ送り）
- 目的の要素の役割（role）と名前、または安定した属性
- 読み込み完了の合図（見出しや一覧が埋まる、busy表示が消える）
- ログインの要否。ログインが要る連携は本スキルの範囲外として止め、
  公式mintか手作業の可否を利用者に確認する（資格情報の扱いはレビューが要る）

### 2. src/tool.ts を書く

`pomerado-integrations/<連携名>/src/tool.ts` に書く。連携名は小文字で始まる
小文字・数字・アンダースコアのみ（例：`example_reader`）。

型は2つある。詳しい書き方と例は references/authoring.md を開く。

- **ブラウザ型**：`defineOperation(入出力の定義, async ({ kernel, sessionId, siteOrigin, input, errors }) => …)`。
  ブラウザ作業は `kernel.browsers.playwright.execute(sessionId, { timeout_sec, code })` の
  1回にまとめ、`code` の中では `page`（PlaywrightのPage）と `waitCode` が使える。
  外側の値は `JSON.stringify` でコード文字列へ埋め込む。
- **HTTP型**：`defineHttpOperation({ name, input, output, run })`。
  サイトのJSON／HTMLを直接読める場合に使う。ただし実行時はトップページも
  ブラウザで開くため、ブラウザ自体は要る。

入出力の定義は `effect` の `Schema` で書き、各項目に `description` を付ける。
出力は「サイトが実際に示した値」だけにし、見つからない場合は失敗として
投げるか、失敗を表す出力の形を入出力の定義に含める。空文字や推測値で埋めない。

待ちは固定秒数でなく表示完了で判定する。`waitCode` の `waitForValues` /
`waitForOutcome` を使い、要素が埋まって安定するまで待つ。

### 3. 自分でレビューする（Guardianの置き換え）

公式mintでは生成後にレビュー役がソースを読む。本スキルでは公開前に
次を1つずつ確かめ、1つでも外れたら直してから次へ進む。

- [ ] `read` の連携がサイト側を変える操作（送信、購入、削除、設定変更）をしない
- [ ] 遷移先とリクエスト先が対象サイトのオリジン内に収まる
- [ ] 資格情報・Cookie・トークンを読み取ったり外部へ送ったりしない
- [ ] 入力値をそのままURLやセレクタへ連結せず、形式を `Schema` で絞っている
- [ ] `write` の場合：実行前に内容を確認でき、実行後に結果を読み戻して確かめ、
      二重実行を防ぐ（呼び出し側は `idempotency_key` を送る）
- [ ] 失敗時に「実行されたかもしれない」状態を成功として返さない

### 4. 連携フォルダを生成する

同梱スクリプトが `pomerado.json`（スキーマは入出力の定義から生成）、
`deployment.json`、`mcp.mjs`、`mcp.json`、`README.md` を書く。
既存ファイルは上書きしない（`--force` を付けた場合だけ上書きする）。

```sh
node <スキルフォルダ>/scripts/scaffold.mjs \
  --dir pomerado-integrations/example_reader \
  --name example_reader \
  --url https://example.com/ \
  --intent "Read the main heading" \
  --effect read
```

### 5. 動作確認する

まずMCPとして起動し、ツールが登録されることを確かめる（ブラウザもキーも不要）。

```sh
node <スキルフォルダ>/scripts/check.mjs pomerado-integrations/example_reader
```

次に実際に1回呼ぶ。`read` はそのまま、`write` は利用者の了承を得てから。

```sh
cd pomerado-integrations
npx pomerado run --artifact example_reader --url https://example.com/
```

出力が定義どおりで、サイトの実際の表示と合っていることを確かめる。
合わなければ探索へ戻り、セレクタや待ち条件を実際のサイトに合わせて直す。
直したら手順4（`--force`）と5をやり直す。

### 6. クライアントへ登録する

連携フォルダの `README.md` に、Claude Code／Codex／Gemini CLI向けの
登録コマンドと、`mcp.json` を読むクライアント向けの説明が入っている。
登録は利用者の了承を得てから行い、登録後はクライアントを再読み込みして
ツールが見えることを確かめる。

## 制限と注意

- サイト変更の自動修復とbot対策ブラウザはPomerado Cloudの機能であり、本スキルには無い。
  壊れたら探索からやり直す。
- 実行は開始URLのトップページから始まる。深いページは連携自身が遷移する。
- `mcp.json` は現在のNodeとランタイムの場所を指す。移動したら手順4をやり直す。
- 連携のソースを編集したらレビュー（手順3）と動作確認（手順5）もやり直す。
  実行時に再レビューは行われない。
- 大量・高速の自動操作はサイトの規約と負荷の面で避け、通常利用の範囲に収める。
  CAPTCHAやアクセス制限（403／429等）が出たら止めて利用者に知らせる。
