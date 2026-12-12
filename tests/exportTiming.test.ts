import { describe, expect, test } from "bun:test";
import {
  EXPORT_SUBTITLE_LEAD_SEC,
  resolveLyricTime,
} from "../src/utils/exportTiming";

describe("export subtitle lead", () => {
  test("uses two ASS centiseconds (20 ms) as the export-only lead", () => {
    expect(EXPORT_SUBTITLE_LEAD_SEC).toBe(0.02);
  });

  test("preview time never includes the export lead", () => {
    expect(resolveLyricTime(12.5, 0.2)).toBeCloseTo(12.7, 6);
    expect(resolveLyricTime(12.5, 0.2, 0)).toBeCloseTo(12.7, 6);
  });

  test("export time advances the cue by the fixed lead", () => {
    expect(
      resolveLyricTime(12.5, 0, EXPORT_SUBTITLE_LEAD_SEC),
    ).toBeCloseTo(12.52, 6);
    expect(
      resolveLyricTime(12.5, 0.2, EXPORT_SUBTITLE_LEAD_SEC),
    ).toBeCloseTo(12.72, 6);
  });
});
