import { estimateBpmFromMonoPcm } from "../utils/bpmEstimator";

export interface BpmWorkerRequest {
  id: number;
  samples: Float32Array;
  sampleRate: number;
}

export interface BpmWorkerResponse {
  id: number;
  bpm?: number;
  offset?: number;
  error?: string;
}

self.onmessage = (event: MessageEvent<BpmWorkerRequest>) => {
  const { id, samples, sampleRate } = event.data;
  try {
    const result = estimateBpmFromMonoPcm(samples, sampleRate, 60, 190);
    const response: BpmWorkerResponse = {
      id,
      bpm: result.bpm,
      offset: result.offset,
    };
    self.postMessage(response);
  } catch (err) {
    const response: BpmWorkerResponse = {
      id,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
