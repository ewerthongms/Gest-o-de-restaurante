import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CATEGORIAS, brl } from "../data/produtos.js";
import { useCart } from "../store/CartContext.jsx";
import useCss from "../useCss.js";
import css from "../styles/cardapio.css?inline";

function Card({ cat, onAdd }) {
  const [opcaoId, setOpcaoId] = useState(cat.opcoes[0].id);
  const [qtd, setQtd] = useState(1);
  const opcao = cat.opcoes.find((o) => o.id === opcaoId);

  return (
    <div className="caixa" id={cat.id}>
      <img src={`/img/${cat.img}`} alt={cat.titulo} loading="lazy" />
      <h2>{cat.titulo}</h2>
      <p className="preco">{brl(opcao.preco)}</p>
      <select aria-label={`Escolha uma opção de ${cat.titulo}`} className="options-card" value={opcaoId} onChange={(e) => setOpcaoId(e.target.value)}>
        {cat.opcoes.map((o) => (
          <option key={o.id} value={o.id}>{o.nome} — {brl(o.preco)}</option>
        ))}
      </select>
      <div className="pedido-row">
        <input
          type="number" aria-label={`Quantidade de ${opcao.nome}`} className="qty-input" min="1" max="99" value={qtd}
          onChange={(e) => setQtd(Math.max(1, Number(e.target.value) || 1))}
        />
        <button className="btn-add" type="button" onClick={() => onAdd(opcao, qtd)}>+ Adicionar</button>
      </div>
    </div>
  );
}

export default function Cardapio() {
  useCss(css);
  const { add, count, mesa, mesaValidada, definirMesaPeloQr } = useCart();
  const [params] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [toast, setToast] = useState("");
  const timer = useRef();

  useEffect(() => {
    const m = params.get("mesa");
    if (m !== null) definirMesaPeloQr(m);
  }, [params, definirMesaPeloQr]);

  function adicionar(opcao, qtd) {
    add(opcao, qtd);
    setToast(`✅ ${qtd}x ${opcao.nome} adicionado!`);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2500);
  }

  const termo = busca.trim().toLowerCase();
  const categorias = CATEGORIAS.filter(
    (c) => !termo || c.titulo.toLowerCase().includes(termo) || c.opcoes.some((o) => o.nome.toLowerCase().includes(termo))
  );

  if (!mesaValidada) {
    return (
      <main className="mesa-aviso">
        <h1>Escaneie o QR Code da sua mesa</h1>
        <p>O QR Code identifica sua mesa e é necessário para fazer o pedido.</p>
      </main>
    );
  }

  return (
    <>
      <wrapper id="pai">
       <Link to="/pagamento" className="carrinho visivel" id="carrinho-btn">
          <img src="/img/comprar-online.png" alt="" className="carrinho-img" />
          <span className="sr-only">Abrir carrinho</span>
          <span className="carrinho-label"></span>
          <span className="carrinho-badge" id="carrinho-count">{count}</span>
        </Link>

        <nav id="browser">
          <input id="researcher" type="search" placeholder="Pesquisar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </nav>

        <p className="mesa-atual">Pedido para a Mesa {mesa}</p>

        <section id="div-img">
          <img src="/img/A preferida.jpg" id="Logo-img" alt="Logo A Preferida" />
        </section>

        <main id="menu">
          <h1 className="title1">Cardápio</h1>
          <div className="buttons-div">
            {CATEGORIAS.map((c) => (
              <button key={c.id} className="menu-buttons"
                onClick={() => document.getElementById(c.id)?.scrollIntoView({ behavior: "smooth" })}>
                {c.titulo}
              </button>
            ))}
          </div>
        </main>

        <section id="img-menu">
          {categorias.map((c) => <Card key={c.id} cat={c} onAdd={adicionar} />)}
        </section>
      </wrapper>

      <div id="toast" className={toast ? "show" : ""}>{toast}</div>
    </>
  );
}
