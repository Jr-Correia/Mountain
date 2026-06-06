import { test, expect } from "bun:test";
import { buildSrcdoc } from "../../../src/ask/sql/iframe";

test("injeta window.DATA com os rows", () => {
  const s = buildSrcdoc([{ n: 3 }], "<div>x</div>");
  expect(s).toContain("window.DATA=");
  expect(s).toContain('"n":3');
  expect(s).toContain("<div>x</div>");
});

test("escapa </script> nos valores (sem breakout)", () => {
  const s = buildSrcdoc([{ x: "</script><script>alert(1)</script>" }], "<div></div>");
  // não pode existir um </script> literal vindo dos dados antes do body
  expect(s.includes("</script><script>alert(1)")).toBe(false);
  expect(s).toContain("\\u003c/script");
});

test("inclui CSP restritiva", () => {
  const s = buildSrcdoc([{ n: 1 }], "<div></div>");
  expect(s).toContain("Content-Security-Policy");
  expect(s).toContain("default-src 'none'");
});

test("injeta script de auto-resize (postMessage de altura)", () => {
  const s = buildSrcdoc([{ n: 1 }], "<div>x</div>");
  expect(s).toContain("mtn-resize");
  expect(s).toContain("postMessage");
});
