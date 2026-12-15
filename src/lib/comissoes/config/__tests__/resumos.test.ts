import { describe, expect, it } from "vitest";
import { pagadoraDoCanal } from "../resumos";

describe("empresa que paga cada canal", () => {
  it("usa SPE para imob e MAD para house quando nada foi salvo", () => {
    expect(pagadoraDoCanal("imob")).toBe("spe");
    expect(pagadoraDoCanal("house")).toBe("mad");
  });

  it("respeita o que foi configurado", () => {
    expect(pagadoraDoCanal("house", { sienge_pagadora_house: "spe" })).toBe("spe");
  });
});
