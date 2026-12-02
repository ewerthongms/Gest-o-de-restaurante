CREATE TABLE IF NOT EXISTS pedidos (
  id UUID PRIMARY KEY,
  mesa TEXT NOT NULL,
  cliente TEXT NOT NULL DEFAULT '',
  total NUMERIC(10, 2) NOT NULL CHECK (total >= 0),
  status TEXT NOT NULL CHECK (status IN ('pago', 'pronto')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fechado_em TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS pedidos_abertos_criado_em_idx
  ON pedidos (criado_em) WHERE fechado_em IS NULL;

CREATE TABLE IF NOT EXISTS itens_pedido (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pedido_id UUID NOT NULL REFERENCES pedidos(id),
  produto_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  preco NUMERIC(10, 2) NOT NULL CHECK (preco >= 0),
  quantidade INTEGER NOT NULL CHECK (quantidade BETWEEN 1 AND 99)
);

CREATE INDEX IF NOT EXISTS itens_pedido_pedido_id_idx ON itens_pedido (pedido_id);
