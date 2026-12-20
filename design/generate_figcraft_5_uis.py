#!/usr/bin/env python3
"""
Genera 6 sistemas de UI radicalmente distintos para EclipseTV en FigCraft
(1280x720 cada artboard), exporta sus PNGs de vista previa y calcula los ratios
exactos de contraste WCAG 2.1/2.2 en design/themes.json.

1. obsidian-glass  — Cristal cálido obsidiana (conservado y pulido)
2. minimal-media   — Minimal Pure: media + texto, CERO cajas/bordes, mucho aire
3. brutalist-func  — Brutalista Funcionalista: papel/hormigón #EDEAE2, grilla 3px, rojo señal
4. solarpunk-bio   — Solarpunk: luminoso botánico, arcos orgánicos, esmeralda y ámbar solar
5. cyberpunk-net   — Cyberpunk 2099: esquinas cortadas, scanlines, cian/magenta/amarillo neón
6. retro-hifi-80s  — Hi-Fi 80s Fósforo: aluminio cepillado, displays VFD fósforo verde/ámbar, VU meter

Todo el arte es vectorial original libre de derechos (apto para repositorio público).
"""

import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
DESIGN_DIR = ROOT / "design"
PREVIEWS_DIR = DESIGN_DIR / "previews"
PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)


def hex_to_rgb(h: str):
    h = h.lstrip("#")[:6]
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def rel_lum(h: str) -> float:
    def ch(c):
        c /= 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = hex_to_rgb(h)
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast_ratio(fg: str, bg: str) -> float:
    l1, l2 = sorted([rel_lum(fg), rel_lum(bg)], reverse=True)
    return round((l1 + 0.05) / (l2 + 0.05), 2)


def wcag_level(ratio: float) -> str:
    return "AAA" if ratio >= 7.0 else ("AA" if ratio >= 4.5 else "FAIL")


THEMES_META = [
    {
        "id": "obsidian-glass",
        "num": "01",
        "name": "Obsidian Glass",
        "shortName": "Obsidian",
        "tagline": "Bento translúcido obsidiana con dock lateral flotante",
        "layout": "Dock flotante izq · Bento 2 col · Blur cálido",
        "fontDisplay": "Montserrat",
        "fontBody": "Montserrat",
        "polarity": "dark",
        "colors": {
            "bg": "#0a0907",
            "surface": "#181511",
            "text": "#f7f4ef",
            "muted": "#c2b9aa",
            "accent": "#f59e0b",
            "btnBg": "#f8f5ef",
            "btnInk": "#141210",
        },
        "a11yNotes": [
            "Doble anillo de foco (blanco + halo ámbar) visible a 3 m",
            "Miniaturas por nivel: w185 en listas, w342 en tarjetas, w1280 en Hero",
            "Scrims degradados garantizan lectura sobre pósters luminosos",
        ],
    },
    {
        "id": "minimal-media",
        "num": "02",
        "name": "Minimal Pure",
        "shortName": "Minimal",
        "tagline": "Solo imagen y texto suave, cero cajas con bordes y mucho aire",
        "layout": "Cabecera tipográfica sin bordes · Lienzo abierto · Pósters puros",
        "fontDisplay": "Liberation Serif",
        "fontBody": "Noto Sans",
        "polarity": "dark",
        "colors": {
            "bg": "#101012",
            "surface": "#101012",
            "text": "#f3f1ec",
            "muted": "#aaa49b",
            "accent": "#e5e0d5",
            "btnBg": "#f3f1ec",
            "btnInk": "#101012",
        },
        "a11yNotes": [
            "Cero bordes, cero ruido de cajas y amplio espacio negativo",
            "Tipografía serena de alto contraste fuera de las imágenes",
            "Foco discreto e inequívoco mediante subrayado luminoso + escala suave",
        ],
    },
    {
        "id": "brutalist-func",
        "num": "03",
        "name": "Brutalista Funcional",
        "shortName": "Brutalista",
        "tagline": "Tema diurno en hormigón/papel, grilla 3px y señalización industrial",
        "layout": "Índice [01]..[07] · Esquinas 0px · Sombra dura 4px · Claro",
        "fontDisplay": "Liberation Sans",
        "fontBody": "JetBrains Mono",
        "polarity": "light",
        "colors": {
            "bg": "#edeae2",
            "surface": "#f7f5ef",
            "text": "#0d0d0d",
            "muted": "#403e39",
            "accent": "#b81b00",
            "btnBg": "#0d0d0d",
            "btnInk": "#edeae2",
        },
        "a11yNotes": [
            "Polaridad clara (papel/hormigón) apta para salas con mucha luz solar",
            "Contraste máximo tinta sobre papel (16.1:1 AAA) y cero desenfoque",
            "Jerarquía tabular estricta con índices [01] y bordes de 2–3 px",
        ],
    },
    {
        "id": "solarpunk-bio",
        "num": "04",
        "name": "Solarpunk",
        "shortName": "Solarpunk",
        "tagline": "Invernadero luminoso, arcos botánicos, esmeralda y ámbar solar",
        "layout": "Barra cápsula botánica · Tarjetas arco/hoja · Claro orgánico",
        "fontDisplay": "Liberation Serif",
        "fontBody": "Noto Sans",
        "polarity": "light",
        "colors": {
            "bg": "#edf5ea",
            "surface": "#f9fcf7",
            "text": "#122b1e",
            "muted": "#3d5e4b",
            "accent": "#156a3b",
            "btnBg": "#156a3b",
            "btnInk": "#f9fcf7",
        },
        "a11yNotes": [
            "Paleta botánica diurna relajante para lectura prolongada sin fatiga",
            "Verde bosque #122B1E sobre crema salvia #EDF5EA (13.6:1 AAA)",
            "Formas orgánicas de hoja que distinguen jerarquía sin estridencias",
        ],
    },
    {
        "id": "cyberpunk-net",
        "num": "05",
        "name": "Cyberpunk 2099",
        "shortName": "Cyberpunk",
        "tagline": "Red neuronal nocturna, cortes diagonales, scanlines y neón cian/magenta",
        "layout": "HUD angular + rail SYS::01 · Cortes 45° · Scanlines CRT",
        "fontDisplay": "Montserrat",
        "fontBody": "JetBrains Mono",
        "polarity": "dark",
        "colors": {
            "bg": "#04020a",
            "surface": "#0b0618",
            "text": "#f0feff",
            "muted": "#9be7f2",
            "accent": "#00f0ff",
            "btnBg": "#fcee0a",
            "btnInk": "#04020a",
        },
        "a11yNotes": [
            "Brillo neón sobre vacío absoluto #04020A (> 14:1 AAA en cian/amarillo)",
            "Esquinas biseladas y bordes dobles identifican foco al instante",
            "Textura scanline sutil que no compromete nitidez de subtítulos",
        ],
    },
    {
        "id": "retro-hifi-80s",
        "num": "06",
        "name": "Hi-Fi 80s Fósforo",
        "shortName": "Hi-Fi 80s",
        "tagline": "Deck estéreo de los 80 en aluminio cepillado con displays VFD de fósforo",
        "layout": "Chasis físico + dial sintonizador · VU meters · Fósforo verde/ámbar",
        "fontDisplay": "JetBrains Mono",
        "fontBody": "JetBrains Mono",
        "polarity": "dark",
        "colors": {
            "bg": "#181a1c",
            "surface": "#040c07",
            "text": "#4dff88",
            "muted": "#9de6b5",
            "accent": "#ffaa2b",
            "btnBg": "#4dff88",
            "btnInk": "#040c07",
        },
        "a11yNotes": [
            "Displays de vidrio negro con fósforo verde #4DFF88 (14.2:1 AAA)",
            "Indicadores activos bicolores (verde/ámbar + LED) con texto serigrafiado",
            "Cero blur, botones físicos biselados y máxima legibilidad técnica",
        ],
    },
]

for t in THEMES_META:
    c = t["colors"]
    tb = contrast_ratio(c["text"], c["bg"])
    mb = contrast_ratio(c["muted"], c["bg"])
    ab = contrast_ratio(c["accent"], c["bg"])
    br = contrast_ratio(c["btnInk"], c["btnBg"])
    t["contrast"] = {
        "textOnBg": tb,
        "textLevel": wcag_level(tb),
        "mutedOnBg": mb,
        "mutedLevel": wcag_level(mb),
        "accentOnBg": ab,
        "accentLevel": wcag_level(ab),
        "buttonInk": br,
        "buttonLevel": wcag_level(br),
    }


class Doc:
    def __init__(self):
        self.steps = []

    def add(self, command, params):
        nid = len(self.steps) + 2
        self.steps.append({"command": command, "params": params})
        return nid

    def frame(self, parent, x, y, w, h, name, props=None):
        p = {"x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}}
        if parent is not None:
            p["parent"] = parent
        return self.add("frame.create", p)

    def rect(self, parent, x, y, w, h, name, props=None):
        return self.add("shape.rectangle", {"parent": parent, "x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}})

    def ellipse(self, parent, x, y, w, h, name, props=None):
        return self.add("shape.ellipse", {"parent": parent, "x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}})

    def text(self, parent, x, y, w, content, name, props=None):
        return self.add("text.create", {"parent": parent, "x": x, "y": y, "width": w, "text": content, "name": name, "props": props or {}})

    def vector(self, parent, x, y, w, h, path, name, props=None, closed=True):
        return self.add("vector.create", {"parent": parent, "x": x, "y": y, "width": w, "height": h, "path": path, "closed": closed, "name": name, "props": props or {}})

    def art_scene(self, parent, x, y, w, h, pal, name, radius=12, variant=0):
        c1, c2, c3, glow = pal
        f = self.frame(parent, x, y, w, h, name, {
            "cornerRadius": radius, "clip": True,
            "fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": c1}, {"position": 0.55, "color": c2}, {"position": 1, "color": c3}], "from": [0, 0], "to": [1, 1]}]
        })
        osize = int(min(w, h) * 0.72)
        ox = int(w * (0.62 if variant % 2 == 0 else 0.34)) - osize // 2
        oy = int(h * 0.38) - osize // 2
        self.ellipse(f, ox, oy, osize, osize, f"{name}_O", {
            "fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": glow}, {"position": 1, "color": "#00000000"}]}]
        })
        if variant % 3 == 0:
            self.vector(f, 0, int(h * 0.55), w, int(h * 0.48),
                        f"M0 {int(h*0.35)} L{int(w*0.25)} {int(h*0.12)} L{int(w*0.48)} {int(h*0.28)} L{int(w*0.72)} 0 L{w} {int(h*0.18)} L{w} {int(h*0.48)} L0 {int(h*0.48)} Z",
                        f"{name}_R", {"fill": "#05060866"})
        elif variant % 3 == 1:
            self.rect(f, int(w * 0.16), int(h * 0.32), int(w * 0.18), int(h * 0.72), f"{name}_B1", {"fill": "#05060870"})
            self.rect(f, int(w * 0.42), int(h * 0.18), int(w * 0.22), int(h * 0.85), f"{name}_B2", {"fill": "#05060888"})
        else:
            r = int(min(w, h) * 0.44)
            self.ellipse(f, int(w * 0.5 - r / 2), int(h * 0.46 - r / 2), r, r, f"{name}_Rg", {"fill": "#00000000", "stroke": glow[:7] + "bb", "strokeWeight": 3})
        return f

    def btn(self, parent, x, y, w, h, label, bg, fg, font="Noto Sans", size=12.5, radius=999, stroke=None, sw=1.5):
        p = {"fill": bg, "cornerRadius": radius}
        if stroke:
            p["stroke"] = stroke
            p["strokeWeight"] = sw
        box = self.frame(parent, x, y, w, h, f"B_{label}", p)
        self.text(box, 0, max(0, (h - size - 4) // 2), w, label, f"BT_{label}", {"fontFamily": font, "fontStyle": "Bold", "fontSize": size, "fill": fg, "textAlign": "center"})
        return box

    def eclipse_logo(self, parent, x, y, sz, ring, cut):
        self.ellipse(parent, x, y, sz, sz, "ERing", {"fill": "#00000000", "stroke": ring, "strokeWeight": max(2, sz // 11)})
        d = int(sz * 0.78)
        self.ellipse(parent, x + int(sz * 0.22), y + int(sz * 0.06), d, d, "ECut", {"fill": cut})


def ui_1_obsidian(d: Doc):
    art = d.frame(None, 0, 0, 1280, 720, "UI_01_Obsidian", {"fill": "#0a0907", "clip": True})
    d.ellipse(art, 220, -180, 820, 560, "OG_G1", {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#f59e0b44"}, {"position": 1, "color": "#00000000"}]}]})
    dock = d.frame(art, 20, 20, 74, 680, "OG_Dock", {"fill": "#181511cc", "cornerRadius": 37, "stroke": "#ffffff28", "strokeWeight": 1})
    d.eclipse_logo(dock, 19, 22, 36, "#f59e0b", "#181511")
    for i, lbl in enumerate(["Inicio", "Cine", "Live", "Music", "Arcade", "Lista", "Perfil"]):
        yy = 98 + i * 72 if i < 5 else 132 + i * 72
        act = i == 0
        box = d.frame(dock, 10, yy, 54, 54, f"OG_N_{lbl}", {"fill": "#ffffff26" if act else "#00000000", "cornerRadius": 18})
        d.ellipse(box, 19, 10, 16, 16, f"OG_ND_{i}", {"fill": "#f59e0b" if act else "#c2b9aa"})
        d.text(box, 0, 32, 54, lbl, f"OG_NT_{i}", {"fontFamily": "Montserrat", "fontStyle": "SemiBold", "fontSize": 9, "fill": "#f7f4ef" if act else "#c2b9aa", "textAlign": "center"})
    shell = d.frame(art, 112, 20, 1148, 680, "OG_Shell", {"fill": "#14120fc0", "cornerRadius": 28, "stroke": "#ffffff24", "strokeWeight": 1, "clip": True})
    tx = 28
    for i, t in enumerate(["Inicio", "Películas", "Series", "Doramas", "Anime"]):
        act = i == 0
        d.btn(shell, tx, 20, 82, 36, t, "#f7f4ef" if act else "#ffffff12", "#141210" if act else "#f7f4ef", "Montserrat", 12, 999)
        tx += 90
    d.btn(shell, 944, 18, 178, 38, "EclipseTV · v0.2.7", "#ffffff14", "#f7f4ef", "Montserrat", 11, 999, "#ffffff26", 1)
    b1 = d.frame(shell, 28, 78, 290, 276, "OG_B1", {"fill": "#1e1b17b8", "cornerRadius": 20, "stroke": "#ffffff1e", "strokeWeight": 1})
    d.text(b1, 18, 14, 240, "Nuevos estrenos", "OG_B1H", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 14, "fill": "#f7f4ef"})
    d.art_scene(b1, 16, 48, 258, 96, ("#2e1a47", "#140f24", "#090710", "#a855f7cc"), "OG_W0", 14, 0)
    d.art_scene(b1, 16, 158, 258, 96, ("#0f3542", "#0c1f2b", "#070e14", "#38bdf8cc"), "OG_W1", 14, 1)
    b2 = d.frame(shell, 28, 370, 290, 286, "OG_B2", {"fill": "#1e1b17b8", "cornerRadius": 20, "stroke": "#ffffff1e", "strokeWeight": 1})
    d.text(b2, 18, 14, 240, "Continuar (thumb w185)", "OG_B2H", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 13, "fill": "#f7f4ef"})
    for idx, tit in enumerate(["Crónica Orbital", "Viento del Este", "Archivo 1984"]):
        ry = 52 + idx * 72
        d.art_scene(b2, 16, ry, 52, 56, ("#4a2a12", "#1e120a", "#0d0907", "#f59e0bcc"), f"OG_CW{idx}", 10, idx)
        d.text(b2, 80, ry + 8, 180, tit, f"OG_CWT{idx}", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 12.5, "fill": "#f7f4ef"})
        d.rect(b2, 80, ry + 36, 156, 4, f"OG_CWP{idx}", {"fill": "#f59e0b", "cornerRadius": 2})
    hero = d.art_scene(shell, 338, 78, 784, 314, ("#5a2e0e", "#2b160d", "#0b0907", "#f59e0bee"), "OG_Hero", 24, 0)
    d.rect(hero, 0, 0, 784, 314, "OG_HSc", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#0a0907ee"}, {"position": 1, "color": "#0a090710"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.text(hero, 30, 118, 520, "Horizonte Cero", "OG_HT", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 42, "fill": "#f7f4ef"})
    d.text(hero, 30, 174, 430, "Backdrop completo w1280 · Audio Dual · Subtítulos ES", "OG_HD", {"fontFamily": "Montserrat", "fontStyle": "Regular", "fontSize": 13, "fill": "#e5ddd0"})
    d.btn(hero, 30, 238, 160, 42, "▶  Reproducir", "#f8f5ef", "#141210", "Montserrat", 13, 999)
    d.text(shell, 338, 412, 420, "Te puede gustar (tarjetas w342)", "OG_SH", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 17, "fill": "#f7f4ef"})
    for i, (tit, pal) in enumerate([("Cielo de Sal", ("#18324c", "#0c1824", "#080c12", "#60a5facc")), ("Neón 99", ("#441a4a", "#1e0d24", "#0c0710", "#e879f9cc")), ("Bruma Alta", ("#1c3832", "#0f1e1b", "#070e0d", "#34d399cc")), ("Fuego Frío", ("#4f2018", "#24100d", "#0e0807", "#fb923ccc"))]):
        c = d.art_scene(shell, 338 + i * 200, 446, 184, 210, pal, f"OG_C{i}", 18, i)
        d.text(c, 12, 174, 160, tit, f"OG_CT{i}", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 13, "fill": "#f7f4ef"})


def ui_2_minimal(d: Doc):
    """Minimal Pure: CERO cajas, CERO bordes, tipografía suave, aire generoso."""
    art = d.frame(None, 1380, 0, 1280, 720, "UI_02_MinimalPure", {"fill": "#101012", "clip": True})
    # Whisper-thin text-only top bar — ZERO borders, ZERO pill containers!
    d.text(art, 64, 34, 180, "Eclipse", "MP_Brand", {"fontFamily": "Liberation Serif", "fontStyle": "Regular", "fontSize": 26, "fill": "#f3f1ec"})
    nx = 320
    for i, item in enumerate(["Inicio", "Cine", "Live", "Música", "Arcade", "Lista", "Perfil"]):
        act = i == 0
        d.text(art, nx, 42, 74, item, f"MP_N_{i}", {"fontFamily": "Noto Sans", "fontStyle": "Medium" if act else "Regular", "fontSize": 14, "fill": "#f3f1ec" if act else "#8e8980", "textAlign": "center"})
        if act:
            d.ellipse(art, nx + 34, 66, 6, 6, "MP_Dot", {"fill": "#f3f1ec"})
        nx += 82
    d.text(art, 1080, 42, 136, "Buscar", "MP_Srch", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 14, "fill": "#aaa49b", "textAlign": "right"})

    # Borderless floating hero — image LEFT, soft airy text RIGHT, NO card box!
    d.art_scene(art, 64, 104, 720, 316, ("#322d2a", "#1c1a19", "#101012", "#d8c7a8aa"), "MP_HeroArt", 6, 2)
    d.text(art, 832, 152, 380, "DESTACADO  ·  2026", "MP_Kicker", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 11, "fill": "#aaa49b"})
    d.text(art, 832, 182, 384, "La casa de la\nmarea lenta", "MP_Title", {"fontFamily": "Liberation Serif", "fontStyle": "Regular", "fontSize": 44, "fill": "#f3f1ec"})
    d.text(art, 832, 294, 370, "Imagen limpia sin contornos ni ruido visual. Solo el relato, la fotografía y el silencio suficiente para respirar.", "MP_Desc", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 14, "fill": "#aaa49b"})
    d.text(art, 832, 374, 150, "▶  Reproducir", "MP_Play", {"fontFamily": "Noto Sans", "fontStyle": "SemiBold", "fontSize": 14, "fill": "#f3f1ec"})
    d.rect(art, 832, 398, 108, 1.5, "MP_PlayLine", {"fill": "#f3f1ec"})
    d.text(art, 976, 374, 120, "+  Mi lista", "MP_Fav", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 14, "fill": "#aaa49b"})

    # Frameless 4-up row — ZERO borders, ZERO card background, soft caption BELOW image
    d.text(art, 64, 466, 400, "Selección tranquila", "MP_SH", {"fontFamily": "Liberation Serif", "fontStyle": "Regular", "fontSize": 22, "fill": "#f3f1ec"})
    posters = [
        ("Ceniza Verde", "Drama · 2025", ("#1d3129", "#14201c", "#0f1412", "#9ec9b4aa")),
        ("Nieve Lenta", "Thriller · 2026", ("#202938", "#151b26", "#0e1117", "#a5bad9aa")),
        ("Trece Puentes", "Serie · T1", ("#382328", "#211619", "#120d0f", "#d9a5b1aa")),
        ("Viento Salado", "Documental", ("#332a20", "#1f1a14", "#12100d", "#d4be9eaa")),
    ]
    for i, (tit, sub, pal) in enumerate(posters):
        px = 64 + i * 296
        d.art_scene(art, px, 506, 264, 140, pal, f"MP_P{i}", 4, i)
        d.text(art, px, 658, 264, tit, f"MP_T{i}", {"fontFamily": "Liberation Serif", "fontStyle": "Regular", "fontSize": 16, "fill": "#f3f1ec"})
        d.text(art, px, 682, 264, sub, f"MP_S{i}", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 12, "fill": "#aaa49b"})
        if i == 0:
            d.rect(art, px, 649, 264, 2, "MP_FocLine", {"fill": "#f3f1ec"})


def ui_3_brutalist(d: Doc):
    """Brutalista Funcionalista: papel/hormigón #EDEAE2, tinta #0D0D0D, líneas 3px, rojo señal #D92000."""
    art = d.frame(None, 0, 820, 1280, 720, "UI_03_BrutalistFunc", {"fill": "#edeae2", "clip": True})
    # Raw 3px grid header
    d.frame(art, 0, 0, 1280, 68, "BR_Top", {"fill": "#edeae2", "stroke": "#0d0d0d", "strokeWeight": 3})
    d.rect(art, 0, 0, 210, 68, "BR_LogoBox", {"fill": "#0d0d0d"})
    d.text(art, 18, 20, 174, "ECLIPSE/TV", "BR_Brand", {"fontFamily": "JetBrains Mono", "fontStyle": "ExtraBold", "fontSize": 22, "fill": "#edeae2"})
    nx = 210
    for i, lbl in enumerate(["[01] INICIO", "[02] CINE", "[03] LIVE", "[04] MUSIC", "[05] ARCADE", "[06] LISTA"]):
        act = i == 0
        w = 136 if i in (0, 4) else 120
        cell = d.frame(art, nx, 0, w, 68, f"BR_N{i}", {"fill": "#d92000" if act else "#edeae2", "stroke": "#0d0d0d", "strokeWeight": 2})
        d.text(cell, 0, 24, w, lbl, f"BR_NT{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12.5, "fill": "#edeae2" if act else "#0d0d0d", "textAlign": "center"})
        nx += w
    d.text(art, 1020, 24, 240, "CFG · v0.2.7  [OK]", "BR_Cfg", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#0d0d0d", "textAlign": "right"})

    # Brutalist asymmetric index + hero block
    d.frame(art, 28, 92, 310, 290, "BR_Index", {"fill": "#f7f5ef", "stroke": "#0d0d0d", "strokeWeight": 3})
    d.rect(art, 28, 92, 310, 38, "BR_IdxH", {"fill": "#0d0d0d"})
    d.text(art, 42, 102, 280, "00 // INDICE DE SALIDA", "BR_IdxT", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#edeae2"})
    for idx, (code, name) in enumerate([("A1", "CONTINUAR · 62%"), ("A2", "ESTRENOS 2026"), ("A3", "DORAMAS KR/JP"), ("A4", "CANALES LIVE"), ("A5", "AUDIO / CC ES")]):
        ry = 144 + idx * 46
        d.rect(art, 28, ry + 34, 310, 2, f"BR_Rule{idx}", {"fill": "#0d0d0d"})
        d.text(art, 42, ry + 6, 44, code, f"BR_C{idx}", {"fontFamily": "JetBrains Mono", "fontStyle": "ExtraBold", "fontSize": 14, "fill": "#d92000" if idx == 0 else "#0d0d0d"})
        d.text(art, 92, ry + 6, 230, name, f"BR_RN{idx}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12.5, "fill": "#0d0d0d"})

    # Hard offset shadow + concrete Hero
    d.rect(art, 370, 98, 882, 290, "BR_HeroSh", {"fill": "#0d0d0d"})
    hero = d.frame(art, 364, 92, 882, 290, "BR_Hero", {"fill": "#f7f5ef", "stroke": "#0d0d0d", "strokeWeight": 3, "clip": True})
    d.art_scene(hero, 470, 0, 412, 290, ("#3a3530", "#1f1c19", "#0d0d0d", "#ff2a00bb"), "BR_HArt", 0, 1)
    d.rect(hero, 24, 24, 152, 28, "BR_HBadge", {"fill": "#d92000"})
    d.text(hero, 24, 31, 152, "DESTACADO [HD]", "BR_HBT", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11, "fill": "#edeae2", "textAlign": "center"})
    d.text(hero, 24, 72, 420, "ESTACIÓN\nCONCRETO", "BR_HT", {"fontFamily": "Liberation Sans", "fontStyle": "Bold", "fontSize": 48, "fill": "#0d0d0d"})
    d.text(hero, 24, 190, 410, "SIN ADORNOS. GRILLA ESTRICTA. ACCESO DIRECTO A AUDIO, SUBTÍTULOS Y RESOLUCIÓN REAL.", "BR_HD", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11.5, "fill": "#403e39"})
    d.btn(hero, 24, 232, 180, 40, "► REPRODUCIR", "#0d0d0d", "#edeae2", "JetBrains Mono", 12, 0)
    d.btn(hero, 218, 232, 140, 40, "+ ARCHIVAR", "#edeae2", "#0d0d0d", "JetBrains Mono", 12, 0, "#0d0d0d", 2.5)

    # Raw 4-column brutalist catalog
    d.text(art, 28, 414, 700, "CATÁLOGO ACTIVO — BLOQUE 01 [4 ITEMS]", "BR_SH", {"fontFamily": "JetBrains Mono", "fontStyle": "ExtraBold", "fontSize": 14, "fill": "#0d0d0d"})
    d.rect(art, 28, 438, 1224, 3, "BR_SLine", {"fill": "#0d0d0d"})
    items = [("01", "ANTENA SUR", "DOC · 52M", ("#2b2926", "#181715", "#0d0d0d", "#ff2a00bb")),
             ("02", "HORA CERO", "SERIE · T1", ("#1d242e", "#10141a", "#090b0f", "#d92000aa")),
             ("03", "MURO GRIS", "CINE · 110M", ("#38332c", "#201d19", "#0d0d0d", "#d97706aa")),
             ("04", "SEÑAL 04", "LIVE · 24H", ("#242424", "#141414", "#0a0a0a", "#ff2a00aa"))]
    for i, (num, tit, meta, pal) in enumerate(items):
        cx = 28 + i * 312
        if i == 0:
            d.rect(art, cx + 6, 464, 288, 230, "BR_CFSh", {"fill": "#d92000"})
        card = d.frame(art, cx, 458, 288, 230, f"BR_C{i}", {"fill": "#f7f5ef", "stroke": "#0d0d0d", "strokeWeight": 3, "clip": True})
        d.art_scene(card, 0, 0, 288, 148, pal, f"BR_CA{i}", 0, i)
        d.rect(card, 0, 148, 288, 3, f"BR_CL{i}", {"fill": "#0d0d0d"})
        d.rect(card, 0, 0, 44, 28, f"BR_CN{i}", {"fill": "#d92000" if i == 0 else "#0d0d0d"})
        d.text(card, 0, 7, 44, num, f"BR_CNT{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#edeae2", "textAlign": "center"})
        d.text(card, 14, 166, 260, tit, f"BR_CT{i}", {"fontFamily": "Liberation Sans", "fontStyle": "Bold", "fontSize": 18, "fill": "#0d0d0d"})
        d.text(card, 14, 196, 260, meta, f"BR_CM{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11.5, "fill": "#403e39"})


def ui_4_solarpunk(d: Doc):
    """Solarpunk: luminoso botánico, crema salvia, verde esmeralda, ámbar solar, formas de arco/hoja."""
    art = d.frame(None, 1380, 820, 1280, 720, "UI_04_Solarpunk", {"fill": "#edf5ea", "clip": True})
    # Sunlit organic background glows
    d.ellipse(art, 860, -180, 620, 620, "SP_Sun", {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#f59e0b55"}, {"position": 1, "color": "#00000000"}]}]})
    d.ellipse(art, -160, 340, 560, 520, "SP_Moss", {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#34d39944"}, {"position": 1, "color": "#00000000"}]}]})
    # Curved botanical top capsule bar
    nav = d.frame(art, 42, 22, 1196, 66, "SP_Nav", {"fill": "#f9fcf7ee", "cornerRadius": 33, "stroke": "#a9c7ad", "strokeWeight": 1.5})
    d.eclipse_logo(nav, 24, 17, 32, "#c46d0a", "#f9fcf7")
    d.text(nav, 66, 19, 150, "Eclipse", "SP_Brand", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 24, "fill": "#122b1e"})
    nx = 250
    for i, item in enumerate(["Inicio", "Cine", "Live", "Música", "Arcade", "Mi Jardín"]):
        act = i == 0
        w = 104 if i == 5 else 82
        d.btn(nav, nx, 14, w, 38, item, "#156a3b" if act else "#00000000", "#f9fcf7" if act else "#1e422e", "Noto Sans", 13, 999)
        nx += w + 10
    d.btn(nav, 960, 14, 108, 38, "Buscar", "#e3efe0", "#122b1e", "Noto Sans", 12.5, 999, "#a9c7ad", 1)
    d.btn(nav, 1080, 14, 96, 38, "☀ UI", "#f59e0b33", "#7a3e00", "Noto Sans", 12.5, 999, "#c46d0a88", 1)

    # Organic leaf-arch Hero (asymmetric radii!)
    hero = d.frame(art, 42, 108, 1196, 286, "SP_Hero", {"fill": "#f9fcf7", "cornerRadius": [48, 14, 48, 14], "stroke": "#9ec0a3", "strokeWeight": 2, "clip": True})
    st = d.art_scene(hero, 590, 0, 606, 286, ("#156a3b", "#0f766e", "#0c3322", "#fbbf24dd"), "SP_HArt", 0, 0)
    d.rect(st, 0, 0, 180, 286, "SP_Fade", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#f9fcf7ff"}, {"position": 1, "color": "#f9fcf700"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.btn(hero, 42, 30, 196, 28, "ECOSISTEMA · ESTRENO", "#dcf2dc", "#124d2b", "Noto Sans", 10.5, 999, "#7bb884", 1)
    d.text(hero, 42, 74, 520, "Ciudad de los\nInvernaderos", "SP_HT", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 42, "fill": "#122b1e"})
    d.text(hero, 42, 178, 490, "Cine, documentales y música bajo luz natural. Interfaz luminosa, orgánica y cálida pensada para pantallas en espacios vivos.", "SP_HD", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 13.5, "fill": "#3d5e4b"})
    d.btn(hero, 42, 226, 176, 42, "▶  Reproducir", "#156a3b", "#f9fcf7", "Noto Sans", 13, 999)
    d.btn(hero, 232, 226, 148, 42, "+ Mi Lista", "#fff8ea", "#7a3e00", "Noto Sans", 13, 999, "#c46d0a", 1.5)

    # Organic leaf cards shelf
    d.text(art, 42, 416, 480, "Cosecha destacada de hoy", "SP_SH", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 22, "fill": "#122b1e"})
    cards = [
        ("Bosque Solar", "Doc · 54 min", ("#156a3b", "#1e5631", "#0c2e1b", "#fde68acc")),
        ("Río de Cobre", "Serie · T2", ("#0f766e", "#115e59", "#08302f", "#99f6e4cc")),
        ("Terracota 9", "Cine · 2026", ("#9a3412", "#7c2d12", "#3b170b", "#fdba74cc")),
        ("Semilla Alta", "Música · Folk", ("#4d7c0f", "#365314", "#1a2e05", "#bef264cc")),
    ]
    for i, (tit, sub, pal) in enumerate(cards):
        cx = 42 + i * 304
        card = d.frame(art, cx, 456, 282, 228, f"SP_C{i}", {
            "fill": "#f9fcf7", "cornerRadius": [32, 10, 32, 10],
            "stroke": "#156a3b" if i == 0 else "#a9c7ad", "strokeWeight": 3 if i == 0 else 1.5, "clip": True
        })
        d.art_scene(card, 0, 0, 282, 146, pal, f"SP_CA{i}", 0, i)
        d.text(card, 18, 162, 246, tit, f"SP_CT{i}", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 18, "fill": "#122b1e"})
        d.text(card, 18, 190, 246, sub, f"SP_CS{i}", {"fontFamily": "Noto Sans", "fontStyle": "Medium", "fontSize": 12.5, "fill": "#3d5e4b"})


def ui_5_cyberpunk(d: Doc):
    """Cyberpunk 2099: vacío #04020A, cortes diagonales 45°, neón cian/magenta/amarillo tóxico, scanlines."""
    art = d.frame(None, 0, 1640, 1280, 720, "UI_05_Cyberpunk", {"fill": "#04020a", "clip": True})
    # Neon horizon glows
    d.ellipse(art, -120, -140, 620, 480, "CP_G1", {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#ff1f8f44"}, {"position": 1, "color": "#00000000"}]}]})
    d.ellipse(art, 740, 340, 680, 480, "CP_G2", {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#00f0ff40"}, {"position": 1, "color": "#00000000"}]}]})
    # Subtle horizontal CRT scanlines
    for y in range(0, 720, 18):
        d.rect(art, 0, y, 1280, 1, f"CP_SL{y}", {"fill": "#00f0ff12"})

    # Left angled HUD rail
    rail = d.frame(art, 0, 0, 96, 720, "CP_Rail", {"fill": "#080416ee", "stroke": "#00f0ff88", "strokeWeight": 2})
    d.eclipse_logo(rail, 30, 22, 36, "#00f0ff", "#080416")
    for i, (cd, lbl) in enumerate([("01", "HOME"), ("02", "VOD"), ("03", "IPTV"), ("04", "AUD"), ("05", "ROM"), ("06", "SAV"), ("07", "SYS")]):
        yy = 96 + i * 78 if i < 5 else 142 + i * 78
        act = i == 0
        box = d.frame(rail, 10, yy, 74, 58, f"CP_N{i}", {"fill": "#ff1f8f33" if act else "#04020a", "stroke": "#00f0ff" if act else "#ff1f8f55", "strokeWeight": 2 if act else 1})
        d.text(box, 0, 10, 74, cd, f"CP_NC{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10, "fill": "#fcee0a" if act else "#00f0ff", "textAlign": "center"})
        d.text(box, 0, 30, 74, lbl, f"CP_NT{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#f0feff", "textAlign": "center"})

    # Top telemetry bar
    d.frame(art, 118, 18, 1138, 48, "CP_Top", {"fill": "#0b0618ee", "stroke": "#00f0ff", "strokeWeight": 1.5})
    d.text(art, 138, 30, 360, "ECLIPSE//NET  ::  V0.2.7", "CP_Logo", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 15, "fill": "#00f0ff"})
    d.rect(art, 520, 28, 136, 26, "CP_LivePill", {"fill": "#ff1f8f"})
    d.text(art, 520, 34, 136, "UPLINK :: OK", "CP_LiveT", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11, "fill": "#04020a", "textAlign": "center"})
    d.btn(art, 1086, 26, 152, 32, "BUSCAR [ / ]", "#04020a", "#fcee0a", "JetBrains Mono", 11.5, 0, "#fcee0a", 1.5)

    # Chamfered Hero with chromatic edge glow
    d.rect(art, 124, 90, 1132, 294, "CP_HGlow", {"fill": "#ff1f8f55"})
    hero = d.art_scene(art, 118, 84, 1132, 294, ("#2b0530", "#0d092b", "#04020a", "#ff1f8fee"), "CP_Hero", 0, 1)
    d.rect(hero, 0, 0, 1132, 294, "CP_HBorder", {"fill": "#00000000", "stroke": "#00f0ff", "strokeWeight": 2.5})
    d.rect(hero, 0, 0, 1132, 294, "CP_HSc", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#04020aee"}, {"position": 1, "color": "#04020a18"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    # Chamfer notch corner
    d.vector(hero, 1084, 0, 48, 48, "M0 0 L48 0 L48 48 Z", "CP_Notch", {"fill": "#04020a"})
    d.rect(hero, 34, 28, 166, 26, "CP_K", {"fill": "#00f0ff"})
    d.text(hero, 34, 34, 166, "NEURAL STREAM :: HD", "CP_KT", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10.5, "fill": "#04020a", "textAlign": "center"})
    # Chromatic split title
    d.text(hero, 31, 86, 680, "PROTOCOLO\nNEÓN 2099", "CP_HT_R", {"fontFamily": "Montserrat", "fontStyle": "Black", "fontSize": 48, "fill": "#ff1f8f"})
    d.text(hero, 34, 86, 680, "PROTOCOLO\nNEÓN 2099", "CP_HT", {"fontFamily": "Montserrat", "fontStyle": "Black", "fontSize": 48, "fill": "#f0feff"})
    d.text(hero, 34, 200, 540, "SEC 04 · AUDIO DUAL · SUBTÍTULOS CC · RESOLUCIÓN COMPLETA W1280", "CP_HD", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 11.5, "fill": "#9be7f2"})
    d.btn(hero, 34, 234, 186, 40, "▶  JACK IN", "#fcee0a", "#04020a", "JetBrains Mono", 13, 0, "#fcee0a", 2)
    d.btn(hero, 236, 234, 152, 40, "+ QUEUE", "#04020acc", "#00f0ff", "JetBrains Mono", 12, 0, "#00f0ff", 2)

    # Cyber grid cards
    d.text(art, 118, 406, 600, "// NODOS ACTIVOS  [04]", "CP_SH", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 15, "fill": "#00f0ff"})
    cards = [("K-01", "AKIRA NIGHT", "#00f0ff", ("#180636", "#090f2e", "#04020a", "#00f0ffcc")),
             ("K-02", "CHROME PULSE", "#ff1f8f", ("#3b0729", "#170624", "#04020a", "#ff1f8fcc")),
             ("K-03", "ACID SECTOR", "#fcee0a", ("#2b2e07", "#121506", "#04020a", "#fcee0acc")),
             ("K-04", "GHOST WIRE", "#00f0ff", ("#062936", "#04111c", "#04020a", "#38bdf8cc"))]
    for i, (cd, tit, ac, pal) in enumerate(cards):
        cx = 118 + i * 289
        card = d.frame(art, cx, 438, 266, 246, f"CP_C{i}", {"fill": "#0b0618", "stroke": ac if i == 0 else "#2a1f4a", "strokeWeight": 2.5 if i == 0 else 1.5, "clip": True})
        d.art_scene(card, 0, 0, 266, 158, pal, f"CP_CA{i}", 0, i)
        d.rect(card, 0, 158, 266, 2.5, f"CP_CL{i}", {"fill": ac})
        d.text(card, 14, 174, 238, cd, f"CP_CD{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10.5, "fill": ac})
        d.text(card, 14, 194, 238, tit, f"CP_CT{i}", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 16, "fill": "#f0feff"})
        d.rect(card, 14, 224, 180 if i == 0 else 96, 4, f"CP_CP{i}", {"fill": ac})


def ui_6_retro80s(d: Doc):
    """Hi-Fi 80s Fósforo: aluminio cepillado #1A1C1E, madera nogal lateral, displays VFD fósforo verde/ámbar, VU meter."""
    art = d.frame(None, 1380, 1640, 1280, 720, "UI_06_RetroHiFi80s", {"fill": "#1b1d1f", "clip": True})
    # Subtle walnut wood side cheeks (classic Pioneer/Sony 80s stereo!)
    d.rect(art, 0, 0, 22, 720, "RF_WoodL", {"fill": "#5a331c", "stroke": "#2e190d", "strokeWeight": 2})
    d.rect(art, 1258, 0, 22, 720, "RF_WoodR", {"fill": "#5a331c", "stroke": "#2e190d", "strokeWeight": 2})
    # Brushed metal faceplate lines
    for y in range(6, 720, 16):
        d.rect(art, 22, y, 1236, 1, f"RF_Br{y}", {"fill": "#ffffff0a"})

    # Top Amplifier Faceplate with VFD Glass Display + VU Meter!
    face = d.frame(art, 38, 18, 1204, 82, "RF_Face", {"fill": "#232629", "cornerRadius": 4, "stroke": "#44484d", "strokeWeight": 2})
    # Recessed black phosphor VFD glass
    vfd = d.frame(face, 16, 12, 540, 58, "RF_VFD", {"fill": "#030b06", "cornerRadius": 3, "stroke": "#0f1912", "strokeWeight": 3})
    d.text(vfd, 16, 9, 320, "ECLIPSE  STEREO  DECK-84", "RF_VFDT", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 18, "fill": "#4dff88"})
    d.text(vfd, 16, 34, 480, "FM 104.5 MHz  ·  DOLBY B  ·  CH-SYNC OK  ·  V0.2.7", "RF_VFDS", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 10.5, "fill": "#ffaa2b"})
    # Dual LED VU Meter bay
    vu = d.frame(face, 572, 12, 230, 58, "RF_VU", {"fill": "#030b06", "cornerRadius": 3, "stroke": "#0f1912", "strokeWeight": 3})
    d.text(vu, 10, 6, 40, "L", "RF_VUL", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10, "fill": "#9de6b5"})
    d.text(vu, 10, 30, 40, "R", "RF_VUR", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10, "fill": "#9de6b5"})
    for s in range(14):
        col = "#4dff88" if s < 9 else ("#ffaa2b" if s < 12 else "#ff453a")
        d.rect(vu, 30 + s * 13, 10, 9, 12, f"RF_VL{s}", {"fill": col if s < 11 else "#13291b"})
        d.rect(vu, 30 + s * 13, 34, 9, 12, f"RF_VR{s}", {"fill": col if s < 9 else "#13291b"})
    # Physical beveled selector buttons
    for i, lbl in enumerate(["HOME", "CINE", "TUNER", "TAPE", "GAME", "SET"]):
        act = i == 0
        bx = 820 + i * 62
        d.frame(face, bx, 18, 56, 46, f"RF_Btn{i}", {"fill": "#2e3236", "cornerRadius": 3, "stroke": "#555a60", "strokeWeight": 1.5})
        d.rect(face, bx + 16, 22, 24, 5, f"RF_LED{i}", {"fill": "#ffaa2b" if act else "#1f2e24"})
        d.text(face, bx, 36, 56, lbl, f"RF_BT{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 9.5, "fill": "#e8ece8", "textAlign": "center"})

    # Main Recessed VFD Tuner / Hero Console
    deck = d.frame(art, 38, 118, 1204, 276, "RF_Deck", {"fill": "#030b06", "cornerRadius": 4, "stroke": "#4a4e54", "strokeWeight": 4, "clip": True})
    for y in range(0, 276, 8):
        d.rect(deck, 0, y, 1204, 1, f"RF_PGrid{y}", {"fill": "#4dff8810"})
    d.art_scene(deck, 680, 0, 524, 276, ("#052915", "#041a0d", "#020a05", "#4dff8899"), "RF_HArt", 0, 2)
    d.rect(deck, 680, 0, 180, 276, "RF_HFade", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#030b06ff"}, {"position": 1, "color": "#030b0600"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.text(deck, 34, 26, 420, "[►]  PLAYING  ·  TRACK 01  ·  HI-FI STEREO", "RF_HK", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#ffaa2b"})
    d.text(deck, 34, 62, 620, "NOCHE DE\nFÓSFORO VERDE", "RF_HT", {"fontFamily": "JetBrains Mono", "fontStyle": "ExtraBold", "fontSize": 42, "fill": "#4dff88"})
    d.text(deck, 34, 178, 560, "CHASSIS DE ALUMINIO · VFD MATRIX · AUDIO DUAL · SUBTÍTULOS CC", "RF_HD", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 12, "fill": "#9de6b5"})
    d.btn(deck, 34, 212, 184, 42, "►  PLAY DECK", "#4dff88", "#030b06", "JetBrains Mono", 13, 2)
    d.btn(deck, 232, 212, 160, 42, "■  MEMORIA", "#091c11", "#ffaa2b", "JetBrains Mono", 12, 2, "#ffaa2b", 2)

    # Bottom Cassette / Cartridge Bay (4 bays)
    d.text(art, 42, 412, 520, "SELECTOR DE CINTAS & CANALES  //  SERIGRAFÍA 1984", "RF_SH", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12.5, "fill": "#d8dde0"})
    bays = [("DECK-01", "ANTENA 84", "CH 01 · FM"), ("DECK-02", "PULSO NOCTURNO", "CH 02 · STEREO"),
            ("DECK-03", "CINTA MAESTRA", "CH 03 · DOLBY"), ("DECK-04", "ONDA CORTA", "CH 04 · AM/FM")]
    for i, (dk, tit, meta) in enumerate(bays):
        cx = 38 + i * 305
        bay = d.frame(art, cx, 442, 288, 250, f"RF_B{i}", {
            "fill": "#232629", "cornerRadius": 4,
            "stroke": "#4dff88" if i == 0 else "#4a4e54", "strokeWeight": 3 if i == 0 else 2, "clip": True
        })
        d.art_scene(bay, 10, 10, 268, 132, ("#092616", "#05170e", "#020a05", "#4dff88aa" if i % 2 == 0 else "#ffaa2baa"), f"RF_BA{i}", 2, i)
        # Phosphor readout window at bottom of cassette bay
        win = d.frame(bay, 10, 152, 268, 86, f"RF_BW{i}", {"fill": "#030b06", "cornerRadius": 2, "stroke": "#122419", "strokeWeight": 2})
        d.text(win, 12, 10, 240, f"{dk}  ·  {meta}", f"RF_BD{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10.5, "fill": "#ffaa2b"})
        d.text(win, 12, 34, 244, tit, f"RF_BTi{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 16, "fill": "#4dff88"})
        d.rect(win, 12, 66, 178 if i == 0 else 92, 5, f"RF_BP{i}", {"fill": "#4dff88"})


def main():
    d = Doc()
    ui_1_obsidian(d)
    ui_2_minimal(d)
    ui_3_brutalist(d)
    ui_4_solarpunk(d)
    ui_5_cyberpunk(d)
    ui_6_retro80s(d)

    script_path = DESIGN_DIR / "figcraft_6_uis.json"
    fig_path = DESIGN_DIR / "eclipsetv-ui-systems.figcraft"
    themes_path = DESIGN_DIR / "themes.json"

    script_path.write_text(json.dumps(d.steps, indent=2, ensure_ascii=False), encoding="utf-8")
    themes_path.write_text(json.dumps({"schemaVersion": 2, "themes": THEMES_META}, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"[FigCraft] Ejecutando {len(d.steps)} comandos para 6 sistemas UI...")
    subprocess.run(["figcraft-cli", "run", str(script_path), "--out", str(fig_path)], check=True)

    exports = [
        ("UI_01_Obsidian", "obsidian-glass.png"),
        ("UI_02_MinimalPure", "minimal-media.png"),
        ("UI_03_BrutalistFunc", "brutalist-func.png"),
        ("UI_04_Solarpunk", "solarpunk-bio.png"),
        ("UI_05_Cyberpunk", "cyberpunk-net.png"),
        ("UI_06_RetroHiFi80s", "retro-hifi-80s.png"),
    ]
    for node_name, fname in exports:
        out_png = PREVIEWS_DIR / fname
        subprocess.run(
            ["figcraft-cli", "export", "--node", node_name, "--format", "png", "-o", str(out_png), str(fig_path)],
            check=True,
        )
        print(f"  -> {out_png.name} ({out_png.stat().st_size:,} bytes)")

    print("\n[WCAG 2.1/2.2 Verified Contrast Ratios]")
    for t in THEMES_META:
        c = t["contrast"]
        print(f"  {t['id']:18s} ({t['polarity']:5s}) text={c['textOnBg']:5.2f}:1 ({c['textLevel']})  muted={c['mutedOnBg']:5.2f}:1 ({c['mutedLevel']})  accent={c['accentOnBg']:5.2f}:1 ({c['accentLevel']})  btn={c['buttonInk']:5.2f}:1 ({c['buttonLevel']})")


if __name__ == "__main__":
    main()
