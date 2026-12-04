import { describe, it, expect } from "vitest";
import { describeAuditLog } from "@/lib/auditLog";

describe("describeAuditLog", () => {
  it("describes archive and restore (logged as CARD_UPDATED)", () => {
    expect(describeAuditLog({ action: "CARD_UPDATED", metadata: { archived: true } })).toBe("archived this card");
    expect(describeAuditLog({ action: "CARD_UPDATED", metadata: { archived: false } })).toBe("restored this card");
  });

  it("still describes ordinary field updates", () => {
    expect(describeAuditLog({ action: "CARD_UPDATED", metadata: null })).toBe("updated this card");
  });
});
