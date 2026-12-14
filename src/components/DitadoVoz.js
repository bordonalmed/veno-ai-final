import React, { useEffect, useRef, useState } from "react";
import { FiMic, FiMicOff, FiCheck, FiX, FiRotateCcw, FiTrash2, FiEdit2 } from "react-icons/fi";
import { interpretarDitado, aplicarAcoes, descreverAcao, estadoNormal, NOME_VARIZ } from "../utils/ditadoMmiiVenoso";

// Ditado por voz (versão de teste, MMII venoso). O reconhecimento de fala é o do próprio navegador
// (grátis, sem IA paga); a interpretação roda aqui, com o dicionário de ditadoMmiiVenoso.js.
// Nada é aplicado sem o médico confirmar.
const SR = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const cx = { borda: "#0eb8d0", tinta: "#0a7f91", fundo: "#f2fbfd" };
const botao = (cor, cheio) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 8, border: `1.5px solid ${cor}`, background: cheio ? cor : "#fff", color: cheio ? "#fff" : cor, fontWeight: 700, fontSize: 13, cursor: "pointer" });

export default function DitadoVoz({ lado, ladoAtivo, estadoDoLado, onAplicar, onTrocarLado, onDesenhar }) {
  const [texto, setTexto] = useState("");
  const [parcial, setParcial] = useState("");
  const [ouvindo, setOuvindo] = useState(false);
  const [res, setRes] = useState(null);
  const [escolhas, setEscolhas] = useState({});
  const [feito, setFeito] = useState(null); // { lado, anterior, linhas } para desfazer
  const [erroMic, setErroMic] = useState("");
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  const [aviso, setAviso] = useState("");
  const rec = useRef(null);
  const textoRef = useRef("");

  useEffect(() => () => { try { rec.current && rec.current.abort(); } catch (e) { /* já parado */ } }, []);

  const feitoRef = useRef(null);
  feitoRef.current = feito;
  // "desfazer" falado sozinho: volta o último ditado na hora, sem pedir confirmação
  const interpretar = (t) => {
    const r = interpretarDitado(t, { lado }); setAviso("");
    if (r.acoes.length === 1 && r.acoes[0].tipo === "desfazer") { desfazer(); setTexto(""); setRes(null); return; }
    setRes(r); setEscolhas({});
  };

  function falar() {
    if (ouvindo) { rec.current && rec.current.stop(); return; }
    if (!SR) return;
    setErroMic(""); setRes(null); setAviso(""); setConfirmaApagar(false); setParcial(""); textoRef.current = ""; setTexto("");
    const r = new SR(); r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    r.onresult = (ev) => {
      let fin = "", tmp = "";
      for (let i = 0; i < ev.results.length; i++) { const s = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += s + " "; else tmp += s; }
      textoRef.current = fin.trim(); setTexto(fin.trim()); setParcial(tmp);
    };
    r.onerror = (ev) => setErroMic(ev.error === "not-allowed" || ev.error === "service-not-allowed" ? "O navegador não deu acesso ao microfone. Libere o microfone para este site ou digite a frase." : ev.error === "no-speech" ? "Não ouvi nada. Tente de novo, mais perto do microfone." : "O reconhecimento de voz falhou. Tente de novo ou digite a frase.");
    r.onend = () => { setOuvindo(false); setParcial(""); if (textoRef.current) interpretar(textoRef.current); };
    rec.current = r; r.start(); setOuvindo(true);
  }

  const acoes = res ? res.acoes.map((a, i) => (a.opcoes && escolhas[i] ? { ...a, key: escolhas[i] } : a)) : [];
  const validas = acoes.filter((a) => !a.erro);
  const faltaEscolher = res ? res.acoes.some((a, i) => a.opcoes && !a.erro && !escolhas[i]) : false;
  const ladoAlvo = (res && res.lado) || ladoAtivo;

  function aplicar() {
    if (acoes.some((a) => a.tipo === "desfazer")) { desfazer(); setRes(null); setTexto(""); return; }
    const anterior = estadoDoLado(ladoAlvo);
    const { estado, erros } = aplicarAcoes(anterior, acoes);
    if (ladoAlvo !== ladoAtivo) onTrocarLado(ladoAlvo);
    const doMapa = validas.filter((a) => a.tipo !== "varizes");
    if (doMapa.length) { onAplicar(ladoAlvo, estado); setFeito({ lado: ladoAlvo, anterior, linhas: doMapa.map(descreverAcao).filter(Boolean), erros }); }
    // varizes: liga a caneta do tipo falado para o médico desenhar no lugar exato
    const vz = validas.filter((a) => a.tipo === "varizes").pop();
    if (vz && onDesenhar) { onDesenhar(vz.subtipo); setAviso(`Caneta de ${NOME_VARIZ[vz.subtipo]} ligada: desenhe as varizes no mapa e toque em Concluir.`); }
    setRes(null); setTexto("");
  }
  function desfazer() {
    const f = feitoRef.current;
    if (!f) { setAviso("Não há ditado para desfazer."); return; }
    if (f.lado !== ladoAtivo) onTrocarLado(f.lado);
    onAplicar(f.lado, f.anterior); setFeito(null); setAviso("Desfeito: o membro voltou ao que era antes do último ditado.");
  }
  // apagar tudo pelo botão: volta o membro ao normal (como um exame novo); dá para desfazer
  function apagarTudo() {
    const anterior = estadoDoLado(ladoAtivo);
    onAplicar(ladoAtivo, estadoNormal());
    setFeito({ lado: ladoAtivo, anterior, linhas: [], erros: [] }); setConfirmaApagar(false); setRes(null); setTexto("");
    setAviso(`Membro ${ladoAtivo.toLowerCase()} zerado. Pode ditar de novo.`);
  }

  return (
    <div style={{ border: `1.5px solid ${cx.borda}`, borderRadius: 12, background: cx.fundo, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 13, color: cx.tinta }}>Ditar achados <span style={{ fontWeight: 700, fontSize: 10, color: "#fff", background: "#e67e22", borderRadius: 999, padding: "2px 7px", marginLeft: 4 }}>TESTE</span></div>
        {SR ? (
          <button type="button" onClick={falar} aria-pressed={ouvindo} style={{ ...botao(ouvindo ? "#c0392b" : cx.borda, true), minWidth: 110, justifyContent: "center" }}>
            {ouvindo ? <><FiMicOff /> Parar</> : <><FiMic /> Falar</>}
          </button>
        ) : null}
      </div>
      {ouvindo ? <div style={{ fontSize: 12, color: "#c0392b", fontWeight: 700 }}>● Ouvindo… fale os achados e toque em Parar.</div> : null}
      <div style={{ fontSize: 11, color: "#5c6b78" }}>Comandos: <b>"apagar tudo"</b> (recomeça o membro), <b>"desfazer"</b> (volta o último ditado).</div>
      {!SR ? <div style={{ fontSize: 12, color: "#5c6b78" }}>Este navegador não reconhece voz aqui. Digite a frase, ou use o microfone do teclado do celular, e toque em Interpretar.</div> : null}
      {erroMic ? <div style={{ fontSize: 12, color: "#c0392b" }}>{erroMic}</div> : null}
      <textarea
        value={texto + (parcial ? (texto ? " " : "") + parcial : "")}
        onChange={(e) => { setTexto(e.target.value); textoRef.current = e.target.value; }}
        placeholder='Ex.: "Insuficiência da safena magna da JSF ao joelho, calibre 7,8 na coxa; trombose na poplítea; perfurante insuficiente 10 cm abaixo do joelho"'
        rows={3}
        style={{ width: "100%", boxSizing: "border-box", fontSize: 13, borderRadius: 8, border: "1.5px solid #cfe3ea", padding: 8, resize: "vertical", fontFamily: "inherit" }}
      />
      {!ouvindo && texto.trim() && !res ? (
        <div><button type="button" onClick={() => interpretar(texto)} style={botao(cx.borda, false)}>Interpretar</button></div>
      ) : null}

      {res ? (
        <div style={{ background: "#fff", border: "1px solid #dfe6ec", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Entendi{ladoAlvo ? ` (membro ${ladoAlvo.toLowerCase()})` : ""}:</div>
          {res.acoes.length === 0 ? <div style={{ fontSize: 13, color: "#c0392b" }}>Não reconheci nenhum achado. Fale a veia e o achado, por exemplo "safena magna insuficiente".</div> : null}
          {res.acoes.map((a, i) => {
            const ac = acoes[i];
            if (a.erro) return <div key={i} style={{ fontSize: 13, color: "#c0392b" }}>⚠ {(a.key || (a.opcoes || []).join("/") || (a.tipo === "varizes" ? "Varizes" : "Perfurante"))}: {a.erro}</div>;
            if (a.tipo === "varizes") return (
              <div key={i} style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span><FiEdit2 style={{ color: "#c0392b", verticalAlign: -2 }} /> {descreverAcao(a)}</span>
                {onDesenhar ? <button type="button" onClick={() => { onDesenhar(a.subtipo); setAviso(`Caneta de ${NOME_VARIZ[a.subtipo]} ligada: desenhe as varizes no mapa e toque em Concluir.`); }} style={{ ...botao("#c0392b", false), padding: "3px 9px", fontSize: 12 }}>Desenhar agora</button> : null}
              </div>
            );
            if (a.tipo === "apagar") return <div key={i} style={{ fontSize: 13, color: "#c0392b", fontWeight: 700 }}>⚠ {descreverAcao(a)}</div>;
            return (
              <div key={i} style={{ fontSize: 13 }}>
                <span style={{ color: "#27ae60", fontWeight: 800 }}>✓</span> {descreverAcao(ac)}
                {a.opcoes ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#e67e22", alignSelf: "center" }}>{a.opcoes.length === 2 ? "Qual safena?" : "Qual veia?"}</span>
                    {a.opcoes.map((o) => (
                      <button key={o} type="button" aria-pressed={escolhas[i] === o} onClick={() => setEscolhas((e) => ({ ...e, [i]: o }))} style={{ ...botao("#e67e22", escolhas[i] === o), padding: "4px 10px", fontSize: 12 }}>{o.replace(/^Veia /, "")}</button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
          {res.naoEntendi.map((f, i) => <div key={"n" + i} style={{ fontSize: 12, color: "#8a6d3b" }}>Não entendi: "{f}"</div>)}
          {res.avisos.map((f, i) => <div key={"a" + i} style={{ fontSize: 12, color: "#8a6d3b" }}>{f}</div>)}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
            <button type="button" disabled={!validas.length || faltaEscolher} onClick={aplicar} style={{ ...botao("#27ae60", true), opacity: !validas.length || faltaEscolher ? 0.45 : 1 }}><FiCheck /> Aplicar</button>
            <button type="button" onClick={() => setRes(null)} style={botao(cx.tinta, false)}>Corrigir texto</button>
            <button type="button" onClick={() => { setRes(null); setTexto(""); }} style={botao("#7f8c8d", false)}><FiX /> Cancelar</button>
          </div>
        </div>
      ) : null}

      {aviso ? <div style={{ fontSize: 12, color: "#1e7e46" }}>{aviso}</div> : null}
      {confirmaApagar ? (
        <div style={{ background: "#fff5f5", border: "1px solid #f1b0a8", borderRadius: 10, padding: 8, fontSize: 13, display: "flex", flexDirection: "column", gap: 6 }}>
          <span>Apagar todos os achados do membro <b>{ladoAtivo.toLowerCase()}</b> e começar de novo? As observações ficam.</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={apagarTudo} style={botao("#c0392b", true)}><FiTrash2 /> Sim, apagar</button>
            <button type="button" onClick={() => setConfirmaApagar(false)} style={botao("#7f8c8d", false)}>Não</button>
          </div>
        </div>
      ) : (
        <div><button type="button" onClick={() => { setConfirmaApagar(true); setRes(null); }} style={{ ...botao("#c0392b", false), padding: "4px 10px", fontSize: 12 }}><FiTrash2 /> Apagar tudo e recomeçar</button></div>
      )}
      {feito ? (
        <div style={{ fontSize: 12, color: "#1e7e46", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span>✓ Aplicado no desenho e no laudo{feito.erros.length ? ` (${feito.erros.join(" ")})` : ""}.</span>
          <button type="button" onClick={desfazer} style={{ ...botao("#7f8c8d", false), padding: "3px 9px", fontSize: 12 }}><FiRotateCcw /> Desfazer</button>
        </div>
      ) : null}
    </div>
  );
}
