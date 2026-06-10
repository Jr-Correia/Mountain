/** Cronometra cada fase do catálogo muni para isolar o gargalo. */
import { sql } from "../src/db/client";
import { regionCodesForMuni } from "../src/repo/muni-region-codes";
import {
  expandIndicatorRowsWithFamilyMembers,
  groupIndicatorRowsWithSpans,
  familyKeyByIndicatorId,
} from "../src/repo/indicator-families";

let t = Date.now();
const lap = (m: string) => {
  console.log(m, ((Date.now() - t) / 1000).toFixed(1) + "s");
  t = Date.now();
};

const codes = await regionCodesForMuni("0101");
lap(`regionCodesForMuni (${codes.length} codes)`);

const rows = await sql<{ id: string; name: string; unit: string | null; source: string; theme: string | null }[]>`
  WITH ids AS (
    SELECT DISTINCT v.indicator_id FROM indicator_values v
    WHERE v.region_code = ANY(${codes}) AND v.period_year IS NOT NULL
  )
  SELECT i.id, i.name, i.unit, i.source, i.theme
  FROM indicators i JOIN ids ON ids.indicator_id = i.id
  WHERE coalesce(i.theme, '(sem tema)') = 'População'
  ORDER BY i.theme, i.name
  LIMIT 5000`;
lap(`muni rows query (${rows.length} rows)`);

const expanded = await expandIndicatorRowsWithFamilyMembers(rows);
lap(`expandIndicatorRowsWithFamilyMembers (${expanded.length})`);

const g = await groupIndicatorRowsWithSpans(expanded);
lap(`groupIndicatorRowsWithSpans (fam ${g.families.length} singles ${g.singles.length})`);

const keyById = await familyKeyByIndicatorId();
lap(`familyKeyByIndicatorId (${keyById.size})`);

process.exit(0);
