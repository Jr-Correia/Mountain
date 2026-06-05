# Backlog de Fontes — do Scratchpad do utilizador (2026-06-05)

> ~400 URLs extraídos de `Downloads/Fontes de dados/Scratchpad.html`. Triados por
> relevância para a plataforma (anti-corrupção / civic-data PT) e por **via de acesso**.
> Legenda: ✅ já temos · 🟢 usável já (API/bulk/CKAN/ODS/GTFS/GitHub aberto) ·
> 🟡 scrape / formato chato · 🔴 pago/restrito/login · 🌍 global (secundário p/ PT).

## Já integrado ✅
INE (+ catálogo 13k), dados.gov.pt (CKAN), BASE.gov/IMPIC (contratos), DRE (legal_acts),
Tribunal de Contas, Parlamento, Eurostat, BPstat (bportugal), PRR (recuperarportugal),
Transparência (DGAEP emprego público), Atos Societários (publicacoes.mj), IPMA/GDACS/Fogos
(realtime), Porto opendata (CKAN).

## Tier 1 — alto valor anti-corrupção PT, usável já 🟢
- **InterruptorPt/dados** (github.com/InterruptorPt/dados) — civic-tech: declarações de interesses
  de deputados, transparência política, financiamento. 🟢 GitHub bulk. **GOLD.**
- **opendata.bnportugal.gov.pt** — Banco de Portugal open data (para além do BPstat).
- **dados.justica.gov.pt / dgpj.justica.gov.pt / numeros.justica.gov.pt** — estatísticas de justiça.
- **seg-social.pt** — Segurança Social (apoios, prestações). 🟡 (ver acesso)
- **iefp.pt** — emprego/desemprego, formação.
- **portugal2030.pt** — fundos EU (complementa PRR; PT2020/2030).
- **sicae.pt** — Sistema de Informação da Classificação Portuguesa de Atividades (CAE por NIF).
- **nif.pt/api / quemfatura.pt** — validação/lookup de NIF (enriquecimento de entidades). 🟡
- **dadosabertos.imt-ip.pt** — IMT transportes (open data).
- **gitlab.com/Renascenca/dados, github.com/codecadre, github.com/Duartemartins/dados,
  github.com/glima93** — datasets civic PT (jornalismo de dados). 🟢 GitHub.

## Tier 2 — encaixam em adaptadores que JÁ temos (ODS / CKAN / GTFS) 🟢
- **Opendatasoft (ODS — usa o nosso adaptador municipios-open):** transparencia.sns.gov.pt (saúde),
  e-redes.opendatasoft.com (rede elétrica), data.cascais.pt, emel.city-platform.com.
- **CKAN (usa o nosso dados-gov/client):** dadosabertos.cm-porto.pt, ckan.sig.cm-agueda.pt,
  lisboaaberta.cm-lisboa.pt / geodados.cm-lisboa.pt, sig.cm-guimaraes.pt,
  dadosabertos.turismodeportugal.pt, registos.turismodeportugal.pt.
- **GTFS (transporte público — formato standard):** gtfs.carris.pt, carrismetropolitana.pt/dev,
  api.metrolisboa.pt, api.cp.pt, stcp.pt, tub.pt/downloads, transporlis.pt, underlx.com.

## Tier 3 — oficiais PT, ambiente/território/energia/saúde 🟢/🟡
- **Ambiente/água/ar:** apambiente.pt, snirh.apambiente.pt, qualar.apambiente.pt, siliamb.apambiente.pt.
- **Território/cadastro:** dgterritorio.gov.pt, snit.dgterritorio.gov.pt, igeoe.pt, geoptapi.org, mapas.ine.pt.
- **Floresta/incêndios:** icnf.pt, geocatalogo.icnf.pt, antifogo.pt, prociv.gov.pt.
- **Energia/mercados:** dgeg.gov.pt, erse.pt, ren.pt, ense-epe.pt, omie.es, omip.pt.
- **Saúde:** dgs.pt, acss.min-saude.pt, evm.min-saude.pt (mortalidade), inem.pt, dgav.pt.
- **Reguladores/economia:** cmvm.pt, asf.com.pt (seguros), anacom.pt (telecom), erc.pt (media),
  asae.gov.pt, impic.pt (have), portaldasfinancas.gov.pt, ifap.pt (agricultura/subsídios),
  dgadr.gov.pt, dgrm.mm.gov.pt (mar), hidrografico.pt.
- **Segurança/justiça:** ansr.pt (sinistralidade), psp.pt, sg.mai.gov.pt, citius.mj.pt,
  jurisprudencia.pt, direitoemdia.pt, svn.gov.pt.
- **Educação/ciência:** dgeec.medu.pt, iaedu.pt, fenixedu.org/dev/api, rcaap.pt, fct.pt,
  cienciavitae.pt, degois.pt, clarin.fccn.pt, api.web.ua.pt, rdm.inesctec.pt.
- **Trabalho/igualdade:** dgert.gov.pt, cite.gov.pt, cig.gov.pt.
- **Turismo/transparência:** opengovpartnership.org, transparency.org.
- **Aviação/portos:** ana.pt, anac.pt, portosdeportugal.pt.

## Tier 4 — notícias PT (RSS/APIs) — sinal mediático p/ cruzar com casos 🟢
observador.pt/wp-json, publico.pt/api/list, eco.sapo.pt/wp-json, rr.sapo.pt/rss,
rtp.pt/noticias/rss, noticiasaominuto.com/rss, raiasonora.pt, services.sapo.pt,
**arquivo.pt** (arquivo web PT — histórico), mediacloud.org, gdeltproject.org.

## Tier 5 — imobiliário PT (preços/anúncios) 🟡 scrape
idealista.pt, imovirtual.com, casa.sapo.pt, insideairbnb.com, suprimidos.pt, cofidept.pt.

## Restrito / pago 🔴 (não-prioritário; cuidado legal)
einforma.pt, informadb.pt, iberinform.pt, infoempresas.com.pt (info empresarial paga);
idealista/booking/tripadvisor (ToS); shodan.io/censys.io/netcraft/builtwith (infra — fora de âmbito).

## Global / científico 🌍 (secundário para PT-anti-corrupção; útil p/ contexto)
worldbank, oecd (stats/PISA), imf, who/gho, fao/faostat, un/data, eurostat (have),
gbif/inaturalist/ebird/obis (biodiversidade), openaq/aqicn/purpleair (ar), nasa/usgs/esa
(satélite/fogo), osm (overpass/geofabrik/planet)/overturemaps/naturalearthdata/gadm,
opensky/aisstream/flightradar/marinetraffic (tráfego aéreo/marítimo), fred/tradingeconomics,
worldpop/dataforgood.facebook (população), ourworldindata/gapminder/knoema/statista,
zenodo/figshare/kaggle/huggingface/datahub (repositórios de datasets),
wikidata/dbpedia/wikipedia dumps (entidades — útil p/ desambiguação de pessoas/empresas).

---
**Próximo passo:** triagem de viabilidade (endpoint real + formato + mapeamento) dos Tier 1-3 PT,
depois construir conectores priorizados por valor anti-corrupção. Muitos reutilizam os adaptadores
ODS/CKAN/GTFS já existentes.

---

# Sheet1.html — fontes REALTIME / GEO / AMBIENTE / MOBILIDADE (catástrofes & infraestrutura)

> Folha de estado (Google Sheets) de fontes situacionais. A Mountain já ingere ~5 destas no
> módulo realtime (`events`): IPMA Sismos, IPMA Avisos, GDACS, Fogos.pt, Notícias RSS.
> As restantes são **novas** e mapeiam para `events` + tabelas geo novas. Mapa para "infraestrutura"
> e "tudo sobre Portugal" no sentido físico/situacional.

## 🟢 Novas, sem API key (ingerir já)
- **OSM Overpass — INFRAESTRUTURA**: bombeiros, hospitais, farmácias, polícia, centrais elétricas,
  abrigos, pontos de água, câmaras públicas. ⭐ inventário físico de Portugal. (overpass-api.de)
- **PROCIV / ANEPC** — ocorrências de proteção civil. **VOST Portugal** (API + RSS) — alertas.
- **IPMA extra**: Stations, Observations (tempo real), Fire Risk (RCM), Oceanography (ondas).
- **SNIRH** (apambiente) — níveis de rios + barragens. **e-redes** — falhas de energia (prog.+imprev.).
- **ICNF** (via dados.gov.pt) — áreas ardidas históricas + Fire Risk WFS (GeoJSON). **INE** — índice qualidade do ar.
- **Limites administrativos** — Distritos (GitHub GeoJSON) + Concelhos (OpenDataSoft). ⭐ destrava o
  crosswalk Município↔geocod↔distrito que falta. **OpenSky** — ADS-B aviação. Mais **RSS** (JN, DN, LUSA, SIC).

## 🟡 Precisam de API key (.env)
NASA FIRMS (`FIRMS_MAP_KEY`), OpenAQ (`OPENAQ_KEY`), TomTom Traffic (`TOMTOM_API_KEY`),
AISStream.io marítimo (`AIS_KEY`), Weather Underground (`WU_API_KEY`), Windy Webcams (`WINDY_KEY`).

## 🟣 Parciais / sugeridas (geo layers — frontend/sem job)
NASA GIBS, Copernicus EFFIS/CGLS/**Sentinel** (`COPERNICUS_CLIENT_ID/SECRET` no .env.example),
EEA CORINE Land Cover 2018, EEA WISE, **DGT CAOP** (carta administrativa oficial), iaedu.pt (sumarização).
Apêndice: Eurostat (temos), World Bank Data360, OSM.

**Valor para a plataforma:** complementa os dados estatísticos/anti-corrupção com a camada
**física e situacional** — infraestrutura (OSM: hospitais/polícia/centrais), ambiente (água/ar/fogo),
mobilidade (aviação/marítimo/tráfego). Os **limites administrativos** são prioritários: resolvem o
crosswalk geográfico que liga indicadores INE (geocod) a contratos/eventos (município/distrito).

---

# VEREDICTOS DA TRIAGEM (workflow wmu34zsvg, 2026-06-05) — próximas a construir

Ordenado por **valor anti-corrupção × viabilidade**. Endpoints verificados ao vivo.

## 🥇 Construir já (alto valor, viável)
1. **arquivo.pt** — API `textsearch` + CDX/Memento (JSON limpo). Recupera páginas **APAGADAS/alteradas**
   (adjudicações removidas, CVs de gestores, estruturas societárias antigas). → nova `web_archive_snapshots`.
   Alinha 100% com extração-máxima+independência. **Joia.** (rate-limit: IP que excede é banido).
2. **transparencia.sns.gov.pt** — ODS v2.1, 144 datasets → **reutiliza o adaptador ODS**. Inclui `portal-base`
   (contratos SNS por NIF ↔ BASE.gov), Conta SNS, e converge DGS+ACSS. **Maior win fácil.** → `indicators`.
3. **SICAE** — CAE por NIF (setor de atividade que falta a `entities`). Scrape ASP.NET, **sem captcha**. → `entities`.
4. **IFAP** — pagamentos FEAGA/FEADER (subsídios agrícolas PAC) por beneficiário/município/medida/montante.
   Clássico de clientelismo. → `eu_grants`. ⚠️ retenção só 2 anos — snapshot **urgente**. Scrape.
5. **ERC — Transparência dos Media** — donos, participações ≥5%, órgãos sociais, fluxos financeiros dos OCS.
   Conflitos de interesse media↔contratos. → nova `media_ownership`. Scrape.
6. **CMVM (SDI)** — intermediários, participações qualificadas, ROC/auditores, **lista de entidades NÃO autorizadas**
   (deteção de fraude). Liga pessoas/participações por NIF. Scrape.
7. **Turismo de Portugal (dadosabertos)** — Alojamento Local, Empreendimentos, **Casinos, Bingos**, Agências (RNAVT)
   — entidades licenciadas ↔ entities/contracts. Precisa de **adaptador ArcGIS-Hub-DCAT** novo (serve também geodados Lisboa).
8. **SIEJ / numeros.justica.gov.pt** — criminalidade por **município/comarca** (série 40 anos; a do INE é só NUTS). → `indicators`. Scrape.
9. **SGMAI "Registo de Eleitos"** — autarcas/eleitos por município/mandato (pessoa↔município↔período;
   conflito autarca↔empresa). → nova `elected_officials`. Scrape (SharePoint export CSV).
10. **publico.pt `/api/list` + eco.sapo.pt `/wp-json`** — notícias com autores/tags/texto integral (upgrade ao `news.ts`).
    Vale um **adaptador wp-json** reutilizável (serve muitos jornais WordPress). → nova `news_articles`.

## 🥈 Bom valor, fácil (segunda vaga)
- **tretas.org/attendance** — presenças/faltas de deputados (>650k linhas, diário). → nova `parliamentary_attendance`. ⚠️ anti-bot 403.
- **dssg-pt/dados-SICOeVM** (GitHub CSV) — mortalidade por concelho/semana. → `indicators`. Fácil (github bulk).
- **Infraestruturas de Portugal** (via dados.gov.pt) — rede rodoviária/ferroviária (shapefile). → nova geo. Trivial (já temos dados-gov).
- **DGERT** — entidades formadoras certificadas por NIF (↔ fundos FSE/PRR). Scrape.
- **quemfatura aliases[]** — dicionário NIF→variantes de nome (melhora a chave "Nome"). Fácil.
- **Lisboa (dadosabertos.cm-lisboa.pt)** — orçamento participativo, equipamentos. CKAN (temos cliente).

## 🟥 Redundante / evitar (a triagem confirmou)
Renascença "Ajustes Diretos" (=BASE.gov) · GTFS (sem NIF, já no dados.gov) · IEFP/GEP/ANAC/ANA/portos (séries harvested do INE) ·
dados.justica agregados (no dados.gov) · e-redes/Cascais/EMEL (geo, sem NIF) · InterruptorPt/dados (cultural) ·
jurisprudencia.pt/direitoemdia (usar **dgsi.pt** oficial) · bnportugal (bibliográfico).
**Restritas:** portaldasfinancas (login) · observador (402 paywall) · nif.pt (rate-limit p/ volume) · dns.pt (zone file credenciado).
