CREATE TABLE IF NOT EXISTS municipalities (
  name              text PRIMARY KEY,
  population        int NOT NULL,
  unemployment_rate numeric(5,2),
  purchasing_power  numeric(6,2),
  region            text
);
