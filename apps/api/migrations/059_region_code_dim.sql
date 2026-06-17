-- Dimensão pequena (region_code, nome normalizado) para resolver códigos INE
-- de um concelho sem varrer indicator_values (regionCodesForMuni era ~250s).
CREATE TABLE IF NOT EXISTS region_code_dim (
  region_code text NOT NULL,
  region_norm text NOT NULL,
  rc_len int NOT NULL,
  PRIMARY KEY (region_code, region_norm)
);

INSERT INTO region_code_dim (region_code, region_norm, rc_len)
SELECT DISTINCT region_code, coalesce(lower(trim(region)), ''), length(region_code)
FROM indicator_values
WHERE region_code ~ '^[0-9A-Za-z]' AND value IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_region_code_dim_norm ON region_code_dim (region_norm);
