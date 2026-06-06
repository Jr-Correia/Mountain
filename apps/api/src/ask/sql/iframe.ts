/**
 * Escapa o JSON para ser embebido com segurança num <script>
 * (evita breakout via </script> e separadores de linha U+2028/U+2029
 *  que quebram literais JS).
 *
 * Nota: os regex para LS/PS usam String.fromCharCode para manter o ficheiro
 * fonte 100% ASCII.
 */
function safeJson(value: unknown): string {
  const LS = new RegExp(String.fromCharCode(0x2028), "g"); // U+2028 LINE SEPARATOR
  const PS = new RegExp(String.fromCharCode(0x2029), "g"); // U+2029 PARAGRAPH SEPARATOR
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")    // evita </script> e <!-- breakout -> <
    .replace(LS, "\\u2028")      // U+2028 ->  
    .replace(PS, "\\u2029");     // U+2029 ->  
}

/**
 * Embrulha o HTML gerado pela IA num documento de iframe SELADO: injeta os dados
 * reais em window.DATA (escapados) + CSP restritiva + tokens de tema. A contencao
 * vem daqui (CSP) e do atributo sandbox do <iframe> no frontend.
 */
export function buildSrcdoc(rows: unknown[], aiHtml: string): string {
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
<style>
:root{--bg:#0b0f17;--ink:#c9d4e3;--muted:#7d8aa0;--accent:#3aa0ff;--good:#36d399;--bad:#ff5d6c}
html,body{margin:0;padding:8px;background:var(--bg);color:var(--ink);font:13px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #1b2333;padding:4px 8px;text-align:left}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body>
<script>window.DATA=${safeJson(rows)};</script>
${aiHtml}
<script>(function(){function p(){try{parent.postMessage({type:'mtn-resize',height:Math.ceil(document.documentElement.scrollHeight)},'*')}catch(e){}}window.addEventListener('load',p);if(window.ResizeObserver){try{new ResizeObserver(p).observe(document.documentElement)}catch(e){}}setTimeout(p,60);setTimeout(p,500)})();</script>
</body></html>`;
}
