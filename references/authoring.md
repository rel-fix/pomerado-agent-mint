# src/tool.ts の書き方

ランタイムが読み込むのはエントリーファイルの default export 1つ。
`pomerado/runtime` と `effect` は連携フォルダの親の `node_modules` から解決される。
以下の例は型を示すもので、セレクタ・URL・文言は対象サイトを探索して実際のサイトに合わせる。

## ブラウザ型（読み取り）

ブラウザ作業は `execute` の1回にまとめる。`code` の中では Playwright の
`page` と、`waitCode` が定義する `waitForValues` / `waitForOutcome` /
`waitLimits` が使える。外側の値は `JSON.stringify` で埋め込む。

```ts
import { Schema } from "effect";
import { defineOperation, waitCode } from "pomerado/runtime";

export default defineOperation(
  {
    name: "example_reader",
    input: Schema.Struct({}),
    output: Schema.Struct({
      heading: Schema.NonEmptyTrimmedString.annotations({
        description: "The page's main heading",
      }),
    }),
  },
  async ({ kernel, sessionId, siteOrigin, errors }) => {
    if (siteOrigin === undefined)
      throw new errors.OperationFailure("No site origin for a live run", { dispatch: "not_sent" });
    const answer = await kernel.browsers.playwright.execute(sessionId, {
      timeout_sec: 60,
      code: `
        ${waitCode}
        await page.goto(${JSON.stringify(siteOrigin)}, {
          waitUntil: "domcontentloaded", timeout: waitLimits.navigation,
        });
        const { values } = await waitForValues({
          heading: page.getByRole("heading", { level: 1 }),
        });
        return values.heading;
      `,
    });
    if (!answer.success)
      throw new errors.OperationFailure(String(answer.error), { stderr: answer.stderr });
    if (typeof answer.result !== "string")
      throw new errors.OperationFailure("Heading not found", { dispatch: "not_sent" });
    return { heading: answer.result };
  },
);
```

要点：

- 実行は開始URLのトップページから始まるが、連携自身でも遷移を明示する。
- 待ちは `waitForValues`（値が埋まって安定するまで）や `waitForOutcome`
  （複数の結末のうち1つが確定するまで）で行い、固定秒数で待たない。
- 要素は role と名前を優先し、無ければ安定した属性を使う。
  位置（nth）や見た目だけのクラス名に頼らない。
- `answer.result` は未知の値として型を確かめてから返す。
  定義した出力スキーマでも検証されるが、形が違う場合は失敗として投げる。

## 入力を受け取る（検索して読む）

入力は `Schema` で形式を絞り、`description` と `examples` を付ける。
サイトの検索欄へ入力し、結果が確定するまで待ってから読む。

```ts
input: Schema.Struct({
  query: Schema.NonEmptyTrimmedString.annotations({
    description: "Search words, as the site's search box takes them",
    examples: ["wireless mouse"],
  }),
  limit: Schema.optionalWith(
    Schema.Int.pipe(Schema.between(1, 50)).annotations({ description: "Max items" }),
    { default: () => 20 },
  ),
}),
```

`code` の中では検索欄を role で特定し、件数が1つでなければ失敗を返す。
検索の結末（結果一覧／該当なし／エラー表示）は `waitForOutcome` で待ち、
検索前に表示されていた内容を答えにしない。

## HTTP型（サイトの応答を直接読む）

JSONやHTMLを直接読めるサイトでは、ブラウザ操作なしで書ける。
ただし実行時はトップページをブラウザで開くため、Chromium自体は要る。

```ts
import { Effect, Schema } from "effect";
import { defineHttpOperation, readJson } from "pomerado/runtime";

const Item = Schema.Struct({ id: Schema.String, title: Schema.String });

export default defineHttpOperation({
  name: "list_items",
  input: Schema.Struct({}),
  output: Schema.Struct({ items: Schema.Array(Item) }),
  run: (_input, http) =>
    Effect.gen(function* () {
      const value = yield* readJson(
        http,
        { method: "GET", url: "https://example.com/api/items" },
        Schema.Struct({ items: Schema.Array(Item) }),
      );
      return { items: value.items };
    }),
});
```

`readJson` / `readText` は2xx以外やbot判定ページを失敗として返す。
リクエスト先は対象サイトのオリジン内に収める。

## write型（サイト側を変える）

- 入出力の定義に `write` 宣言が要る場合がある。ランタイムのバージョンで形が変わり得るため、
  導入した `pomerado` の `dist/typescript/src/runtime/operation.d.ts` で
  `WriteDeclaration` を確かめてから書く。
- 送信前に、入力と画面の内容が一致することを確かめる。
- 送信後は結果画面や一覧を読み戻し、反映を確認してから成功を返す。
  読み戻せなければ成功として返さない。
- 呼び出し側は `idempotency_key` を送る。同じキーと入力の再呼び出しは
  二重に実行されない。
- 利用者の了承なしに実サイトで試さない。試す場合は取り消せる操作から始める。

## 失敗の返し方

- 見つからない・形が違う：`errors.OperationFailure` を投げる。
  サイト側を変えていないことが確実なら `{ dispatch: "not_sent" }` を付ける。
- 「該当なし」が正常な答えの場合：出力スキーマにその形を含める
  （例：`Schema.Union(Schema.Struct({ title: … }), Schema.Struct({ not_found: Schema.Literal(true) }))`）。
- 空文字・0・推測値で埋めて成功にしない。
