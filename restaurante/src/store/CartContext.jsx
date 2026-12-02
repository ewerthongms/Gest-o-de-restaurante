import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const Ctx = createContext(null);

const load = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? fallback; }
  catch { return fallback; }
};

export function CartProvider({ children }) {
  const [itens, setItens] = useState(() => load("carrinho", []));
  const [mesa, setMesa] = useState(() => sessionStorage.getItem("mesaQr") || "");
  const [mesaValidada, setMesaValidada] = useState(() => /^[1-9]$|^1[0-5]$/.test(sessionStorage.getItem("mesaQr") || ""));
  const mesaAtual = useRef(mesa);

  useEffect(() => localStorage.setItem("carrinho", JSON.stringify(itens)), [itens]);
  useEffect(() => {
    if (mesaValidada) sessionStorage.setItem("mesaQr", mesa);
    else sessionStorage.removeItem("mesaQr");
  }, [mesa, mesaValidada]);

  const definirMesaPeloQr = useCallback((valor) => {
    const numero = String(valor ?? "").trim();
    if (!/^[1-9]$|^1[0-5]$/.test(numero)) {
      mesaAtual.current = "";
      setMesa("");
      setMesaValidada(false);
      setItens([]);
      return false;
    }
    if (mesaAtual.current !== numero) setItens([]);
    mesaAtual.current = numero;
    setMesa(numero);
    setMesaValidada(true);
    return true;
  }, []);

  const add = (produto, qtd) =>
    setItens((cur) => {
      const existe = cur.find((i) => i.id === produto.id);
      if (existe) return cur.map((i) => (i.id === produto.id ? { ...i, qtd: i.qtd + qtd } : i));
      return [...cur, { id: produto.id, nome: produto.nome, preco: produto.preco, qtd }];
    });

  const setQtd = (id, qtd) =>
    setItens((cur) => (qtd <= 0 ? cur.filter((i) => i.id !== id) : cur.map((i) => (i.id === id ? { ...i, qtd } : i))));

  const limpar = () => setItens([]);
  const encerrarAtendimento = useCallback(() => {
    mesaAtual.current = "";
    setItens([]);
    setMesa("");
    setMesaValidada(false);
  }, []);
  const total = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const count = itens.reduce((s, i) => s + i.qtd, 0);

  return (
    <Ctx.Provider value={{ itens, mesa, mesaValidada, definirMesaPeloQr, add, setQtd, limpar, encerrarAtendimento, total, count }}>
      {children}
    </Ctx.Provider>
  );
}

export const useCart = () => useContext(Ctx);
