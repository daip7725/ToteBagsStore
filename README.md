# ToteBags (Astro)

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # genera dist/
npm run preview
```

Requiere Node 22.12 o superior. A diferencia de la versión anterior, ya no se abre con doble clic (`file://`).

## Imágenes por colección

```text
public/productos/colecciones/
├── cosecha/      fondo.jpg · bolso.webp · tinto-de-origen.png · cacao-serrano.png
├── naturaleza/   fondo.jpg · bolso.webp · palma-de-cera.png · colibri-dorado.png
└── fiesta/       fondo.jpg · bolso.webp · rio-de-colores.png · cumbia-eterna.png
```

- **Nuevo diseño:** copia `<id>.png` (1200 × 1500, transparente) en su colección y añádelo en `src/data/catalog.js`.
- **Nueva colección:** crea la carpeta con `fondo.jpg`, `bolso.webp` y sus diseños, y regístrala en `catalog.js`.
- Cada colección tiene su copia del bolso, así que puedes cambiarlo en una sin afectar las demás.

## Configurar antes de publicar

- Número de WhatsApp (ahora es de ejemplo): `src/data/config.js`.
- Precios, textos y colores de lona: `src/data/catalog.js`.
- Si publicas en una subcarpeta, define `base` en `astro.config.mjs`.

## Estructura

`src/pages` (página), `src/components` (secciones), `src/layouts`, `src/scripts/app.js` (filtros, diseñador, carrito), `src/styles`.

## Regenerar las imágenes (opcional)

`pip install -r scripts/requirements.txt && python3 scripts/build_assets.py`. Registra las colecciones nuevas en `COLLECTIONS` y `DOOR_PALETTES`. Sobrescribe `bolso.webp`, `fondo.jpg` y los diseños.

## Créditos y licencias

- **Tipografías:** Inter (The Inter Project Authors) y Source Serif 4 (The Source Serif 4 Project Authors), bajo SIL Open Font License 1.1. Los archivos de licencia están en `assets/fonts/OFL-Inter.txt` y `assets/fonts/OFL-SourceSerif4.txt`.
- **Foto base del bolso:** «Bag Hanging on a Door handle» de **Brando.ltd**, Pexels, foto [9878722](https://www.pexels.com/photo/bag-hanging-on-a-door-handle-9878722/). Se recortó, se ajustó el color y se le superpusieron los estampados del catálogo.
- **Foto de Origen:** «Close-up of a Hand Weaving on a Traditional Loom» de **Onur Yumlu**, Pexels, foto [37892690](https://www.pexels.com/photo/close-up-of-a-hand-weaving-on-a-traditional-loom-37892690/). Se recortó a formato 4:5.
- **Estampados:** los seis diseños de `scripts/prints/` (Tinto de Origen, Cacao Serrano, Palma de Cera, Colibrí Dorado, Río de Colores y Cumbia Eterna) son ilustraciones vectoriales originales creadas para este proyecto.
- Las fotos de Pexels se usan como material de ejemplo bajo la [licencia de Pexels](https://www.pexels.com/license/).

