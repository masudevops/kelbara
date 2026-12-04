import { describe, expect, it } from "vitest";
import { assertLocalTargets, EnvGuardError } from "../../scripts/lib/env-profile";

const LOCAL = "postgresql://app_user:pw@127.0.0.1:55322/postgres";

describe("assertLocalTargets", () => {
  it("accepts the Kelbara local stack", () => {
    expect(() =>
      assertLocalTargets({
        DATABASE_URL: LOCAL,
        DIRECT_URL: "postgresql://postgres:postgres@localhost:55322/postgres",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
      }),
    ).not.toThrow();
  });

  it("refuses a hosted Supabase database", () => {
    expect(() =>
      assertLocalTargets({
        DATABASE_URL: "postgresql://app_user.abcdefghijklmnopqrst:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
        DIRECT_URL: LOCAL,
      }),
    ).toThrow(EnvGuardError);
  });

  it("refuses another local project's port (e.g. Gymly on 54322)", () => {
    expect(() =>
      assertLocalTargets({ DATABASE_URL: LOCAL, DIRECT_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" }),
    ).toThrow(/54322/);
  });

  it("refuses a missing URL", () => {
    expect(() => assertLocalTargets({ DATABASE_URL: LOCAL })).toThrow(/DIRECT_URL is not set/);
  });

  it("refuses a hosted Supabase API URL", () => {
    expect(() =>
      assertLocalTargets({
        DATABASE_URL: LOCAL,
        DIRECT_URL: LOCAL,
        NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      }),
    ).toThrow(EnvGuardError);
  });

  it("never echoes credentials in its errors", () => {
    try {
      assertLocalTargets({ DATABASE_URL: "postgresql://u:s3cret@db.example.com:5432/postgres", DIRECT_URL: LOCAL });
    } catch (err) {
      expect(String(err)).not.toContain("s3cret");
    }
  });
});
