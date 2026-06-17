import { describe, expect, test, mock, beforeEach } from "bun:test";

const nsInvalidateMock = mock(() => Promise.resolve());
const runLeadsRefreshMock = mock(() => Promise.resolve({ lei: 0, sancao: 0, ted: 0 }));

mock.module("../src/cache", () => ({
  nsInvalidate: nsInvalidateMock,
}));

mock.module("../src/refresh-leads", () => ({
  runLeadsRefresh: runLeadsRefreshMock,
}));

const { mavenRefresh, CONTRACT_SOURCES, LEAD_SOURCES } = await import("../src/maven/refresh");

describe("mavenRefresh", () => {
  beforeEach(() => {
    nsInvalidateMock.mockClear();
    runLeadsRefreshMock.mockClear();
  });

  test("invalida queue para qualquer fonte", () => {
    mavenRefresh("indicators");
    expect(nsInvalidateMock).toHaveBeenCalledWith("queue");
    expect(nsInvalidateMock).toHaveBeenCalledTimes(1);
    expect(runLeadsRefreshMock).not.toHaveBeenCalled();
  });

  test("invalida obj para fontes de contratos/entidades", () => {
    mavenRefresh("base.gov.pt");
    expect(nsInvalidateMock).toHaveBeenCalledWith("queue");
    expect(nsInvalidateMock).toHaveBeenCalledWith("obj");
    expect(nsInvalidateMock).toHaveBeenCalledTimes(2);
  });

  test("invalida obj para ingestão de entidades", () => {
    mavenRefresh("dados.gov.pt/portal-base/entidades");
    expect(nsInvalidateMock).toHaveBeenCalledWith("obj");
  });

  test("dispara runLeadsRefresh para fontes de leads (async, não bloqueia)", () => {
    mavenRefresh("sanctions");
    expect(nsInvalidateMock).toHaveBeenCalledWith("queue");
    expect(nsInvalidateMock).not.toHaveBeenCalledWith("obj");
    expect(runLeadsRefreshMock).toHaveBeenCalledTimes(1);
  });

  test("fonte gleif dispara leads refresh", () => {
    mavenRefresh("gleif");
    expect(runLeadsRefreshMock).toHaveBeenCalledTimes(1);
  });

  test("exporta sets de fontes documentados", () => {
    expect(CONTRACT_SOURCES.has("contracts")).toBe(true);
    expect(CONTRACT_SOURCES.has("entidades")).toBe(true);
    expect(LEAD_SOURCES.has("sanctions")).toBe(true);
    expect(LEAD_SOURCES.has("ted")).toBe(true);
  });
});
