// Malhas humanas reais do 3D, baixadas só as do exame aberto (cada uma tem ~100 a 250 KB).
export const carregarCorpo = (modo) =>
  modo === "carotidas" ? import("./pescocoReal")
    : modo === "aorta" ? import("./abdomeReal")
      : modo === "mmssVenoso" || modo === "mmssArterial" || modo === "fav" ? import("./bracoReal")
        : import("./pernaReal");
