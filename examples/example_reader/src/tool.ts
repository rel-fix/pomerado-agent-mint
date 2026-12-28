import { Schema } from "effect";
import { defineOperation, waitCode } from "pomerado/runtime";

export default defineOperation(
  {
    name: "example_reader",
    input: Schema.Struct({}),
    output: Schema.Struct({
      heading: Schema.NonEmptyTrimmedString.annotations({ description: "The page's main heading" }),
    }),
  },
  async ({ kernel, sessionId, siteOrigin, errors }) => {
    if (siteOrigin === undefined)
      throw new errors.OperationFailure("No site origin for a live run", { dispatch: "not_sent" });
    const answer = await kernel.browsers.playwright.execute(sessionId, {
      timeout_sec: 60,
      code: `
        ${waitCode}
        await page.goto(${JSON.stringify(siteOrigin)}, { waitUntil: "domcontentloaded", timeout: waitLimits.navigation });
        const { values } = await waitForValues({ heading: page.getByRole("heading", { level: 1 }) });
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
