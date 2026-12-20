#!/usr/bin/env python3
"""
Genera 5 sistemas de UI completamente distintos para EclipseTV en FigCraft
(1280x720 cada artboard), exporta sus PNGs de vista previa y calcula los ratios
exactos de contraste WCAG 2.1 en design/themes.json.

Todo el arte vectorial es original y libre de derechos (apto para repo público).
"""

import json
import os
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


def wcag_level(ratio: float, large: bool = False) -> str:
    if large:
        return "AAA" if ratio >= 4.5 else ("AA" if ratio >= 3.0 else "FAIL")
    return "AAA" if ratio >= 7.0 else ("AA" if ratio >= 4.5 else "FAIL")


THEMES_META = [
    {
        "id": "obsidian-glass",
        "name": "Obsidian Glass",
        "shortName": "Obsidian",
        "tagline": "Bento translúcido con dock lateral flotante",
        "layout": "Dock lateral flotante · Bento 2 columnas",
        "navPosition": "left-pill",
        "fontDisplay": "Montserrat",
        "fontBody": "Montserrat",
        "radius": "28px",
        "blur": True,
        "reducedMotion": False,
        "colors": {
            "bg": "#0a0907",
            "surface": "#181511",
            "text": "#f7f4ef",
            "muted": "#c2b9aa",
            "accent": "#f59e0b",
            "accentInk": "#110d06",
            "focus": "#ffffff",
            "btnBg": "#f8f5ef",
            "btnInk": "#141210",
        },
        "a11yNotes": [
            "Doble anillo de foco (blanco + halo ámbar) visible a 3 m",
            "Scrims degradados garantizan lectura sobre arte fotográfico",
            "Etiquetas de estado con color + texto (VIENDO / VISTO)",
        ],
    },
    {
        "id": "cinema-editorial",
        "name": "Cinema Editorial",
        "shortName": "Editorial",
        "tagline": "Galería de autor con cabecera superior y hero dividido",
        "layout": "Barra superior horizontal · Hero 44/56 · Pósters 2:3",
        "navPosition": "top-bar",
        "fontDisplay": "Liberation Serif",
        "fontBody": "Noto Sans",
        "radius": "8px",
        "blur": False,
        "reducedMotion": False,
        "colors": {
            "bg": "#0c0e12",
            "surface": "#151922",
            "text": "#f5f1e8",
            "muted": "#b8b3a8",
            "accent": "#e6c27a",
            "accentInk": "#12100a",
            "focus": "#e6c27a",
            "btnBg": "#e6c27a",
            "btnInk": "#12100a",
        },
        "a11yNotes": [
            "Títulos y años fuera de la imagen (cero ruido sobre pósters)",
            "Sin desenfoques costosos: 60 fps fluidos en TVs modestos",
            "Ritmo serif/sans optimizado para lectura pausada de sinopsis",
        ],
    },
    {
        "id": "nordic-studio",
        "name": "Nordic Studio",
        "shortName": "Nordic",
        "tagline": "Sidebar etiquetada y escala amplia para 10-foot UI",
        "layout": "Barra lateral expandida (216px) · Tarjetas 3 columnas",
        "navPosition": "left-expanded",
        "fontDisplay": "Noto Sans",
        "fontBody": "Noto Sans",
        "radius": "16px",
        "blur": False,
        "reducedMotion": False,
        "colors": {
            "bg": "#0b1220",
            "surface": "#142033",
            "text": "#f1f5f9",
            "muted": "#b6c4d8",
            "accent": "#38bdf8",
            "accentInk": "#061523",
            "focus": "#38bdf8",
            "btnBg": "#38bdf8",
            "btnInk": "#061523",
        },
        "a11yNotes": [
            "Icono + nombre completo siempre visibles en la barra lateral",
            "Objetivos de foco grandes (≥ 52 px) pensados para distancia de sofá",
            "Rejilla 3-up amplia que reduce carga cognitiva y errores de D-Pad",
        ],
    },
    {
        "id": "high-contrast-a11y",
        "name": "Acceso Total AAA",
        "shortName": "Acceso AAA",
        "tagline": "OLED negro puro, foco amarillo seguridad y cero movimiento",
        "layout": "Dock inferior fijo · Tarjetas con borde sólido · Sin blur",
        "navPosition": "bottom-dock",
        "fontDisplay": "DejaVu Sans",
        "fontBody": "DejaVu Sans",
        "radius": "6px",
        "blur": False,
        "reducedMotion": True,
        "colors": {
            "bg": "#000000",
            "surface": "#121212",
            "text": "#ffffff",
            "muted": "#e5e5e5",
            "accent": "#ffe600",
            "accentInk": "#000000",
            "focus": "#ffe600",
            "btnBg": "#ffe600",
            "btnInk": "#000000",
        },
        "a11yNotes": [
            "Contraste máximo WCAG 2.2 AAA (21:1 texto / 16.5:1 foco amarillo)",
            "Cero transparencias y cero animaciones (apto fotosensibilidad)",
            "Apto daltonismo: bordes + iconos + etiquetas explícitas (▶ / ✓ / ●)",
        ],
    },
    {
        "id": "broadcast-kinetic",
        "name": "Broadcast Kinetic",
        "shortName": "Broadcast",
        "tagline": "Estética festival/canal cultural con rail derecho y tipografía mono",
        "layout": "Rail vertical derecho · Tarjetas 16:9 con zócalo sólido",
        "navPosition": "right-rail",
        "fontDisplay": "Montserrat",
        "fontBody": "JetBrains Mono",
        "radius": "4px",
        "blur": False,
        "reducedMotion": False,
        "colors": {
            "bg": "#080a14",
            "surface": "#101426",
            "text": "#f8fafc",
            "muted": "#b8c1dc",
            "accent": "#d4f542",
            "accentInk": "#0a0e02",
            "secondary": "#ff6b4a",
            "focus": "#d4f542",
            "btnBg": "#ff6b4a",
            "btnInk": "#080a14",
        },
        "a11yNotes": [
            "Bordes geométricos nítidos y sombra sólida de foco instantánea",
            "Metadatos en fuente monoespaciada (HD · ES · EN VIVO)",
            "Rail derecho prioriza lectura izquierda-derecha del contenido",
        ],
    },
]

# Compute verified WCAG 2.1 ratios
for t in THEMES_META:
    c = t["colors"]
    text_bg = contrast_ratio(c["text"], c["bg"])
    muted_bg = contrast_ratio(c["muted"], c["bg"])
    accent_bg = contrast_ratio(c["accent"], c["bg"])
    btn_ratio = contrast_ratio(c["btnInk"], c["btnBg"])
    t["contrast"] = {
        "textOnBg": text_bg,
        "textLevel": wcag_level(text_bg),
        "mutedOnBg": muted_bg,
        "mutedLevel": wcag_level(muted_bg),
        "accentOnBg": accent_bg,
        "accentLevel": wcag_level(accent_bg),
        "buttonInk": btn_ratio,
        "buttonLevel": wcag_level(btn_ratio),
    }


class DocBuilder:
    def __init__(self):
        self.steps = []
        self.next_id = 2

    def add(self, command: str, params: dict) -> int:
        nid = self.next_id
        self.next_id += 1
        self.steps.append({"command": command, "params": params})
        return nid

    def frame(self, parent, x, y, w, h, name, props=None):
        p = {"x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}}
        if parent is not None:
            p["parent"] = parent
        return self.add("frame.create", p)

    def rect(self, parent, x, y, w, h, name, props=None):
        return self.add(
            "shape.rectangle",
            {"parent": parent, "x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}},
        )

    def ellipse(self, parent, x, y, w, h, name, props=None):
        return self.add(
            "shape.ellipse",
            {"parent": parent, "x": x, "y": y, "width": w, "height": h, "name": name, "props": props or {}},
        )

    def text(self, parent, x, y, w, content, name, props=None):
        return self.add(
            "text.create",
            {"parent": parent, "x": x, "y": y, "width": w, "text": content, "name": name, "props": props or {}},
        )

    def vector(self, parent, x, y, w, h, path, name, props=None, closed=True):
        return self.add(
            "vector.create",
            {
                "parent": parent,
                "x": x,
                "y": y,
                "width": w,
                "height": h,
                "path": path,
                "closed": closed,
                "name": name,
                "props": props or {},
            },
        )

    def art_scene(self, parent, x, y, w, h, palette, name, radius=14, variant=0):
        """Genera una escena cinematográfica abstracta original (cero derechos de terceros)."""
        c1, c2, c3, glow = palette
        f = self.frame(
            parent,
            x,
            y,
            w,
            h,
            name,
            {
                "cornerRadius": radius,
                "clip": True,
                "fills": [
                    {
                        "type": "linearGradient",
                        "stops": [
                            {"position": 0.0, "color": c1},
                            {"position": 0.52, "color": c2},
                            {"position": 1.0, "color": c3},
                        ],
                        "from": [0.0, 0.0],
                        "to": [1.0, 1.0],
                    }
                ],
            },
        )
        # Atmospheric horizon orb
        orb_size = int(min(w, h) * (0.72 if variant % 2 == 0 else 0.58))
        ox = int(w * (0.58 if variant % 3 == 0 else 0.28)) - orb_size // 2
        oy = int(h * (0.34 if variant % 2 == 0 else 0.44)) - orb_size // 2
        self.ellipse(
            f,
            ox,
            oy,
            orb_size,
            orb_size,
            f"{name}_Orb",
            {
                "fills": [
                    {
                        "type": "radialGradient",
                        "stops": [
                            {"position": 0.0, "color": glow},
                            {"position": 0.6, "color": glow[:7] + "33"},
                            {"position": 1.0, "color": "#00000000"},
                        ],
                    }
                ]
            },
        )
        # Stylized mountain/skyline silhouette
        if variant % 3 == 0:
            self.vector(
                f,
                0,
                int(h * 0.58),
                w,
                int(h * 0.45),
                f"M0 {int(h*0.35)} L{int(w*0.2)} {int(h*0.14)} L{int(w*0.38)} {int(h*0.26)} L{int(w*0.62)} 0 L{int(w*0.84)} {int(h*0.22)} L{w} {int(h*0.09)} L{w} {int(h*0.45)} L0 {int(h*0.45)} Z",
                f"{name}_Ridge",
                {"fill": "#06070a88"},
            )
        elif variant % 3 == 1:
            # Architectural monoliths
            self.rect(f, int(w * 0.14), int(h * 0.34), int(w * 0.16), int(h * 0.7), f"{name}_B1", {"fill": "#05060880"})
            self.rect(f, int(w * 0.36), int(h * 0.22), int(w * 0.2), int(h * 0.8), f"{name}_B2", {"fill": "#05060899"})
            self.rect(f, int(w * 0.64), int(h * 0.4), int(w * 0.22), int(h * 0.65), f"{name}_B3", {"fill": "#05060870"})
        else:
            # Minimal eclipse ring
            r = int(min(w, h) * 0.44)
            self.ellipse(
                f,
                int(w * 0.5 - r / 2),
                int(h * 0.42 - r / 2),
                r,
                r,
                f"{name}_Ring",
                {"fill": "#00000000", "stroke": glow[:7] + "aa", "strokeWeight": 3},
            )
            self.ellipse(
                f,
                int(w * 0.5 - r * 0.42),
                int(h * 0.42 - r * 0.42),
                int(r * 0.84),
                int(r * 0.84),
                f"{name}_Core",
                {"fill": "#07080ccc"},
            )
        return f

    def badge(self, parent, x, y, w, h, label, bg, fg, font="Noto Sans", size=10, radius=999, stroke=None, sw=1):
        p = {"fill": bg, "cornerRadius": radius}
        if stroke:
            p["stroke"] = stroke
            p["strokeWeight"] = sw
        box = self.frame(parent, x, y, w, h, f"Badge_{label}", p)
        self.text(
            box,
            0,
            max(0, (h - size - 3) // 2),
            w,
            label,
            f"BadgeTxt_{label}",
            {"fontFamily": font, "fontStyle": "Bold", "fontSize": size, "fill": fg, "textAlign": "center"},
        )
        return box

    def btn(self, parent, x, y, w, h, label, bg, fg, font="Noto Sans", size=13, radius=999, stroke=None, sw=1.5):
        p = {"fill": bg, "cornerRadius": radius}
        if stroke:
            p["stroke"] = stroke
            p["strokeWeight"] = sw
        box = self.frame(parent, x, y, w, h, f"Btn_{label}", p)
        self.text(
            box,
            0,
            max(0, (h - size - 4) // 2),
            w,
            label,
            f"BtnTxt_{label}",
            {"fontFamily": font, "fontStyle": "Bold", "fontSize": size, "fill": fg, "textAlign": "center"},
        )
        return box

    def eclipse_mark(self, parent, x, y, size, ring_color="#f59e0b", bg_color="#0d0c0a"):
        self.ellipse(parent, x, y, size, size, "LogoRing", {"fill": "#00000000", "stroke": ring_color, "strokeWeight": max(2, size // 12)})
        inner = int(size * 0.78)
        self.ellipse(parent, x + int(size * 0.22), y + int(size * 0.06), inner, inner, "LogoCut", {"fill": bg_color})


def build_ui_1_obsidian(d: DocBuilder):
    """1. Obsidian Glass — Left Floating Pill Dock + Bento 2-col."""
    art = d.frame(None, 0, 0, 1280, 720, "UI_01_ObsidianGlass", {"fill": "#0a0907", "clip": True})
    # Warm glow background
    d.ellipse(
        art, 220, -180, 820, 560, "OG_Glow1",
        {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#f59e0b44"}, {"position": 0.6, "color": "#78350f18"}, {"position": 1, "color": "#00000000"}]}]},
    )
    d.ellipse(
        art, 760, 320, 620, 480, "OG_Glow2",
        {"fills": [{"type": "radialGradient", "stops": [{"position": 0, "color": "#a855f72e"}, {"position": 1, "color": "#00000000"}]}]},
    )
    # Floating pill dock
    dock = d.frame(art, 20, 20, 74, 680, "OG_LeftDock", {"fill": "#181511cc", "cornerRadius": 37, "stroke": "#ffffff28", "strokeWeight": 1})
    d.eclipse_mark(dock, 19, 22, 36, "#f59e0b", "#181511")
    nav_labels = ["Inicio", "Cine", "Live", "Music", "Arcade", "Lista", "Perfil"]
    for i, lbl in enumerate(nav_labels):
        yy = 96 + i * 72 if i < 5 else 132 + i * 72
        active = i == 0
        box = d.frame(
            dock, 10, yy, 54, 54, f"OG_Nav_{lbl}",
            {"fill": "#ffffff28" if active else "#00000000", "cornerRadius": 18, "stroke": "#ffffff44" if active else "#00000000", "strokeWeight": 1},
        )
        d.ellipse(box, 18, 9, 18, 18, f"OG_NavDot_{lbl}", {"fill": "#f59e0b" if active else "#c2b9aa"})
        d.text(box, 0, 32, 54, lbl, f"OG_NavT_{lbl}", {"fontFamily": "Montserrat", "fontStyle": "SemiBold", "fontSize": 9, "fill": "#f7f4ef" if active else "#c2b9aa", "textAlign": "center"})

    # Main glass shell
    shell = d.frame(art, 112, 20, 1148, 680, "OG_Shell", {"fill": "#14120fc0", "cornerRadius": 28, "stroke": "#ffffff26", "strokeWeight": 1, "clip": True})
    # Top bar
    tabs = ["Inicio", "Películas", "Series", "Doramas", "Anime", "Docs"]
    tx = 28
    for i, t in enumerate(tabs):
        tw = 82 if len(t) > 6 else 72
        act = i == 0
        d.btn(shell, tx, 20, tw, 36, t, "#f7f4ef" if act else "#ffffff12", "#141210" if act else "#f7f4ef", "Montserrat", 12, 999, "#ffffff24" if not act else "#f7f4ef", 1)
        tx += tw + 8
    d.btn(shell, tx + 10, 20, 118, 36, "Buscar", "#ffffff12", "#f7f4ef", "Montserrat", 12, 999, "#ffffff28", 1)
    d.badge(shell, 845, 25, 86, 26, "SYNC OK", "#34d39930", "#6ee7b7", "Montserrat", 10, 999, "#34d39966", 1)
    d.btn(shell, 944, 18, 178, 40, "EclipseTV · v0.2.6", "#ffffff14", "#f7f4ef", "Montserrat", 11, 999, "#ffffff28", 1)

    # Left bento column
    b1 = d.frame(shell, 28, 78, 290, 276, "OG_NewEps", {"fill": "#1e1b17b8", "cornerRadius": 20, "stroke": "#ffffff20", "strokeWeight": 1})
    d.text(b1, 18, 14, 250, "Nuevos episodios", "OG_NewHead", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 14, "fill": "#f7f4ef"})
    for idx, (tit, sub, pal) in enumerate([
        ("Señal Nocturna", "T2 · Ep. 04 · Sub ES", ("#2e1a47", "#140f24", "#090710", "#a855f7cc")),
        ("Islas del Sur", "T1 · Ep. 08 · Latino", ("#0f3542", "#0c1f2b", "#070e14", "#38bdf8cc")),
    ]):
        c = d.art_scene(b1, 16, 48 + idx * 108, 258, 96, pal, f"OG_Wide_{idx}", 14, idx)
        d.rect(c, 0, 42, 258, 54, f"OG_WScrim_{idx}", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#00000000"}, {"position": 1, "color": "#0a0907ee"}], "from": [0, 0], "to": [0, 1]}]})
        d.text(c, 12, 54, 180, tit, f"OG_WT_{idx}", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 13, "fill": "#f7f4ef"})
        d.text(c, 12, 72, 180, sub, f"OG_WS_{idx}", {"fontFamily": "Montserrat", "fontStyle": "Medium", "fontSize": 10, "fill": "#c2b9aa"})
        d.ellipse(c, 214, 52, 32, 32, f"OG_WPlay_{idx}", {"fill": "#f8f5ef"})
        d.vector(c, 226, 62, 9, 11, "M0 0 L9 5.5 L0 11 Z", f"OG_WTri_{idx}", {"fill": "#141210"})

    b2 = d.frame(shell, 28, 370, 290, 286, "OG_Continue", {"fill": "#1e1b17b8", "cornerRadius": 20, "stroke": "#ffffff20", "strokeWeight": 1})
    d.text(b2, 18, 14, 250, "Seguir viendo", "OG_CwHead", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 14, "fill": "#f7f4ef"})
    for idx, (tit, sub, pct, pal) in enumerate([
        ("Crónica Orbital", "1h 12m restantes", 0.62, ("#4a2a12", "#1e120a", "#0d0907", "#f59e0bcc")),
        ("Viento del Este", "T1 · Ep. 05 · 24m", 0.38, ("#173832", "#0d1f1c", "#080f0e", "#34d399cc")),
        ("Archivo 1984", "✓ VISTO · Película", 1.0, ("#38212b", "#1a1015", "#0c080a", "#fb7185cc")),
    ]):
        ry = 50 + idx * 74
        d.art_scene(b2, 16, ry, 54, 58, pal, f"OG_CwThumb_{idx}", 10, idx + 1)
        d.text(b2, 82, ry + 6, 152, tit, f"OG_CwT_{idx}", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 12.5, "fill": "#f7f4ef"})
        d.text(b2, 82, ry + 26, 152, sub, f"OG_CwS_{idx}", {"fontFamily": "Montserrat", "fontStyle": "Medium", "fontSize": 10, "fill": "#c2b9aa"})
        d.rect(b2, 82, ry + 46, 148, 4, f"OG_CwBg_{idx}", {"fill": "#ffffff22", "cornerRadius": 2})
        d.rect(b2, 82, ry + 46, int(148 * pct), 4, f"OG_CwFg_{idx}", {"fill": "#34d399" if pct >= 1 else "#f59e0b", "cornerRadius": 2})
        d.ellipse(b2, 240, ry + 14, 30, 30, f"OG_CwBtn_{idx}", {"fill": "#f8f5ef22", "stroke": "#ffffff44", "strokeWeight": 1})
        d.vector(b2, 252, ry + 24, 8, 10, "M0 0 L8 5 L0 10 Z", f"OG_CwTri_{idx}", {"fill": "#f7f4ef"})

    # Right panoramic Hero
    hero = d.art_scene(shell, 338, 78, 784, 314, ("#5a2e0e", "#2b160d", "#0b0907", "#f59e0bee"), "OG_Hero", 24, 0)
    d.rect(hero, 0, 0, 784, 314, "OG_HeroScrim", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#0a0907f0"}, {"position": 0.55, "color": "#0a090788"}, {"position": 1, "color": "#0a090718"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.badge(hero, 28, 24, 118, 26, "DESTACADO", "#f59e0b", "#141008", "Montserrat", 10, 999)
    d.badge(hero, 154, 24, 128, 26, "CIENCIA FICCIÓN", "#ffffff24", "#f7f4ef", "Montserrat", 10, 999, "#ffffff44", 1)
    d.badge(hero, 290, 24, 86, 26, "AUDIO/CC", "#60a5fa33", "#dbeafe", "Montserrat", 10, 999, "#60a5fa88", 1)
    d.text(hero, 28, 120, 480, "Horizonte Cero", "OG_HeroTitle", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 42, "fill": "#f7f4ef"})
    d.text(hero, 28, 178, 440, "Una expedición sonora hacia la última estación orbital antes del eclipse total. Dual Audio Latino / VOSE · Subtítulos ES.", "OG_HeroDesc", {"fontFamily": "Montserrat", "fontStyle": "Regular", "fontSize": 13, "fill": "#e5ddd0"})
    # Focused primary button (double ring white + amber)
    d.rect(hero, 24, 240, 162, 50, "OG_FocusRing", {"fill": "#00000000", "cornerRadius": 25, "stroke": "#f59e0baa", "strokeWeight": 5})
    d.btn(hero, 28, 244, 154, 42, "▶  Reproducir", "#f8f5ef", "#141210", "Montserrat", 13, 999, "#ffffff", 2)
    d.btn(hero, 196, 244, 128, 42, "+ Mi Lista", "#ffffff1c", "#f7f4ef", "Montserrat", 13, 999, "#ffffff44", 1)

    # Bottom 4-up shelf
    d.text(shell, 338, 408, 400, "Recomendado para ti", "OG_ShelfHead", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 18, "fill": "#f7f4ef"})
    d.badge(shell, 1020, 408, 102, 26, "WCAG AA+", "#34d39928", "#bbf7d0", "Montserrat", 10, 999, "#34d39966", 1)
    cards = [
        ("Cielo de Sal", "Drama · 2025", ("#18324c", "#0c1824", "#080c12", "#60a5facc")),
        ("Néon 99", "Cyberpunk", ("#441a4a", "#1e0d24", "#0c0710", "#e879f9cc")),
        ("Bruma Alta", "Misterio", ("#1c3832", "#0f1e1b", "#070e0d", "#34d399cc")),
        ("Fuego Frío", "Thriller", ("#4f2018", "#24100d", "#0e0807", "#fb923ccc")),
    ]
    for i, (tit, sub, pal) in enumerate(cards):
        cx = 338 + i * 200
        card = d.art_scene(shell, cx, 444, 184, 212, pal, f"OG_Card_{i}", 18, i)
        d.rect(card, 0, 108, 184, 104, f"OG_CScrim_{i}", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#00000000"}, {"position": 1, "color": "#0a0907f2"}], "from": [0, 0], "to": [0, 1]}]})
        d.text(card, 12, 158, 122, tit, f"OG_CT_{i}", {"fontFamily": "Montserrat", "fontStyle": "Bold", "fontSize": 13.5, "fill": "#f7f4ef"})
        d.text(card, 12, 178, 122, sub, f"OG_CS_{i}", {"fontFamily": "Montserrat", "fontStyle": "Medium", "fontSize": 10.5, "fill": "#c2b9aa"})
        d.ellipse(card, 142, 166, 30, 30, f"OG_CP_{i}", {"fill": "#f8f5ef"})
        d.vector(card, 153, 176, 9, 10, "M0 0 L9 5 L0 10 Z", f"OG_CTri_{i}", {"fill": "#141210"})

    d.text(art, 112, 704, 1148, "01 · OBSIDIAN GLASS — Dock lateral flotante · Bento 2 columnas · Contraste 18.14:1 · Montserrat", "OG_Meta", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 10, "fill": "#c2b9aa", "textAlign": "center"})


def build_ui_2_editorial(d: DocBuilder):
    """2. Cinema Editorial — Top Horizontal Masthead + Split 44/56 Hero + 2:3 Posters with captions BELOW."""
    art = d.frame(None, 1380, 0, 1280, 720, "UI_02_CinemaEditorial", {"fill": "#0c0e12", "clip": True})
    # Top masthead (NO side rail!)
    top = d.frame(art, 0, 0, 1280, 72, "CE_TopBar", {"fill": "#0f1218", "stroke": "#ffffff18", "strokeWeight": 1})
    d.eclipse_mark(top, 42, 20, 32, "#e6c27a", "#0f1218")
    d.text(top, 84, 21, 170, "ECLIPSE", "CE_Brand", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 24, "fill": "#f5f1e8"})
    nav = ["Inicio", "Cine", "Series", "Doramas", "Live", "Music", "Arcade", "Lista"]
    nx = 300
    for i, item in enumerate(nav):
        act = i == 1
        d.text(top, nx, 26, 72, item, f"CE_Nav_{item}", {"fontFamily": "Noto Sans", "fontStyle": "Bold" if act else "Medium", "fontSize": 14, "fill": "#e6c27a" if act else "#b8b3a8", "textAlign": "center"})
        if act:
            d.rect(top, nx + 16, 52, 40, 2.5, "CE_NavLine", {"fill": "#e6c27a"})
        nx += 76
    d.btn(top, 956, 18, 114, 36, "Buscar", "#191e28", "#f5f1e8", "Noto Sans", 13, 6, "#ffffff2e", 1)
    d.btn(top, 1084, 18, 154, 36, "Perfil · AAA", "#191e28", "#e6c27a", "Noto Sans", 12, 6, "#e6c27a66", 1)

    # Split Hero 44% Editorial Matte / 56% Widescreen Film Still
    hero_wrap = d.frame(art, 42, 92, 1196, 294, "CE_HeroWrap", {"fill": "#141820", "cornerRadius": 8, "stroke": "#ffffff1f", "strokeWeight": 1, "clip": True})
    # Right 56% visual
    st = d.art_scene(hero_wrap, 520, 0, 676, 294, ("#3a2e1f", "#1d1b1f", "#0c0e12", "#e6c27acc"), "CE_HeroStill", 0, 2)
    d.rect(st, 0, 0, 210, 294, "CE_EdgeFade", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#141820ff"}, {"position": 1, "color": "#14182000"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    # Left 44% typography
    d.text(hero_wrap, 36, 32, 440, "SELECCIÓN CURADA  ·  COREA 2025", "CE_Kicker", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 11, "fill": "#e6c27a"})
    d.text(hero_wrap, 36, 62, 456, "La casa de la\nmarea silenciosa", "CE_HeroTitle", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 40, "fill": "#f5f1e8"})
    d.text(hero_wrap, 36, 166, 440, "Dirección pausada, fotografía en 35mm y subtítulos en español sincronizados. Audio Dual Latino / Original.", "CE_HeroDesc", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 14, "fill": "#d4cfc4"})
    d.text(hero_wrap, 36, 212, 440, "132 min  ·  Drama  ·  2.39:1  ·  Sub ES / EN", "CE_HeroMeta", {"fontFamily": "Noto Sans", "fontStyle": "SemiBold", "fontSize": 12, "fill": "#b8b3a8"})
    d.btn(hero_wrap, 36, 240, 168, 40, "▶  Reproducir", "#e6c27a", "#12100a", "Noto Sans", 13, 6)
    d.btn(hero_wrap, 216, 240, 134, 40, "+ Mi Lista", "#00000000", "#f5f1e8", "Noto Sans", 13, 6, "#f5f1e866", 1.5)

    # Shelf Header
    d.text(art, 42, 406, 560, "Catálogo en cartelera", "CE_ShelfH", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 22, "fill": "#f5f1e8"})
    d.badge(art, 1110, 408, 128, 24, "SIN BLUR · 60FPS", "#1d222e", "#e6c27a", "Noto Sans", 9.5, 4, "#e6c27a55", 1)

    # 5 tall 2:3 theatrical posters with clean captions BELOW the art!
    posters = [
        ("Ceniza Verde", "2024 · Drama", ("#18362a", "#0e1c17", "#080d0b", "#7ee0a8bb"), True),
        ("Nieve de Hierro", "2025 · Thriller", ("#1e2940", "#101726", "#090c14", "#93c5fdbb"), False),
        ("Trece Puentes", "2023 · Serie", ("#452126", "#1e1014", "#0c0709", "#fda4afbb"), False),
        ("Sonata en Gris", "2022 · Autor", ("#2b2a2f", "#18181c", "#0c0c10", "#e6c27abb"), False),
        ("Viento Salado", "2025 · Doc", ("#3d2c1b", "#1c150e", "#0c0907", "#fdba74bb"), False),
    ]
    for i, (tit, meta, pal, focused) in enumerate(posters):
        px = 42 + i * 244
        if focused:
            d.rect(art, px - 4, 438, 224, 202, "CE_CardFocus", {"fill": "#00000000", "cornerRadius": 10, "stroke": "#e6c27a", "strokeWeight": 2.5})
        d.art_scene(art, px, 442, 216, 194, pal, f"CE_P_{i}", 6, i + 1)
        # Captions BELOW image — zero overlap!
        d.text(art, px, 646, 216, tit, f"CE_PT_{i}", {"fontFamily": "Liberation Serif", "fontStyle": "Bold", "fontSize": 15, "fill": "#e6c27a" if focused else "#f5f1e8"})
        d.text(art, px, 668, 216, meta, f"CE_PM_{i}", {"fontFamily": "Noto Sans", "fontStyle": "Medium", "fontSize": 11.5, "fill": "#b8b3a8"})

    d.text(art, 42, 700, 1196, "02 · CINEMA EDITORIAL — Barra superior · Hero dividido 44/56 · Títulos fuera del póster · Contraste AAA 17.14:1 · Liberation Serif", "CE_Meta", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 10, "fill": "#b8b3a8", "textAlign": "center"})


def build_ui_3_nordic(d: DocBuilder):
    """3. Nordic Studio — Expanded Labeled Left Sidebar (216px) + Large 10-ft 3-up Landscape Cards."""
    art = d.frame(None, 0, 820, 1280, 720, "UI_03_NordicStudio", {"fill": "#0b1220", "clip": True})
    # Expanded labeled sidebar
    side = d.frame(art, 0, 0, 216, 720, "NS_Sidebar", {"fill": "#0f1a2e", "stroke": "#ffffff14", "strokeWeight": 1})
    d.eclipse_mark(side, 24, 24, 34, "#38bdf8", "#0f1a2e")
    d.text(side, 68, 28, 130, "EclipseTV", "NS_Brand", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 19, "fill": "#f1f5f9"})
    items = [
        ("Inicio", "Hoy", True),
        ("Cine y Series", "HD", False),
        ("TV en Vivo", "LIVE", False),
        ("Música", "MP3", False),
        ("Arcade Retro", "EMU", False),
        ("Mi Lista", "12", False),
        ("Ajustes y UI", "5", False),
    ]
    for i, (lbl, pill, act) in enumerate(items):
        yy = 96 + i * 64 if i < 5 else 156 + i * 64
        row = d.frame(
            side, 16, yy, 184, 52, f"NS_Nav_{lbl}",
            {"fill": "#38bdf822" if act else "#00000000", "cornerRadius": 12, "stroke": "#38bdf8" if act else "#00000000", "strokeWeight": 2.5},
        )
        d.ellipse(row, 14, 17, 18, 18, f"NS_Dot_{i}", {"fill": "#38bdf8" if act else "#64748b"})
        d.text(row, 42, 16, 102, lbl, f"NS_NavT_{i}", {"fontFamily": "Noto Sans", "fontStyle": "Bold" if act else "SemiBold", "fontSize": 14, "fill": "#f1f5f9" if act else "#b6c4d8"})
        d.badge(row, 142, 16, 34, 20, pill, "#38bdf8" if act else "#1e293b", "#061523" if act else "#b6c4d8", "Noto Sans", 8.5, 6)

    # Top bar
    d.text(art, 248, 28, 300, "Buenas noches", "NS_Greet", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 22, "fill": "#f1f5f9"})
    d.btn(art, 748, 22, 134, 42, "Buscar", "#142033", "#f1f5f9", "Noto Sans", 14, 12, "#334155", 1.5)
    d.btn(art, 896, 22, 166, 42, "Filtros  ▾", "#142033", "#f1f5f9", "Noto Sans", 14, 12, "#334155", 1.5)
    d.badge(art, 1076, 28, 168, 30, "10-FT · WCAG AAA", "#38bdf824", "#7dd3fc", "Noto Sans", 11, 10, "#38bdf866", 1.5)

    # Generous rounded Hero
    hero = d.art_scene(art, 248, 84, 996, 276, ("#143b5c", "#0f233b", "#0b1220", "#38bdf8dd"), "NS_Hero", 20, 0)
    d.rect(hero, 0, 0, 996, 276, "NS_HScrim", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#0b1220ee"}, {"position": 0.62, "color": "#0b122070"}, {"position": 1, "color": "#0b122010"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.badge(hero, 32, 26, 152, 28, "CONTINUAR T1 · E4", "#38bdf8", "#061523", "Noto Sans", 11, 8)
    d.text(hero, 32, 82, 620, "Corriente del Norte", "NS_HeroT", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 42, "fill": "#f1f5f9"})
    d.text(hero, 32, 144, 560, "Tipografía amplia y botones grandes (52 px) diseñados para verse con claridad total desde el sofá a 3–4 metros.", "NS_HeroD", {"fontFamily": "Noto Sans", "fontStyle": "Regular", "fontSize": 16, "fill": "#dbeafe"})
    d.btn(hero, 32, 200, 204, 52, "▶  Reanudar ahora", "#38bdf8", "#061523", "Noto Sans", 15, 14)
    d.btn(hero, 252, 200, 174, 52, "Episodios", "#142033e0", "#f1f5f9", "Noto Sans", 15, 14, "#64748b", 1.5)

    # 3-up large landscape cards
    d.text(art, 248, 386, 560, "Para ver hoy en familia", "NS_SH", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 20, "fill": "#f1f5f9"})
    cards = [
        ("Costa de Cristal", "Documental · 48m · HD", 0.52, ("#164e63", "#0c2c3d", "#081726", "#38bdf8cc"), True),
        ("Talleres del Aire", "Serie · T2 · Español", 0.0, ("#1e3a5f", "#102138", "#09111f", "#93c5fdcc"), False),
        ("Puerto Invierno", "Película · Dual CC", 1.0, ("#312e81", "#1a1945", "#0c0e24", "#a5b4fccc"), False),
    ]
    for i, (tit, sub, pct, pal, foc) in enumerate(cards):
        cx = 248 + i * 340
        if foc:
            d.rect(art, cx - 5, 421, 326, 252, "NS_CFoc", {"fill": "#00000000", "cornerRadius": 20, "stroke": "#38bdf8", "strokeWeight": 3.5})
        card = d.frame(art, cx, 426, 316, 242, f"NS_C_{i}", {"fill": "#142033", "cornerRadius": 16, "stroke": "#334155", "strokeWeight": 1, "clip": True})
        d.art_scene(card, 0, 0, 316, 152, pal, f"NS_CA_{i}", 0, i + 1)
        if pct > 0:
            d.rect(card, 0, 146, 316, 6, f"NS_PBg_{i}", {"fill": "#0b1220aa"})
            d.rect(card, 0, 146, int(316 * pct), 6, f"NS_PFg_{i}", {"fill": "#34d399" if pct >= 1 else "#38bdf8"})
        d.text(card, 16, 168, 284, tit, f"NS_CT_{i}", {"fontFamily": "Noto Sans", "fontStyle": "Bold", "fontSize": 18, "fill": "#f1f5f9"})
        d.text(card, 16, 198, 284, ("✓ VISTO · " if pct >= 1 else ("▶ VIENDO · " if pct > 0 else "")) + sub, f"NS_CS_{i}", {"fontFamily": "Noto Sans", "fontStyle": "Medium", "fontSize": 13, "fill": "#b6c4d8"})

    d.text(art, 248, 694, 996, "03 · NORDIC STUDIO — Barra lateral etiquetada · 3-up grandes (52 px) · Contraste AAA 17.09:1 · Noto Sans", "NS_Meta", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 10, "fill": "#b6c4d8", "textAlign": "center"})


def build_ui_4_a11y(d: DocBuilder):
    """4. Acceso Total AAA — Pure OLED Black, Safety Yellow, Bottom Dock, Zero Blur / Motion."""
    art = d.frame(None, 1380, 820, 1280, 720, "UI_04_AccesoTotal", {"fill": "#000000", "clip": True})
    # Top status bar
    top = d.frame(art, 0, 0, 1280, 66, "AA_Top", {"fill": "#000000", "stroke": "#ffffff", "strokeWeight": 1})
    d.eclipse_mark(top, 32, 16, 34, "#ffe600", "#000000")
    d.text(top, 78, 18, 240, "ECLIPSETV", "AA_Brand", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 24, "fill": "#ffffff"})
    d.badge(top, 310, 17, 232, 32, "WCAG 2.2 AAA · 21:1", "#ffe600", "#000000", "DejaVu Sans", 12, 4)
    d.btn(top, 886, 12, 152, 42, "BUSCAR", "#121212", "#ffffff", "DejaVu Sans", 14, 6, "#ffffff", 2)
    d.btn(top, 1054, 12, 194, 42, "CC GRANDE: ON", "#121212", "#ffe600", "DejaVu Sans", 13, 6, "#ffe600", 2)

    # High-contrast bordered Hero
    hero = d.frame(art, 32, 86, 1216, 238, "AA_Hero", {"fill": "#121212", "cornerRadius": 8, "stroke": "#ffffff", "strokeWeight": 2.5})
    d.badge(hero, 28, 24, 186, 30, "▶ VIENDO · 64%", "#ffe600", "#000000", "DejaVu Sans", 12, 4)
    d.badge(hero, 226, 24, 212, 30, "AUDIO: ESPAÑOL LATINO", "#000000", "#ffffff", "DejaVu Sans", 11, 4, "#ffffff", 2)
    d.text(hero, 28, 74, 720, "ÓRBITA DEL SUR", "AA_HT", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 42, "fill": "#ffffff"})
    d.text(hero, 28, 132, 700, "Negro puro OLED sin animaciones ni desenfoque. Foco amarillo sólido y etiquetas con icono + texto aptas para daltonismo.", "AA_HD", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 16, "fill": "#e5e5e5"})
    d.btn(hero, 28, 178, 248, 46, "▶  REANUDAR EP. 04", "#ffe600", "#000000", "DejaVu Sans", 15, 6, "#ffffff", 2)
    d.btn(hero, 294, 178, 206, 46, "≡  AUDIO Y CC", "#000000", "#ffffff", "DejaVu Sans", 15, 6, "#ffffff", 2)
    # Subtitle accessibility preview panel inside hero right
    subbox = d.frame(hero, 780, 38, 408, 164, "AA_SubPreview", {"fill": "#000000", "cornerRadius": 6, "stroke": "#ffe600", "strokeWeight": 2})
    d.text(subbox, 16, 16, 376, "VISTA PREVIA SUBTÍTULOS (CC)", "AA_SubLbl", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 12, "fill": "#ffe600", "textAlign": "center"})
    d.text(subbox, 20, 62, 368, "«Mantendremos la señal\nactiva durante el eclipse.»", "AA_SubTxt", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 22, "fill": "#ffffff", "textAlign": "center"})
    d.text(subbox, 16, 132, 376, "Fondo 100% opaco · 21:1 · Sin parpadeo", "AA_SubInfo", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 11, "fill": "#e5e5e5", "textAlign": "center"})

    # 3 large solid-bordered high-contrast cards
    d.text(art, 32, 344, 600, "ACCESO RÁPIDO · BORDES Y ETIQUETAS EXPLÍCITAS", "AA_SH", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 18, "fill": "#ffffff"})
    cards = [
        ("● EN VIVO", "CANAL 104 · NOTICIAS", "Edición nocturna con subtítulos cerrados", True),
        ("▶ VIENDO", "SERIE · T2 EP. 03", "Ruta de la Niebla · Restan 24 min", False),
        ("✓ VISTO", "PELÍCULA · 2024", "El Último Faro · Audio Dual ES / EN", False),
    ]
    for i, (st, cat, tit, foc) in enumerate(cards):
        cx = 32 + i * 412
        card = d.frame(art, cx, 384, 392, 208, f"AA_C_{i}", {"fill": "#121212", "cornerRadius": 6, "stroke": "#ffe600" if foc else "#ffffff", "strokeWeight": 4 if foc else 2})
        d.badge(card, 20, 20, 140, 32, st, "#ffe600" if foc else "#000000", "#000000" if foc else "#ffffff", "DejaVu Sans", 12, 4, "#ffffff", 2 if not foc else 0)
        d.text(card, 20, 68, 352, cat, f"AA_CC_{i}", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 14, "fill": "#ffe600"})
        d.text(card, 20, 96, 352, tit, f"AA_CT_{i}", {"fontFamily": "DejaVu Sans", "fontStyle": "Bold", "fontSize": 22, "fill": "#ffffff"})
        d.btn(card, 20, 152, 166, 38, "▶  ABRIR", "#ffe600" if foc else "#ffffff", "#000000", "DejaVu Sans", 13, 4)

    # BOTTOM PINNED HORIZONTAL NAVIGATION DOCK
    dock = d.frame(art, 0, 622, 1280, 98, "AA_BottomDock", {"fill": "#000000", "stroke": "#ffffff", "strokeWeight": 2})
    navs = ["INICIO", "CINE", "LIVE", "MUSIC", "ARCADE", "LISTA", "AJUSTES"]
    for i, n in enumerate(navs):
        act = i == 0
        bx = 32 + i * 176
        d.btn(dock, bx, 14, 160, 58, n, "#ffe600" if act else "#121212", "#000000" if act else "#ffffff", "DejaVu Sans", 15, 6, "#ffe600" if act else "#ffffff", 3 if act else 2)
    d.text(dock, 32, 78, 1216, "04 · ACCESO TOTAL AAA — Dock inferior fijo · OLED #000 + Amarillo #FFE600 · Sin movimiento · 21:1 WCAG 2.2 AAA", "AA_Meta", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 10, "fill": "#e5e5e5", "textAlign": "center"})


def build_ui_5_broadcast(d: DocBuilder):
    """5. Broadcast Kinetic — Right Vertical Rail + Sharp 4px Geometry + Offset Hard Shadow Focus."""
    art = d.frame(None, 0, 1640, 1280, 720, "UI_05_BroadcastKinetic", {"fill": "#080a14", "clip": True})
    # Right vertical control rail (96px!)
    rail = d.frame(art, 1184, 0, 96, 720, "BK_RightRail", {"fill": "#101426", "stroke": "#2b3358", "strokeWeight": 2})
    d.eclipse_mark(rail, 29, 20, 38, "#d4f542", "#101426")
    r_items = ["HOME", "CINE", "LIVE", "MÚS", "EMU", "LIST", "CFG"]
    for i, lbl in enumerate(r_items):
        yy = 96 + i * 78 if i < 5 else 142 + i * 78
        act = i == 0
        if act:
            d.rect(rail, 14, yy + 4, 72, 58, "BK_RFocSh", {"fill": "#d4f542", "cornerRadius": 2})
        box = d.frame(rail, 10, yy, 72, 58, f"BK_Nav_{lbl}", {"fill": "#ff6b4a" if act else "#080a14", "cornerRadius": 2, "stroke": "#d4f542" if act else "#2b3358", "strokeWeight": 2})
        d.text(box, 0, 22, 72, lbl, f"BK_NT_{lbl}", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 12, "fill": "#080a14" if act else "#f8fafc", "textAlign": "center"})

    # Top broadcast strip
    strip = d.frame(art, 28, 22, 1128, 52, "BK_Strip", {"fill": "#101426", "cornerRadius": 4, "stroke": "#2b3358", "strokeWeight": 2})
    d.badge(strip, 12, 11, 108, 30, "● ON AIR", "#ff6b4a", "#080a14", "JetBrains Mono", 11, 2)
    d.text(strip, 136, 15, 360, "ECLIPSETV  //  BLOQUE CULTURAL", "BK_LogoT", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 17, "fill": "#f8fafc"})
    d.text(strip, 560, 17, 360, "CH 01  ·  1080P  ·  ES-LAT  ·  SUB CC", "BK_Mono", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11.5, "fill": "#d4f542", "textAlign": "right"})
    d.btn(strip, 946, 8, 170, 36, "BUSCAR [ / ]", "#080a14", "#f8fafc", "JetBrains Mono", 11.5, 2, "#d4f542", 1.5)

    # Sharp Geometric Hero with offset callout
    d.rect(art, 34, 98, 1128, 266, "BK_HeroSh", {"fill": "#d4f542", "cornerRadius": 4})
    hero = d.art_scene(art, 28, 92, 1128, 266, ("#171e42", "#0f142e", "#080a14", "#ff6b4acc"), "BK_Hero", 4, 1)
    d.rect(hero, 0, 0, 1128, 266, "BK_HScrim", {"fills": [{"type": "linearGradient", "stops": [{"position": 0, "color": "#080a14ee"}, {"position": 0.65, "color": "#080a1480"}, {"position": 1, "color": "#080a1420"}], "from": [0, 0.5], "to": [1, 0.5]}]})
    d.rect(hero, 0, 0, 1128, 266, "BK_HBorder", {"fill": "#00000000", "cornerRadius": 4, "stroke": "#d4f542", "strokeWeight": 2.5})
    d.badge(hero, 30, 26, 134, 26, "ESTRENOS 2025", "#d4f542", "#080a14", "JetBrains Mono", 10.5, 2)
    d.badge(hero, 174, 26, 118, 26, "FESTIVAL HD", "#ff6b4a", "#080a14", "JetBrains Mono", 10.5, 2)
    d.text(hero, 30, 82, 700, "PULSO DE METAL", "BK_HT", {"fontFamily": "Montserrat", "fontStyle": "Black", "fontSize": 46, "fill": "#f8fafc"})
    d.text(hero, 30, 146, 560, "Ciclo documental y cine independiente en bloques 16:9 con zócalo de lectura limpia y navegación de alta respuesta.", "BK_HD", {"fontFamily": "Noto Sans", "fontStyle": "Medium", "fontSize": 14, "fill": "#cbd5e1"})
    d.btn(hero, 30, 198, 192, 44, "▶  EMITIR AHORA", "#ff6b4a", "#080a14", "Montserrat", 13, 2, "#080a14", 2)
    d.btn(hero, 236, 198, 156, 44, "+ GUARDAR", "#080a14dd", "#d4f542", "JetBrains Mono", 12, 2, "#d4f542", 2)

    # 4 sharp 16:9 Broadcast cards with solid info footer strips
    d.text(art, 28, 386, 520, "PROGRAMACIÓN DESTACADA", "BK_SH", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 18, "fill": "#f8fafc"})
    d.text(art, 860, 390, 296, "GRID 4×16:9  //  ZERO BLUR", "BK_SR", {"fontFamily": "JetBrains Mono", "fontStyle": "Bold", "fontSize": 11, "fill": "#d4f542", "textAlign": "right"})
    bcards = [
        ("KINETIC 01", "ANTENA SUR", "DOC · 52 MIN · ES", ("#38162b", "#141024", "#080a14", "#ff6b4acc"), True),
        ("KINETIC 02", "HORA CERO", "SERIE · T1 · DUAL", ("#182d4d", "#0e152e", "#080a14", "#38bdf8cc"), False),
        ("KINETIC 03", "SUBSUELO 8", "CINE · 110 MIN · CC", ("#203d22", "#101e1c", "#080a14", "#d4f542cc"), False),
        ("KINETIC 04", "ONDA BRAVA", "LIVE · 24/7 · LAT", ("#452616", "#1d1424", "#080a14", "#fb923ccc"), False),
    ]
    for i, (code, tit, meta, pal, foc) in enumerate(bcards):
        cx = 28 + i * 288
        if foc:
            d.rect(art, cx + 5, 427, 264, 240, "BK_CFocSh", {"fill": "#d4f542", "cornerRadius": 4})
        card = d.frame(art, cx, 422, 264, 240, f"BK_C_{i}", {"fill": "#101426", "cornerRadius": 4, "stroke": "#d4f542" if foc else "#2b3358", "strokeWeight": 2.5 if foc else 1.5, "clip": True})
        d.art_scene(card, 0, 0, 264, 152, pal, f"BK_CA_{i}", 0, i)
        d.badge(card, 10, 10, 96, 22, code, "#080a14ee", "#d4f542", "JetBrains Mono", 9.5, 2, "#d4f542", 1)
        d.rect(card, 0, 152, 264, 2, f"BK_CLine_{i}", {"fill": "#ff6b4a" if foc else "#2b3358"})
        d.text(card, 14, 168, 236, tit, f"BK_CT_{i}", {"fontFamily": "Montserrat", "fontStyle": "ExtraBold", "fontSize": 17, "fill": "#f8fafc"})
        d.text(card, 14, 198, 236, meta, f"BK_CM_{i}", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 11, "fill": "#b8c1dc"})

    d.text(art, 28, 686, 1128, "05 · BROADCAST KINETIC — Rail vertical derecho · Esquinas 4px · Sombra sólida de foco · Contraste AAA 18.87:1 · Montserrat + JetBrains Mono", "BK_Meta", {"fontFamily": "JetBrains Mono", "fontStyle": "Medium", "fontSize": 10, "fill": "#b8c1dc", "textAlign": "center"})


def main():
    d = DocBuilder()
    build_ui_1_obsidian(d)
    build_ui_2_editorial(d)
    build_ui_3_nordic(d)
    build_ui_4_a11y(d)
    build_ui_5_broadcast(d)

    script_path = DESIGN_DIR / "figcraft_5_uis.json"
    fig_path = DESIGN_DIR / "eclipsetv-5-ui-systems.figcraft"
    themes_path = DESIGN_DIR / "themes.json"

    script_path.write_text(json.dumps(d.steps, indent=2, ensure_ascii=False), encoding="utf-8")
    themes_path.write_text(json.dumps({"schemaVersion": 1, "themes": THEMES_META}, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"[FigCraft] Ejecutando {len(d.steps)} comandos...")
    subprocess.run(["figcraft-cli", "run", str(script_path), "--out", str(fig_path)], check=True)

    # Export each individual artboard at crisp 1280x720
    exports = [
        ("UI_01_ObsidianGlass", "obsidian-glass.png"),
        ("UI_02_CinemaEditorial", "cinema-editorial.png"),
        ("UI_03_NordicStudio", "nordic-studio.png"),
        ("UI_04_AccesoTotal", "high-contrast-a11y.png"),
        ("UI_05_BroadcastKinetic", "broadcast-kinetic.png"),
    ]
    for node_name, fname in exports:
        out_png = PREVIEWS_DIR / fname
        subprocess.run(
            ["figcraft-cli", "export", "--node", node_name, "--format", "png", "-o", str(out_png), str(fig_path)],
            check=True,
        )
        print(f"  -> {out_png} ({out_png.stat().st_size:,} bytes)")

    # Print verified contrast table
    print("\n[WCAG 2.1 Verified Contrast Ratios]")
    for t in THEMES_META:
        c = t["contrast"]
        print(f"  {t['id']:20s} text={c['textOnBg']:5.2f}:1 ({c['textLevel']})  muted={c['mutedOnBg']:5.2f}:1 ({c['mutedLevel']})  accent={c['accentOnBg']:5.2f}:1 ({c['accentLevel']})  btn={c['buttonInk']:5.2f}:1 ({c['buttonLevel']})")


if __name__ == "__main__":
    main()
