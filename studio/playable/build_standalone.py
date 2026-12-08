"""Build a 100% self-contained, zero-network offline playable HTML for Math-I Exam Desk.

Usage:
    python3 studio/playable/build_standalone.py
Output:
    studio/playable/math1_exam_desk.html  (double-click in any browser, zero server/CDN needed!)
"""

from __future__ import annotations

import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC_HTML = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "a00ec287-bb17-4bec-a5f5-81918ed3fb48/math1_playable_exam_desk.html"
)
IMG_PATH = ROOT / "studio" / "assets" / "exam_desk_daylight.jpg"
OUT_HTML = ROOT / "studio" / "playable" / "math1_exam_desk.html"

# Complete Tailwind v4 color palette values for the exact tokens used in our desk UI
COLORS: dict[str, str] = {
    "white": "#ffffff",
    "black": "#000000",
    "transparent": "transparent",
    "stone-100": "#f5f5f4",
    "stone-200": "#e7e5e4",
    "stone-300": "#d6d3d1",
    "stone-400": "#a8a29e",
    "stone-500": "#78716c",
    "stone-600": "#57534e",
    "stone-700": "#44403c",
    "stone-800": "#292524",
    "stone-900": "#1c1917",
    "amber-50": "#fffbeb",
    "amber-100": "#fef3c7",
    "amber-200": "#fde68a",
    "amber-300": "#fcd34d",
    "amber-500": "#f59e0b",
    "amber-600": "#d97706",
    "amber-700": "#b45309",
    "amber-800": "#92400e",
    "amber-900": "#78350f",
    "amber-950": "#451a03",
    "emerald-50": "#ecfdf5",
    "emerald-300": "#6ee7b7",
    "emerald-500": "#10b981",
    "emerald-700": "#047857",
    "emerald-800": "#065f46",
    "sky-100": "#e0f2fe",
    "sky-200": "#bae6fd",
    "sky-300": "#7dd3fc",
    "sky-500": "#0ea5e9",
    "sky-800": "#075985",
    "sky-900": "#0c4a6e",
    "red-300": "#fca5a5",
    "red-400": "#f87171",
    "red-700": "#b91c1c",
    "red-800": "#991b1b",
    "red-900": "#7f1d1d",
}


def hex_to_rgba(hex_c: str, alpha: float) -> str:
    h = hex_c.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return f"rgba({r},{g},{b},{alpha:.3f})"


def resolve_color(token: str) -> str | None:
    alpha = None
    if "/" in token:
        base, a_str = token.split("/", 1)
        a_clean = a_str.strip("[]")
        alpha = float(a_clean) if "." in a_clean else float(a_clean) / 100.0
    else:
        base = token
    if base.startswith("[") and base.endswith("]"):
        raw = base[1:-1]
    elif base in COLORS:
        raw = COLORS[base]
    else:
        return None
    if alpha is not None and raw.startswith("#"):
        return hex_to_rgba(raw, alpha)
    return raw


def css_escape(cls: str) -> str:
    return re.sub(r"([^a-zA-Z0-9_-])", r"\\\1", cls)


def spacing(val: str) -> str | None:
    if val == "px":
        return "1px"
    if val.startswith("[") and val.endswith("]"):
        return val[1:-1]
    try:
        return f"{float(val) * 0.25}rem"
    except ValueError:
        return None


def compile_utility(cls: str) -> str | None:
    # Handle variants: hover:, disabled:, sm:, md:
    variant = None
    core = cls
    for prefix in ("hover:", "disabled:", "sm:", "md:"):
        if core.startswith(prefix):
            variant = prefix[:-1]
            core = core[len(prefix):]
            break

    decl = _compile_core(core)
    if not decl:
        return None
    sel = f".{css_escape(cls)}"
    if variant == "hover":
        return f"{sel}:hover {{ {decl} }}"
    if variant == "disabled":
        return f"{sel}:disabled {{ {decl} }}"
    if variant == "sm":
        return f"@media (min-width: 640px) {{ {sel} {{ {decl} }} }}"
    if variant == "md":
        return f"@media (min-width: 768px) {{ {sel} {{ {decl} }} }}"
    return f"{sel} {{ {decl} }}"


def _compile_core(c: str) -> str | None:
    static = {
        "hidden": "display:none;",
        "block": "display:block;",
        "inline-block": "display:inline-block;",
        "flex": "display:flex;",
        "inline-flex": "display:inline-flex;",
        "grid": "display:grid;",
        "flex-col": "flex-direction:column;",
        "flex-wrap": "flex-wrap:wrap;",
        "flex-1": "flex:1 1 0%;",
        "shrink-0": "flex-shrink:0;",
        "items-center": "align-items:center;",
        "items-start": "align-items:flex-start;",
        "items-baseline": "align-items:baseline;",
        "justify-between": "justify-content:space-between;",
        "justify-center": "justify-content:center;",
        "grid-cols-1": "grid-template-columns:repeat(1,minmax(0,1fr));",
        "grid-cols-2": "grid-template-columns:repeat(2,minmax(0,1fr));",
        "grid-cols-3": "grid-template-columns:repeat(3,minmax(0,1fr));",
        "absolute": "position:absolute;",
        "relative": "position:relative;",
        "inset-0": "inset:0;",
        "inset-x-0": "left:0;right:0;",
        "w-full": "width:100%;",
        "h-full": "height:100%;",
        "min-w-0": "min-width:0;",
        "min-h-0": "min-height:0;",
        "mx-auto": "margin-left:auto;margin-right:auto;",
        "overflow-hidden": "overflow:hidden;",
        "overflow-x-auto": "overflow-x:auto;",
        "overflow-y-auto": "overflow-y:auto;",
        "pointer-events-none": "pointer-events:none;",
        "cursor-pointer": "cursor:pointer;",
        "outline-none": "outline:none;",
        "truncate": "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
        "italic": "font-style:italic;",
        "underline": "text-decoration:underline;",
        "border": "border-width:1px;border-style:solid;",
        "border-b": "border-bottom-width:1px;border-bottom-style:solid;",
        "border-b-2": "border-bottom-width:2px;border-bottom-style:solid;",
        "border-t": "border-top-width:1px;border-top-style:solid;",
        "border-r": "border-right-width:1px;border-right-style:solid;",
        "border-dashed": "border-style:dashed;",
        "border-collapse": "border-collapse:collapse;",
        "rounded": "border-radius:0.25rem;",
        "rounded-xs": "border-radius:0.125rem;",
        "rounded-lg": "border-radius:0.5rem;",
        "rounded-xl": "border-radius:0.75rem;",
        "font-normal": "font-weight:400;",
        "font-medium": "font-weight:500;",
        "font-semibold": "font-weight:600;",
        "font-bold": "font-weight:700;",
        "font-mono": "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;",
        "font-sans": "font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;",
        "text-xs": "font-size:0.75rem;line-height:1rem;",
        "text-sm": "font-size:0.875rem;line-height:1.25rem;",
        "text-base": "font-size:1rem;line-height:1.5rem;",
        "text-xl": "font-size:1.25rem;line-height:1.75rem;",
        "text-2xl": "font-size:1.5rem;line-height:2rem;",
        "text-left": "text-align:left;",
        "text-center": "text-align:center;",
        "text-right": "text-align:right;",
        "leading-none": "line-height:1;",
        "leading-tight": "line-height:1.25;",
        "leading-snug": "line-height:1.375;",
        "tracking-wide": "letter-spacing:0.025em;",
        "tracking-wider": "letter-spacing:0.05em;",
        "shadow-lg": "box-shadow:0 10px 15px -3px rgba(0,0,0,0.35);",
        "shadow-2xl": "box-shadow:0 25px 50px -12px rgba(0,0,0,0.6);",
        "backdrop-blur-xs": "backdrop-filter:blur(4px);",
        "backdrop-blur-md": "backdrop-filter:blur(12px);",
        "transition-all": "transition:all 0.2s ease;",
        "transition-colors": "transition:background-color 0.15s,border-color 0.15s,color 0.15s;",
        "duration-300": "transition-duration:300ms;",
        "decoration-2": "text-decoration-thickness:2px;",
        "max-w-3xl": "max-width:48rem;",
        "max-w-4xl": "max-width:56rem;",
        "max-w-5xl": "max-width:64rem;",
    }
    if c in static:
        return static[c]

    if c.startswith("z-"):
        return f"z-index:{c[2:]};"
    if c.startswith("opacity-"):
        return f"opacity:{int(c[8:]) / 100:.2f};"
    if c.startswith("top-"):
        s = spacing(c[4:])
        return f"top:{s};" if s else None
    if c.startswith("bottom-"):
        s = spacing(c[7:])
        return f"bottom:{s};" if s else None
    if c.startswith("left-"):
        s = spacing(c[5:])
        return f"left:{s};" if s else None
    if c.startswith("w-"):
        s = spacing(c[2:])
        return f"width:{s};" if s else None
    if c.startswith("h-"):
        s = spacing(c[2:])
        return f"height:{s};" if s else None
    if c.startswith("max-w-"):
        s = spacing(c[6:])
        return f"max-width:{s};" if s else None
    if c.startswith("max-h-"):
        s = spacing(c[6:])
        return f"max-height:{s};" if s else None
    if c.startswith("gap-x-"):
        s = spacing(c[6:])
        return f"column-gap:{s};" if s else None
    if c.startswith("gap-y-"):
        s = spacing(c[6:])
        return f"row-gap:{s};" if s else None
    if c.startswith("gap-"):
        s = spacing(c[4:])
        return f"gap:{s};" if s else None

    for pfx, props in (
        ("px-", ("padding-left", "padding-right")),
        ("py-", ("padding-top", "padding-bottom")),
        ("pt-", ("padding-top",)),
        ("pb-", ("padding-bottom",)),
        ("pl-", ("padding-left",)),
        ("pr-", ("padding-right",)),
        ("p-", ("padding",)),
        ("mt-", ("margin-top",)),
        ("mb-", ("margin-bottom",)),
        ("ml-", ("margin-left",)),
        ("mr-", ("margin-right",)),
    ):
        if c.startswith(pfx):
            s = spacing(c[len(pfx):])
            if s:
                return "".join(f"{pr}:{s};" for pr in props)

    if c.startswith("space-y-"):
        s = spacing(c[8:])
        if s:
            return None  # Handled separately as child selector
    if c.startswith("leading-[") and c.endswith("]"):
        return f"line-height:{c[9:-1]};"
    if c.startswith("tracking-[") and c.endswith("]"):
        return f"letter-spacing:{c[10:-1]};"
    if c.startswith("text-[") and c.endswith("]") and not c.startswith("text-[#"):
        return f"font-size:{c[6:-1]};"
    if c.startswith("text-"):
        col = resolve_color(c[5:])
        return f"color:{col};" if col else None
    if c.startswith("bg-"):
        col = resolve_color(c[3:])
        return f"background-color:{col};" if col else None
    if c.startswith("border-"):
        col = resolve_color(c[7:])
        return f"border-color:{col};" if col else None
    if c.startswith("accent-"):
        col = resolve_color(c[7:])
        return f"accent-color:{col};" if col else None
    if c.startswith("decoration-"):
        col = resolve_color(c[11:])
        return f"text-decoration-color:{col};" if col else None
    return None


def main() -> None:
    html = SRC_HTML.read_text(encoding="utf-8")
    b64 = base64.b64encode(IMG_PATH.read_bytes()).decode("ascii")
    data_uri = f"data:image/jpeg;base64,{b64}"

    # Collect all utility classes used in HTML + JS template strings
    raw_tokens: set[str] = set()
    for m in re.findall(r'class="([^"]+)"', html):
        for tok in m.split():
            if not any(ch in tok for ch in ("$", "{", "}", "?", "=")):
                raw_tokens.add(tok)
    for quoted in re.findall(r'["\']([a-zA-Z0-9_:\-\[\]#/. ]+)["\']', html):
        if any(p in quoted for p in ("text-", "bg-", "border-", "font-", "opacity-", "underline", "decoration-")):
            for tok in quoted.split():
                if not any(ch in tok for ch in ("$", "{", "}", "?", "=")):
                    raw_tokens.add(tok)

    base_rules = [
        "button { cursor: pointer; font: inherit; color: inherit; background: transparent; border: none; }",
        "select, input { font: inherit; }",
        "table { border-spacing: 0; }",
    ]
    hidden_rules: list[str] = []
    variant_rules: list[str] = []

    for tok in sorted(raw_tokens):
        if tok.startswith("space-y-"):
            s = spacing(tok[8:])
            if s:
                base_rules.append(f".{css_escape(tok)} > * + * {{ margin-top: {s}; }}")
            continue
        r = compile_utility(tok)
        if not r:
            continue
        if tok == "hidden":
            hidden_rules.append(r)
        elif tok.startswith(("hover:", "disabled:", "sm:", "md:")):
            variant_rules.append(r)
        else:
            base_rules.append(r)

    rules = base_rules + hidden_rules + variant_rules
    offline_css = "\n    ".join(rules)

    # Replace external gstatic Tailwind script with 100% offline compiled utility CSS
    html_out = re.sub(
        r'<script src="https://www\.gstatic\.com/antigravity/web/dev/tailwindcss\.min\.js"></script>',
        f"<style id=\"offline-utilities\">\n    {offline_css}\n  </style>",
        html,
    )
    # Embed balanced daylight desk photo as inline Data URI (works offline anywhere!)
    html_out = re.sub(
        r'src="\./exam_desk_daylight\.jpg"\s*onerror="[^"]*"',
        f'src="{data_uri}"',
        html_out,
    )

    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(html_out, encoding="utf-8")
    print(f"Built 100% offline standalone playable HTML: {OUT_HTML} ({OUT_HTML.stat().st_size:,} bytes, {len(rules)} CSS rules)")


if __name__ == "__main__":
    main()
