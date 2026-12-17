import { describe, expect, it } from "vitest";
import { checkRls } from "../../scripts/check-rls";

// Runs when a database is available (CI sets DATABASE_URL). Skipped otherwise.
const url = process.env.DATABASE_URL;

describe.skipIf(!url)("tenant isolation (RLS)", () => {
  it("user of tenant A cannot read or write tenant B data", async () => {
    const failures = await checkRls(url!);
    expect(failures).toEqual([]);
  });
});
