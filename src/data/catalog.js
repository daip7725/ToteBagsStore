/* Catálogo: colecciones, colores, tallas y precios en COP.
   Las imágenes de cada colección viven en public/productos/colecciones/<id>/:
     fondo.jpg, bolso.webp y <id-del-diseño>.png */

export const colors = [
  { id: "lino", name: "Lino", hex: "#e8ddca", shade: "#cfc1a7" },
  { id: "arena", name: "Arena", hex: "#cdb89a", shade: "#b39c7c" },
  { id: "oliva", name: "Oliva", hex: "#8f9271", shade: "#767a5b" },
  { id: "terracota", name: "Terracota", hex: "#bc6e50", shade: "#a0573a" },
  { id: "negro", name: "Negro", hex: "#1f1f1d", shade: "#141413" }
];

export const sizes = [
  { id: "pequena", name: "Pequeña", dims: "38 × 42 cm", price: 84900 },
  { id: "mediana", name: "Mediana", dims: "42 × 46 cm", price: 94900 },
  { id: "grande", name: "Grande", dims: "46 × 50 cm", price: 104900 }
];

export const collections = [
  {
    id: "cosecha",
    name: "Cosecha",
    tagline: "Café y cacao: la despensa colombiana servida en tela."
  },
  {
    id: "naturaleza",
    name: "Naturaleza",
    tagline: "Palma de cera y colibríes: lo que crece y vuela cerca de casa."
  },
  {
    id: "fiesta",
    name: "Fiesta",
    tagline: "Río, tambor y color: la celebración que nunca termina."
  }
];

export const products = [
  {
    id: "tinto-de-origen",
    name: "Tinto de Origen",
    collection: "cosecha",
    defaultColor: "lino",
    description:
      "Cafeteras, tazas y granos de café ilustrados como un mantel de domingo. Un homenaje al tinto que se comparte."
  },
  {
    id: "cacao-serrano",
    name: "Cacao Serrano",
    collection: "cosecha",
    defaultColor: "oliva",
    description:
      "Mazorcas de cacao, hojas y flores de montaña en un estampado que huele a finca y a sobremesa."
  },
  {
    id: "palma-de-cera",
    name: "Palma de Cera",
    collection: "naturaleza",
    defaultColor: "arena",
    description:
      "Tres palmas de cera se recortan sobre un sol amarillo y montañas cálidas: el árbol nacional en su mejor luz."
  },
  {
    id: "colibri-dorado",
    name: "Colibrí Dorado",
    collection: "naturaleza",
    defaultColor: "lino",
    description:
      "Un colibrí de alas largas ronda un sol de oro entre flores y hojas. Movimiento para llevar al hombro."
  },
  {
    id: "rio-de-colores",
    name: "Río de Colores",
    collection: "fiesta",
    defaultColor: "oliva",
    description:
      "Peces, ondas y franjas que corren como un río imposible de un solo color. Para llevar la corriente contigo."
  },
  {
    id: "cumbia-eterna",
    name: "Cumbia Eterna",
    collection: "fiesta",
    defaultColor: "terracota",
    description:
      "Tambor, maracas y notas que giran alrededor de un sol rayado. Para bailar sin soltar el hombro."
  }
];

export const defaultSize = "mediana";
export const reversePrice = 15000;

const root = import.meta.env.BASE_URL.replace(/\/?$/, "/");
export const asset = (path) => root + path;
const folder = (collection) => asset(`productos/colecciones/${collection}/`);
export const doorImage = (collection) => folder(collection) + "fondo.jpg";
export const bagImage = (collection) => folder(collection) + "bolso.webp";
export const designImage = (product) => folder(product.collection) + product.id + ".png";

export const money = (value) => "$" + Math.round(value).toLocaleString("es-CO") + " COP";
