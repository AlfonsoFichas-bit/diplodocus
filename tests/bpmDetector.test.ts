import { describe, expect, test } from "bun:test";
import { calculateRotationSpeedFromBpm } from "../src/utils/bpmDetector";

describe("calculateRotationSpeedFromBpm", () => {
  test("computes degrees per second from BPM and beats per turn", () => {
    // 120 BPM = 2 beats/sec -> 32 beats per turn = 16s per turn -> 22.5 deg/s
    expect(calculateRotationSpeedFromBpm(120, 32)).toBe(22.5);
    // 120 BPM, 16 beats per turn -> 45 deg/s
    expect(calculateRotationSpeedFromBpm(120, 16)).toBe(45);
    // 96 BPM, 32 beats per turn -> 18 deg/s
    expect(calculateRotationSpeedFromBpm(96, 32)).toBe(18);
  });

  test("returns 0 for invalid BPM or beatsPerTurn", () => {
    expect(calculateRotationSpeedFromBpm(0, 32)).toBe(0);
    expect(calculateRotationSpeedFromBpm(-100, 32)).toBe(0);
    expect(calculateRotationSpeedFromBpm(120, 0)).toBe(0);
    expect(calculateRotationSpeedFromBpm(Number.NaN, 32)).toBe(0);
  });
});
