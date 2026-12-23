import { describe, expect, it } from "vitest";
import { serverlessDatabaseUrl } from "./databaseUrl.js";

const host = "aws-0-us-west-2.pooler.supabase.com";

describe("serverlessDatabaseUrl", () => {
  it("moves the session pooler to the transaction pooler, keeping the credentials", () => {
    expect(serverlessDatabaseUrl(`postgresql://postgres.ref:p%40ss%2Fw@${host}:5432/postgres`)).toBe(
      `postgresql://postgres.ref:p%40ss%2Fw@${host}:6543/postgres?pgbouncer=true&connection_limit=1`,
    );
  });

  it("keeps settings that are already there", () => {
    const url = `postgresql://u:p@${host}:6543/postgres?pgbouncer=true&connection_limit=3`;
    expect(serverlessDatabaseUrl(url)).toBe(url);
  });

  it("leaves other databases alone", () => {
    const url = "postgresql://u:p@localhost:5432/app";
    expect(serverlessDatabaseUrl(url)).toBe(url);
  });
});
