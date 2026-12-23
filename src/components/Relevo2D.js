import React, { useId } from "react";
import { CORPO_2D } from "./corpo2D";

// Aparência dos desenhos 2D (tela e PDF): corpo humano real ao fundo e vasos com volume de tubo.
// Tudo em SVG simples, sem filtros: o iPhone/Safari e o PDF borram ou ignoram filtros de SVG.
export const FONTE_2D = "Helvetica, Arial, sans-serif";
const COR_CORPO = "#f3d9bb";

const idSeguro = (id) => id.replace(/[^a-zA-Z0-9]/g, "");

// contorno: silhueta do desenho (a imagem foi ajustada a ela). Fica no SVG, invisível, como referência da área do corpo.
export function CorpoReal({ nome, contorno }) {
  const c = CORPO_2D[nome];
  return (
    <g pointerEvents="none">
      <path d={contorno} fill={COR_CORPO} fillOpacity={0} />
      <image href={`data:image/webp;base64,${c.im}`} x={c.x} y={c.y} width={c.w} height={c.h} preserveAspectRatio="none" />
    </g>
  );
}

// Vaso em fita: sombra na pele, cor do laudo, borda escura de um lado e reflexo do outro.
export function Vaso({ d, fill, sombra = true, ...resto }) {
  const id = "vaso" + idSeguro(useId());
  return (
    <>
      {sombra && <path d={d} transform="translate(1.1,1.4)" fill="#5a2413" opacity={0.26} pointerEvents="none" />}
      <path d={d} fill={fill} {...resto} />
      <clipPath id={id}><path d={d} /></clipPath>
      <g clipPath={`url(#${id})`} pointerEvents="none" fill="none">
        <path d={d} stroke="#000000" strokeWidth={3.4} opacity={0.13} transform="translate(-0.5,0)" />
        <path d={d} stroke="#000000" strokeWidth={1.7} opacity={0.26} transform="translate(-0.35,0)" />
        <path d={d} stroke="#ffffff" strokeWidth={1.1} opacity={0.42} transform="translate(1.5,0)" />
      </g>
    </>
  );
}

// Vaso em linha (traço desenhado à mão, ponte, fístula): mesmo volume, sobre um traço de largura w.
export function VasoLinha({ d, cor, w, dash }) {
  const comum = { d, fill: "none", strokeLinecap: "round", strokeLinejoin: "round", pointerEvents: "none" };
  return (
    <>
      {!dash && <path {...comum} stroke="#5a2413" strokeWidth={w} opacity={0.25} transform="translate(0.7,0.9)" />}
      <path {...comum} stroke={cor} strokeWidth={w} strokeDasharray={dash} />
      {!dash && w > 1.6 && <path {...comum} stroke="#000000" strokeWidth={w * 0.5} opacity={0.12} transform={`translate(${w * 0.2},${w * 0.12})`} />}
      {!dash && w > 1.6 && <path {...comum} stroke="#ffffff" strokeWidth={Math.max(0.5, w * 0.18)} opacity={0.5} transform={`translate(${-w * 0.18},${-w * 0.1})`} />}
    </>
  );
}

// Ponto (junção, veia da panturrilha) com aparência de esfera; pointerEvents livre para o clique passar.
export function BrilhoPonto({ x, y, r }) {
  return <ellipse cx={x - r * 0.3} cy={y - r * 0.42} rx={r * 0.36} ry={r * 0.22} fill="#ffffff" opacity={0.6} pointerEvents="none" />;
}

// Contorno branco dos rótulos que passam por cima do corpo.
export const HALO_2D = { stroke: "#ffffff", strokeWidth: 2.6, strokeOpacity: 0.8, strokeLinejoin: "round", paintOrder: "stroke" };

// Linha de chamada do rótulo até o vaso, com um ponto na ponta.
export function LinhaRotulo({ x1, y1, x2, y2, claro }) {
  return (
    <>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ffffff" strokeWidth={2} opacity={0.55} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={claro ? "#b9a491" : "#5c6b78"} strokeWidth={0.7} />
      <circle cx={x1} cy={y1} r={1.5} fill="#ffffff" stroke={claro ? "#b9a491" : "#5c6b78"} strokeWidth={0.7} />
    </>
  );
}
