ALTER TABLE contracts ADD COLUMN IF NOT EXISTS final_value_eur numeric(16,2);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS price_change_reason text;
