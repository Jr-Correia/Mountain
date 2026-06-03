/** Normaliza uma pergunta para servir de chave de cache (perguntas equivalentes → mesma chave). */
export function normalizeQuestion(q: string): string {
  return q
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // remove acentos
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")                // pontuação → espaço
    .replace(/\s+/g, " ")
    .trim();
}
