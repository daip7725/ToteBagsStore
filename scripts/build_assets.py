#!/usr/bin/env python3
"""Genera las piezas visuales de ejemplo de ToteBags.

- public/productos/colecciones/<coleccion>/: bolso.webp (RGBA, su alfa sirve de
  máscara para el tinte), fondo.jpg y un <diseño>.png en perspectiva.
- public/img/origen.jpg: foto editorial 4:5.

Requiere: pillow, numpy, opencv-python-headless (ver README).
Uso: python3 scripts/build_assets.py
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "scripts" / "source" / "tote-base.jpg"
PRINTS = ROOT / "scripts" / "prints-png"
OUT_COLLECTIONS = ROOT / "public" / "productos" / "colecciones"
# Debe coincidir con las colecciones de src/data/catalog.js.
COLLECTIONS = {
    "cosecha": ["tinto-de-origen", "cacao-serrano"],
    "naturaleza": ["palma-de-cera", "colibri-dorado"],
    "fiesta": ["rio-de-colores", "cumbia-eterna"],
}
for name in COLLECTIONS:
    (OUT_COLLECTIONS / name).mkdir(parents=True, exist_ok=True)

PRODUCTS = [
    "tinto-de-origen",
    "cacao-serrano",
    "palma-de-cera",
    "colibri-dorado",
    "rio-de-colores",
    "cumbia-eterna",
]

# Fondos de puerta por colección. Cada paleta reemplaza la luminancia de la puerta
# original por tonos tierra de la colección (sin tocar el bolso ni el gancho).
# Deben coincidir con las rutas `door` de js/data.js.
DOOR_PALETTES = {
    "cosecha": [
        (0, (16, 15, 14)),
        (70, (70, 56, 42)),
        (150, (188, 160, 124)),
        (205, (229, 207, 176)),
        (242, (248, 237, 219)),
        (255, (252, 245, 233)),
    ],
    "naturaleza": [
        (0, (17, 18, 15)),
        (70, (50, 55, 42)),
        (150, (124, 130, 102)),
        (205, (179, 183, 152)),
        (242, (223, 226, 204)),
        (255, (234, 236, 219)),
    ],
    "fiesta": [
        (0, (18, 14, 13)),
        (70, (74, 49, 39)),
        (150, (160, 108, 88)),
        (205, (212, 154, 131)),
        (242, (240, 207, 190)),
        (255, (247, 225, 214)),
    ],
}

# Esquina superior izquierda, superior derecha, inferior derecha e inferior izquierda
# del área de estampado sobre la lona (foto base de 1600 x 2844 px).
PRINT_QUAD = np.float32([[684, 1672], [1150, 1678], [1176, 2252], [608, 2258]])
SRC_QUAD = np.float32([[0, 0], [1000, 0], [1000, 1000], [0, 1000]])

# Recorte 4:5 alrededor del bolso y su gancho.
CROP = (262, 840, 1526, 2420)
FINAL_SIZE = (1200, 1500)


def rgb(path: Path) -> np.ndarray:
    bgr = cv2.imread(str(path), cv2.IMREAD_COLOR)
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32)


def build_bag_mask(im: np.ndarray):
    """Devuelve (máscara binaria del bolso, alfa suave para recortar y teñir).

    El corte parte de la diferencia de color azul-rojo del encuadre original: la
    lona es ligeramente fría frente a la puerta cálida. El umbral deja fuera la
    sombra de contacto y el contorno se suaviza sobre la máscara binaria (no
    píxel a píxel) para que asas y costados no queden dentados al teñirlos.
    """
    R, G, B = im[..., 0], im[..., 1], im[..., 2]
    diffusion = B - R
    raw = (diffusion >= 1) & (B > 115)
    reg = np.zeros(raw.shape, np.uint8)
    reg[900:2400, 500:1290] = raw[900:2400, 500:1290]
    reg = cv2.morphologyEx(reg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    reg = cv2.morphologyEx(reg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))

    n, labels, stats, _ = cv2.connectedComponentsWithStats(reg, 8)
    biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    region = (labels == biggest).astype(np.uint8)

    pts = np.column_stack(np.where(region > 0))[:, ::-1].astype(np.int32)
    hull = cv2.convexHull(pts)
    hull_mask = np.zeros_like(region)
    cv2.fillPoly(hull_mask, [hull], 1)

    body = hull_mask.copy()
    body[:1612, :] = 0  # el casco del bolso empieza bajo las asas
    mask = np.maximum(region, body)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    # Rellenar huecos internos
    ff = mask.copy()
    h, w = ff.shape
    flood = ff.copy()
    m2 = np.zeros((h + 2, w + 2), np.uint8)
    cv2.floodFill(flood, m2, (0, 0), 2)
    mask = ((ff == 1) | (flood == 1)).astype(np.float32)

    # Antialias geométrico: se suaviza la silueta en dos pasadas (blur + umbral)
    # para eliminar el dentado de píxel de asas y costados, y luego se aplica un
    # smoothstep final que deja un borde continuo y limpio al recortar y teñir.
    smooth = mask.copy()
    for _ in range(2):
        smooth = (cv2.GaussianBlur(smooth, (0, 0), 3.9) > 0.5).astype(np.float32)
    blurred = cv2.GaussianBlur(smooth, (0, 0), 1.4)
    t = np.clip((blurred - 0.25) / 0.5, 0, 1)
    soft = (t * t * (3 - 2 * t)).astype(np.float32)
    return mask, np.clip(soft, 0, 1)


def warm_grade(im: np.ndarray) -> np.ndarray:
    out = im.copy()
    out[..., 0] = np.clip(out[..., 0] * 1.03 + 1.0, 0, 255)
    out[..., 1] = np.clip(out[..., 1] * 1.0, 0, 255)
    out[..., 2] = np.clip(out[..., 2] * 0.935, 0, 255)
    return out


def remove_little_logo(warm: np.ndarray) -> np.ndarray:
    """Tapa la pequeña marca de la foto base con lona de la misma zona."""
    out = warm.copy()
    x0, y0, x1, y1 = 664, 2196, 748, 2284
    dx, dy = 86, 0
    patch = warm[y0 + dy:y1 + dy, x0 + dx:x1 + dx].copy()
    h, w = y1 - y0, x1 - x0
    yy, xx = np.mgrid[0:h, 0:w]
    feather = 16.0
    m = np.clip(np.minimum.reduce([xx / feather, (w - 1 - xx) / feather, yy / feather, (h - 1 - yy) / feather]), 0, 1)[..., None]
    out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - m) + patch * m
    return out


def build_neutral_bag(warm: np.ndarray, mask: np.ndarray, soft: np.ndarray):
    """Bolso neutro RGBA: el color de la lona lo pone el navegador con --bag.

    Los bordes se recortan con alfa y el RGB es gris cálido en toda la pieza, de
    modo que al superponerla sobre cualquier fondo no arrastra color de la puerta.
    """
    L = warm.mean(axis=2)
    med = float(np.median(L[mask > 0.5]))
    rel = np.clip(L / med, 0.15, 1.35)
    shade = np.clip((rel ** 1.35) * 0.96, 0, 1)
    gray = shade * 255.0
    gray = np.repeat(gray[..., None], 3, axis=2)
    rgba = np.dstack([gray, soft * 255.0]).astype(np.uint8)
    return Image.fromarray(rgba)


def build_door_plate(warm: np.ndarray, mask: np.ndarray) -> Image.Image:
    """Reconstruye la puerta sin el bolso (relleno por inpainting + recorte 4:5)."""
    inp_mask = (cv2.dilate((mask > 0.25).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0).astype(np.uint8) * 255
    warm_u8 = np.clip(warm, 0, 255).astype(np.uint8)
    bgr = cv2.cvtColor(warm_u8, cv2.COLOR_RGB2BGR)
    inpainted = cv2.inpaint(bgr, inp_mask, 9, cv2.INPAINT_TELEA)
    rgb_full = cv2.cvtColor(inpainted, cv2.COLOR_BGR2RGB)
    return crop_resize(Image.fromarray(rgb_full))


def map_palette(lum: np.ndarray, stops) -> np.ndarray:
    xs = np.array([s[0] for s in stops], np.float32)
    out = np.empty(lum.shape + (3,), np.float32)
    for c in range(3):
        ys = np.array([s[1][c] for s in stops], np.float32)
        out[..., c] = np.interp(lum, xs, ys)
    return np.clip(out, 0, 255).astype(np.uint8)


def crop_resize(image: Image.Image) -> Image.Image:
    return image.crop(CROP).resize(FINAL_SIZE, Image.LANCZOS)


def compose_overlay(rel: np.ndarray, print_png: Path) -> Image.Image:
    """Devuelve el estampado en perspectiva, alineado con la base, como RGBA.

    El color de la tinta sigue los pliegues de la lona y se guarda con
    transparencia para superponerlo en el navegador sobre cualquier color."""
    art = cv2.imread(str(print_png), cv2.IMREAD_UNCHANGED).astype(np.float32)
    H = cv2.getPerspectiveTransform(SRC_QUAD, PRINT_QUAD)
    h, w = rel.shape
    warped = cv2.warpPerspective(
        art, H, (w, h),
        flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0),
    )
    prgb = warped[..., 2::-1]  # BGR -> RGB
    pa = np.clip(warped[..., 3] / 255.0, 0, 1)
    ink = prgb * (rel[..., None] ** 0.92)
    alpha = np.clip(pa * 0.975, 0, 1)
    rgba = np.dstack([np.clip(ink, 0, 255), alpha * 255.0]).astype(np.uint8)
    return crop_resize(Image.fromarray(rgba))


def build_origin():
    # Origen: foto editorial cálida (Pexels 37892690) recortada a 4:5.
    origen_src = ROOT / "scripts" / "source" / "origen-base.jpg"
    if not origen_src.exists():
        return
    o = Image.open(origen_src).convert("RGB")
    w, h = o.size
    target_ratio = 4 / 5
    if w / h > target_ratio:
        nw = int(h * target_ratio)
        o = o.crop(((w - nw) // 2, 0, (w + nw) // 2, h))
    else:
        nh = int(w / target_ratio)
        o = o.crop((0, (h - nh) // 2, w, (h + nh) // 2))
    o = o.resize((1000, 1250), Image.LANCZOS)
    dst = ROOT / "public" / "img" / "origen.jpg"
    o.save(dst, quality=86, optimize=True, progressive=True)
    print("ok", dst.relative_to(ROOT), f"{dst.stat().st_size // 1024} KB")


def main():
    im = rgb(BASE)
    assert im.shape[:2] == (2844, 1600), im.shape
    mask, soft = build_bag_mask(im)
    warm = remove_little_logo(warm_grade(im))

    # 1. Bolso neutro RGBA: se tiñe con --bag en el navegador y se recorta con alfa.
    bag_full = build_neutral_bag(warm, mask, soft)
    bag = crop_resize(bag_full)
    for name in COLLECTIONS:
        bag.save(OUT_COLLECTIONS / name / "bolso.webp", "WEBP", quality=92, method=6, alpha_quality=100)
    print("ok bolso.webp en cada colección")

    # 3. Fondos de puerta por colección: puerta sin bolso + paleta de cada colección.
    door_base = build_door_plate(warm, mask)
    door_lum = np.asarray(door_base.convert("L"), dtype=np.float32)
    for slug, stops in DOOR_PALETTES.items():
        arr = map_palette(door_lum, stops)
        dst = OUT_COLLECTIONS / slug / "fondo.jpg"
        Image.fromarray(arr).save(dst, quality=88, optimize=True, progressive=True)
        print("ok", dst.relative_to(ROOT), f"{dst.stat().st_size // 1024} KB")

    # 4. Un estampado transparente por diseño, ya en perspectiva.
    L = warm.mean(axis=2)
    med = float(np.median(L[mask > 0.5]))
    rel = np.clip(L / med, 0.15, 1.3)
    for slug in PRODUCTS:
        overlay = compose_overlay(rel, PRINTS / f"{slug}.png")
        dst = OUT_COLLECTIONS / next(c for c, ids in COLLECTIONS.items() if slug in ids) / f"{slug}.png"
        overlay.save(dst, optimize=True)
        print("ok", dst.relative_to(ROOT), f"{dst.stat().st_size // 1024} KB")

    build_origin()


if __name__ == "__main__":
    main()
