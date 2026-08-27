-- ============================================================
-- Row-Level Security (RLS) - ControleAlmoxarifado
-- Executar APOS `prisma migrate deploy`.
-- Este script eh idempotente (pode rodar mais de uma vez).
-- ============================================================

-- ------------------------------------------------------------
-- 1. Role de aplicacao dedicada (sem BYPASSRLS, sem SUPERUSER)
--    Trocar CHANGE_ME_STRONG_PASSWORD antes de rodar em producao.
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_role') THEN
    CREATE ROLE app_role LOGIN PASSWORD 'CHANGE_ME_STRONG_PASSWORD';
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_role', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_role;

-- ------------------------------------------------------------
-- 2. Tabelas append-only: revoga UPDATE/DELETE mesmo para app_role
--    (auditoria e movimentacoes nunca podem ser alteradas/apagadas)
-- ------------------------------------------------------------
REVOKE UPDATE, DELETE ON movimentacoes_estoque FROM app_role;
REVOKE UPDATE, DELETE ON audit_logs FROM app_role;
REVOKE UPDATE, DELETE ON consentimentos_usuario FROM app_role;

-- ------------------------------------------------------------
-- 3. Habilita RLS nas tabelas com dado de negocio do tenant
--    FORCE garante que a policy vale ate para o dono da tabela.
-- ------------------------------------------------------------
ALTER TABLE pecas ENABLE ROW LEVEL SECURITY;
ALTER TABLE pecas FORCE ROW LEVEL SECURITY;

ALTER TABLE codigos_identificacao_tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE codigos_identificacao_tenant FORCE ROW LEVEL SECURITY;

ALTER TABLE peca_veiculo_compatibilidade ENABLE ROW LEVEL SECURITY;
ALTER TABLE peca_veiculo_compatibilidade FORCE ROW LEVEL SECURITY;

ALTER TABLE movimentacoes_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimentacoes_estoque FORCE ROW LEVEL SECURITY;

ALTER TABLE alertas_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE alertas_estoque FORCE ROW LEVEL SECURITY;

-- audit_logs e tenant_id nullable (Super Admin pode gerar log fora de um tenant),
-- entao a policy trata NULL como visivel apenas em contexto de super admin.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 4. Policies: filtram por app.current_tenant, setado por
--    requisicao pelo middleware do NestJS via `SET LOCAL`.
--    Policy adicional permite bypass explicito para o
--    Super Admin (app.is_super_admin = 'true'), setado
--    apenas nas rotas administrativas globais.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS tenant_isolation_pecas ON pecas;
CREATE POLICY tenant_isolation_pecas ON pecas
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_codigos ON codigos_identificacao_tenant;
CREATE POLICY tenant_isolation_codigos ON codigos_identificacao_tenant
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_compat ON peca_veiculo_compatibilidade;
CREATE POLICY tenant_isolation_compat ON peca_veiculo_compatibilidade
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_mov ON movimentacoes_estoque;
CREATE POLICY tenant_isolation_mov ON movimentacoes_estoque
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_alertas ON alertas_estoque;
CREATE POLICY tenant_isolation_alertas ON alertas_estoque
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_audit ON audit_logs;
CREATE POLICY tenant_isolation_audit ON audit_logs
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );

-- ------------------------------------------------------------
-- 4b. session_tokens: nao e' tenant-scoped (e' user-scoped), entao nao
--     recebe policy de RLS por tenant. Protecao aqui e' a nivel de
--     aplicacao (AuthService so consulta pelo jti do proprio cookie) e a
--     coluna refresh_token_hash nunca guarda o valor em texto puro.
--     UPDATE e' necessario para marcar revoked_at, mas DELETE fica restrito
--     (historico de sessao ajuda a auditar tentativas de replay/anomalias).
-- ------------------------------------------------------------
REVOKE DELETE ON session_tokens FROM app_role;

-- ------------------------------------------------------------
-- 5. Extensao usada para fuzzy match do catalogo global (OCR)
-- ------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_catalogo_nome_trgm
  ON catalogo_global_pecas USING gin (nome_sugerido gin_trgm_ops);
