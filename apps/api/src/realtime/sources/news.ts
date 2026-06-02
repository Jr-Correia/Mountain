import type { EventRecord, RealtimeSource } from "../types";

const FEEDS = [
  { name: "RTP País", source: "rtp.pt", url: "https://www.rtp.pt/noticias/rss/pais" },
  { name: "RTP Política", source: "rtp.pt", url: "https://www.rtp.pt/noticias/rss/politica" },
  { name: "RTP Economia", source: "rtp.pt", url: "https://www.rtp.pt/noticias/rss/economia" },
];

const KW = [
  "corrup", "fraude", "ajuste direto", "tribunal de contas", "ministério público",
  "suborno", "desvio de", "favoreci", "conluio", "branqueamento", "offshore",
  "derrapagem", "sobrefatura", "cartel", "tráfico de influência",
];

function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function strip(s: string) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}
function tag(xml: string, t: string) {
  const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`));
  return m ? strip(m[1]) : "";
}
export function parseItems(xml: string) {
  return [...xml.matchAll(/<item[\s\S]*?<\/item>/g)].map((m) => m[0]).map((it) => ({
    title: tag(it, "title"), link: tag(it, "link"), pubDate: tag(it, "pubDate"), description: tag(it, "description"),
  }));
}

export function mapItems(items: { title: string; link: string; pubDate: string; description: string }[], feed: { name: string; source: string }): EventRecord[] {
  return items.filter((it) => it.title).map((it) => {
    const text = (it.title + " " + it.description).toLowerCase();
    const corr = KW.some((k) => text.includes(k));
    let occurredAt: string | null = null;
    if (it.pubDate) { const d = new Date(it.pubDate); if (!isNaN(d.getTime())) occurredAt = d.toISOString(); }
    return {
      id: "news-" + hash(it.link || it.title),
      source: feed.source,
      type: corr ? "alerta-corrupção" : "notícia",
      title: it.title.slice(0, 200),
      description: it.description ? it.description.slice(0, 300) : null,
      severity: corr ? "laranja" : null,
      lat: null, lng: null, region: feed.name,
      occurredAt, url: it.link || null, raw: it,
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
      } catch { /* feed em baixo — ignora */ }
    }
    return out;
  },
};
