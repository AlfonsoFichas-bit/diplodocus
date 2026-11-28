import { describe, expect, test } from "bun:test";
import { DEFAULT_SETTINGS } from "../src/types/studio";
import { computeOverlayLayout } from "../src/utils/canvasRenderer";

describe("computeOverlayLayout", () => {
  test("positions ring and left-aligned text in top-left corner at 1080p", () => {
    const layout = computeOverlayLayout(1920, 1080, {
      ...DEFAULT_SETTINGS,
      overlayCorner: "top-left",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      ringRadius: 88,
      ringWidth: 4,
      textGap: 28,
    });

    // cx = 48 + 88 + 2 = 138, cy = 42 + 88 + 2 = 132
    expect(layout.cx).toBe(138);
    expect(layout.cy).toBe(132);
    expect(layout.textAlign).toBe("left");
    // textX = 138 + 88 + 2 + 28 = 256
    expect(layout.textX).toBe(256);
  });

  test("mirrors ring and right-aligned text in bottom-right corner at 1080p", () => {
    const layout = computeOverlayLayout(1920, 1080, {
      ...DEFAULT_SETTINGS,
      overlayCorner: "bottom-right",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      ringRadius: 88,
      ringWidth: 4,
      textGap: 28,
    });

    // cx = 1920 - 138 = 1782, cy = 1080 - 132 = 948
    expect(layout.cx).toBe(1782);
    expect(layout.cy).toBe(948);
    expect(layout.textAlign).toBe("right");
    // textX = 1782 - 88 - 2 - 28 = 1664
    expect(layout.textX).toBe(1664);
  });

  test("scales bottom-right coordinates proportionally to 4K", () => {
    const layout = computeOverlayLayout(3840, 2160, {
      ...DEFAULT_SETTINGS,
      overlayCorner: "bottom-right",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      ringRadius: 88,
      ringWidth: 4,
      textGap: 28,
    });

    expect(layout.resScale).toBe(2);
    expect(layout.cx).toBe(1782 * 2);
    expect(layout.cy).toBe(948 * 2);
    expect(layout.textX).toBe(1664 * 2);
  });
});
