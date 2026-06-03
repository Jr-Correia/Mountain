/** Layout geográfico aproximado (5 colunas O→E, 7 linhas N→S) dos distritos PT
 *  + regiões autónomas, para o cartograma de mosaicos. `code` = rótulo curto. */
export const GRID_COLS = 5;
export const GRID_ROWS = 7;

export const DISTRICT_GRID: Record<string, { col: number; row: number; code: string }> = {
  "Viana do Castelo": { col: 1, row: 0, code: "VCT" },
  "Braga": { col: 2, row: 0, code: "BRG" },
  "Bragança": { col: 4, row: 0, code: "BGC" },
  "Porto": { col: 1, row: 1, code: "PRT" },
  "Vila Real": { col: 3, row: 1, code: "VRL" },
  "Aveiro": { col: 1, row: 2, code: "AVE" },
  "Viseu": { col: 2, row: 2, code: "VIS" },
  "Guarda": { col: 3, row: 2, code: "GUA" },
  "Coimbra": { col: 1, row: 3, code: "COI" },
  "Castelo Branco": { col: 3, row: 3, code: "CBR" },
  "Leiria": { col: 1, row: 4, code: "LEI" },
  "Santarém": { col: 2, row: 4, code: "SAN" },
  "Portalegre": { col: 3, row: 4, code: "PTL" },
  "Lisboa": { col: 1, row: 5, code: "LIS" },
  "Setúbal": { col: 2, row: 5, code: "SET" },
  "Évora": { col: 3, row: 5, code: "EVO" },
  "Faro": { col: 1, row: 6, code: "FAR" },
  "Beja": { col: 2, row: 6, code: "BEJ" },
  "Açores": { col: 0, row: 5, code: "AÇO" },
  "Madeira": { col: 0, row: 6, code: "MAD" },
};
