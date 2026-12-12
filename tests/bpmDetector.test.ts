import { describe, expect, test } from "bun:test";
import { calculateRotationSpeedFromBpm } from "../src/utils/bpmDetector";
import { estimateBpmFromMonoPcm } from "../src/utils/bpmEstimator";

function buildSyntheticKickTrack(
  bpm: number,
  sampleRate = 22050,
  durationSec = 16,
): Float32Array {
  const totalSamples = sampleRate * durationSec;
  const pcm = new Float32Array(totalSamples);
  const beatIntervalSamples = Math.round((60 / bpm) * sampleRate);
  const kickLen = Math.round(sampleRate * 0.045);

  for (let start = 0; start < totalSamples; start += beatIntervalSamples) {
    for (let i = 0; i < kickLen && start + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.012));
      pcm[start + i] = Math.sin((2 * Math.PI * 80 * i) / sampleRate) * env;
    }
  }
  return pcm;
}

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

describe("estimateBpmFromMonoPcm", () => {
  test("accurately detects 120 BPM and 128 BPM from mono PCM transients", () => {
    const res120 = estimateBpmFromMonoPcm(buildSyntheticKickTrack(120), 22050);
    expect(Math.abs(res120.bpm - 120)).toBeLessThanOrEqual(1);

    const res128 = estimateBpmFromMonoPcm(buildSyntheticKickTrack(128), 22050);
    expect(Math.abs(res128.bpm - 128)).toBeLessThanOrEqual(1);
  });

  test("throws on silent signal", () => {
    const silence = new Float32Array(22050 * 6);
    expect(() => estimateBpmFromMonoPcm(silence, 22050)).toThrow();
  });
});
