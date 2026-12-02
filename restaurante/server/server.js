import express from "express";
import fs from "node:fs";
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import pg from "pg";
import { CATEGORIAS } from "../src/data/produtos.js";

// Carrega opcionalmente server/.env sem substituir variÃ¡veis jÃ¡ definidas no ambiente.
const ENV = new URL("./.env", import.meta.url);
if (fs.existsSync(ENV)) {
  for (const linha of fs.readFileSync(ENV, "utf8").split(/\r?\n/)) {
    const match = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(?:"(.*)"|'(.*)')$/, (_, duplas, simples) => duplas ?? simples);
    }
  }
}

const { PANEL_USER, PANEL_PASSWORD, SESSION_SECRET } = process.env;
if (!PANEL_USER || !PANEL_PASSWORD || !SESSION_SECRET || SESSION_SECRET.length < 32) {
  throw new Error("Configure PANEL_USER, PANEL_PASSWORD e SESSION_SECRET (mÃ­nimo 32 caracteres) em server/.env.");
}
if (PANEL_PASSWORD === "defina-uma-senha-forte-aqui" || SESSION_SECRET.startsWith("troque-por-")) {
  throw new Error("Substitua PANEL_PASSWORD e SESSION_SECRET pelos seus prÃ³prios valores em server/.env.");
}

const app = express();
app.use(express.json({ limit: "10kb" }));

const sessions = new Map();
const attempts = new Map();
const SESSION_MS = 8 * 60 * 60 * 1000;
const cookieName = "painel_session";
const secret = Buffer.from(SESSION_SECRET);
const assinar = (id) => createHmac("sha256", secret).update(id).digest("hex");

function safeEqual(a, b) {
  const hashA = createHash("sha256").update(String(a)).digest();
  const hashB = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

function getSession(req) {
  const value = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!value) return null;
  const [id, signature] = value.split(".");
  if (!id || !signature || !safeEqual(signature, assinar(id))) return null;
  const expires = sessions.get(id);
  if (!expires || expires < Date.now()) {
    sessions.delete(id);
    return null;
  }
  return id;
}

function exigirLogin(req, res, next) {
  if (!getSession(req)) return res.status(401).json({ erro: "FaÃ§a login para acessar o painel." });
  next();
}

app.get("/api/auth/session", (req, res) => res.json({ autenticado: Boolean(getSession(req)) }));

app.post("/api/auth/login", (req, res) => {
  const ip = req.ip;
  const tentativa = attempts.get(ip);
  if (tentativa && tentativa.bloqueadoAte > Date.now()) {
    return res.status(429).json({ erro: "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
  }

  const { usuario, senha } = req.body ?? {};
  if (!safeEqual(usuario ?? "", PANEL_USER) || !safeEqual(senha ?? "", PANEL_PASSWORD)) {
    const atual = tentativa && tentativa.bloqueadoAte <= Date.now() ? { falhas: 0 } : tentativa ?? { falhas: 0 };
    atual.falhas += 1;
    if (atual.falhas >= 5) atual.bloqueadoAte = Date.now() + 15 * 60 * 1000;
    attempts.set(ip, atual);
    return res.status(401).json({ erro: "UsuÃ¡rio ou senha invÃ¡lidos." });
  }

  attempts.delete(ip);
  const id = randomBytes(32).toString("hex");
  const signature = assinar(id);
  sessions.set(id, Date.now() + SESSION_MS);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${cookieName}=${id}.${signature}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`);
  res.json({ autenticado: true });
});

app.post("/api/auth/logout", (req, res) => {
  const id = getSession(req);
  if (id) sessions.delete(id);
  res.setHeader("Set-Cookie", `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ autenticado: false });
});

// Banco provisÃ³rio: um arquivo JSON, criado automaticamente
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error("Configure DATABASE_URL em server/.env para conectar ao PostgreSQL.");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined });
await pool.query(fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));

async function listarPedidos(client = pool) {
  const { rows } = await client.query("SELECT * FROM pedidos WHERE fechado_em IS NULL ORDER BY criado_em");
  if (!rows.length) return [];
  const result = await client.query("SELECT * FROM itens_pedido WHERE pedido_id = ANY($1::uuid[]) ORDER BY id", [rows.map((row) => row.id)]);
  const itens = new Map();
  for (const item of result.rows) itens.set(item.pedido_id, [...(itens.get(item.pedido_id) ?? []), item]);
  return rows.map((row) => ({ id: row.id, mesa: row.mesa, cliente: row.cliente, itens: (itens.get(row.id) ?? []).map((item) => ({ id: item.produto_id, nome: item.nome, preco: Number(item.preco), qtd: item.quantidade })), total: Number(row.total), status: row.status, criadoEm: new Date(row.criado_em).getTime() }));
}

async function salvarPedido(pedido) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO pedidos (id, mesa, cliente, total, status, criado_em) VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))", [pedido.id, pedido.mesa, pedido.cliente, pedido.total, pedido.status, pedido.criadoEm]);
    for (const item of pedido.itens) await client.query("INSERT INTO itens_pedido (pedido_id, produto_id, nome, preco, quantidade) VALUES ($1, $2, $3, $4, $5)", [pedido.id, item.id, item.nome, item.preco, item.qtd]);
    await client.query("COMMIT");
    return pedido;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

const arquivoAntigo = new URL("./db.json", import.meta.url);
if (fs.existsSync(arquivoAntigo)) {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS total FROM pedidos");
  if (rows[0].total === 0) {
    const antigos = JSON.parse(fs.readFileSync(arquivoAntigo, "utf8"));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const antigo of antigos) {
        if (!antigo.id || !Array.isArray(antigo.itens)) continue;
        await client.query("INSERT INTO pedidos (id, mesa, cliente, total, status, criado_em) VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))", [antigo.id, antigo.mesa, antigo.cliente ?? "", antigo.total, antigo.status === "pronto" ? "pronto" : "pago", antigo.criadoEm]);
        for (const item of antigo.itens) await client.query("INSERT INTO itens_pedido (pedido_id, produto_id, nome, preco, quantidade) VALUES ($1, $2, $3, $4, $5)", [antigo.id, item.id, item.nome, item.preco, item.qtd]);
      }
      await client.query("COMMIT");
      console.log(`${antigos.length} pedido(s) migrado(s) de server/db.json.`);
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
}
const catalogo = new Map(CATEGORIAS.flatMap((c) => c.opcoes).map((o) => [o.id, o]));
const mesaValida = (valor) => /^[1-9]$|^1[0-5]$/.test(String(valor ?? "").trim());

app.get("/api/faturamento", exigirLogin, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`
      WITH hoje AS (
        SELECT (NOW() AT TIME ZONE 'America/Sao_Paulo')::date AS dia
      ), vendas AS (
        SELECT total, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date AS dia
        FROM pedidos
      ), periodos AS (
        SELECT
          COALESCE(SUM(v.total) FILTER (WHERE v.dia = h.dia), 0)::float8 AS hoje,
          COUNT(v.total) FILTER (WHERE v.dia = h.dia)::int AS pedidos_hoje,
          COALESCE(SUM(v.total) FILTER (WHERE v.dia >= date_trunc('week', h.dia::timestamp)::date AND v.dia <= h.dia), 0)::float8 AS semana,
          COUNT(v.total) FILTER (WHERE v.dia >= date_trunc('week', h.dia::timestamp)::date AND v.dia <= h.dia)::int AS pedidos_semana,
          COALESCE(SUM(v.total) FILTER (WHERE v.dia >= date_trunc('month', h.dia::timestamp)::date AND v.dia <= h.dia), 0)::float8 AS mes,
          COUNT(v.total) FILTER (WHERE v.dia >= date_trunc('month', h.dia::timestamp)::date AND v.dia <= h.dia)::int AS pedidos_mes
        FROM hoje h LEFT JOIN vendas v ON v.dia <= h.dia
        GROUP BY h.dia
      ), dias AS (
        SELECT generate_series(h.dia - 6, h.dia, interval '1 day')::date AS dia FROM hoje h
      ), vendas_por_dia AS (
        SELECT d.dia, COALESCE(SUM(v.total), 0)::float8 AS total, COUNT(v.total)::int AS pedidos
        FROM dias d LEFT JOIN vendas v ON v.dia = d.dia
        GROUP BY d.dia
      )
      SELECT periodos.*,
        (SELECT json_agg(json_build_object(
          'dia', to_char(vpd.dia, 'YYYY-MM-DD'),
          'total', vpd.total,
          'pedidos', vpd.pedidos
        ) ORDER BY vpd.dia) FROM vendas_por_dia vpd) AS ultimos_7_dias
      FROM periodos
    `);
    const dados = rows[0];
    res.json({
      hoje: { total: dados.hoje, pedidos: dados.pedidos_hoje },
      semana: { total: dados.semana, pedidos: dados.pedidos_semana },
      mes: { total: dados.mes, pedidos: dados.pedidos_mes },
      ultimos7Dias: dados.ultimos_7_dias,
    });
  } catch (error) { next(error); }
});

app.get("/api/pedidos", exigirLogin, async (_req, res, next) => { try { res.json(await listarPedidos()); } catch (error) { next(error); } });

app.post("/api/dia/fechar", exigirLogin, async (_req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const pedidos = await listarPedidos(client);
    await client.query("UPDATE pedidos SET fechado_em = NOW() WHERE fechado_em IS NULL");
    await client.query("COMMIT");
    res.json({ sucesso: true, pedidosArquivados: pedidos.length });
  } catch (error) { await client.query("ROLLBACK"); next(error); }
  finally { client.release(); }
});

app.post("/api/pedidos", async (req, res, next) => {
  const { mesa, cliente, itens } = req.body ?? {};
  if (!mesaValida(mesa) || !String(cliente ?? "").trim() || !Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({ erro: "Informe uma mesa válida (1 a 15), nome e ao menos um item." });
  }
  const linhas = [];
  for (const { id, qtd } of itens) {
    const produto = catalogo.get(id);
    const q = Number(qtd);
    if (!produto || !Number.isInteger(q) || q < 1 || q > 99) return res.status(400).json({ erro: `Item inválido: ${id}` });
    linhas.push({ id: produto.id, nome: produto.nome, preco: produto.preco, qtd: q });
  }
  const pedido = { id: randomUUID(), mesa: String(mesa).trim(), cliente: String(cliente).trim(), itens: linhas, total: linhas.reduce((s, i) => s + i.preco * i.qtd, 0), status: "pago", criadoEm: Date.now() };
  try { await salvarPedido(pedido); res.status(201).json(pedido); } catch (error) { next(error); }
});

app.patch("/api/pedidos/:id/pronto", exigirLogin, async (req, res, next) => {
  try {
    const atualizado = await pool.query("UPDATE pedidos SET status = 'pronto' WHERE id = $1 AND fechado_em IS NULL RETURNING id", [req.params.id]);
    if (!atualizado.rowCount) return res.status(404).json({ erro: "Pedido não encontrado." });
    const [pedido] = (await listarPedidos()).filter((item) => item.id === req.params.id);
    res.json(pedido);
  } catch (error) { next(error); }
});

app.post("/api/pedidos/manual", exigirLogin, async (req, res, next) => {
  const { mesa, produto } = req.body ?? {};
  if (!mesaValida(mesa) || !String(produto ?? "").trim()) return res.status(400).json({ erro: "Informe uma mesa válida (1 a 15) e produto." });
  const pedido = { id: randomUUID(), mesa: String(mesa).trim(), cliente: "", itens: [{ id: "manual", nome: String(produto).trim(), preco: 0, qtd: 1 }], total: 0, status: "pago", criadoEm: Date.now() };
  try { await salvarPedido(pedido); res.status(201).json(pedido); } catch (error) { next(error); }
});
app.listen(3001, () => console.log("API rodando em http://localhost:3001"));
