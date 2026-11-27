import { describe, expect, test } from "bun:test";
import {
  getDemoLyrics,
  parseSRT,
  parseTimestampToSeconds,
} from "../src/utils/srtParser";

describe("parseTimestampToSeconds", () => {
  test("parses HH:MM:SS,mmm SRT timestamps", () => {
    expect(parseTimestampToSeconds("00:01:23,450")).toBeCloseTo(83.45, 3);
  });

  test("parses MM:SS.mmm VTT timestamps", () => {
    expect(parseTimestampToSeconds("02:15.500")).toBeCloseTo(135.5, 3);
  });
});

describe("parseSRT", () => {
  test("parses SRT blocks, strips BOM and HTML tags, and sorts by start time", () => {
    const raw = `\uFEFF2\r\n00:00:05,000 --> 00:00:08,500\r\n<i>Second</i> cue\r\n\r\n1\r\n00:00:01,000 --> 00:00:04,000\r\n<b>First</b> line\r\nSecond line`;
    const cues = parseSRT(raw);

    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      start: 1,
      end: 4,
      lines: ["First line", "Second line"],
    });
    expect(cues[1]).toEqual({
      start: 5,
      end: 8.5,
      lines: ["Second cue"],
    });
  });

  test("parses WebVTT cues with cue settings", () => {
    const vtt = `WEBVTT\n\n00:00:02.000 --> 00:00:04.500 align:center\nHello VTT`;
    const cues = parseSRT(vtt);
    expect(cues).toEqual([{ start: 2, end: 4.5, lines: ["Hello VTT"] }]);
  });

  test("ignores invalid or zero-duration blocks", () => {
    const invalid = `1\n00:00:05,000 --> 00:00:05,000\nZero\n\n2\nnot a timestamp\nText`;
    expect(parseSRT(invalid)).toEqual([]);
  });

  test("getDemoLyrics returns 5 ordered demo cues within 30s", () => {
    const demo = getDemoLyrics();
    expect(demo).toHaveLength(5);
    expect(demo[0].start).toBe(1);
    expect(demo[4].end).toBe(29.5);
  });
});
