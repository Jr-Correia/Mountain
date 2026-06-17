import { describe, expect, test } from "bun:test";
import {
  CONFIDENCE_WEIGHT,
  KIND_WEIGHT,
  SCORE_CAP,
  SEVERITY_WEIGHT,
  VERDICT_ADJUST,
} from "../src/maven/score-config";

describe("maven score-config", () => {
  test("SEVERITY_WEIGHT keys", () => {
    expect(SEVERITY_WEIGHT).toEqual({ alto: 30, medio: 15, baixo: 0 });
  });

  test("CONFIDENCE_WEIGHT keys", () => {
    expect(CONFIDENCE_WEIGHT).toEqual({ exato: 20, derivado: 10, provavel: 5 });
  });

  test("VERDICT_ADJUST keys", () => {
    expect(VERDICT_ADJUST).toEqual({ provavel: 10, coincidencia: -15, incerto: 0 });
  });

  test("KIND_WEIGHT includes expected kinds", () => {
    for (const key of ["sancao", "fracionamento", "concentracao", "ted", "eleito", "media", "discovery", "_default"]) {
      expect(KIND_WEIGHT[key]).toBeNumber();
    }
  });

  test("SCORE_CAP is 100", () => {
    expect(SCORE_CAP).toBe(100);
  });
});
