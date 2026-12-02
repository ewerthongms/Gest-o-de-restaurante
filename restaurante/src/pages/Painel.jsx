import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import useCss from "../useCss.js";
import css from "../styles/painel.css?inline";

async function carregarPedidos() {
  const resposta = await fetch("/api/pedidos");
  const dados = await resposta.json();
  if (!resposta.ok) {
    const erro = new Error(dados.erro || "Não foi possível carregar os pedidos.");
    erro.status = resposta.status;
    throw erro;
  }
  return dados;
}

async function carregarFaturamento() {
  const resposta = await fetch("/api/faturamento");
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(dados.erro || "Erro ao carregar faturamento.");
  return dados;
}

const moeda = (valor) => Number(valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function Painel() {
  useCss(css);
  const [autenticado, setAutenticado] = useState(null);
  const [pedidos, setPedidos] = useState([]);
  const [faturamento, setFaturamento] = useState(null);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [mesa, setMesa] = useState("");
  const [produto, setProduto] = useState("");
  const [mesaSelecionada, setMesaSelecionada] = useState(null);
  const [aba, setAba] = useState("pedidos");
  const [secaoPainel, setSecaoPainel] = useState("pedidos");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pedidoAtualizando, setPedidoAtualizando] = useState("");
  const [fechandoDia, setFechandoDia] = useState(false);
  const [aviso, setAviso] = useState("");
  const atualizacaoId = useRef(0);

  useEffect(() => {
    let ativo = true;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then(async ({ autenticado: ok }) => {
        if (!ativo) return;
        setAutenticado(ok);
        if (ok) {
          const [lista, resumo] = await Promise.all([carregarPedidos(), carregarFaturamento()]);
          setPedidos(lista);
          setFaturamento(resumo);
        }
      })
      .catch((e) => {
        if (ativo) {
          if (e.status === 401) setAutenticado(false);
          else {
            setAutenticado(false);
            setErro("Não foi possível conectar ao servidor. Confira se a API está iniciada.");
          }
        }
      });
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    if (!autenticado) return;
    const intervalo = setInterval(() => {
      const idAtualizacao = atualizacaoId.current;
      Promise.all([carregarPedidos(), carregarFaturamento()])
        .then(([dados, resumo]) => {
          if (idAtualizacao === atualizacaoId.current) { setPedidos(dados); setFaturamento(resumo); setErro(""); }
        })
        .catch((e) => {
          if (e.status === 401) { setAutenticado(false); setPedidos([]); }
          else setErro(e.message || "Não foi possível atualizar os pedidos.");
        });
    }, 5000);
    return () => clearInterval(intervalo);
  }, [autenticado]);

  async function entrar(event) {
    event.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      const resposta = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario, senha }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro || "Não foi possível entrar.");
      setAutenticado(true);
      setSenha("");
      const [lista, resumo] = await Promise.all([carregarPedidos(), carregarFaturamento()]);
      setPedidos(lista);
      setFaturamento(resumo);
    } catch (e) {
      setErro(e.message || "Não foi possível conectar ao servidor.");
    } finally {
      setOcupado(false);
    }
  }

  async function sair() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAutenticado(false);
    setPedidos([]);
  }

  async function adicionarPedido(event) {
    event.preventDefault();
    if (!mesa.trim() || !produto.trim()) return;
    setErro("");
    setOcupado(true);
    try {
      const resposta = await fetch("/api/pedidos/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mesa: mesa.trim(), produto: produto.trim() }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro || "Não foi possível adicionar o pedido.");
      setPedidos((atuais) => [...atuais, dados]);
      setMesa("");
      setProduto("");
    } catch (e) {
      setErro(e.message || "Não foi possível conectar ao servidor.");
    } finally {
      setOcupado(false);
    }
  }

  async function marcarPronto(id) {
    setErro("");
    setPedidoAtualizando(id);
    try {
      const resposta = await fetch(`/api/pedidos/${encodeURIComponent(id)}/pronto`, { method: "PATCH" });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro || "Não foi possível atualizar o pedido.");
      setPedidos((atuais) => atuais.map((p) => p.id === id ? dados : p));
    } catch (e) {
      setErro(e.message || "Não foi possível conectar ao servidor.");
    } finally {
      setPedidoAtualizando("");
    }
  }

  async function fecharDia() {
    const confirmar = window.confirm("Encerrar o dia e limpar os pedidos, indicadores e mesas do painel? Os pedidos serão arquivados no histórico do servidor.");
    if (!confirmar) return;
    setErro("");
    setAviso("");
    atualizacaoId.current += 1;
    setFechandoDia(true);
    try {
      const resposta = await fetch("/api/dia/fechar", { method: "POST" });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro || "Não foi possível encerrar o dia.");
      atualizacaoId.current += 1;
      setPedidos([]);
      setMesaSelecionada(null);
      setAba("pedidos");
      setAviso(`Dia encerrado. ${dados.pedidosArquivados} pedido(s) arquivado(s).`);
    } catch (e) {
      setErro(e.message || "Não foi possível conectar ao servidor.");
    } finally {
      setFechandoDia(false);
    }
  }

  if (autenticado === null) return <main className="painel-login"><section className="card">Verificando acesso…</section></main>;

  if (!autenticado) {
    return (
      <main className="painel-login">
        <form className="card" onSubmit={entrar}>
          <h1>Entrar no painel</h1>
          <label htmlFor="usuario">Usuário</label>
          <input id="usuario" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} required />
          <label htmlFor="senha">Senha</label>
          <input id="senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          {erro && <p className="painel-erro" role="alert">{erro}</p>}
          <button disabled={ocupado}>{ocupado ? "Verificando…" : "Entrar"}</button>
          <Link to="/cardapio">Voltar ao cardápio</Link>
        </form>
      </main>
    );
  }

  const pedidosAbertos = pedidos.filter((p) => p.status !== "pronto");
  const pedidosProntos = pedidos.filter((p) => p.status === "pronto");
  const pedidosVisiveis = aba === "prontos" ? pedidosProntos : pedidosAbertos;
  const resumoMesas = Array.from({ length: 15 }, (_, indice) => {
    const numero = String(indice + 1);
    const daMesa = pedidos.filter((p) => String(p.mesa) === numero);
    return {
      numero,
      abertas: daMesa.filter((p) => p.status !== "pronto").length,
      prontos: daMesa.filter((p) => p.status === "pronto").length,
      total: daMesa.length,
    };
  }).filter((m) => m.total > 0);
  const maiorVolume = Math.max(1, ...resumoMesas.map((m) => m.total));
  const pedidosDaMesaSelecionada = mesaSelecionada
    ? pedidos.filter((p) => String(p.mesa) === mesaSelecionada)
    : [];
  const ultimos7Dias = faturamento?.ultimos7Dias ?? [];
  const maiorFaturamentoDia = Math.max(1, ...ultimos7Dias.map((dia) => dia.total));
  const totalUltimos7Dias = ultimos7Dias.reduce((soma, dia) => soma + dia.total, 0);
  const coresRosca = ["#16834b", "#255eaa", "#e07a24", "#805ad5", "#d04474", "#0f8994", "#829313"];
  let percentualAcumulado = 0;
  const fatFatiasRosca = ultimos7Dias.map((dia, indice) => {
    const inicio = percentualAcumulado;
    percentualAcumulado += totalUltimos7Dias ? (dia.total / totalUltimos7Dias) * 100 : 0;
    return dia.total > 0 ? `${coresRosca[indice]} ${inicio}% ${percentualAcumulado}%` : null;
  }).filter(Boolean);
  const gradienteRosca = fatFatiasRosca.length
    ? `conic-gradient(${fatFatiasRosca.join(", ")})`
    : "conic-gradient(#e5e7eb 0 100%)";

  return (
    <>
      <header className="painel-header">
        <h1>🍽️ Restaurante Manager</h1>
        <nav className="painel-header-actions">
          <button className={`painel-nav-tab ${secaoPainel === "pedidos" ? "ativa" : ""}`} onClick={() => setSecaoPainel("pedidos")}>Pedidos</button>
          <button className={`painel-nav-tab ${secaoPainel === "financeiro" ? "ativa" : ""}`} onClick={() => setSecaoPainel("financeiro")}>Financeiro</button>
          <Link to="/painel/mesas" className="painel-link">QR Codes das mesas</Link>
          <button className="painel-fechar-dia" onClick={fecharDia} disabled={fechandoDia}>{fechandoDia ? "Encerrando…" : "Fechar o dia"}</button>
          <button onClick={sair}>Sair</button>
        </nav>
      </header>
      <main>
        {erro && <p className="painel-erro" role="alert">{erro}</p>}
        {aviso && <p className="painel-aviso" role="status">{aviso}</p>}
        {secaoPainel === "financeiro" && <section className="card dashboard-faturamento" aria-labelledby="titulo-faturamento">
          <div className="faturamento-cabecalho">
            <div>
              <h2 id="titulo-faturamento">Faturamento</h2>
              <p>Valores calculados pelos pedidos registrados no PostgreSQL.</p>
            </div>
            <span>Atualiza a cada 5 segundos</span>
          </div>
          <div className="faturamento-indicadores">
            {[
              ["Hoje", faturamento?.hoje],
              ["Esta semana", faturamento?.semana],
              ["Este mês", faturamento?.mes],
            ].map(([titulo, dado]) => (
              <article className="faturamento-indicador" key={titulo}>
                <span>{titulo}</span>
                <strong>{dado ? moeda(dado.total) : faturamento ? moeda(0) : "Carregando…"}</strong>
                <small>{dado?.pedidos ?? 0} pedido(s)</small>
              </article>
            ))}
          </div>
          <div className="faturamento-graficos">
          <section className="faturamento-grafico">
            <h3>Últimos 7 dias</h3>
            {ultimos7Dias.length === 0 ? <p>Carregando faturamento…</p> : (
              <div className="faturamento-barras">
                {ultimos7Dias.map((dia) => {
                  const rotulo = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" }).format(new Date(`${dia.dia}T12:00:00`));
                  return (
                    <div className="faturamento-dia" key={dia.dia} title={`${rotulo}: ${moeda(dia.total)} em ${dia.pedidos} pedido(s)`}>
                      <strong>{moeda(dia.total)}</strong>
                      <div className="faturamento-barra-fundo"><i style={{ height: `${Math.max(dia.total > 0 ? 5 : 0, (dia.total / maiorFaturamentoDia) * 100)}%` }} /></div>
                      <span>{rotulo}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <section className="faturamento-grafico faturamento-rosca-card">
            <h3>Participação por dia</h3>
            <p className="faturamento-rosca-subtitulo">Cada fatia mostra a porcentagem do total dos últimos 7 dias.</p>
            <div className="faturamento-rosca-layout">
              <div className="faturamento-rosca" style={{ background: gradienteRosca }} role="img" aria-label={`Distribuição de faturamento em sete dias, total ${moeda(totalUltimos7Dias)}`}>
                <div><strong>{moeda(totalUltimos7Dias)}</strong><span>7 dias</span></div>
              </div>
              <ul className="faturamento-legenda">
                {ultimos7Dias.map((dia, indice) => {
                  const rotulo = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" }).format(new Date(`${dia.dia}T12:00:00`));
                  const percentual = totalUltimos7Dias ? (dia.total / totalUltimos7Dias) * 100 : 0;
                  return (
                    <li key={dia.dia}>
                      <i style={{ background: coresRosca[indice] }} />
                      <span>{rotulo}</span>
                      <strong>{percentual.toFixed(1)}%</strong>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
          </div>
        </section>}
        {secaoPainel === "pedidos" && <>
        <section className="dashboard-pedidos">
          <div className="dashboard-indicadores">
            <article className="dashboard-indicador">
              <span>Em andamento</span>
              <strong>{pedidosAbertos.length}</strong>
            </article>
            <article className="dashboard-indicador">
              <span>Pedidos prontos</span>
              <strong>{pedidosProntos.length}</strong>
            </article>
            <article className="dashboard-indicador">
              <span>Mesas registradas</span>
              <strong>{resumoMesas.length}</strong>
            </article>
          </div>

          <div className="dashboard-conteudo">
            <section className="card dashboard-grafico">
              <h2>Pedidos por mesa</h2>
              <div className="grafico-legenda">
                <span><i className="legenda-abertos" /> Em andamento</span>
                <span><i className="legenda-prontos" /> Prontos</span>
              </div>
              {resumoMesas.length === 0 ? (
                <p className="pedidos-vazios">Ainda não há pedidos para mostrar.</p>
              ) : (
                <div className="grafico-mesas">
                  {resumoMesas.map((m) => (
                    <button
                      className={`grafico-mesa ${mesaSelecionada === m.numero ? "selecionada" : ""}`}
                      key={m.numero}
                      onMouseEnter={() => setMesaSelecionada(m.numero)}
                      onFocus={() => setMesaSelecionada(m.numero)}
                      onClick={() => setMesaSelecionada(m.numero)}
                      aria-label={`Mesa ${m.numero}: ${m.abertas} em andamento e ${m.prontos} prontos`}
                      aria-pressed={mesaSelecionada === m.numero}
                    >
                      <span className="grafico-mesa-nome">Mesa {m.numero}</span>
                      <span className="grafico-barra-fundo">
                        <span className="grafico-barra" style={{ width: `${(m.total / maiorVolume) * 100}%` }}>
                          {m.abertas > 0 && <i className="barra-abertos" style={{ flexGrow: m.abertas }} />}
                          {m.prontos > 0 && <i className="barra-prontos" style={{ flexGrow: m.prontos }} />}
                        </span>
                      </span>
                      <span className="grafico-mesa-total">{m.total}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <aside className="card dashboard-detalhe" aria-live="polite">
              {mesaSelecionada ? (
                <>
                  <div className="dashboard-detalhe-titulo">
                    <h2>Mesa {mesaSelecionada}</h2>
                    <button type="button" onClick={() => setMesaSelecionada(null)} aria-label="Fechar detalhes">×</button>
                  </div>
                  {pedidosDaMesaSelecionada.length === 0 ? <p>Sem pedidos nesta mesa.</p> : (
                    <ul className="detalhe-pedidos">
                      {pedidosDaMesaSelecionada.map((p) => (
                        <li key={p.id}>
                          <strong>{p.cliente || "Pedido manual"}</strong>
                          <span className={p.status === "pronto" ? "status-pronto" : "status-andamento"}>
                            {p.status === "pronto" ? "Pronto" : "Em andamento"}
                          </span>
                          <p>{p.itens.map((i) => `${i.qtd}x ${i.nome}`).join(", ")}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <div className="dashboard-detalhe-vazio">
                  <h2>Detalhes da mesa</h2>
                  <p>Passe o cursor ou selecione uma mesa no gráfico para ver os pedidos aqui.</p>
                </div>
              )}
            </aside>
          </div>
        </section>

        <section className="card">
          <h2>Pedidos</h2>
          <p className="atualizacao-pedidos">A lista atualiza automaticamente a cada 5 segundos.</p>
          <div className="pedidos-abas" role="tablist" aria-label="Situação dos pedidos">
            <button className={aba === "pedidos" ? "aba-ativa" : ""} role="tab" aria-selected={aba === "pedidos"} onClick={() => setAba("pedidos")}>
              Em andamento ({pedidosAbertos.length})
            </button>
            <button className={aba === "prontos" ? "aba-ativa" : ""} role="tab" aria-selected={aba === "prontos"} onClick={() => setAba("prontos")}>
              Pedidos prontos ({pedidosProntos.length})
            </button>
          </div>
          {pedidosVisiveis.length === 0 ? (
            <p className="pedidos-vazios">{aba === "prontos" ? "Ainda não há pedidos prontos." : "Não há pedidos em andamento."}</p>
          ) : (
            <ul className="pedidos-lista">
              {pedidosVisiveis.map((p) => (
                <li className="pedido-linha" key={p.id}>
                  <div>
                    <strong>Mesa {p.mesa}{p.cliente ? ` · ${p.cliente}` : ""}</strong>
                    <p>{p.itens.map((i) => `${i.qtd}x ${i.nome}`).join(", ")}</p>
                  </div>
                  {aba === "pedidos" && (
                    <button className="pedido-pronto-btn" disabled={pedidoAtualizando === p.id} onClick={() => marcarPronto(p.id)}>
                      {pedidoAtualizando === p.id ? "Atualizando…" : "Marcar como pronto"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Adicionar Pedido</h2>
          <form onSubmit={adicionarPedido}>
            <input type="number" min="1" max="15" step="1" placeholder="Mesa (1 a 15)" value={mesa} onChange={(e) => setMesa(e.target.value)} required />
            <input type="text" placeholder="Produto" value={produto} onChange={(e) => setProduto(e.target.value)} required />
            <button disabled={ocupado}>{ocupado ? "Salvando…" : "Adicionar"}</button>
          </form>
        </section>
        </>}
      </main>
    </>
  );
}
