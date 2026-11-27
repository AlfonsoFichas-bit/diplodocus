import { describe, expect, test } from "bun:test";
import { formatTime, sanitizeFilename } from "../src/utils/format";

describe("formatTime", () => {
  test("formats seconds into mm:ss", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(10.8)).toBe("00:10");
    expect(formatTime(125)).toBe("02:05");
  });

  test("handles invalid or negative values safely", () => {
    expect(formatTime(-5)).toBe("00:00");
    expect(formatTime(Number.NaN)).toBe("00:00");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});

describe("sanitizeFilename", () => {
  test("normalizes spaces and strips unsafe characters", () => {
    expect(sanitizeFilename("Dirty Pleasures (feat. Jake)!")).toBe(
      "Dirty_Pleasures_feat_Jake",
    );
  });

  test("falls back to default name when empty", () => {
    expect(sanitizeFilename("   ")).toBe("overlay_musical");
  });
});
