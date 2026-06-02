import type { EventRecord, RealtimeSource } from "../types";

const FEEDS = [
  // RTP
  { name: "RTP País",     source: "rtp.pt",         url: "https://www.rtp.pt/noticias/rss/pais" },
  { name: "RTP Política", source: "rtp.pt",         url: "https://www.rtp.pt/noticias/rss/politica" },
  { name: "RTP Economia", source: "rtp.pt",         url: "https://www.rtp.pt/noticias/rss/economia" },
  // Generalistas
  { name: "Público",              source: "publico.pt",    url: "https://feeds.feedburner.com/PublicoRSS" },
  { name: "Observador",           source: "observador.pt", url: "https://observador.pt/feed/" },
  { name: "Diário de Notícias",   source: "dn.pt",         url: "https://www.dn.pt/rss/home.xml" },
  { name: "Jornal de Notícias",   source: "jn.pt",         url: "https://www.jn.pt/rss" },
  { name: "Expresso",             source: "expresso.pt",   url: "https://expresso.pt/rss" },
  // Economia / negócios
  { name: "ECO",                  source: "eco.sapo.pt",   url: "https://eco.sapo.pt/feed/" },
  // Agregadores / rádio
  { name: "Sapo Notícias",        source: "noticias.sapo.pt", url: "https://noticias.sapo.pt/rss" },
  { name: "TSF",                  source: "tsf.pt",        url: "https://www.tsf.pt/rss" },
];

// Palavras-chave de corrupção — determinam type='alerta-corrupção' e severity='laranja'
const KW_CORR = [
  "corrup", "fraude", "ajuste direto", "tribunal de contas", "ministério público",
  "suborno", "desvio de", "favoreci", "conluio", "branqueamento", "offshore",
  "derrapagem", "sobrefatura", "cartel", "tráfico de influência", "peculato",
];

// Dicionário de temas para classify()
const TEMA_KW: Record<string, string[]> = {
  "corrupção":  ["corrup", "fraude", "suborno", "peculato", "branqueamento", "tráfico de influência",
                 "favorecimento", "conluio", "ajuste direto", "tribunal de contas",
                 "ministério público", "derrapagem", "sobrefatura"],
  "justiça":    ["detido", "detenção", "buscas", "acusado", "arguido", "condenado",
                 "julgamento", "operação", "pj", "dciap"],
  "incêndio":   ["incêndio", "fogo", "arde", "chamas", "bombeiros", "área ardida", "icnf"],
  "sismo":      ["sismo", "terramoto", "magnitude", "réplica"],
  "cheia":      ["cheia", "inundação", "temporal", "chuva", "aluvião"],
  "política":   ["governo", "ministro", "parlamento", "eleições", "primeiro-ministro"],
  "economia":   ["orçamento", "défice", "dívida", "inflação", "fundos europeus"],
};

/** Classifica um texto (título + descrição) em zero ou mais temas. Função pura. */
export function classify(title: string, description: string): string[] {
  const text = (title + " " + (description ?? "")).toLowerCase()
    // normaliza acentuação para ampliar cobertura (é→e, ã→a, etc.) — mantemos
    // a comparação no texto original pois as keywords já têm acentos
    ;
  return Object.entries(TEMA_KW)
    .filter(([, kws]) => kws.some((k) => text.includes(k)))
    .map(([tema]) => tema);
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function strip(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function tag(xml: string, t: string) {
  const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`));
  return m ? strip(m[1]) : "";
}

export function parseItems(xml: string) {
  return [...xml.matchAll(/<item[\s\S]*?<\/item>/g)].map((m) => m[0]).map((it) => ({
    title: tag(it, "title"),
    link: tag(it, "link"),
    pubDate: tag(it, "pubDate"),
    description: tag(it, "description"),
  }));
}

export function mapItems(
  items: { title: string; link: string; pubDate: string; description: string }[],
  feed: { name: string; source: string },
): EventRecord[] {
  return items.filter((it) => it.title).map((it) => {
    const text = (it.title + " " + it.description).toLowerCase();
    const corr = KW_CORR.some((k) => text.includes(k));
    const temas = classify(it.title, it.description);
    let occurredAt: string | null = null;
    if (it.pubDate) {
      const d = new Date(it.pubDate);
      if (!isNaN(d.getTime())) occurredAt = d.toISOString();
    }
    return {
      id: "news-" + hash(it.link || it.title),
      source: feed.source,
      type: corr ? "alerta-corrupção" : "notícia",
      title: it.title.slice(0, 200),
      description: it.description ? it.description.slice(0, 300) : null,
      severity: corr ? "laranja" : null,
      lat: null,
      lng: null,
      region: feed.name,
      occurredAt,
      url: it.link || null,
      // raw guarda os campos originais + temas classificados
      raw: { ...it, temas },
    } as EventRecord;
  });
}

export const news: RealtimeSource = {
  name: "Notícias RSS",
  type: "notícia",
  intervalMs: 15 * 60 * 1000,
  async run() {
    const out: EventRecord[] = [];
    for (const f of FEEDS) {
      try {
        const res = await fetch(f.url);
        if (!res.ok) continue;
        out.push(...mapItems(parseItems(await res.text()), f));
      } catch { /* feed em baixo — ignora silenciosamente */ }
    }
    return out;
  },
};
