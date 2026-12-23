import { interpretarDitado, aplicarAcoes, descreverAcao, normalizar, COMPETENTE, INCOMPETENTE } from "./ditadoMmiiVenoso";
import { TROMBOSE_SUP } from "./vascularMapping";

const so = (r) => r.acoes.map((a) => ({ tipo: a.tipo, key: a.key, status: a.status, trecho: a.trecho, diametros: a.diametros, diametro: a.diametro, segmento: a.segmento, valor: a.valor, erro: a.erro }));

describe("ditado do MMII venoso", () => {
  test("normaliza números falados e vírgula decimal", () => {
    expect(normalizar("Dez centímetros")).toBe("10 cm");
    expect(normalizar("calibre de 7,8 mm")).toBe("calibre de 7.8 mm");
    expect(normalizar("sete vírgula oito")).toBe("7.8");
  });

  test("a frase do médico: safena sem dizer qual + trombose da poplítea", () => {
    const r = interpretarDitado("Esse paciente possui uma insuficiência da veia safena do joelho ao tornozelo, trombose na poplítea", { lado: "Esquerdo" });
    expect(r.naoEntendi).toEqual([]);
    expect(r.duvidas).toHaveLength(1);
    expect(r.duvidas[0].opcoes).toEqual(["Safena Magna", "Safena Parva"]);
    const [saf, pop] = r.acoes;
    expect(saf).toMatchObject({ tipo: "safena", key: null, status: "incompetente", trecho: { inicio: { campo: "joelho" }, fim: { campo: "tornozelo" } } });
    expect(pop).toMatchObject({ tipo: "profunda", key: "Veia Poplítea", status: "trombose" });
    // sem o "ao" (como o médico falou) também entende
    const r2 = interpretarDitado("insuficiência da safena magna do joelho tornozelo");
    expect(r2.acoes[0].trecho).toEqual({ inicio: { campo: "joelho" }, fim: { campo: "tornozelo" } });
  });

  test("safena magna com trecho e diâmetros", () => {
    const r = interpretarDitado("Insuficiência da safena magna da JSF até o joelho, calibre 7,8 na coxa e 5,1 na perna");
    expect(so(r)).toEqual([expect.objectContaining({ tipo: "safena", key: "Safena Magna", status: "incompetente", trecho: { inicio: { campo: "TOPO" }, fim: { campo: "joelho" } }, diametros: { coxa: "7.8", perna: "5.1" } })]);
    const { estado } = aplicarAcoes({ superficiais: {}, magna: {} }, r.acoes);
    expect(estado.superficiais["Safena Magna"]).toBe(INCOMPETENTE);
    expect(estado.magna).toMatchObject({ inicio: "JSF", fim: "joelho", coxa: "7.8", perna: "5.1" });
  });

  test("JSF com diâmetro e sistema profundo normal", () => {
    const r = interpretarDitado("Sistema venoso profundo pérvio e competente. JSF incompetente com 9,2 mm");
    expect(so(r)).toEqual([expect.objectContaining({ tipo: "profundas", status: "competente" }), expect.objectContaining({ tipo: "juncao", key: "JSF", status: "incompetente", diametro: "9.2" })]);
    const { estado } = aplicarAcoes({}, r.acoes);
    expect(estado.profundas["Veia Poplítea"]).toBe(COMPETENTE);
    expect(estado.superficiais.JSF).toBe(INCOMPETENTE);
    expect(estado.jsfDiametro).toBe("9.2");
  });

  test("perfurante insuficiente com distância falada", () => {
    const r = interpretarDitado("perfurante insuficiente dez centímetros abaixo do joelho");
    expect(r.acoes[0]).toMatchObject({ tipo: "perfurante", status: "incompetente", segmento: "cm abaixo do joelho", valor: "10" });
    const { estado } = aplicarAcoes({ perfurantes: [{ status: COMPETENTE, segmento: "", valor: "" }] }, r.acoes);
    expect(estado.perfurantes).toEqual([{ status: INCOMPETENTE, segmento: "cm abaixo do joelho", valor: "10" }]); // usou a linha em branco
  });

  test("sem refluxo, ausente, tromboflebite com trecho", () => {
    expect(interpretarDitado("safena parva sem refluxo").acoes[0]).toMatchObject({ key: "Safena Parva", status: "competente" });
    expect(interpretarDitado("safenectomia da magna").acoes[0]).toMatchObject({ key: "Safena Magna", status: "ausente" });
    const r = interpretarDitado("tromboflebite da safena magna do joelho até 10 cm acima do tornozelo");
    expect(r.acoes[0]).toMatchObject({ status: "trombose", trecho: { inicio: { campo: "joelho" }, fim: { campo: "cm_acima_tornozelo", valor: "10" } } });
    const { estado } = aplicarAcoes({}, r.acoes);
    expect(estado.superficiais["Safena Magna"]).toBe(TROMBOSE_SUP);
    expect(estado.magna).toMatchObject({ inicio: "joelho", fim: "cm_acima_tornozelo", fim_valor: "10" });
  });

  test("duas veias com o mesmo achado e lado falado", () => {
    const r = interpretarDitado("membro inferior direito: insuficiência da safena magna e da parva", { lado: "Ambos" });
    expect(r.lado).toBe("Direito");
    expect(r.acoes.map((a) => [a.key, a.status])).toEqual([["Safena Magna", "incompetente"], ["Safena Parva", "incompetente"]]);
    const r2 = interpretarDitado("perna direita safena magna insuficiente", { lado: "Esquerdo" });
    expect(r2.lado).toBe(null);
    expect(r2.avisos[0]).toMatch(/membro esquerdo/);
  });

  test("toda a extensão, femoral sem especificar e veia após a vírgula", () => {
    const r = interpretarDitado("safena magna insuficiente em toda a extensão");
    const { estado } = aplicarAcoes({}, r.acoes);
    expect(estado.magna).toMatchObject({ inicio: "JSF", fim: "tornozelo" });
    const f = interpretarDitado("trombose da veia femoral");
    expect(f.duvidas[0].opcoes).toContain("Veia Femoral Comum");
    const v = interpretarDitado("safena magna, insuficiente, do joelho ao tornozelo");
    expect(v.acoes).toHaveLength(1);
    expect(v.acoes[0]).toMatchObject({ status: "incompetente", trecho: { inicio: { campo: "joelho" }, fim: { campo: "tornozelo" } } });
  });

  test("parva: começa na JSP/joelho e mede proximal/distal", () => {
    const r = interpretarDitado("safena parva insuficiente do joelho ao tornozelo, proximal 5 e distal 4");
    const { estado } = aplicarAcoes({}, r.acoes);
    expect(estado.parva).toMatchObject({ inicio: "JSP", fim: "tornozelo", proximal: "5", distal: "4" });
  });

  test("frase sem sentido vai para 'não entendi' e descrição legível", () => {
    const r = interpretarDitado("bom dia doutor tudo bem");
    expect(r.acoes).toEqual([]);
    expect(r.naoEntendi.length).toBeGreaterThan(0);
    const d = interpretarDitado("Insuficiência da safena magna da JSF até o joelho, calibre 7,8 na coxa");
    expect(descreverAcao(d.acoes[0])).toBe("Safena Magna: insuficiente (com refluxo) · da JSF até o joelho · diâmetros: coxa 7,8 mm");
  });
});

describe("ditado: varizes e comandos", () => {
  test("varizes: só o tipo; o desenho fica com o médico", () => {
    const r = interpretarDitado("presença de varizes em face anterior de coxa. Safena magna insuficiente");
    expect(r.naoEntendi).toEqual([]);
    expect(r.acoes.map((a) => [a.tipo, a.subtipo || a.key])).toEqual([["varizes", "Varizes Superficiais"], ["safena", "Safena Magna"]]);
    expect(descreverAcao(r.acoes[0])).toMatch(/desenhe no mapa/);
    const { estado } = aplicarAcoes({}, r.acoes);
    expect(estado.varizes.tracos || []).toEqual([]); // nada desenhado automaticamente
    expect(interpretarDitado("microvarizes na perna").acoes[0].subtipo).toBe("Microvarizes");
    expect(interpretarDitado("varizes reticulares na panturrilha").acoes[0].subtipo).toBe("Varizes Reticulares");
    expect(interpretarDitado("tromboflebite em variz da perna").acoes[0].subtipo).toBe("Tromboflebite Superficial");
  });

  test("apagar tudo e começar de novo; desfazer", () => {
    const r = interpretarDitado("apagar tudo. Safena magna insuficiente em toda a extensão");
    expect(r.acoes.map((a) => a.tipo)).toEqual(["apagar", "safena"]);
    const sujo = { profundas: { "Veia Poplítea": "não compressível e sem fluxo (sugestivo de trombose)" }, superficiais: { JSF: INCOMPETENTE }, jsfDiametro: "9", perfurantes: [{ status: INCOMPETENTE, segmento: "cm abaixo do joelho", valor: "10" }], varizes: { tracos: [{ tipo: "Microvarizes", vista: "anterior", pts: [[140, 100]] }] } };
    const { estado } = aplicarAcoes(sujo, r.acoes);
    expect(estado.profundas["Veia Poplítea"]).toBe(COMPETENTE);
    expect(estado.superficiais.JSF).toBe(COMPETENTE);
    expect(estado.superficiais["Safena Magna"]).toBe(INCOMPETENTE); // o que veio depois do "apagar tudo" vale
    expect(estado.jsfDiametro).toBe("");
    expect(estado.perfurantes).toEqual([{ status: COMPETENTE, segmento: "", valor: "" }]);
    expect(estado.varizes.tracos || []).toEqual([]);
    expect(interpretarDitado("começar de novo").acoes[0].tipo).toBe("apagar");
    expect(interpretarDitado("desfazer").acoes[0].tipo).toBe("desfazer");
  });
});

describe("ditado: distâncias em cm", () => {
  const um = (f) => interpretarDitado(f).acoes[0];
  test("perfurante: todas as formas faladas", () => {
    for (const [f, seg, v] of [
      ["perfurante insuficiente 10 centímetros abaixo do joelho", "cm abaixo do joelho", "10"],
      ["perfurante insuficiente a 10 cm acima do joelho", "cm acima do joelho", "10"],
      ["perfurante insuficiente 5cm acima do tornozelo", "cm acima do tornozelo", "5"],
      ["perfurante insuficiente cinco centímetros acima do maléolo", "cm acima do tornozelo", "5"],
      ["perfurante insuficiente abaixo do joelho a 10 cm", "cm abaixo do joelho", "10"],
      ["perfurante insuficiente abaixo do joelho, cerca de 12 centímetros", "cm abaixo do joelho", "12"],
      ["perfurante insuficiente na perna, 10 centímetros abaixo do joelho", "cm abaixo do joelho", "10"],
      ["perfurante insuficiente 10 centímetros abaixo da linha articular do joelho", "cm abaixo do joelho", "10"],
      ["perfurante insuficiente 7,5 cm acima do joelho", "cm acima do joelho", "7.5"],
    ]) expect([f, um(f).segmento, um(f).valor]).toEqual([f, seg, v]);
    const semRef = interpretarDitado("perfurante insuficiente 10 centímetros abaixo");
    expect(semRef.acoes[0]).toMatchObject({ segmento: "cm abaixo do joelho", valor: "10" });
    expect(semRef.avisos[0]).toMatch(/sem referência/);
  });
  test("trecho da safena com distâncias", () => {
    const tr = (f) => { const a = um(f); return [a.trecho.inicio.campo + (a.trecho.inicio.valor ? ":" + a.trecho.inicio.valor : ""), a.trecho.fim.campo + (a.trecho.fim.valor ? ":" + a.trecho.fim.valor : "")]; };
    expect(tr("safena magna insuficiente de 10 centímetros acima do joelho até 10 centímetros abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:10"]);
    expect(tr("safena magna insuficiente a partir de 10 cm abaixo do joelho até o tornozelo")).toEqual(["cm_abaixo_joelho:10", "tornozelo"]);
    expect(tr("safena magna insuficiente da JSF até 10 centímetros abaixo do joelho")).toEqual(["TOPO", "cm_abaixo_joelho:10"]);
    expect(tr("safena magna insuficiente do joelho até 5 centímetros acima do tornozelo")).toEqual(["joelho", "cm_acima_tornozelo:5"]);
    expect(tr("safena magna insuficiente entre 10 cm acima e 10 cm abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:10"]);
    expect(tr("safena magna insuficiente 10 cm abaixo do joelho até o tornozelo")).toEqual(["cm_abaixo_joelho:10", "tornozelo"]);
    expect(tr("safena parva insuficiente de 5 cm abaixo do joelho até o tornozelo")).toEqual(["cm_abaixo_joelho:5", "tornozelo"]);
    expect(tr("safena magna insuficiente de dez centímetros acima do joelho até cinco centímetros acima do tornozelo")).toEqual(["cm_acima_joelho:10", "cm_acima_tornozelo:5"]);
    // "a X cm acima do joelho até Y cm abaixo do joelho" e variações
    expect(tr("insuficiência da safena magna a 10 cm acima do joelho até 10 cm abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:10"]);
    expect(tr("insuficiência da safena magna à 10 centímetros acima do joelho até 5 centímetros abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:5"]);
    expect(tr("insuficiência da safena magna a 15 cm acima do joelho a 10 cm abaixo do joelho")).toEqual(["cm_acima_joelho:15", "cm_abaixo_joelho:10"]);
    expect(tr("insuficiência da safena magna a 10 cm acima até 10 cm abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:10"]);
    expect(tr("insuficiência de safena magna a 10cm acima do joelho até 10cm abaixo do joelho")).toEqual(["cm_acima_joelho:10", "cm_abaixo_joelho:10"]);
    expect(tr("insuficiência da safena parva a 5 cm abaixo do joelho até 10 cm acima do tornozelo")).toEqual(["cm_abaixo_joelho:5", "cm_acima_tornozelo:10"]);
    const s = interpretarDitado("insuficiência da safena a 10 cm acima do joelho até 10 cm abaixo do joelho");
    expect(s.duvidas[0].opcoes).toEqual(["Safena Magna", "Safena Parva"]); // sem dizer qual: pergunta
    const a = um("safena magna insuficiente de 10 centímetros acima do joelho até 10 centímetros abaixo do joelho");
    expect(descreverAcao(a)).toBe("Safena Magna: insuficiente (com refluxo) · de 10 cm acima do joelho até 10 cm abaixo do joelho");
    const { estado } = aplicarAcoes({}, [a]);
    expect(estado.magna).toMatchObject({ inicio: "cm_acima_joelho", inicio_valor: "10", fim: "cm_abaixo_joelho", fim_valor: "10" });
  });
});

describe("ditado: diâmetros da safena, da JSF e da JSP", () => {
  const md = (f) => interpretarDitado(f).acoes[0].diametros;
  test("safena magna: todas as ordens de fala", () => {
    const tres = { coxa: "7.8", perna: "5.1", tornozelo: "3.2" };
    expect(md("safena magna insuficiente, coxa 7,8, perna 5,1, tornozelo 3,2")).toEqual(tres);
    expect(md("safena magna com 7,8 milímetros na coxa, 5,1 na perna e 3,2 no tornozelo")).toEqual(tres);
    expect(md("safena magna 7,8 coxa 5,1 perna 3,2 tornozelo")).toEqual(tres);
    expect(md("diâmetro da safena magna na coxa de 7,8 milímetros")).toEqual({ coxa: "7.8" });
    expect(md("safena magna mede 7,8 mm na coxa e 5,1 mm na perna")).toEqual({ coxa: "7.8", perna: "5.1" });
    expect(md("safena magna coxa sete vírgula oito perna cinco")).toEqual({ coxa: "7.8", perna: "5" });
    expect(md("safena magna sete e meio na coxa e cinco na perna")).toEqual({ coxa: "7.5", perna: "5" });
    expect(md("safena magna insuficiente da JSF até 10 cm abaixo do joelho com 7,8 na coxa")).toEqual({ coxa: "7.8" }); // os 10 cm não são diâmetro
  });
  test("safena parva: proximal e distal", () => {
    expect(md("safena parva insuficiente, 5 milímetros no terço proximal e 4 no distal")).toEqual({ proximal: "5", distal: "4" });
    expect(md("safena parva com 5 mm proximal e 4 mm distal")).toEqual({ proximal: "5", distal: "4" });
    expect(md("safena parva proximal 5, distal 4")).toEqual({ proximal: "5", distal: "4" });
  });
  test("diâmetro sem dizer onde vai para coxa (magna) ou proximal (parva), com aviso", () => {
    const m = interpretarDitado("safena magna com diâmetro de 6 milímetros");
    expect(m.acoes[0].diametros).toEqual({ coxa: "6" });
    expect(m.avisos[0]).toMatch(/sem dizer onde/);
    expect(md("safena parva com 5 milímetros")).toEqual({ proximal: "5" });
  });
  test("JSF e JSP", () => {
    const d = (f) => interpretarDitado(f).acoes.map((a) => [a.key, a.diametro]);
    expect(d("diâmetro da JSF de 9,2 milímetros")).toEqual([["JSF", "9.2"]]);
    expect(d("JSF incompetente, diâmetro 9,2")).toEqual([["JSF", "9.2"]]);
    expect(d("junção safeno-femoral medindo dez milímetros")).toEqual([["JSF", "10"]]);
    expect(d("JSF de 9 mm e JSP de 6 mm")).toEqual([["JSF", "9"], ["JSP", "6"]]);
    expect(d("JSP com seis vírgula cinco milímetros")).toEqual([["JSP", "6.5"]]);
    const { estado } = aplicarAcoes({}, interpretarDitado("JSF de 9 mm e JSP de 6,5 mm").acoes);
    expect([estado.jsfDiametro, estado.jspDiametro]).toEqual(["9", "6.5"]);
  });
  test("número antes da vírgula ou do ponto não junta as frases", () => {
    const r = interpretarDitado("Safena magna insuficiente da JSF ao joelho, coxa sete vírgula oito, perna cinco. JSF incompetente com 9,2 milímetros. JSP de seis milímetros.");
    expect(r.acoes.map((a) => [a.key, a.diametros || a.diametro || null])).toEqual([["Safena Magna", { coxa: "7.8", perna: "5" }], ["JSF", "9.2"], ["JSP", "6"]]);
    expect(normalizar("coxa 7,8, perna 5")).toBe("coxa 7.8, perna 5");
  });
  test("avisa quando a safena não está insuficiente (o laudo não mostra os diâmetros)", () => {
    const { estado, erros } = aplicarAcoes({ superficiais: { "Safena Magna": COMPETENTE } }, interpretarDitado("safena magna coxa 6").acoes);
    expect(estado.magna.coxa).toBe("6");
    expect(erros[0]).toMatch(/só aparecem no laudo quando ela está insuficiente/);
  });
});

describe("ditado: o achado de uma veia não passa para a veia anterior que só tem medida", () => {
  const ac = (f) => interpretarDitado(f).acoes.map((a) => [a.key, a.status]);
  test("diâmetro seguido do achado de outra veia", () => {
    expect(ac("JSF com 7,5 mm, trombose na veia poplítea")).toEqual([["JSF", null], ["Veia Poplítea", "trombose"]]);
    expect(ac("safena magna com 6 mm na coxa, trombose na veia poplítea")).toEqual([["Safena Magna", null], ["Veia Poplítea", "trombose"]]);
    expect(ac("JSF, 7,5 mm, JSP insuficiente")).toEqual([["JSF", null], ["JSP", "incompetente"]]);
    const { estado } = aplicarAcoes({ superficiais: { JSF: COMPETENTE } }, interpretarDitado("JSF com 7,5 mm, trombose na veia poplítea").acoes);
    expect([estado.superficiais.JSF, estado.jsfDiametro]).toEqual([COMPETENTE, "7.5"]);
  });
  test("o achado dito depois, sem citar outra veia, continua valendo", () => {
    expect(ac("JSF com 7,5 mm, insuficiente")).toEqual([["JSF", "incompetente"]]);
    expect(ac("safena magna, JSF, insuficientes").map((x) => x[1])).toEqual(["incompetente", "incompetente"]);
    expect(ac("insuficiência da safena magna e da parva").map((x) => x[1])).toEqual(["incompetente", "incompetente"]);
  });
});
