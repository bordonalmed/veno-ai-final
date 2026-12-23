// Fotos embutidas no SVG (corpo humano dos desenhos): abre antes, para já estarem prontas na hora de pintar.
function abrirFotos(svgString) {
  const fotos = [...new Set(svgString.match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g) || [])];
  return Promise.all(fotos.map((src) => new Promise((ok) => {
    const f = new Image();
    f.onload = f.onerror = () => ok();
    f.src = src;
  }))).then(() => fotos.length > 0);
}
const SAFARI = typeof navigator !== "undefined" && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent || "");
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Rasteriza um SVG (string) em JPEG (data URL) para inserir em PDF com jsPDF.
export function svgParaImagemDataUrl(svgString, largura, altura) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = async () => {
      const temFoto = await abrirFotos(svgString);
      const escala = 2; // suficiente para nitidez em A4, sem inflar o arquivo
      const canvas = document.createElement("canvas");
      canvas.width = largura * escala;
      canvas.height = altura * escala;
      const ctx = canvas.getContext("2d");
      const pintar = () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      pintar();
      // no Safari a primeira pintura pode sair sem a foto embutida
      if (temFoto && SAFARI) for (let i = 0; i < 3; i++) { await pausa(80); pintar(); }
      URL.revokeObjectURL(url);
      // JPEG reduz bastante o tamanho do PDF; sem transparência no desenho, não perde qualidade visível
      resolve(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}
