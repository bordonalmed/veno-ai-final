// Ditado por voz do MMII Venoso: transforma uma frase falada ("insuficiência da safena magna do joelho
// ao tornozelo, trombose na poplítea") nos mesmos campos que o médico preenche clicando no mapa.
// Roda inteiro no navegador, sem IA nem servidor: um dicionário de veias, achados, trechos e medidas.
//
//   interpretarDitado(texto, { lado }) -> { acoes, duvidas, naoEntendi, lado, avisos }
//   aplicarAcoes(estadoDoLado, acoes)   -> novo estado do lado (profundas, superficiais, magna, parva, ...)
//   descreverAcao(acao)                 -> texto curto para a tela de confirmação
import { veiasProfundas, profOptions, supOptions } from "./mmiiVenosoLaudo";
import { TROMBOSE_SUP, bordasAnterior, bordasPosterior, dentroDaPerna } from "./vascularMapping";
import { veiasSuperficiais, varizesVazias, normalizarVarizesLado } from "./mmiiVenosoLaudo";

export const COMPETENTE = "pérvia e competente";
export const INCOMPETENTE = "pérvia e incompetente";
const TROMBOSE_PROF = profOptions[2];
const RECAN_PROF = profOptions[3];
const AUSENTE = supOptions[3];

// ---------- normalização ----------
const NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };
const PAL_NUM = Object.keys(NUMEROS).join("|");

export function normalizar(texto) {
  let t = String(texto || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  t = t.replace(/centimetros?|cms?\b/g, "cm").replace(/milimetros?|mm\b/g, "mm");
  // números por extenso só quando são medida ("dez cm", "sete virgula oito"): "uma insuficiência" fica como está
  t = t.replace(new RegExp(`\\b(${PAL_NUM})\\s+(?:e\\s+(${PAL_NUM})\\s+)?(cm|mm|virgula)\\b`, "g"), (m, a, b, u) => `${NUMEROS[a] + (b ? NUMEROS[b] : 0)} ${u}`);
  t = t.replace(new RegExp(`\\b(\\d+)\\s+virgula\\s+(${PAL_NUM}|\\d+)\\b`, "g"), (m, a, b) => `${a}.${/\d/.test(b) ? b : NUMEROS[b]}`);
  t = t.replace(/(\d)\s*,\s*(\d)/g, "$1.$2"); // 7,8 -> 7.8 (a vírgula decimal não separa frases)
  t = t.replace(/(\d)\s*(cm|mm)\b/g, "$1 $2");
  return t.replace(/\s+/g, " ").trim();
}

// ---------- dicionários ----------
// [expressão, veia]. As mais longas primeiro: "safena magna" antes de "magna", "femoral comum" antes de "femoral".
const VEIAS = [
  [/juncao safeno[ -]?femoral|crossa da (?:veia )?safena magna|\bcrossa\b|\bjsf\b/, "JSF"],
  [/juncao safeno[ -]?poplitea|crossa da (?:veia )?safena parva|\bjsp\b/, "JSP"],
  [/(?:veia )?safena magna|safena interna|grande safena|\bvsm\b|\bmagna\b/, "Safena Magna"],
  [/(?:veia )?safena parva|safena externa|pequena safena|\bvsp\b|\bparva\b/, "Safena Parva"],
  [/sistema (?:venoso )?profundo|veias profundas/, "*profundas"],
  [/femora(?:l|is) comu(?:m|ns)/, "Veia Femoral Comum"],
  [/femora(?:l|is) superficia(?:l|is)/, "Veia Femoral Superficial"],
  [/femora(?:l|is) profunda/, "Veia Femoral Profunda"],
  [/popliteas?/, "Veia Poplítea"],
  [/tibia(?:l|is) posterior(?:es)?/, "Veias Tibiais posteriores"],
  [/tibia(?:l|is) anterior(?:es)?/, "Veias Tibiais anteriores"],
  [/gastrocnemi(?:c|)as?|gemelares?/, "Veias Gastrocnêmicas"],
  [/soleares?|soleas?\b/, "Veias Soleares"],
  [/perfurantes?/, "*perfurante"],
  [/(?:veia )?safena\b/, "*safena"], // sem dizer qual: pergunta magna ou parva
  [/(?:veia )?femora(?:l|is)\b/, "*femoral"], // sem dizer qual: pergunta comum, superficial ou profunda
];
// achados; a ordem importa: "insuficiente" contém "suficiente", "sem refluxo" contém "refluxo"
const ACHADOS = [
  [/sem (?:sinais de )?(?:refluxo|trombose|alteracoes?)|sem insuficiencia|\bsuficientes?\b|\bcompetentes?\b|\bcompetencia\b|\bnorma(?:l|is)\b|\bpervi[ao]s? e competentes?/, "competente"],
  [/\binsuficien(?:cia|tes?)|\bincompeten(?:cia|tes?)|\brefluxo|\brefluxiva|\brefluxivo/, "incompetente"],
  [/semi[ -]?compressive(?:l|is)|parcialmente compressive(?:l|is)|recanaliza(?:cao|da|das)/, "recanalizacao"],
  [/trombose|trombosad[ao]s?|\btrombo\b|tromboflebite|nao compressive(?:l|is)|incompressive(?:l|is)/, "trombose"],
  [/\bausentes?\b|\bausencia\b|safenectomi[az]|\bretirada\b|\bressecada\b/, "ausente"],
  [/\bpervi[ao]s?\b/, "competente"],
];
// pontos de referência do trecho
// distâncias ("10 cm abaixo do joelho") viram um marcador antes de tudo: @10_abaixo_joelho@
const PONTO = "(?:@(\\d+(?:\\.\\d+)?)_(acima|abaixo)_(joelho|tornozelo)@|(jsf|jsp|juncao|crossa|virilha|raiz da coxa|fossa poplitea|joelho|tornozelo|maleolo))";
const RE_DIST = /@(\d+(?:\.\d+)?)_(acima|abaixo)_(joelho|tornozelo)@/;
// Reconhece as formas faladas de distância e as troca pelo marcador:
//   "10 cm abaixo do joelho", "10 cm abaixo da linha articular do joelho", "5 cm acima do maléolo",
//   "abaixo do joelho, a 10 cm", "entre 10 cm acima e 10 cm abaixo do joelho" (a referência vem no fim),
//   "10 cm abaixo" sem referência (fica joelho, com aviso)
const REF = "(?:\\s+(?:d[eoa]s?\\s+)?(?:(?:linha(?: articular)?|interlinha|prega|altura|nivel)\\s+d[oa]s?\\s+)?(joelhos?|patelas?|rotulas?|tornozelos?|maleolos?))";
export function marcarDistancias(t, avisos = []) {
  const refDe = (w) => (/tornozelo|maleolo/.test(w || "") ? "tornozelo" : "joelho");
  // número depois: "abaixo do joelho (a|cerca de) 10 cm"
  t = t.replace(new RegExp(`\\b(acima|abaixo)${REF}\\s*,?\\s*(?:a\\s+|cerca de\\s+|uns\\s+)?(\\d+(?:\\.\\d+)?)\\s*cm\\b`, "g"), (m, dir, ref, n) => `@${n}_${dir}_${refDe(ref)}@`);
  // número antes, com ou sem referência
  const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*cm\\s+(acima|abaixo)\\b(?:${REF})?`, "g");
  const achados = [...t.matchAll(re)];
  for (let i = achados.length - 1; i >= 0; i--) {
    const m = achados[i]; let ref = m[3];
    if (!ref) { const prox = achados.slice(i + 1).find((x) => x[3]); ref = prox ? prox[3] : null; if (!ref) avisos.push(`"${m[0]}" sem referência: considerei abaixo/acima do joelho.`); }
    t = t.slice(0, m.index) + `@${m[1]}_${m[2]}_${refDe(ref)}@` + t.slice(m.index + m[0].length);
  }
  return t;
}

const temNum = (s) => /\d/.test(s);
const fmtNum = (n) => String(n).replace(".", ",");

// ---------- varizes e comandos ----------
const RE_VARIZ = /\bvariz(?:es)?\b|\bvaricos[ao]s?\b|microvariz|telangiectasi|vasinhos?|\breticulares?\b/;
const RE_APAGAR = /\b(?:apag(?:ar|a|ue)|limp(?:ar|a|e)) tudo\b|\bzera(?:r)?\b|\bcomec(?:ar|a) de novo\b|\brecomec(?:ar|a)\b|\bdo zero\b/;
const RE_DESFAZER = /^(?:desfazer|desfaz|desfaca|voltar|volta)\b/;
function tipoVariz(f) {
  if (/tromboflebite|trombosad/.test(f)) return "Tromboflebite Superficial";
  if (/microvariz|telangiectasi|vasinho/.test(f)) return "Microvarizes";
  if (/reticular/.test(f)) return "Varizes Reticulares";
  return "Varizes Superficiais";
}
// alturas no desenho (coordenadas do contorno da perna, iguais nas duas vistas)
const ALTURAS = { coxa: [70, 255], perna: [345, 520], tornozelo: [526, 552], pe: [580, 598] };
export function lerRegioes(f) {
  // cada segmento pega a face e o terço mais próximos ("anterior da coxa e posterior da perna")
  const faces = [...f.matchAll(/\b(antero[ -]?medial|antero[ -]?lateral|postero[ -]?medial|postero[ -]?lateral|anterior|posterior|medial|lateral)\b/g)].map((m) => ({ p: m.index, w: m[1].replace(/[ -]/g, "") }));
  const tercos = [...f.matchAll(/\b(?:terco )?(proximal|medi[oa]|distal)\b/g)].map((m) => ({ p: m.index, t: /proximal/.test(m[1]) ? 0 : /medi/.test(m[1]) ? 1 : 2 }));
  const segs = [...f.matchAll(/\b(coxas?|pernas?|panturrilhas?|tornozelos?|maleolos?|pes?)\b/g)];
  const regs = [];
  segs.forEach((m, k) => {
    const ini = k ? segs[k - 1].index + segs[k - 1][0].length : 0, fimSeg = m.index + m[0].length, prox = k < segs.length - 1 ? segs[k + 1].index : f.length;
    // o que vem antes do segmento (desde o anterior); se nada, o que vem logo depois ("coxa, face anterior")
    const perto = (lista) => { const antes = lista.filter((x) => x.p >= ini && x.p < m.index); if (antes.length) return antes[antes.length - 1]; return lista.find((x) => x.p >= fimSeg && x.p < prox) || null; };
    const w = m[1], seg = /coxa/.test(w) ? "coxa" : /perna|panturrilha/.test(w) ? "perna" : /tornozelo|maleolo/.test(w) ? "tornozelo" : "pe";
    const fc = perto(faces), x = fc ? fc.w : "";
    let vista = /^postero|^posterior/.test(x) ? "posterior" : "anterior";
    if (/panturrilha/.test(w)) vista = "posterior";
    const lado = /medial$/.test(x) ? "medial" : /lateral$/.test(x) ? "lateral" : null;
    const tc = perto(tercos);
    regs.push({ seg, vista, lado, terco: (seg === "coxa" || seg === "perna") && tc ? tc.t : null });
  });
  // "varizes 10 cm abaixo do joelho": a distância indica o terço mais próximo
  for (const m of f.matchAll(new RegExp(RE_DIST.source, "g"))) {
    const fc = faces[0] ? faces[0].w : "", vista = /^postero|^posterior/.test(fc) ? "posterior" : "anterior", lado = /medial$/.test(fc) ? "medial" : /lateral$/.test(fc) ? "lateral" : null;
    const [seg, terco] = m[3] === "joelho" ? (m[2] === "acima" ? ["coxa", 2] : ["perna", 0]) : m[2] === "acima" ? ["perna", 2] : ["pe", null];
    regs.push({ seg, vista, lado, terco });
  }
  return regs;
}
const NOME_SEG = { coxa: "coxa", perna: "perna", tornozelo: "tornozelo", pe: "pé" };
const NOME_TERCO = ["terço proximal", "terço médio", "terço distal"];
const nomeRegiao = (r) => `face ${r.vista}${r.lado ? ` (${r.lado})` : ""} ${r.terco !== null && r.terco !== undefined ? `do ${NOME_TERCO[r.terco]} ` : ""}d${r.seg === "pe" ? "o" : r.seg === "tornozelo" ? "o" : "a"} ${NOME_SEG[r.seg]}`;
// traço ondulado dentro da região, rente à pele, como se o médico tivesse desenhado
export function tracoNaRegiao(r, tipo) {
  let [y0, y1] = ALTURAS[r.seg];
  if (r.terco !== null && r.terco !== undefined) { const h = (y1 - y0) / 3; y0 += h * r.terco; y1 = y0 + h; }
  const pad = (y1 - y0) * 0.12; y0 += pad; y1 -= pad;
  const bordas = r.vista === "posterior" ? bordasPosterior : bordasAnterior;
  // anterior: medial à esquerda do contorno; posterior: medial à direita (contornos da perna esquerda)
  const fr = !r.lado ? 0.5 : (r.lado === "medial") === (r.vista === "anterior") ? 0.3 : 0.7;
  const N = 16, pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, y = y0 + (y1 - y0) * u, [L, R] = bordas(y), w = R - L;
    const x = L + w * fr + w * 0.1 * Math.sin(u * Math.PI * 5);
    pts.push(dentroDaPerna(r.vista, x, y, 4).map((v) => Math.round(v * 10) / 10));
  }
  return { tipo, vista: r.vista, pts };
}

// ---------- trecho e medidas ----------
function pontoDe(m, base) {
  // m: grupos [cm, acima/abaixo, joelho/tornozelo, palavra]
  if (m[base]) {
    const ref = m[base + 2], dir = m[base + 1];
    return { campo: `cm_${dir}_${ref}`, valor: m[base] };
  }
  const w = m[base + 3];
  if (/jsf|jsp|juncao|crossa|virilha|raiz da coxa|fossa poplitea/.test(w)) return { campo: "TOPO" };
  if (/tornozelo|maleolo/.test(w)) return { campo: "tornozelo" };
  return { campo: "joelho" };
}
export function lerTrecho(frase) {
  if (/(?:em )?toda (?:a )?(?:sua )?extensao|\btotal\b|\binteira\b|\bem todo o trajeto\b/.test(frase)) return { inicio: { campo: "TOPO" }, fim: { campo: "tornozelo" } };
  const re = new RegExp(`(?:\\b(?:d[eoa]s?|desde(?: [ao])?|a partir d[eoa]s?|entre(?: [ao])?)\\s+)${PONTO}\\s*(?:(?:ate|ao|a|e|para)\\s+(?:[oa]\\s+)?)?${PONTO}`);
  const re2 = new RegExp(`(@[^@]+@)\\s*(?:ate|ao|a|e|para)\\s+(?:[oa]\\s+)?${PONTO}`); // "10 cm abaixo do joelho até o tornozelo"
  const m = frase.match(re) || (frase.match(re2) && frase.match(new RegExp(`${PONTO}\\s*(?:ate|ao|a|e|para)\\s+(?:[oa]\\s+)?${PONTO}`)));
  if (m) return { inicio: pontoDe(m, 1), fim: pontoDe(m, 5), span: [m.index, m.index + m[0].length] };
  const ate = frase.match(new RegExp(`\\bate (?:[oa] )?${PONTO}`));
  if (ate) return { inicio: { campo: "TOPO" }, fim: pontoDe(ate, 1), span: [ate.index, ate.index + ate[0].length] };
  return null;
}
// diâmetros: "7.8 na coxa", "coxa 7.8", "calibre de 5 mm na perna"; na JSF/JSP, o número solto
export function lerMedidas(frase, veia) {
  const regioes = veia === "Safena Parva" ? ["proximal", "distal"] : ["coxa", "perna", "tornozelo"];
  const out = {};
  for (const r of regioes) {
    const m = frase.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:mm\\s*)?(?:n[oa]|em)\\s+(?:terco\\s+)?${r}\\b`)) || frase.match(new RegExp(`\\b${r}\\s*(?:com|de|mede|medindo|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?!cm)(?:mm)?`));
    if (m) out[r] = m[1];
  }
  return out;
}
const diametroJuncao = (frase) => { const m = frase.match(/(\d+(?:\.\d+)?)\s*(?!cm)(?:mm)?/); return m && !/\bcm\b/.test(frase.slice(m.index, m.index + m[0].length + 4)) ? m[1] : null; };

// ---------- interpretação ----------
// divide em frases: ponto, ponto e vírgula, vírgula e " e " (a vírgula decimal já virou ponto entre dígitos)
function frases(t) {
  return t.split(/(?<!\d)[.;,](?!\d)|\s+e\s+(?=(?:a|o|as|os|na|no|da|do|das|dos)?\s*(?:veia|safena|magna|parva|jsf|jsp|juncao|crossa|femora|poplitea|tibia|gastroc|gemelar|solea|perfurante|sistema|veias|variz|microvariz|telangiect|insuf|incomp|refluxo|tromb|ausen|compet|suficien|normal|perv|sem\b))/).map((s) => s.trim()).filter(Boolean);
}
function achadoDe(frase) {
  for (const [re, a] of ACHADOS) if (re.test(frase)) return a;
  return null;
}
function veiasDe(frase) {
  let resto = frase; const achou = [];
  for (const [re, v] of VEIAS) {
    const g = new RegExp(re.source, "g"); let m;
    while ((m = g.exec(resto))) { achou.push({ v, pos: m.index }); resto = resto.slice(0, m.index) + " ".repeat(m[0].length) + resto.slice(m.index + m[0].length); g.lastIndex = m.index + m[0].length; }
  }
  return achou.sort((a, b) => a.pos - b.pos).map((x) => x.v);
}
function ladoDe(t) {
  const d = /\b(?:membro inferior |perna |lado |a |mmii )?direit[oa]\b/.test(t), e = /\b(?:membro inferior |perna |lado |a |mmii )?esquerd[oa]\b/.test(t);
  return d && !e ? "Direito" : e && !d ? "Esquerdo" : null;
}

export function interpretarDitado(texto, { lado } = {}) {
  const avisosDist = [];
  const t = marcarDistancias(normalizar(texto), avisosDist);
  const res = { acoes: [], duvidas: [], naoEntendi: [], avisos: avisosDist, lado: null, texto: t };
  if (!t) return res;
  const ladoDito = ladoDe(t);
  if (ladoDito) {
    if (!lado || lado === "Ambos" || lado === ladoDito) res.lado = ladoDito;
    else res.avisos.push(`O exame é do membro ${lado.toLowerCase()}; ignorei "${ladoDito.toLowerCase()}".`);
  }
  let alvo = null, ultimoAchado = null; // a última veia citada recebe o que vier depois sem veia ("safena magna, insuficiente, do joelho ao tornozelo")
  const pendentes = [];
  const novaAcao = (veia) => {
    if (veia === "*perfurante") { const a = { tipo: "perfurante", status: null, segmento: "", valor: "" }; res.acoes.push(a); return a; }
    if (veia === "*profundas") { const a = { tipo: "profundas", status: null }; res.acoes.push(a); return a; }
    if (veia === "*safena" || veia === "*femoral") {
      const opcoes = veia === "*safena" ? ["Safena Magna", "Safena Parva"] : ["Veia Femoral Comum", "Veia Femoral Superficial", "Veia Femoral Profunda"];
      const a = { tipo: veia === "*safena" ? "safena" : "profunda", key: null, opcoes, status: null };
      res.acoes.push(a); res.duvidas.push({ acao: a, pergunta: veia === "*safena" ? "Qual safena?" : "Qual veia femoral?", opcoes }); return a;
    }
    const tipo = veia === "JSF" || veia === "JSP" ? "juncao" : veia === "Safena Magna" || veia === "Safena Parva" ? "safena" : "profunda";
    const a = { tipo, key: veia, status: null }; res.acoes.push(a); return a;
  };
  for (const f of frases(t)) {
    if (RE_DESFAZER.test(f)) { res.acoes.push({ tipo: "desfazer" }); alvo = null; continue; }
    if (RE_APAGAR.test(f)) { res.acoes.push({ tipo: "apagar" }); alvo = null; continue; }
    if (RE_VARIZ.test(f) || (alvo && alvo.tipo === "varizes" && lerRegioes(f).length && !veiasDe(f).length)) {
      const regs = lerRegioes(f);
      if (RE_VARIZ.test(f)) { alvo = { tipo: "varizes", subtipo: tipoVariz(f), regioes: [] }; res.acoes.push(alvo); }
      alvo.regioes.push(...regs);
      continue;
    }
    const trecho = lerTrecho(f), semTrecho = trecho && trecho.span ? f.slice(0, trecho.span[0]) + " ".repeat(trecho.span[1] - trecho.span[0]) + f.slice(trecho.span[1]) : f;
    if (trecho) delete trecho.span;
    const veias = veiasDe(semTrecho), achado = achadoDe(f);
    if (!veias.length && !achado && !trecho && !temNum(f)) { if (!ladoDe(f) && !/^(?:paciente|esse|este|exame|com|apresenta|possui|tem|de|da|do|na|no)\b[\w ]{0,25}$/.test(f)) res.naoEntendi.push(f); continue; }
    const acoes = veias.length ? veias.map(novaAcao) : alvo ? [alvo] : [];
    if (!acoes.length) { res.naoEntendi.push(f); continue; }
    for (const a of acoes) {
      if (achado) a.status = achado;
      if (a.tipo === "safena") {
        if (trecho) a.trecho = trecho;
        const md = lerMedidas(semTrecho, a.key); if (Object.keys(md).length) a.diametros = { ...(a.diametros || {}), ...md };
      } else if (a.tipo === "juncao") {
        const d = diametroJuncao(semTrecho); if (d && !trecho) a.diametro = d;
      } else if (a.tipo === "perfurante") {
        const m = f.match(RE_DIST);
        if (m) { a.segmento = `cm ${m[2]} do ${m[3]}`; a.valor = m[1]; if (!a.status) a.status = "incompetente"; }
      } else if (trecho && a.tipo === "profunda") res.avisos.push("Trecho de veia profunda não é registrado no mapa; anote em Observações se precisar.");
    }
    if (achado) { for (const p of pendentes.splice(0)) if (!p.status) p.status = achado; ultimoAchado = achado; }
    else if (veias.length) pendentes.push(...acoes.filter((a) => !a.status));
    alvo = acoes[acoes.length - 1];
  }
  // veia citada sem achado logo depois de outra com achado ("insuficiência da safena magna e da parva")
  for (const a of res.acoes) if (!a.status && ultimoAchado && /^(?:safena|juncao|profunda|profundas)$/.test(a.tipo) && !a.trecho && !a.diametros && !a.diametro) a.status = ultimoAchado;
  // validações
  for (const a of res.acoes) {
    if (a.tipo === "desfazer" || a.tipo === "apagar") continue;
    if (a.tipo === "varizes") { if (!a.regioes.length) a.erro = 'Diga onde estão as varizes (ex.: "face anterior da coxa").'; continue; }
    if (a.tipo === "perfurante" && !a.status) a.status = "competente";
    if ((a.tipo === "profunda" || a.tipo === "profundas") && a.status === "ausente") { a.erro = "Veia profunda não pode ser marcada como ausente."; }
    if ((a.tipo === "safena" || a.tipo === "juncao") && a.status === "recanalizacao") { a.erro = "Recanalização só existe para veias profundas no mapa."; }
    if (!a.status && !a.trecho && !a.diametros && !a.diametro && a.tipo !== "perfurante") a.erro = "Não entendi o achado.";
    if (a.trecho && a.status === "competente") a.erro = "Trecho só se registra com insuficiência, trombose ou ausência.";
  }
  return res;
}

// ---------- texto para a confirmação ----------
const NOME_STATUS = { competente: "competente (sem refluxo)", incompetente: "insuficiente (com refluxo)", trombose: "trombose", recanalizacao: "recanalização parcial", ausente: "ausente" };
const NOME_PONTO = (p, topo) => (!p ? "" : p.campo === "TOPO" ? topo : p.campo === "joelho" ? "joelho" : p.campo === "tornozelo" ? "tornozelo" : `${fmtNum(p.valor)} cm ${p.campo.includes("acima") ? "acima" : "abaixo"} do ${p.campo.endsWith("joelho") ? "joelho" : "tornozelo"}`);
export function descreverAcao(a) {
  if (a.erro) return null;
  if (a.tipo === "apagar") return "Apagar todos os achados deste membro e começar de novo (as observações ficam)";
  if (a.tipo === "desfazer") return "Desfazer o último ditado aplicado";
  if (a.tipo === "varizes") { const t = { "Varizes Superficiais": "Varizes superficiais", "Varizes Reticulares": "Varizes reticulares", Microvarizes: "Microvarizes", "Tromboflebite Superficial": "Tromboflebite em variz" }[a.subtipo]; return `${t}: ${a.regioes.map(nomeRegiao).join("; ")}`; }
  if (a.tipo === "perfurante") return `Perfurante ${a.status === "incompetente" ? "insuficiente" : "competente"}${a.valor ? ` a ${fmtNum(a.valor)} ${a.segmento}` : ""}`;
  if (a.tipo === "profundas") return `Sistema venoso profundo (todas as veias): ${NOME_STATUS[a.status]}`;
  const nome = a.key || (a.opcoes ? a.opcoes.join(" ou ") : "?");
  const partes = [];
  if (a.status) partes.push(NOME_STATUS[a.status]);
  if (a.trecho) {
    const topo = a.key === "Safena Parva" ? "JSP" : "JSF", n = (p) => NOME_PONTO(p, topo);
    const de = (p) => (p.campo === "TOPO" ? `da ${n(p)}` : p.valor ? `de ${n(p)}` : `do ${n(p)}`), ate = (p) => (p.campo === "TOPO" ? `até a ${n(p)}` : p.valor ? `até ${n(p)}` : `até o ${n(p)}`);
    partes.push(`${de(a.trecho.inicio)} ${ate(a.trecho.fim)}`);
  }
  if (a.diametros) partes.push("diâmetros: " + Object.entries(a.diametros).map(([k, v]) => `${k} ${fmtNum(v)} mm`).join(", "));
  if (a.diametro) partes.push(`diâmetro ${fmtNum(a.diametro)} mm`);
  return `${nome.replace(/^Veias? /, "V. ")}: ${partes.join(" · ")}`;
}

// ---------- aplicar no estado do lado ----------
const statusProf = (s) => ({ competente: COMPETENTE, incompetente: INCOMPETENTE, trombose: TROMBOSE_PROF, recanalizacao: RECAN_PROF }[s]);
const statusSup = (s) => ({ competente: COMPETENTE, incompetente: INCOMPETENTE, trombose: TROMBOSE_SUP, ausente: AUSENTE }[s]);
// campos válidos de cada safena no formulário
const VALIDOS = {
  "Safena Magna": { topo: "JSF", ini: ["JSF", "joelho", "cm_acima_joelho", "cm_abaixo_joelho", "cm_acima_tornozelo"], fim: ["joelho", "cm_acima_joelho", "cm_abaixo_joelho", "cm_acima_tornozelo", "tornozelo"] },
  "Safena Parva": { topo: "JSP", ini: ["JSP", "cm_abaixo_joelho"], fim: ["cm_acima_tornozelo", "tornozelo"] },
};
export function trechoParaCampos(key, trecho) {
  const V = VALIDOS[key]; if (!V || !trecho) return null;
  const conv = (p, ehInicio) => {
    let c = p.campo === "TOPO" ? V.topo : p.campo;
    if (key === "Safena Parva" && ehInicio && c === "joelho") c = "JSP"; // a parva começa na fossa poplítea
    return { c, v: p.valor || "" };
  };
  const i = conv(trecho.inicio, true), f = conv(trecho.fim, false);
  if (!V.ini.includes(i.c) || !V.fim.includes(f.c)) return { erro: `Trecho fora das opções da ${key.toLowerCase()}.` };
  return { inicio: i.c, inicio_valor: i.v, fim: f.c, fim_valor: f.v };
}

// estado normal de um membro (como um exame novo)
export function estadoNormal() {
  return {
    profundas: Object.fromEntries(veiasProfundas.map((v) => [v, COMPETENTE])), superficiais: Object.fromEntries(veiasSuperficiais.map((v) => [v, COMPETENTE])),
    magna: { coxa: "", perna: "", tornozelo: "", inicio: "", inicio_valor: "", fim: "", fim_valor: "" }, parva: { proximal: "", distal: "", inicio: "", inicio_valor: "", fim: "", fim_valor: "" },
    perfurantes: [{ status: COMPETENTE, segmento: "", valor: "" }], jsfDiametro: "", jspDiametro: "", varizes: varizesVazias(),
  };
}
// estado: { profundas, superficiais, magna, parva, perfurantes, jsfDiametro, jspDiametro, varizes } de UM lado
export function aplicarAcoes(estado, acoes) {
  const novo = {
    profundas: { ...(estado.profundas || {}) }, superficiais: { ...(estado.superficiais || {}) },
    magna: { ...(estado.magna || {}) }, parva: { ...(estado.parva || {}) },
    perfurantes: [...(estado.perfurantes || [])], jsfDiametro: estado.jsfDiametro || "", jspDiametro: estado.jspDiametro || "",
  };
  let vz = normalizarVarizesLado(estado.varizes);
  const erros = [];
  for (const a of acoes) {
    if (a.erro || (a.opcoes && !a.key) || a.tipo === "desfazer") continue;
    if (a.tipo === "apagar") { const n = estadoNormal(); Object.assign(novo, { ...n, varizes: undefined }); vz = n.varizes; continue; }
    if (a.tipo === "varizes") { vz = { ...vz, tracos: [...(vz.tracos || []), ...a.regioes.map((rg) => tracoNaRegiao(rg, a.subtipo))] }; continue; }
    if (a.tipo === "profundas") { for (const v of veiasProfundas) novo.profundas[v] = statusProf(a.status); continue; }
    if (a.tipo === "profunda") { if (statusProf(a.status)) novo.profundas[a.key] = statusProf(a.status); continue; }
    if (a.tipo === "juncao") {
      if (a.status) novo.superficiais[a.key] = statusSup(a.status);
      if (a.diametro) novo[a.key === "JSF" ? "jsfDiametro" : "jspDiametro"] = a.diametro;
      continue;
    }
    if (a.tipo === "perfurante") {
      const p = { status: a.status === "incompetente" ? INCOMPETENTE : COMPETENTE, segmento: a.status === "incompetente" ? a.segmento : "", valor: a.status === "incompetente" ? a.valor : "" };
      const vazio = novo.perfurantes.findIndex((x) => x.status === COMPETENTE && !x.segmento); // reaproveita a linha em branco
      if (vazio >= 0 && p.status === INCOMPETENTE) novo.perfurantes[vazio] = p; else novo.perfurantes.push(p);
      continue;
    }
    if (a.tipo === "safena") {
      const campo = a.key === "Safena Magna" ? "magna" : "parva";
      if (a.status) novo.superficiais[a.key] = statusSup(a.status);
      let v = { ...novo[campo] };
      if (a.trecho) { const c = trechoParaCampos(a.key, a.trecho); if (c && c.erro) erros.push(c.erro); else if (c) v = { ...v, ...c }; }
      if (a.diametros) v = { ...v, ...a.diametros };
      novo[campo] = v;
    }
  }
  novo.varizes = vz;
  return { estado: novo, erros };
}
