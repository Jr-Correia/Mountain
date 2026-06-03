import { useEffect, useRef } from "react";

export interface Net2DNode { id: string; label: string; type: "empresa" | "entidade"; value: number; flagged?: boolean; }
export interface Net2DLink { source: string; target: string; }
export interface Net2DProps {
  nodes: Net2DNode[];
  links: Net2DLink[];
  focusId?: string | null;
  onPick?: (id: string | null) => void;
  className?: string;
}

const KIND_VAR: Record<string, string> = { empresa: "--accent", entidade: "--friendly" };

/** Rede force-directed em canvas (port do estilo de referência): glifo por tipo
 *  (losango = empresa, quadrado = entidade), realce de vizinhança no foco. */
export function Net2D({ nodes, links, focusId, onPick, className = "" }: Net2DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canRef = useRef<HTMLCanvasElement>(null);
  const focusRef = useRef<string | null>(focusId ?? null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  useEffect(() => { focusRef.current = focusId ?? null; }, [focusId]);

  useEffect(() => {
    const canvas = canRef.current, wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0, W = 0, H = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssvar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

    type N = Net2DNode & { x: number; y: number; vx: number; vy: number; grau: number; _init?: boolean };
    // O(n²) por frame: limita aos top-N por valor para manter fluido e legível.
    const CAP = 280;
    const ranked = nodes.length > CAP ? [...nodes].sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, CAP) : nodes;
    const byId = new Map<string, N>();
    const sim: N[] = ranked.map((n) => {
      const o: N = { ...n, x: Math.random() * 600, y: Math.random() * 400, vx: 0, vy: 0, grau: 0 };
      byId.set(n.id, o); return o;
    });
    const edges = links.filter((l) => byId.has(l.source) && byId.has(l.target));
    edges.forEach((l) => { byId.get(l.source)!.grau++; byId.get(l.target)!.grau++; });

    function resize() {
      const r = wrap.getBoundingClientRect(); W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sim.forEach((n) => { if (!n._init) { n.x = W * 0.5 + (Math.random() - 0.5) * W * 0.7; n.y = H * 0.5 + (Math.random() - 0.5) * H * 0.7; n._init = true; } });
    }
    const ro = new ResizeObserver(resize); ro.observe(wrap); resize();

    function step() {
      for (let i = 0; i < sim.length; i++) {
        const a = sim[i]; a.vx *= 0.82; a.vy *= 0.82;
        for (let j = i + 1; j < sim.length; j++) {
          const b = sim[j];
          let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy || 1;
          const f = 3000 / d2, d = Math.sqrt(d2), ux = dx / d, uy = dy / d;
          a.vx += ux * f; a.vy += uy * f; b.vx -= ux * f; b.vy -= uy * f;
        }
      }
      edges.forEach((l) => {
        const a = byId.get(l.source)!, b = byId.get(l.target)!;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - 130) * 0.008, ux = dx / d, uy = dy / d;
        a.vx += ux * f; a.vy += uy * f; b.vx -= ux * f; b.vy -= uy * f;
      });
      sim.forEach((n) => {
        n.vx += (W / 2 - n.x) * 0.0015; n.vy += (H / 2 - n.y) * 0.0015;
        n.x += n.vx * 0.5; n.y += n.vy * 0.5;
        n.x = Math.max(34, Math.min(W - 34, n.x)); n.y = Math.max(30, Math.min(H - 24, n.y));
      });
    }
    const nodeR = (n: N) => 5 + Math.min(8, n.grau * 0.8);
    function glyph(n: N, x: number, y: number, r: number) {
      ctx.beginPath();
      if (n.type === "empresa") { ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.3, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r * 1.3, y); ctx.closePath(); }
      else ctx.rect(x - r, y - r, r * 2, r * 2);
    }
    function render() {
      ctx.clearRect(0, 0, W, H);
      const accent = cssvar("--accent");
      const focus = focusRef.current;
      const adj = new Set<string>();
      if (focus) edges.forEach((l) => { if (l.source === focus) adj.add(l.target); if (l.target === focus) adj.add(l.source); });
      edges.forEach((l) => {
        const a = byId.get(l.source)!, b = byId.get(l.target)!;
        const hot = focus && (l.source === focus || l.target === focus);
        ctx.strokeStyle = hot ? "rgba(150,205,232,0.6)" : "rgba(130,160,190,0.12)";
        ctx.lineWidth = hot ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      });
      sim.forEach((n) => {
        const c = cssvar(KIND_VAR[n.type] || "--neutral"); const r = nodeR(n);
        const dim = focus && n.id !== focus && !adj.has(n.id);
        ctx.globalAlpha = dim ? 0.26 : 1;
        ctx.lineWidth = n.id === focus ? 2.4 : 1.5; ctx.strokeStyle = c;
        ctx.fillStyle = "rgba(20,30,40,0.92)"; glyph(n, n.x, n.y, r); ctx.fill(); ctx.stroke();
        if (n.flagged) { ctx.fillStyle = "rgba(230,90,95,0.30)"; glyph(n, n.x, n.y, r); ctx.fill(); }
        if (n.id === focus) { ctx.strokeStyle = accent; ctx.beginPath(); ctx.arc(n.x, n.y, r + 6, 0, Math.PI * 2); ctx.stroke(); }
        if (!dim && (r > 9 || n.id === focus)) {
          ctx.globalAlpha = 1; ctx.fillStyle = "rgba(215,230,242,0.92)";
          ctx.font = "9.5px 'IBM Plex Sans', sans-serif";
          const lab = n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
          ctx.fillText(lab, n.x + r + 5, n.y + 3);
        }
        ctx.globalAlpha = 1;
      });
    }
    function loop() { step(); render(); raf = requestAnimationFrame(loop); }
    function pick(mx: number, my: number): N | null {
      let best: N | null = null, bd = 22 * 22;
      sim.forEach((n) => { const d = (n.x - mx) ** 2 + (n.y - my) ** 2; if (d < bd) { bd = d; best = n; } });
      return best;
    }
    function onClick(e: MouseEvent) {
      const r = canvas.getBoundingClientRect(); const n = pick(e.clientX - r.left, e.clientY - r.top);
      focusRef.current = n ? n.id : null; onPickRef.current?.(n ? n.id : null);
    }
    function onMove(e: MouseEvent) {
      const r = canvas.getBoundingClientRect(); canvas.style.cursor = pick(e.clientX - r.left, e.clientY - r.top) ? "pointer" : "default";
    }
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("mousemove", onMove);
    for (let i = 0; i < 120; i++) step();
    render();
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("click", onClick); canvas.removeEventListener("mousemove", onMove);
    };
  }, [nodes, links]);

  return (
    <div ref={wrapRef} className={`relative h-full w-full ${className}`} style={{ background: "var(--bg-deep)" }}>
      <canvas ref={canRef} style={{ display: "block" }} />
    </div>
  );
}
