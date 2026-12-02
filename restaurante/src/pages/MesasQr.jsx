import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import useCss from "../useCss.js";
import css from "../styles/painel.css?inline";

function obterOrigemValida(valor) {
  try {
    const url = new URL(valor);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

export default function MesasQr() {
  useCss(css);
  const [autenticado, setAutenticado] = useState(null);
  const [erroServidor, setErroServidor] = useState(false);
  const [baseUrl, setBaseUrl] = useState(() => window.location.origin);

  useEffect(() => {
    let ativo = true;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then(({ autenticado: ok }) => { if (ativo) setAutenticado(ok); })
      .catch(() => { if (ativo) { setAutenticado(false); setErroServidor(true); } });
    return () => { ativo = false; };
  }, []);

  if (autenticado === null) return <main className="painel-login"><section className="card">Verificando acesso…</section></main>;
  if (erroServidor) return <main className="painel-login"><section className="card"><p className="painel-erro">Não foi possível conectar ao servidor para verificar seu acesso.</p><Link to="/painel">Voltar ao login</Link></section></main>;
  if (!autenticado) return <Navigate to="/painel" replace />;

  const origemQr = obterOrigemValida(baseUrl.trim());

  return (
    <>
      <header className="painel-header">
        <h1>QR Codes das mesas</h1>
        <Link to="/painel" className="painel-link">Voltar ao painel</Link>
      </header>
      <main>
        <section className="card qr-mesas">
          <h2>Gerar e imprimir QR Codes</h2>
          <div className="qr-controls">
            <label htmlFor="base-url">Endereço que os celulares dos clientes vão abrir</label>
            <input id="base-url" type="url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required />
            <button type="button" onClick={() => window.print()} disabled={!origemQr}>Imprimir QR Codes</button>
            {!origemQr && <p className="painel-erro" role="alert">Informe um endereço válido começando com http:// ou https://.</p>}
            <p>Na rede local, abra esta página pelo IP do computador para preencher o endereço automaticamente. Computador e celulares precisam estar no mesmo Wi-Fi.</p>
          </div>
          <div className="qr-grid">
            {Array.from({ length: 15 }, (_, indice) => indice + 1).map((numero) => {
              const url = origemQr ? `${origemQr}/cardapio?mesa=${numero}` : "";
              return (
                <article className="qr-item" key={numero}>
                  <h3>Mesa {numero}</h3>
                  {url ? <QRCodeSVG value={url} size={148} level="M" includeMargin /> : <span>Configure o endereço acima</span>}
                  {url && <small>{url}</small>}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </>
  );
}
