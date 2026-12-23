import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DesenhoMMIIVenoso } from "../components/MapaInterativo";
import { MarcaVenoMap } from "../components/MapaLayout";
import { veiasProfundas, veiasSuperficiais, profOptions, supOptions, montarLaudo } from "../utils/mmiiVenosoLaudo";
import { espelharAnterior } from "../utils/vascularMapping";
import { DIAS_TESTE, LAUDOS_TESTE } from "../services/planoService";
import "./landing.css";

// o 3D (three.js) só é baixado quando o visitante chega no laboratório 3D
const Exame3D = lazy(() => import("../components/mapa3d/Exame3D"));

// Página vitrine: o que o visitante vê em venoai.xyz antes de criar a conta.
// (Quem já está logado vai direto para o menu dos exames — ver App.js.)
//
// A demonstração do topo usa o desenho e o gerador de laudo de verdade do
// programa (DesenhoMMIIVenoso + montarLaudo); as imagens dos outros exames
// são capturas do próprio app com achados de exemplo.

const PUB = process.env.PUBLIC_URL || "";
const LADO = "Direito";
// o mesmo logo, recortado sem a margem vazia do arquivo original (fica maior no mesmo espaço)
const LOGO = `${PUB}/venoai-logo-vitrine.webp`;

const magnaVazia = { coxa: "", perna: "", tornozelo: "", inicio: "", inicio_valor: "", fim: "", fim_valor: "" };
const parvaVazia = { proximal: "", distal: "", inicio: "", inicio_valor: "", fim: "", fim_valor: "" };

function estadoBase() {
  return {
    profundas: Object.fromEntries(veiasProfundas.map((v) => [v, profOptions[0]])),
    superficiais: Object.fromEntries(veiasSuperficiais.map((v) => [v, supOptions[0]])),
    magna: { ...magnaVazia },
    parva: { ...parvaVazia },
    jsf: "",
    varizes: {},
  };
}

// Varizes desenhadas à mão, como no Mapa Interativo (coordenadas do desenho
// da perna esquerda; na direita o desenho espelha). Pontos densificados para
// a animação "desenhar" o traço aos poucos.
function densificar(pts, passos = 6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    for (let k = 1; k <= passos; k++) out.push([x0 + ((x1 - x0) * k) / passos, y0 + ((y1 - y0) * k) / passos]);
  }
  return out;
}
// os traços da vista anterior foram feitos junto da safena magna do desenho antigo: espelha dentro do contorno (como as veias)
const noLado = (t) => (t.vista === "anterior" ? t.pts.map(([x, y]) => [Math.round(espelharAnterior(x, y) * 10) / 10, y]) : t.pts);
const raio = (cx, cy, r, angulos) => angulos.map((a) => [[cx, cy], [cx + r * Math.cos(a), cy + r * Math.sin(a)]]);
const TRACOS_DEMO = [
  { tipo: "Varizes Superficiais", vista: "anterior", pts: [[160, 368], [168, 380], [162, 393], [171, 406], [164, 420], [172, 434], [166, 448], [171, 460]] },
  { tipo: "Varizes Reticulares", vista: "anterior", pts: [[127, 425], [137, 436], [130, 449], [141, 460], [135, 472]] },
  { tipo: "Varizes Reticulares", vista: "posterior", pts: [[124, 140], [134, 152], [127, 165], [138, 177], [132, 190]] },
  ...raio(138, 520, 8, [-2.4, -1.5, -0.6, 0.5, 1.4, 2.5]).map((pts) => ({ tipo: "Microvarizes", vista: "anterior", pts })),
  ...raio(172, 478, 9, [-2.6, -1.6, -0.5, 0.6, 1.6, 2.6]).map((pts) => ({ tipo: "Microvarizes", vista: "posterior", pts })),
].map((t) => ({ ...t, pts: densificar(noLado(t)) }));
// trecho trombosado da variz da perna (caneta preta)
const TROMBO_DEMO = { tipo: "Tromboflebite Superficial", vista: "anterior", pts: densificar(noLado({ vista: "anterior", pts: [[162, 393], [171, 406], [164, 420], [172, 434]] })) };

// Passos da demonstração: o que o médico "clica" e o que muda no laudo.
const PASSOS = [
  { acao: "Exame normal", aplicar: (e) => e },
  { acao: "Clique na JSF → pérvia e incompetente", aplicar: (e) => ({ ...e, superficiais: { ...e.superficiais, JSF: supOptions[1] }, jsf: "7,5" }) },
  { acao: "Clique na safena magna → refluxo da JSF ao joelho", aplicar: (e) => ({ ...e, superficiais: { ...e.superficiais, "Safena Magna": supOptions[1] }, magna: { ...e.magna, coxa: "5,8", inicio: "JSF", fim: "joelho" } }) },
  { acao: "Desenhe as varizes no local exato", aplicar: (e) => ({ ...e, varizes: { tracos: TRACOS_DEMO } }) },
  { acao: "Caneta preta → tromboflebite superficial", aplicar: (e) => ({ ...e, varizes: { tracos: [...TRACOS_DEMO, TROMBO_DEMO] } }) },
];

function estadoNoPasso(n) {
  let e = estadoBase();
  for (let i = 0; i <= n; i++) e = PASSOS[i].aplicar(e);
  return e;
}

function laudoDe(e) {
  return montarLaudo({
    nome: "Paciente Exemplo", data: "2026-10-13", lado: LADO,
    profundas: { [LADO]: e.profundas }, superficiais: { [LADO]: e.superficiais },
    magna: { [LADO]: e.magna }, parva: { [LADO]: e.parva },
    jsfDiametro: { [LADO]: e.jsf }, jspDiametro: { [LADO]: "" },
    observacoes: { [LADO]: "" },
    perfurantes: { [LADO]: [{ status: "pérvia e competente", segmento: "", valor: "" }] },
    varizes: { [LADO]: e.varizes },
  });
}

const ULTIMO = PASSOS.length - 1;

function DemoAoVivo() {
  // Começa no estado final (página completa já no primeiro quadro) e depois
  // repete a sequência, a não ser que o visitante prefira menos movimento.
  const [passo, setPasso] = useState(ULTIMO);
  const [novas, setNovas] = useState([]);
  const anterior = useRef(laudoDe(estadoNoPasso(ULTIMO)).split("\n"));
  const caixa = useRef(null);
  const pausaAte = useRef(0);
  const [noFim, setNoFim] = useState(false);
  const verFim = () => {
    const el = caixa.current;
    if (el) setNoFim(el.scrollTop + el.clientHeight >= el.scrollHeight - 4);
  };
  const pausar = (ms) => () => { pausaAte.current = Date.now() + ms; };

  const estado = useMemo(() => estadoNoPasso(passo), [passo]);
  const laudo = useMemo(() => laudoDe(estado), [estado]);
  // Traços novos deste passo aparecem sendo desenhados (0 → 1 em ~1,4 s).
  const [progresso, setProgresso] = useState(1);
  const primeiro = useRef(true);
  useEffect(() => {
    if (primeiro.current) { primeiro.current = false; return undefined; }
    const calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calmo) { setProgresso(1); return undefined; }
    let raf;
    const inicio = performance.now();
    const tick = (agora) => {
      const t = Math.min(1, (agora - inicio) / 1400);
      setProgresso(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    setProgresso(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [passo]);
  const varizesDesenho = useMemo(() => {
    const todos = estado.varizes.tracos;
    if (!todos || progresso >= 1) return estado.varizes;
    const jaFeitos = passo > 0 ? (estadoNoPasso(passo - 1).varizes.tracos || []).length : 0;
    const tracos = todos.map((t, i) => (i < jaFeitos ? t : { ...t, pts: t.pts.slice(0, Math.ceil(t.pts.length * progresso)) }));
    return { ...estado.varizes, tracos };
  }, [estado, passo, progresso]);
  const linhas = laudo.split("\n");

  useEffect(() => {
    const calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calmo) return undefined;
    let timer;
    const avancar = (n) => {
      // parado enquanto o visitante lê o laudo (mouse em cima ou toque)
      if (Date.now() < pausaAte.current) { timer = setTimeout(() => avancar(n), 400); return; }
      setPasso(n);
      timer = setTimeout(() => avancar(n >= ULTIMO ? 0 : n + 1), n >= ULTIMO ? 5200 : n === 0 ? 1600 : 2300);
    };
    timer = setTimeout(() => avancar(0), 3500);
    return () => clearTimeout(timer);
  }, []);

  // destaca as linhas que mudaram e leva a rolagem até elas
  useEffect(() => {
    const antes = new Set(anterior.current);
    const mudaram = linhas.map((l, i) => (l.trim() && !antes.has(l) ? i : -1)).filter((i) => i >= 0);
    anterior.current = linhas;
    setNovas(mudaram);
    const el = caixa.current;
    if (el) {
      // no último passo mostra a conclusão; nos outros, a primeira linha que mudou
      const conclusao = linhas.findIndex((l) => /^CONCLUS/.test(l.trim()));
      const linha = passo === ULTIMO && mudaram.length && conclusao >= 0 ? conclusao : mudaram[0];
      const alvo = linha !== undefined ? el.querySelector(`[data-l="${linha}"]`) : null;
      el.scrollTop = alvo ? Math.max(0, alvo.offsetTop - 40) : 0;
      verFim();
    }
    const t = setTimeout(() => setNovas([]), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [laudo]);

  return (
    <div
      className="lp-demo"
      aria-label="Demonstração: o laudo é escrito conforme os achados marcados no desenho"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") pausaAte.current = Infinity; }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") pausaAte.current = Date.now() + 1200; }}
      onTouchStart={pausar(9000)}
      onFocus={pausar(9000)}
    >
      <div className="lp-demo-top">
        <div className="lp-demo-tit"><MarcaVenoMap escala={0.62} /><span className="sep">|</span> Doppler venoso de MMII <small>· {LADO}</small></div>
        <span className="lp-demo-acao" aria-live="polite">{PASSOS[passo].acao}</span>
      </div>
      <div className="lp-demo-corpo">
        <div className="lp-demo-desenho">
          <DesenhoMMIIVenoso
            lado={LADO}
            profundas={estado.profundas}
            superficiais={estado.superficiais}
            magna={estado.magna}
            parva={estado.parva}
            perfurantes={[]}
            varizes={varizesDesenho}
          />
        </div>
        <div className={`lp-demo-laudo${noFim ? " fim" : ""}`}>
          <div className="lp-demo-laudo-tit">Laudo — atualizado em tempo real <small>role para ler ↓</small></div>
          <div className="lp-demo-txt" ref={caixa} onScroll={verFim} tabIndex={0} aria-label="Texto do laudo de exemplo">
            {linhas.map((l, i) => (
              <span key={i} data-l={i} className={`lin${novas.includes(i) ? " nova" : ""}${/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ ]+:$|^Sistema|^Veias Perfurantes|^DOPPLER/.test(l.trim()) ? " tit" : ""}`}>{l || " "}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const EXAMES = [
  { img: "mmii-arterial.webp", tag: "arterial", nome: "Arterial de membros inferiores", cobre: "Ateromatose, estenoses, oclusões, stents e enxertos (fêmoro-poplíteo, fêmoro-distal…).", ex: "oclusão da femoral superficial" },
  { img: "carotidas.webp", tag: "arterial", nome: "Carótidas e vertebrais", cobre: "Placas, estenose em %, oclusão por terço, stent, dissecção e aneurisma.", ex: "estenose de 50% a 70% da carótida interna" },
  { img: "aorta.webp", tag: "arterial", nome: "Aorta e ilíacas", cobre: "Aneurisma, endoprótese (EVAR), endoleak, enxertos e oclusões.", ex: "aneurisma infrarrenal de 55 mm" },
  { img: "mmss-venoso.webp", tag: "venoso", nome: "Venoso de membros superiores", cobre: "Subclávia, axilar, braquiais, cefálica, basílica e intermédia do cotovelo; trombose e recanalização.", ex: "trombose da veia cefálica" },
  { img: "mmss-arterial.webp", tag: "arterial", nome: "Arterial de membros superiores", cobre: "Subclávia a radial e ulnar, manobra costoclavicular e arco palmar.", ex: "oclusão da artéria radial" },
  { img: "fav.webp", tag: "acesso", nome: "Fístula arteriovenosa", cobre: "Confecção (mapeamento pré-FAV) e avaliação de FAV braquiocefálica, braquiobasílica e outras.", ex: "FAV braquiocefálica com estenose na anastomose" },
];

// Laboratório 3D: o próprio 3D do programa rodando na vitrine, com exames de
// exemplo (os mesmos códigos do QR Code do laudo). Carrega quando a seção
// chega perto da tela; cada aba é um exame.
const DEMOS3D = [
  { id: "venoso", aba: "Venoso MMII", cod: "AQAAAAURAAA-AAAAAAABAAigAXAIDPoNCQ35DggO-g4FDA", titulo: "Refluxo da JSF ao joelho", itens: ["Safena magna com refluxo em vermelho, o sangue descendo pela perna", "Junção safeno-femoral: a safena desembocando na femoral comum, com a válvula terminal", "Varizes desenhadas no mapa aparecem na pele"], dica: "Toque na safena e depois em Veia e Dentro: veja a válvula que não fecha." },
  { id: "arterial", aba: "Arterial MMII", cod: "AwGAAAAAAACAAAAAAADAS5IAAACAAAABAASHAAAAAACAAAAAAACAAAAAAAAAAA", titulo: "Estenose de 75% da femoral superficial", itens: ["Placa calcificada estreitando a luz, stent na poplítea e oclusão distal da tibial anterior", "Doppler espectral no nível Artéria: arraste o gate pela estenose e veja a VPS subir", "Por dentro: atravesse a placa e o stent"], dica: "Toque na femoral superficial e depois em Artéria." },
  { id: "carotidas", aba: "Carótidas", cod: "BwCIAAIIAADIUJEIAACIAAIIAACIAEIIAACIAAIIAACIAAIIAACIAAIIAACoAAIIAAAAAA", titulo: "Estenose >70% da carótida interna", itens: ["Cabeça e pescoço com as 8 artérias, coluna cervical, traqueia e clavículas", "ACI e vertebral com fluxo de baixa resistência, ACE de alta, ACC intermediária", "Vistas anterior, posterior e laterais"], dica: "Ligue Nomes e toque na C. interna D." },
  { id: "aorta", aba: "Aorta", variantes: [
    { rot: "Aneurisma", cod: "CACAAAAAAACAAAAAAACAAIAsbgCAAAAAAACAAAAAAACAAAAAAACAAAAAAADAPDIAAACAAAAAAAAAAAAA", titulo: "Aneurisma de aorta infrarrenal (55 mm)", itens: ["Abdome com aorta, ilíacas, renais, rins, coluna e bacia", "Aneurisma com trombo mural no corte do vaso", "Estenose da ilíaca externa esquerda"], dica: "Toque na aorta infrarrenal e depois em Artéria." },
    { rot: "Pós-EVAR", cod: "CACAAAAAAACAAAAAAACAAAAAAACAAAAAAACAAAAAAACAAAAAAACAAAAAAACAAAAAAACAAAAAAAAJMDwA", titulo: "Endoprótese com vazamento tipo II", itens: ["Endoprótese em malha prateada sobre a aorta e as ilíacas", "Saco aneurismático de 60 mm e o vazamento (endoleak) em amarelo", "No nível Artéria, o stent-graft dentro do saco"], dica: "Use a barra Superficial / Profundo para ver através da pele." },
  ] },
  { id: "fav", aba: "Fístula", cod: "BgABAgTiAAAAAAADC0EAAiAAAA", titulo: "FAV braquiocefálica com estenose na anastomose", itens: ["Veia de drenagem arterializada em roxo, anastomose e artéria nutridora", "Estenose de 65% na anastomose e aneurisma no segmento de punção", "Por dentro: comece na anastomose e atravesse a estenose"], dica: "Toque na fístula e depois em Vaso e Dentro." },
];

function Lab3D() {
  const [ativo, setAtivo] = useState(0);
  const [ligado, setLigado] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setLigado(true); return undefined; }
    const io = new IntersectionObserver((itens) => { if (itens.some((it) => it.isIntersecting)) { setLigado(true); io.disconnect(); } }, { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [variante, setVariante] = useState(0);
  const aba = DEMOS3D[ativo], d = aba.variantes ? aba.variantes[Math.min(variante, aba.variantes.length - 1)] : aba;
  const chave = aba.id + (aba.variantes ? "-" + variante : "");
  return (
    <div className="lp-lab" ref={ref}>
      <div className="lp-lab-abas" role="tablist" aria-label="Exames de exemplo em 3D">
        {DEMOS3D.map((x, i) => (
          <button key={x.id} type="button" role="tab" aria-selected={i === ativo} className={i === ativo ? "on" : ""} onClick={() => { setAtivo(i); setVariante(0); }}>{x.aba}</button>
        ))}
      </div>
      {aba.variantes ? (
        <div className="lp-lab-var" role="group" aria-label="Exemplos do exame de aorta">
          {aba.variantes.map((v, i) => (
            <button key={v.rot} type="button" aria-pressed={i === variante} className={i === variante ? "on" : ""} onClick={() => setVariante(i)}>{v.rot}</button>
          ))}
        </div>
      ) : null}
      <div className="lp-lab-grid">
        <div className="lp-lab-palco">
          {ligado ? (
            <Suspense fallback={<div className="lp-lab-carregando">Carregando 3D…</div>}>
              <Exame3D key={chave} codigo={d.cod} demo nota="Exemplo com achados fictícios. Ilustração educativa gerada a partir dos achados do mapa." />
            </Suspense>
          ) : (
            <button type="button" className="lp-lab-carregando" onClick={() => setLigado(true)}>Abrir o 3D interativo</button>
          )}
        </div>
        <div className="lp-lab-info" aria-live="polite">
          <span className="lp-lab-ex">Exemplo</span>
          <h3>{d.titulo}</h3>
          <ul>{d.itens.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="lp-lab-dica"><b>Experimente:</b> {d.dica}</p>
        </div>
      </div>
    </div>
  );
}

// Novidades para quem lauda (capturas da tela real do 3D)
const NOVIDADES = [
  { img: "novo-doppler.webp", tit: "Doppler espectral dentro do 3D", txt: "Arraste o gate amarelo pelo vaso: a curva muda na estenose (VPS e razão), depois da oclusão (tardus-parvus) e no aneurisma." },
  { img: "novo-dentro.webp", tit: "Por dentro do vaso", txt: "Parede com textura de tecido e hemácias em movimento. Atravesse a placa, o stent ou a válvula. O sangue anda com a velocidade do achado: normo, hipo ou hipercinético." },
  { img: "novo-jsf.webp", tit: "Junção safeno-femoral de verdade", txt: "A safena desemboca na femoral comum, com a válvula terminal. Com refluxo, o sangue da femoral volta para a safena." },
  { img: "novo-evar.webp", tit: "Endoprótese e endoleak", txt: "EVAR, aorto-uni-ilíaca ou ilíaca, com saco aneurismático, vazamento e a estenose no ramo certo. Enxertos em azul." },
  { img: "novo-fav.webp", tit: "Fístula: estenose na anastomose", txt: "Mapeamento pré-FAV com o calibre de cada veia e avaliação da fístula, começando por dentro na anastomose." },
  { img: "novo-carotidas.webp", tit: "Carótidas com o padrão de cada vaso", txt: "Baixa resistência na interna e na vertebral, alta na externa. Estenose, oclusão, stent e dissecção vindos do 2D." },
];

export default function LandingNew() {
  const navigate = useNavigate();
  const cadastrar = () => navigate("/login?cadastro=1");
  const entrar = () => navigate("/login");
  const ir = (id) => (e) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const estadoFinal = useMemo(() => estadoNoPasso(ULTIMO), []);

  // Barra "Começar teste grátis" presa embaixo no celular: aparece quando o
  // botão do topo sai da tela e some quando a chamada final aparece.
  const [barra, setBarra] = useState(false);
  useEffect(() => {
    const topo = document.querySelector(".lp-hero .lp-hero-ctas");
    const fim = document.querySelector(".lp-final");
    if (!topo || !fim || typeof IntersectionObserver === "undefined") return undefined;
    const visto = { topo: true, fim: false };
    const io = new IntersectionObserver((itens) => {
      // "fim" continua valendo depois de passar dele (no rodapé)
      itens.forEach((it) => { if (it.target === topo) visto.topo = it.isIntersecting || it.boundingClientRect.top > 0; else visto.fim = it.isIntersecting || it.boundingClientRect.top < 0; });
      setBarra(!visto.topo && !visto.fim);
    });
    io.observe(topo); io.observe(fim);
    return () => io.disconnect();
  }, []);

  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a href="#topo" className="lp-marca" onClick={ir("topo")} aria-label="VENO.AI — início"><img className="lp-logo-nav" src={LOGO} alt="VENO.AI" /></a>
          <nav className="lp-links" aria-label="Seções">
            <a href="#exames" onClick={ir("exames")}>Exames</a>
            <a href="#mapa-3d" onClick={ir("mapa-3d")}>3D <span className="lp-novo">Novo</span></a>
            <a href="#voz" className="esc" onClick={ir("voz")}>Voz</a>
            <a href="#qr" className="esc" onClick={ir("qr")}>QR no laudo</a>
            <a href="#como" className="esc" onClick={ir("como")}>Como funciona</a>
            <a href="#planos" onClick={ir("planos")}>Planos</a>
          </nav>
          <div className="lp-acoes">
            <button type="button" className="lp-btn lp-btn-texto lp-btn-peq" onClick={entrar}>Entrar</button>
            <button type="button" className="lp-btn lp-btn-cheio lp-btn-peq" onClick={cadastrar}>Teste grátis</button>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero" id="topo">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <img className="lp-logo-hero" src={LOGO} alt="VENO.AI" />
              <p className="lp-sobre lp-slogan">Inteligência para o laudo vascular</p>
              <a href="#mapa-3d" className="lp-aviso3d" onClick={ir("mapa-3d")}>
                <span className="lp-novo">Novo</span> 3D mais real + laudo ditado por voz <span aria-hidden="true">→</span>
              </a>
              <h1>O laudo de Doppler que o seu paciente <em>vê em 3D</em>.</h1>
              <p className="lp-hero-sub">Clique nos vasos e o laudo se escreve sozinho, com a conclusão pronta. Os mesmos achados viram um modelo 3D que você gira, aproxima e atravessa por dentro. No PDF, um QR Code leva o paciente direto para ele.</p>
              <div className="lp-hero-ctas">
                <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar}>Começar teste grátis</button>
                <a href="#mapa-3d" className="lp-btn lp-btn-vazio" onClick={ir("mapa-3d")}>Ver o 3D funcionando</a>
              </div>
              <div className="lp-hero-garantias">
                <span>{DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos grátis</span>
                <span>Sem cartão de crédito</span>
                <span>Criado por cirurgião vascular</span>
              </div>
            </div>
            <DemoAoVivo />
          </div>
        </section>

        <div className="lp-wrap">
          <div className="lp-pontos">
            <div className="lp-ponto"><b>7 exames em 2D e 3D</b><span>Venosos, arteriais, carótidas, aorta e fístula</span></div>
            <div className="lp-ponto"><b>Laudo em tempo real</b><span>Texto e conclusão coerentes</span></div>
            <div className="lp-ponto"><b>QR Code no PDF</b><span>O paciente abre o exame em 3D</span></div>
            <div className="lp-ponto"><b>PDF com sua marca</b><span>Logo, CRM e assinatura</span></div>
          </div>
        </div>

        <section className="lp-faixa" id="exames">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">Os exames</p>
              <h2>Um desenho para laudar. Um 3D para mostrar.</h2>
              <p>Corpo humano com aparência real e vasos com volume, na tela e no PDF. Os desenhos abaixo são do próprio VENO.AI, com achados de exemplo. Cada cor e marcação vira texto no laudo, e um toque em <b>3D</b> leva os mesmos achados para o modelo em três dimensões.</p>
            </div>
            <div className="lp-exames">
              <article className="lp-exame destaque">
                <div className="lp-exame-img">
                  <DesenhoMMIIVenoso lado={LADO} profundas={estadoFinal.profundas} superficiais={estadoFinal.superficiais} magna={estadoFinal.magna} parva={estadoFinal.parva} perfurantes={[]} varizes={estadoFinal.varizes} />
                </div>
                <div className="lp-exame-txt">
                  <div className="lp-tags"><span className="lp-tag venoso">Venoso</span><span className="lp-tag d3">2D + 3D</span></div>
                  <h3>Venoso de membros inferiores</h3>
                  <p>Sistema profundo, junções, safenas magna e parva com diâmetros e extensão do refluxo, perfurantes e varizes em 16 pontos do desenho.</p>
                  <div className="lp-exame-ex">Exemplo: <b>refluxo da safena magna da JSF ao joelho</b></div>
                </div>
              </article>
              {EXAMES.map((ex) => (
                <article className="lp-exame" key={ex.img}>
                  <div className="lp-exame-img"><img src={`${PUB}/vitrine/${ex.img}`} alt={`Desenho do exame ${ex.nome} no VENO.AI`} loading="lazy" /></div>
                  <div className="lp-exame-txt">
                    <div className="lp-tags"><span className={`lp-tag ${ex.tag}`}>{ex.tag === "acesso" ? "Acesso" : ex.tag === "venoso" ? "Venoso" : "Arterial"}</span><span className="lp-tag d3">2D + 3D</span></div>
                    <h3>{ex.nome}</h3>
                    <p>{ex.cobre}</p>
                    <div className="lp-exame-ex">Exemplo: <b>{ex.ex}</b></div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-faixa lp-3d" id="mapa-3d">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre"><span className="lp-novo">Novidade</span> Laboratório 3D</p>
              <h2>Gire. Aproxime. <em>Entre no vaso.</em></h2>
              <p>Isto não é um vídeo: é o VENO.AI rodando aqui, com achados de exemplo. Escolha um exame, arraste para girar e use os níveis <b>Artéria</b> (ou <b>Veia</b>) e <b>Dentro</b>.</p>
            </div>
            <Lab3D />
            <div className="lp-chips" aria-label="O que o 3D mostra">
              <span>Doppler espectral com gate arrastável</span>
              <span>VPS e razão na estenose</span>
              <span>Corpo com aparência real</span>
              <span>Vaso em corte e por dentro</span>
              <span>Placas, stents, aneurismas e endopróteses</span>
              <span>Vistas A · P · LD · LE</span>
              <span>Atualiza na hora em que você muda o achado</span>
            </div>
          </div>
        </section>

        <section className="lp-faixa" id="voz">
          <div className="lp-wrap lp-pdf lp-voz">
            <figure className="lp-voz-tela">
              <img src={`${PUB}/vitrine/ditado-voz.webp`} alt="Painel Ditar achados: a frase falada e os achados que o VENO.AI entendeu, esperando confirmação" loading="lazy" />
            </figure>
            <div>
              <div className="lp-cab" style={{ marginBottom: 26 }}>
                <p className="lp-sobre"><span className="lp-novo">Novidade</span> Ditado por voz</p>
                <h2>Fale o achado. <em>O desenho e o laudo se preenchem.</em></h2>
                <p>Disponível no venoso de membros inferiores, em navegadores com reconhecimento de voz.</p>
              </div>
              <ul className="lp-lista">
                <li><span className="ic">1</span><div><b>Do jeito que você fala no exame</b><span>“Insuficiência da safena magna da JSF até 10 cm abaixo do joelho, JSF com 7,5 mm.”</span></div></li>
                <li><span className="ic">2</span><div><b>Você confere antes de aplicar</b><span>O programa mostra o que entendeu. Nada entra no laudo sem a sua confirmação.</span></div></li>
                <li><span className="ic">3</span><div><b>Errou? É só falar</b><span>Diga “desfazer” para voltar o último ditado ou “apagar tudo” para recomeçar o membro.</span></div></li>
                <li><span className="ic">4</span><div><b>Varizes você desenha</b><span>A voz deixa a caneta certa pronta, e você marca o lugar exato de cada paciente.</span></div></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-faixa alt" id="qr">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">QR Code no laudo</p>
              <h2>O paciente aponta o celular para o laudo e <em>vê o próprio exame</em>.</h2>
              <p>Explicar varizes, uma estenose de carótida ou um aneurisma de aorta fica muito mais fácil quando o paciente vê. E ele leva isso para casa.</p>
            </div>
            <div className="lp-qr">
              <figure className="lp-qr-card">
                <img src={`${PUB}/vitrine/qr-laudo.webp`} alt="Rodapé do laudo em PDF com o QR Code e o botão Abrir em 3D" loading="lazy" />
                <figcaption><b>1. No PDF, um QR Code e um botão</b><span>Impresso, o paciente aponta a câmera. Enviado pelo WhatsApp, ele toca em “Abrir em 3D”. Também na página do mapa.</span></figcaption>
              </figure>
              <figure className="lp-qr-card lp-qr-cel">
                <div className="lp-cel"><img src={`${PUB}/vitrine/paciente-3d.webp`} alt="Página do paciente no celular com o exame de carótidas em 3D" loading="lazy" /></div>
                <figcaption><b>2. Abre na hora, sem app e sem login</b><span>O paciente gira, aproxima e entra no vaso, com um guia simples do que cada cor significa. Sem o Doppler, que é para o médico.</span></figcaption>
              </figure>
              <div className="lp-qr-card lp-qr-priv">
                <div className="lp-cadeado" aria-hidden="true">
                  <svg viewBox="0 0 48 48" width="48" height="48"><rect x="9" y="21" width="30" height="21" rx="5" fill="none" stroke="currentColor" strokeWidth="3" /><path d="M16 21v-6a8 8 0 0 1 16 0v6" fill="none" stroke="currentColor" strokeWidth="3" /><circle cx="24" cy="31" r="3" fill="currentColor" /></svg>
                </div>
                <b>3. Sem dado pessoal no link</b>
                <span>O QR Code leva só os achados vasculares, codificados no próprio link. Sem nome, data ou documento, e nada fica guardado em servidor.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-faixa" id="novidades">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">Feito por quem lauda</p>
              <h2>Detalhes que você não encontra em outro programa</h2>
            </div>
            <div className="lp-novs">
              {NOVIDADES.map((n) => (
                <article className="lp-nov" key={n.img}>
                  <div className="lp-nov-img"><img src={`${PUB}/vitrine/${n.img}`} alt="" loading="lazy" /></div>
                  <h3>{n.tit}</h3>
                  <p>{n.txt}</p>
                </article>
              ))}
            </div>
            <div className="lp-meio-cta">
              <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar}>Testar o 3D grátis</button>
              <span>{DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos · sem cartão de crédito</span>
            </div>
          </div>
        </section>

        <section className="lp-faixa alt" id="como">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">Como funciona</p>
              <h2>Do exame ao paciente em 4 passos</h2>
            </div>
            <div className="lp-passos">
              <div className="lp-passo"><h3>Preencha nome, idade e data</h3><p>Escolha o exame e o lado. O desenho anatômico aparece na hora.</p></div>
              <div className="lp-passo"><h3>Clique nos vasos alterados</h3><p>Marque refluxo, estenose, oclusão, stent ou trombose. O laudo e a conclusão são escritos enquanto você clica.</p></div>
              <div className="lp-passo"><h3>Salve o PDF ou envie</h3><p>O laudo sai com seu logo, dados da clínica e assinatura. Envie ao paciente pelo WhatsApp ou e-mail.</p></div>
              <div className="lp-passo"><h3>O paciente abre em 3D</h3><p>Pelo QR Code do laudo ou pelo botão “Abrir em 3D” no PDF. No consultório, mostre direto na tela.</p></div>
            </div>
          </div>
        </section>

        <section className="lp-faixa" id="pdf">
          <div className="lp-wrap lp-pdf">
            <figure className="lp-pdf-folhas">
              <img className="mapa" src={`${PUB}/vitrine/pdf-mapa.webp`} alt="Página do PDF com o mapeamento venoso desenhado" loading="lazy" />
              <img src={`${PUB}/vitrine/pdf-exemplo.webp`} alt="Exemplo de laudo em PDF gerado pelo VENO.AI, com logo da clínica e assinatura" loading="lazy" />
            </figure>
            <div>
              <div className="lp-cab" style={{ marginBottom: 26 }}>
                <p className="lp-sobre">O laudo</p>
                <h2>Pronto para imprimir, com a cara da sua clínica</h2>
                <p>Este é um PDF de verdade gerado pelo VENO.AI (clínica e médico de exemplo).</p>
              </div>
              <ul className="lp-lista">
                <li><span className="ic">1</span><div><b>Seu logo e os dados da clínica</b><span>No topo de cada página, como no seu papel timbrado.</span></div></li>
                <li><span className="ic">2</span><div><b>Assinatura e CRM no rodapé</b><span>Assinatura digitalizada ou desenhada na tela.</span></div></li>
                <li><span className="ic">3</span><div><b>Até 5 locais de atendimento</b><span>Atende em mais de uma clínica? Escolha o local e o logo do PDF muda.</span></div></li>
                <li><span className="ic">4</span><div><b>QR Code do exame em 3D</b><span>No rodapé do laudo e do mapa, com o botão “Abrir em 3D” para quem recebe o PDF.</span></div></li>
                <li><span className="ic">5</span><div><b>Exames salvos na nuvem</b><span>Reabra, edite e gere o PDF de novo em qualquer computador ou celular.</span></div></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-faixa alt">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">Por que trocar</p>
              <h2>Chega de copiar e colar modelo no Word</h2>
            </div>
            <div className="lp-compara">
              <div className="lp-col antes">
                <h3>Modelo no Word</h3>
                <ul>
                  <li>Abrir o laudo do paciente anterior e apagar o que não serve</li>
                  <li>Risco de ficar "direito" onde era "esquerdo", ou a data antiga</li>
                  <li>Conclusão escrita de novo a cada exame</li>
                  <li>Formatação, logo e assinatura ajustados à mão</li>
                </ul>
              </div>
              <div className="lp-col depois">
                <h3>Com o VENO.AI</h3>
                <ul>
                  <li>Laudo novo a cada exame, a partir do desenho</li>
                  <li>Nome, lado e data entram sozinhos no texto</li>
                  <li>Conclusão gerada a partir dos achados marcados</li>
                  <li>PDF padronizado com sua marca, em um clique</li>
                </ul>
              </div>
            </div>
            <div className="lp-meio-cta">
              <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar}>Fazer meu primeiro laudo grátis</button>
              <span>{DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos · sem cartão de crédito</span>
            </div>
          </div>
        </section>

        <section className="lp-faixa">
          <div className="lp-wrap">
            <div className="lp-autor">
              <div className="lp-autor-selo"><img className="lp-logo-brilho" src={LOGO} alt="" /></div>
              <div>
                <blockquote>Criado por um cirurgião vascular que lauda Doppler todos os dias, para a rotina real do consultório.</blockquote>
                <p>A nomenclatura, a ordem dos vasos e as conclusões seguem a prática da ultrassonografia vascular.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-faixa alt" id="planos">
          <div className="lp-wrap">
            <div className="lp-cab">
              <p className="lp-sobre">Planos</p>
              <h2>Teste grátis. Assine só se gostar.</h2>
              <p>O teste começa no seu primeiro laudo e não pede cartão.</p>
            </div>
            <div className="lp-planos">
              <div className="lp-plano">
                <h3>Teste grátis</h3>
                <div className="lp-preco">R$ 0<small>{DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos</small></div>
                <ul>
                  <li>Todos os 7 exames, em 2D e 3D</li>
                  <li>PDF com seu logo, assinatura e QR Code</li>
                  <li>Sem cartão de crédito</li>
                </ul>
                <button type="button" className="lp-btn lp-btn-vazio" onClick={cadastrar}>Criar conta grátis</button>
              </div>
              <div className="lp-plano pro">
                <span className="selo">Recomendado</span>
                <h3>Premium</h3>
                <div className="lp-preco">R$ 97<small>por mês</small></div>
                <p className="lp-ancora">Cerca de <b>R$ 3,20 por dia</b>, menos que um único exame Doppler por mês.</p>
                <ul>
                  <li>Laudos ilimitados</li>
                  <li>3D em todos os exames e QR Code no laudo</li>
                  <li>Até 5 locais de atendimento</li>
                  <li>Envio do laudo por WhatsApp e e-mail</li>
                  <li>Exames e perfil na nuvem</li>
                  <li>Cancele quando quiser</li>
                </ul>
                <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar}>Começar pelo teste grátis</button>
              </div>
            </div>
            <p className="lp-nota">Pagamento seguro pela Hotmart. Sem fidelidade.</p>
          </div>
        </section>

        <section className="lp-faixa">
          <div className="lp-wrap">
            <div className="lp-cab"><p className="lp-sobre">Dúvidas</p><h2>Perguntas frequentes</h2></div>
            <div className="lp-faq">
              <details open><summary>Preciso instalar alguma coisa?</summary><p>Não. Funciona no navegador do computador, do tablet ou do celular. Se quiser, dá para instalar como app pelo próprio navegador.</p></details>
              <details><summary>Como funciona o teste grátis?</summary><p>Começa no seu primeiro laudo e vale por {DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos, o que acabar primeiro. Gerar de novo o laudo do mesmo paciente não conta outra vez.</p></details>
              <details><summary>O paciente precisa instalar algo para ver o 3D?</summary><p>Não. O QR Code abre uma página no navegador do celular, sem login e sem app. No PDF enviado pelo WhatsApp, basta tocar em “Abrir em 3D”.</p></details>
              <details><summary>O QR Code expõe os dados do paciente?</summary><p>Não. O link leva só os achados vasculares, codificados no próprio endereço. Não há nome, data nem documento, e nada fica guardado em servidor.</p></details>
              <details><summary>Consigo colocar o logo da minha clínica?</summary><p>Sim. Em Configurações você coloca logo, endereço, telefone, CRM e assinatura. Com o Premium, até 5 locais com logos diferentes.</p></details>
              <details><summary>Posso acrescentar observações ao laudo?</summary><p>Sim. Cada exame tem um campo de observações que entra no texto do laudo.</p></details>
              <details><summary>Meus exames ficam salvos?</summary><p>Ficam na sua conta, protegidos por login, e aparecem em Exames Realizados para reabrir, editar, gerar o PDF ou enviar ao paciente.</p></details>
              <details><summary>Como cancelo o Premium?</summary><p>Pela sua conta na Hotmart, quando quiser, sem multa. O Premium continua até o fim do mês já pago.</p></details>
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-wrap">
            <img className="lp-logo-final" src={LOGO} alt="VENO.AI" />
            <h2>Seu próximo laudo de Doppler pode ficar pronto em 2 minutos. E em 3D.</h2>
            <p>{DIAS_TESTE} dias ou {LAUDOS_TESTE} laudos grátis, sem cartão de crédito.</p>
            <div className="lp-hero-ctas">
              <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar}>Começar teste grátis</button>
              <button type="button" className="lp-btn lp-btn-vazio" onClick={entrar}>Já tenho conta</button>
            </div>
          </div>
        </section>
      </main>

      <div className={`lp-barra${barra ? " on" : ""}`} aria-hidden={!barra}>
        <button type="button" className="lp-btn lp-btn-cheio" onClick={cadastrar} tabIndex={barra ? 0 : -1}>Começar teste grátis</button>
      </div>

      <footer className="lp-rodape">
        <div className="lp-wrap lp-rodape-in">
          <span className="lp-rodape-marca"><img src={LOGO} alt="" />© {new Date().getFullYear()} VENO.AI · Laudos de Doppler vascular</span>
          <span><a href="/planos">Planos</a> · <a href="/login">Entrar</a></span>
        </div>
      </footer>
    </div>
  );
}
