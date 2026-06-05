/**
 * Teste leve para startCatalogDrainSchedule.
 * Apenas verifica que a função existe e é invocável sem lançar.
 * O loop de daemon não é testado em unitário (faria I/O real à DB).
 */

import { describe, expect, it } from "bun:test";
import { startCatalogDrainSchedule } from "../src/realtime/scheduler";

describe("startCatalogDrainSchedule", () => {
  it("é uma função exportada", () => {
    expect(typeof startCatalogDrainSchedule).toBe("function");
  });

  it("invocando com intervalo enorme (sem tick real) não lança", () => {
    // Intervalo de 10 anos — nunca dispara no contexto deste teste.
    // O void run() inicial vai tentar ligar à DB mas o erro é absorvido (try/catch).
    // Capturamos o intervalId para limpar e não deixar dangling timers.
    const handle = startCatalogDrainSchedule(
      2_000_000_000, // ~23 dias em ms (cabe num int32)
      1,             // limit mínimo
    );
    // Limpar o setInterval devolvido para não deixar handles abertos
    if (handle != null) {
      clearInterval(handle);
    }
    // Se chegámos aqui sem lançar síncronamente, o teste passa
    expect(true).toBe(true);
  });
});
