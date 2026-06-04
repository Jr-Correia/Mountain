-- Role read-only: template de privilégios (defesa em profundidade).
-- NOLOGIN: não autentica diretamente; um utilizador de login recebe-o via GRANT
-- (configurado na infra, fora do repo). A execução também usa transações READ ONLY,
-- por isso a segurança não depende só deste role.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mountain_ro') THEN
    CREATE ROLE mountain_ro NOLOGIN;
  END IF;
END$$;

GRANT USAGE ON SCHEMA public TO mountain_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mountain_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO mountain_ro;
