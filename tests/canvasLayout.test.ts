import { describe, expect, test } from "bun:test";
import { DEFAULT_SETTINGS, type LyricCue } from "../src/types/studio";
import {
  computeOverlayLayout,
  findActiveLyricCueIndex,
} from "../src/utils/canvasRenderer";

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

  test("anchors text flush to margins when both logo and ring are hidden", () => {
    const topLeft = computeOverlayLayout(1920, 1080, {
      ...DEFAULT_SETTINGS,
      showLogo: false,
      showRing: false,
      overlayCorner: "top-left",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      title: "Mi Canción",
      artist: "Mi Artista",
      titleSize: 40,
      artistSize: 30,
    });

    // textHalfH = (40 + 30 + 8) / 2 = 39
    expect(topLeft.textAlign).toBe("left");
    expect(topLeft.textX).toBe(48);
    expect(topLeft.cy).toBe(42 + 39);

    const bottomRight = computeOverlayLayout(1920, 1080, {
      ...DEFAULT_SETTINGS,
      showLogo: false,
      showRing: false,
      overlayCorner: "bottom-right",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      title: "Mi Canción",
      artist: "Mi Artista",
      titleSize: 40,
      artistSize: 30,
    });

    expect(bottomRight.textAlign).toBe("right");
    expect(bottomRight.textX).toBe(1920 - 48);
    expect(bottomRight.cy).toBe(1080 - 42 - 39);
  });

  test("omits ring stroke padding when logo is visible without progress ring", () => {
    const layout = computeOverlayLayout(1920, 1080, {
      ...DEFAULT_SETTINGS,
      showLogo: true,
      showRing: false,
      overlayCorner: "top-left",
      marginX: 48,
      marginY: 42,
      overlayScale: 1,
      ringRadius: 88,
      ringWidth: 10,
      textGap: 28,
    });

    // Sin anillo, no suma ringWidth / 2
    expect(layout.cx).toBe(48 + 88);
    expect(layout.cy).toBe(42 + 88);
    expect(layout.textX).toBe(48 + 88 + 88 + 28);
  });
});

describe("findActiveLyricCueIndex", () => {
  const sampleCues: LyricCue[] = [
    { start: 1.0, end: 3.5, lines: ["Uno"] },
    { start: 4.0, end: 6.2, lines: ["Dos"] },
    { start: 7.0, end: 9.8, lines: ["Tres"] },
  ];

  test("returns -1 for empty cues, before first, between cues, and after last", () => {
    expect(findActiveLyricCueIndex([], 2.0)).toBe(-1);
    expect(findActiveLyricCueIndex(sampleCues, 0.5)).toBe(-1);
    expect(findActiveLyricCueIndex(sampleCues, 3.7)).toBe(-1);
    expect(findActiveLyricCueIndex(sampleCues, 10.5)).toBe(-1);
  });

  test("finds matching cue index in O(log N) including boundary timestamps", () => {
    expect(findActiveLyricCueIndex(sampleCues, 1.0)).toBe(0);
    expect(findActiveLyricCueIndex(sampleCues, 2.2)).toBe(0);
    expect(findActiveLyricCueIndex(sampleCues, 3.5)).toBe(0);
    expect(findActiveLyricCueIndex(sampleCues, 5.1)).toBe(1);
    expect(findActiveLyricCueIndex(sampleCues, 9.8)).toBe(2);
  });
});
