#!/usr/bin/env python3
"""
Эскизы фирменных вещей MELBUS: форма бригады, скотч, коробка, наклейка, магнитные таблички на бус.
Запуск:  python3 brand/merch/build.py   →  brand/merch/out/*.svg  (+ PNG для просмотра делает tools: см. README)
Логотип берётся из public/brand/*.svg — он настоящий, не перерисованный.
Цвета: графит #10161D, бирюза #14DCD5, глубокая бирюза #077E79, серебро #DCE1E7, сталь #8F9AA7, бумага #F4F6F8.
"""
import re, os, itertools

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'brand', 'merch', 'out')
os.makedirs(OUT, exist_ok=True)

G, T, T2, SV, ST, PAPER, WHITE = '#10161D', '#14DCD5', '#077E79', '#DCE1E7', '#8F9AA7', '#F4F6F8', '#FFFFFF'
CLOTH, SEAM, CLOTH2 = '#161E27', '#34414E', '#1F2933'   # ткань чуть светлее графита, чтобы были видны швы
FONT = "font-family=\"Onest, 'Segoe UI', Arial, sans-serif\""

_n = itertools.count(1)
_src = {}


def _logo_src(kind):
    if kind not in _src:
        s = open(os.path.join(ROOT, 'public', 'brand', kind + '.svg'), encoding='utf-8').read()
        vb = re.search(r'viewBox="([^"]+)"', s).group(1)
        inner = s[s.index('>') + 1: s.rindex('</svg>')]
        _src[kind] = (vb, inner)
    return _src[kind]


def logo(kind, x, y, w, rot=0, op=1, mono=None):
    """Настоящий логотип (melbus-dark / melbus-light / melbus-white / melbus-black / mark-*) шириной w, левый верх в (x, y).
    mono — перекрасить одноцветный вариант (melbus-black / mark-black) в этот цвет."""
    vb, inner = _logo_src(kind)
    if mono:
        inner = inner.replace('#070A0F', mono)
    vx, vy, vw, vh = [float(v) for v in vb.split()]
    h = w * vh / vw
    k = next(_n)
    inner = re.sub(r'id="([^"]+)"', lambda m: f'id="{m.group(1)}_{k}"', inner)
    inner = re.sub(r'url\(#([^)]+)\)', lambda m: f'url(#{m.group(1)}_{k})', inner)
    tr = f' transform="rotate({rot} {x + w / 2:.1f} {y + h / 2:.1f})"' if rot else ''
    o = f' opacity="{op}"' if op != 1 else ''
    return f'<g{tr}{o}><svg x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" viewBox="{vb}">{inner}</svg></g>'


def lh(kind, w):
    vb, _ = _logo_src(kind)
    _, _, vw, vh = [float(v) for v in vb.split()]
    return w * vh / vw


_fonts = {}
_missing = set()


def _font(family, weight):
    """Шрифты сайта (Onest — текст, Unbounded — заголовки): нужный вес из вариативного файла, по наборам знаков."""
    key = (family, weight)
    if key not in _fonts:
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
        out = []
        for part in ('latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'):
            f = TTFont(os.path.join(ROOT, 'public', 'os', 'fonts', f'{family}-{part}-wght-normal.woff2'))
            lo = 200 if family == 'unbounded' else 100
            f = instancer.instantiateVariableFont(f, {'wght': max(lo, min(900, weight))})
            out.append((f.getBestCmap(), f.getGlyphSet(), f['hmtx'], {}))
        _fonts[key] = out
    return _fonts[key]


def _glyph(family, weight, ch):
    from fontTools.pens.svgPathPen import SVGPathPen
    for cmap, gs, hmtx, cache in _font(family, weight):
        gn = cmap.get(ord(ch))
        if gn:
            if gn not in cache:
                pen = SVGPathPen(gs)
                gs[gn].draw(pen)
                cache[gn] = (pen.getCommands(), hmtx[gn][0])
            return cache[gn]
    if ch != ' ':
        _missing.add(ch)
    return ('', 300 if ch == ' ' else 500)


def text_w(s, size=13, weight=400, ls=0, family='onest'):
    return sum(_glyph(family, weight, c)[1] * size / 1000 + ls for c in s) - (ls if s else 0)


def text(x, y, s, size=13, fill=G, weight=400, anchor='start', ls=0, op=1, family='onest'):
    """Текст в кривых (без шрифтов в файле): одинаково выглядит везде и годится в печать."""
    s = str(s)
    w = text_w(s, size, weight, ls, family)
    cx = x - (w / 2 if anchor == 'middle' else w if anchor == 'end' else 0)
    k = size / 1000
    parts = []
    for c in s:
        d, adv = _glyph(family, weight, c)
        if d:
            parts.append(f'<path transform="translate({cx:.2f},{y:.2f}) scale({k:.5f},{-k:.5f})" d="{d}"/>')
        cx += adv * k + ls
    o = f' opacity="{op}"' if op != 1 else ''
    return f'<g fill="{fill}"{o}>' + ''.join(parts) + '</g>'


def head(x, y, s, size=24, fill=G, weight=500, anchor='start', ls=0, op=1):
    return text(x, y, s, size, fill, weight, anchor, ls, op, family='unbounded')


def dim(x1, y1, x2, y2, label, side=1, off=16, col=T2):
    """Размерная линия с засечками и подписью."""
    import math
    dx, dy = x2 - x1, y2 - y1
    L = math.hypot(dx, dy) or 1
    nx, ny = -dy / L * off * side, dx / L * off * side
    ax, ay, bx, by = x1 + nx, y1 + ny, x2 + nx, y2 + ny
    tx, ty = (ax + bx) / 2 + nx * 0.75, (ay + by) / 2 + ny * 0.75 + 4
    t = 5
    ux, uy = -dy / L * t, dx / L * t
    return (f'<g stroke="{col}" stroke-width="1" fill="none">'
            f'<path d="M{x1:.1f},{y1:.1f} L{ax + nx * .25:.1f},{ay + ny * .25:.1f} M{x2:.1f},{y2:.1f} L{bx + nx * .25:.1f},{by + ny * .25:.1f}" stroke-dasharray="2 3" opacity=".7"/>'
            f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f} M{ax - ux:.1f},{ay - uy:.1f} L{ax + ux:.1f},{ay + uy:.1f} M{bx - ux:.1f},{by - uy:.1f} L{bx + ux:.1f},{by + uy:.1f}"/></g>'
            + text(round(tx, 1), round(ty, 1), label, 12, col, 600, 'middle'))


def note(x, y, tx, ty, s, col=G):
    """Выноска: точка на вещи → подпись."""
    anchor = 'start' if tx >= x else 'end'
    ex = tx - 6 if tx >= x else tx + 6
    return (f'<path d="M{x},{y} L{ex},{ty - 4}" stroke="{ST}" stroke-width="1" fill="none"/><circle cx="{x}" cy="{y}" r="3" fill="{T}" stroke="{G}" stroke-width="1"/>'
            + text(tx, ty, s, 12, col, 500, anchor))


def sheet(name, title, sub, body, w=1000, h=660, legend=None):
    lg = ''
    if legend:
        lx = 40
        for col, lab in legend:
            lg += f'<rect x="{lx}" y="{h - 36}" width="14" height="14" rx="2" fill="{col}" stroke="{SV}"/>' + text(lx + 20, h - 24, lab, 12, '#5A6672')
            lx += 34 + text_w(lab, 12)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
           f'<rect width="{w}" height="{h}" fill="{PAPER}"/>'
           f'<rect x="0" y="0" width="6" height="{h}" fill="{T}"/>'
           + head(40, 48, title, 22, G, 500) + text(40, 72, sub, 13, '#5A6672')
           + logo('melbus-light', w - 40 - 150, 26, 150)
           + f'<path d="M40,88 H{w - 40}" stroke="{SV}" stroke-width="1"/>'
           + body + lg + '</svg>')
    open(os.path.join(OUT, name + '.svg'), 'w', encoding='utf-8').write(svg)
    return name


def g(x, y, inner, s=1):
    return f'<g transform="translate({x},{y}) scale({s})">{inner}</g>'


def P(d, fill=CLOTH, stroke=G, sw=1.6, extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round" {extra}/>'


def S(d, col=SEAM, sw=1.2, dash=''):
    da = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"{da}/>'


def view_label(x, y, s):
    return text(x, y, s, 11, ST, 600, 'middle', 1.5)


# ---------------------------------------------------------------- футболка
def tee(back=False, polo=False):
    neck = 'Q200,48 250,30' if back else ('Q200,92 250,30' if not polo else 'L200,84 L250,30')
    body = f'M150,30 {neck} L318,52 L378,118 L332,160 L300,134 L300,392 Q200,404 100,392 L100,134 L68,160 L22,118 L82,52 Z'
    o = P(body)
    o += S('M82,52 Q106,94 100,134') + S('M318,52 Q294,94 300,134')            # проймы
    o += S('M100,380 Q200,392 300,380', dash='3 3')                              # подгибка низа
    o += S('M29,112 L74,154', T, 3) + S('M371,112 L326,154', T, 3)               # бирюзовый кант по краю рукава
    if polo:
        if back:
            o += P('M146,30 Q200,44 254,30 L250,18 Q200,30 150,18 Z', CLOTH2)   # стойка воротника сзади
            o += S('M150,18 Q200,30 250,18', T, 2)
        else:
            o += P('M150,30 L176,18 L200,52 L164,80 Z', CLOTH2) + P('M250,30 L224,18 L200,52 L236,80 Z', CLOTH2)
            o += S('M151,31 L164,79 L199,53', T, 2) + S('M249,31 L236,79 L201,53', T, 2)   # кант по воротнику
            o += P('M192,60 L208,60 L208,150 L192,150 Z', CLOTH2)                # планка
            for by in (84, 108, 132):
                o += f'<circle cx="200" cy="{by}" r="3" fill="{SV}" stroke="{G}" stroke-width=".8"/>'
    else:
        if back:
            o += S('M150,30 Q200,48 250,30', SEAM, 5) + S('M152,33 Q200,51 248,33', T, 1.6)
        else:
            o += S('M150,30 Q200,92 250,30', SEAM, 6) + S('M154,34 Q200,84 246,34', T, 1.6)
            o += S('M150,30 Q200,48 250,30', SEAM, 1.2)
    return o


def marks(items, y0, x0=40, col_w=470, per_col=3):
    """Номера на эскизе + список пояснений под ним. items: [(x, y, текст)]"""
    o = ''
    for i, (x, y, s) in enumerate(items, 1):
        o += f'<circle cx="{x}" cy="{y}" r="9" fill="{T}" stroke="{G}" stroke-width="1.2"/>' + text(x, y + 4, str(i), 11, G, 700, 'middle')
        lx, ly = x0 + ((i - 1) // per_col) * col_w, y0 + ((i - 1) % per_col) * 24
        o += f'<circle cx="{lx + 9}" cy="{ly - 4}" r="9" fill="{T}" stroke="{G}" stroke-width="1.2"/>' + text(lx + 9, ly, str(i), 11, G, 700, 'middle') + text(lx + 26, ly, s, 13, '#2B3642')
    return o


FX, BX = 70, 530          # где стоят вид спереди и вид сзади на листе
LEG = [(CLOTH, 'графит'), (T, 'бирюза #14DCD5'), (WHITE, 'белый')]


def sheet_tee():
    y = 120
    b = g(FX, y, tee() + logo('melbus-dark', 222, 120, 37) + view_label(200, 430, 'ПЕРЕД')) \
        + g(BX, y, tee(True) + logo('melbus-dark', 148, 96, 104) + head(200, 136, 'PRZEPROWADZKI', 7.2, WHITE, 400, 'middle', 2.2, .9) + view_label(200, 430, 'СПИНА'))
    b += dim(FX + 222, y + 120, FX + 259, y + 120, '10 см', -1, 12) + dim(BX + 148, y + 96, BX + 252, y + 96, '28 см', -1, 12)
    b += marks([(FX + 240, y + 150, 'Логотип слева на груди, ширина 10 см'),
                (FX + 52, y + 136, 'Бирюзовый кант 4 мм по краю рукава'),
                (FX + 200, y + 76, 'Бирюзовый кант по горловине'),
                (BX + 272, y + 108, 'Логотип на спине, ширина 28 см, 9 см от воротника'),
                (BX + 200, y + 158, 'Подпись «Przeprowadzki» — по желанию')], 590)
    return sheet('01-futbolka', 'Футболка', 'Графит, хлопок 180–200 г/м² · логотип: DTF-печать или вышивка · 3 шт. на человека', b, h=700, legend=LEG)


def sheet_polo():
    y = 120
    b = g(FX, y, tee(polo=True) + logo('melbus-dark', 222, 124, 37) + view_label(200, 430, 'ПЕРЕД')) \
        + g(BX, y, tee(True, True) + logo('melbus-dark', 148, 96, 104) + view_label(200, 430, 'СПИНА'))
    b += dim(FX + 222, y + 124, FX + 259, y + 124, '10 см', -1, 12) + dim(BX + 148, y + 96, BX + 252, y + 96, '28 см', -1, 12)
    b += marks([(FX + 240, y + 154, 'Логотип вышивкой, ширина 10 см'),
                (FX + 160, y + 62, 'Бирюзовый кант по краю воротника'),
                (FX + 52, y + 136, 'Кант по краю рукава'),
                (BX + 200, y + 150, 'Логотип на спине, 28 см (вышивка или DTF)')], 590)
    return sheet('02-polo', 'Поло', 'Для бригадира и встреч с клиентом · пике 200 г/м² · 1 шт. на человека', b, h=700, legend=LEG)


# ---------------------------------------------------------------- кофта на молнии с капюшоном
def hoodie(back=False, hood=True, vest=False, soft=False):
    if vest:
        body = 'M150,30 Q200,44 250,30 L300,48 Q286,96 300,150 L300,392 Q200,402 100,392 L100,150 Q114,96 100,48 Z'
    else:
        body = 'M150,30 Q200,44 250,30 L318,52 L376,326 L334,336 L300,160 L300,392 Q200,402 100,392 L100,160 L66,336 L24,326 L82,52 Z'
    o = ''
    if hood and not back:
        o += P('M146,34 Q150,-6 200,-8 Q250,-6 254,34 Q200,70 146,34 Z', CLOTH2)
    o += P(body)
    if hood and back:
        o += P('M140,38 Q138,-14 200,-16 Q262,-14 260,38 Q232,96 200,100 Q168,96 140,38 Z', CLOTH2) + S('M200,-16 L200,100', SEAM, 1)
        o += S('M146,40 Q200,112 254,40', T, 1.6)
    if not vest:
        o += S('M82,52 Q106,100 100,160') + S('M318,52 Q294,100 300,160')
        o += P('M24,326 L66,336 L63,352 L21,342 Z', CLOTH2) + P('M376,326 L334,336 L337,352 L379,342 Z', CLOTH2)   # манжеты
        o += S('M25,327 L65,337', T, 2.4) + S('M375,327 L335,337', T, 2.4)
    else:
        o += S('M103,50 Q118,98 103,148', T, 2.4) + S('M297,50 Q282,98 297,148', T, 2.4)                             # кант по пройме
        for yy in (120, 190, 260, 330):                                                                                # стёжка утеплителя
            o += S(f'M103,{yy} Q200,{yy + 8} 297,{yy}', SEAM, 1)
    o += P('M100,378 Q200,390 300,378 L300,392 Q200,402 100,392 Z', CLOTH2)                                            # нижняя резинка
    if not back:
        o += S('M200,44 L200,396', T if soft or vest else SV, 2.2)                                                      # молния
        o += f'<rect x="196" y="60" width="8" height="14" rx="2" fill="{T}" stroke="{G}" stroke-width=".8"/>'
        if soft or vest:
            o += P('M150,30 Q200,44 250,30 L246,10 Q200,22 154,10 Z', CLOTH2)                                           # воротник-стойка
            o += S('M236,150 L278,142', T, 2.2) + f'<rect x="232" y="146" width="7" height="10" rx="2" fill="{T}"/>'     # нагрудный карман на молнии
            o += S('M118,300 L150,270', SEAM, 2) + S('M282,300 L250,270', SEAM, 2)                                      # боковые карманы
        else:
            o += S('M128,300 L170,270 L170,378', SEAM, 1.4) + S('M272,300 L230,270 L230,378', SEAM, 1.4)               # карман-кенгуру
            o += S('M186,40 L182,96', SV, 1.6) + S('M214,40 L218,96', SV, 1.6)                                          # шнурки
    else:
        if soft or vest:
            o += P('M146,30 Q200,44 254,30 L250,10 Q200,22 150,10 Z', CLOTH2)
            o += S('M118,120 Q200,140 282,120', T, 1.6)                                                                # кокетка с кантом
    return o


def sheet_hoodie():
    y = 130
    b = g(FX, y, hoodie() + logo('melbus-dark', 224, 118, 34) + view_label(200, 430, 'ПЕРЕД')) \
        + g(BX, y, hoodie(True) + logo('melbus-dark', 148, 150, 104) + view_label(200, 430, 'СПИНА'))
    b += dim(FX + 224, y + 118, FX + 258, y + 118, '10 см', -1, 12) + dim(BX + 148, y + 150, BX + 252, y + 150, '30 см', -1, 12)
    b += marks([(FX + 240, y + 146, 'Логотип вышивкой, ширина 10 см'),
                (FX + 200, y + 200, 'Молния с бирюзовым бегунком'),
                (FX + 44, y + 300, 'Бирюзовый кант по манжете'),
                (BX + 200, y + 196, 'Логотип на спине, 30 см, под капюшоном'),
                (BX + 200, y + 60, 'Кант по краю капюшона')], 600)
    return sheet('03-kofta', 'Кофта с капюшоном на молнии', 'Графит, футер 280–320 г/м² · 1 шт. на человека', b, h=710, legend=LEG)


def sheet_soft():
    y = 130
    b = g(FX, y, hoodie(hood=False, soft=True) + logo('melbus-dark', 118, 118, 34) + view_label(200, 430, 'ПЕРЕД')) \
        + g(BX, y, hoodie(True, hood=False, soft=True) + logo('melbus-dark', 148, 160, 104) + view_label(200, 430, 'СПИНА'))
    b += dim(FX + 118, y + 118, FX + 152, y + 118, '10 см', -1, 12) + dim(BX + 148, y + 160, BX + 252, y + 160, '30 см', -1, 12)
    b += marks([(FX + 135, y + 146, 'Логотип вышивкой, ширина 10 см'),
                (FX + 262, y + 160, 'Нагрудный карман на бирюзовой молнии'),
                (FX + 200, y + 240, 'Центральная молния бирюзовая'),
                (BX + 200, y + 206, 'Логотип на спине, 30 см'),
                (BX + 200, y + 114, 'Бирюзовый кант по кокетке')], 600)
    return sheet('04-kurtka-softshell', 'Куртка софтшелл', 'Весна и осень, ветер и дождь · графит · 1 шт. на человека', b, h=710, legend=LEG)


def sheet_vest():
    y = 130
    b = g(FX, y, hoodie(hood=False, vest=True) + logo('melbus-dark', 124, 78, 34) + view_label(200, 430, 'ПЕРЕД')) \
        + g(BX, y, hoodie(True, hood=False, vest=True) + logo('melbus-dark', 148, 160, 104) + view_label(200, 430, 'СПИНА'))
    b += dim(FX + 124, y + 78, FX + 158, y + 78, '10 см', -1, 12) + dim(BX + 148, y + 160, BX + 252, y + 160, '30 см', -1, 12)
    b += marks([(FX + 141, y + 104, 'Логотип вышивкой, ширина 10 см'),
                (FX + 108, y + 100, 'Бирюзовый кант по пройме'),
                (FX + 258, y + 160, 'Нагрудный карман на молнии'),
                (BX + 200, y + 206, 'Логотип на спине, 30 см')], 600)
    return sheet('05-zhilet', 'Жилет утеплённый', 'Зима: руки свободны, спина в тепле · графит · 1 шт. на человека', b, h=710, legend=LEG)


# ---------------------------------------------------------------- штаны и шорты
def pants(back=False, short=False):
    yb = 230 if short else 420
    li, ri = (176, 224) if short else (174, 226)
    lo, ro = (104, 296) if short else (100, 300)
    body = f'M118,20 L282,20 L{ro},{yb} L{ri},{yb} L200,150 L{li},{yb} L{lo},{yb} Z'
    o = P(body)
    o += P('M118,20 L282,20 L283,44 L117,44 Z', CLOTH2)                                   # пояс
    for bx in (136, 170, 230, 264):
        o += f'<rect x="{bx - 3}" y="16" width="6" height="32" rx="1" fill="{CLOTH}" stroke="{G}" stroke-width=".8"/>'   # шлёвки
    o += S('M200,44 L200,150')
    if not back:
        o += S('M200,44 Q214,100 200,128', SEAM, 1.2)                                     # гульфик
        o += f'<circle cx="200" cy="32" r="4" fill="{SV}" stroke="{G}" stroke-width=".8"/>'
        o += S('M120,48 Q126,84 150,92', SEAM, 1.4) + S('M280,48 Q274,84 250,92', SEAM, 1.4)   # карманы
        o += P('M240,130 L290,130 L294,204 L236,204 Z', CLOTH2) + S('M240,146 L291,146', T, 2.4)   # карго-карман с кантом
        if not short:
            o += P('M110,250 L170,250 L171,330 L106,330 Z', CLOTH2) + P('M290,250 L230,250 L229,330 L294,330 Z', CLOTH2)   # усиление колен
            o += S(f'M102,{yb - 14} L175,{yb - 14}', SEAM, 1, '3 3') + S(f'M298,{yb - 14} L225,{yb - 14}', SEAM, 1, '3 3')
    else:
        o += S('M117,44 Q200,70 283,44', SEAM, 1.2)                                       # кокетка
        o += P('M130,84 L172,84 L172,128 L151,138 L130,128 Z', CLOTH2) + P('M270,84 L228,84 L228,128 L249,138 L270,128 Z', CLOTH2)
        o += S('M130,96 L172,96', T, 2) + S('M270,96 L228,96', T, 2)
        if not short:
            o += S(f'M102,{yb - 14} L175,{yb - 14}', SEAM, 1, '3 3') + S(f'M298,{yb - 14} L225,{yb - 14}', SEAM, 1, '3 3')
    if short:
        o += S(f'M105,{yb - 12} L177,{yb - 12}', SEAM, 1, '3 3') + S(f'M295,{yb - 12} L223,{yb - 12}', SEAM, 1, '3 3')
    return o


def sheet_pants():
    y = 110
    b = g(FX, y, pants() + logo('melbus-dark', 250, 162, 30) + view_label(200, 448, 'ПЕРЕД')) \
        + g(BX, y, pants(True) + logo('mark-dark', 242, 104, 16) + view_label(200, 448, 'СПИНА'))
    b += dim(FX + 250, y + 176, FX + 280, y + 176, '8 см', 1, 12)
    b += marks([(FX + 304, y + 150, 'Карго-карман с бирюзовым кантом и логотипом 8 см'),
                (FX + 140, y + 290, 'Усиленные колени, внутри карман под наколенник'),
                (FX + 200, y + 34, 'Пояс со шлёвками под ремень'),
                (BX + 286, y + 112, 'Знак на заднем кармане, 4 см'),
                (BX + 151, y + 96, 'Кант по заднему карману')], 610)
    return sheet('06-shtany', 'Штаны рабочие', 'Стрейч, графит · усиленные колени · 2 шт. на человека', b, h=720, legend=LEG)


def sheet_shorts():
    y = 130
    b = g(FX, y, pants(short=True) + logo('melbus-dark', 250, 162, 30) + view_label(200, 266, 'ПЕРЕД')) \
        + g(BX, y, pants(True, short=True) + logo('mark-dark', 242, 104, 16) + view_label(200, 266, 'СПИНА'))
    b += dim(FX + 250, y + 176, FX + 280, y + 176, '8 см', 1, 12)
    b += marks([(FX + 304, y + 150, 'Карго-карман с бирюзовым кантом и логотипом 8 см'),
                (FX + 200, y + 34, 'Пояс со шлёвками под ремень'),
                (BX + 286, y + 112, 'Знак на заднем кармане, 4 см')], 450)
    return sheet('07-shorty', 'Шорты рабочие', 'Лето · стрейч, графит · длина до колена · 1 шт. на человека', b, h=560, legend=LEG)


# ---------------------------------------------------------------- кепка, шапка, перчатки, бахилы
def cap():
    o = P('M96,150 Q96,40 200,40 Q304,40 304,150 Z')
    o += S('M200,40 L200,150') + S('M150,48 Q132,96 134,150') + S('M250,48 Q268,96 266,150')
    o += f'<circle cx="200" cy="40" r="5" fill="{CLOTH2}" stroke="{G}" stroke-width="1"/>'
    o += P('M96,150 Q200,128 304,150 Q322,190 200,198 Q78,190 96,150 Z', CLOTH2)
    o += S('M90,168 Q200,206 310,168', T, 2.4)                                           # кант по краю козырька
    return o


def beanie():
    o = P('M110,150 Q110,30 200,30 Q290,30 290,150 Z')
    for x in range(126, 290, 16):
        o += S(f'M{x},150 Q{x + (200 - x) * .25:.0f},80 {200 + (x - 200) * .25:.0f},34', SEAM, 1)
    o += P('M104,150 L296,150 L296,200 Q200,210 104,200 Z', CLOTH2)
    o += S('M106,152 L294,152', T, 2.4)
    return o


def glove():
    o = ''
    for x, top in ((64, 62), (96, 40), (128, 46), (160, 70)):
        o += P(f'M{x},{top + 14} Q{x},{top} {x + 14},{top} Q{x + 28},{top} {x + 28},{top + 14} L{x + 28},150 L{x},150 Z')
    o += P('M40,150 Q22,118 34,104 Q48,94 60,118 L70,150 Z')                             # большой палец
    o += P('M58,140 L194,140 Q200,200 190,236 L66,236 Q52,200 58,140 Z')
    o += P('M66,236 L190,236 L194,286 L62,286 Z', T, G)                                  # бирюзовая манжета
    o += S('M66,248 L190,248', G, 1, '2 3') + S('M64,274 L192,274', G, 1, '2 3')
    o += f'<path d="M72,150 Q128,176 184,150" fill="none" stroke="{SEAM}" stroke-width="1.2"/>'
    return o


def bootie():
    o = P('M60,60 Q110,44 160,60 L166,150 Q250,158 286,200 Q296,224 270,228 L70,228 Q44,222 50,190 Z')
    o += P('M60,60 Q110,44 160,60 L161,78 Q110,62 59,78 Z', CLOTH2)
    o += S('M59,78 Q110,62 161,78', T, 2.6)                                              # резинка с кантом
    o += P('M62,222 L272,222 Q284,226 270,236 L72,236 Q56,232 62,222 Z', '#0B1016')      # нескользящая подошва
    for x in range(80, 268, 14):
        o += S(f'M{x},226 L{x + 5},234', SEAM, 1)
    return o


def sheet_small():
    b = g(40, 120, cap() + logo('mark-dark', 174, 66, 52) + view_label(200, 232, 'КЕПКА'))
    b += g(360, 110, beanie() + logo('mark-dark', 186, 160, 28) + view_label(200, 240, 'ШАПКА'))
    b += g(650, 96, glove() + logo('mark-white', 112, 180, 30, op=.9) + logo('melbus-black', 92, 256, 70) + view_label(128, 318, 'ПЕРЧАТКИ'), .95)
    b += g(60, 372, bootie() + logo('melbus-dark', 84, 120, 70) + view_label(170, 262, 'БАХИЛЫ ТКАНЕВЫЕ'))
    b += dim(40 + 174, 120 + 66, 40 + 226, 120 + 66, '5 см', -1, 10)
    b += marks([(40 + 274, 120 + 96, 'Кепка: знак вышивкой 5 см спереди'),
                (40 + 322, 120 + 176, 'Бирюзовый кант по краю козырька'),
                (360 + 248, 110 + 176, 'Шапка: знак вышивкой 3 см на отвороте'),
                (650 + 60, 96 + 196, 'Перчатки с покрытием ладони, знак на тыльной стороне'),
                (650 + 172, 96 + 250, 'Бирюзовая манжета с логотипом 5 см'),
                (60 + 196, 372 + 70, 'Бахилы: бирюзовая резинка по верху'),
                (60 + 196, 372 + 138, 'Логотип сбоку, 10 см'),
                (60 + 300, 372 + 230, 'Нескользящая подошва, стирка при 40 °C')], 400, x0=440, col_w=400, per_col=8)
    return sheet('08-kepka-shapka-perchatki-bahily', 'Кепка, шапка, перчатки, бахилы', 'Мелочи, по которым клиент узнаёт бригаду с порога', b, h=690, legend=LEG)


# ---------------------------------------------------------------- скотч
TAPES = {   # вариант: (фон, логотип, знак, перекраска)
    'a': (T, 'melbus-white', 'mark-white', None),          # бирюзовый фон печатается одной краской, логотип остаётся белым
    'b': (T, 'melbus-black', 'mark-black', None),          # бирюзовый фон + графитовый логотип = две краски
    'c': (WHITE, 'melbus-black', 'mark-black', T2),        # белая лента, логотип одной бирюзовой краской
}


def tape_strip(x, y, w, h, variant):
    bg, kind, mark, mono = TAPES[variant]
    o = f'<clipPath id="tp{variant}{y}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath><g clip-path="url(#tp{variant}{y})">'
    o += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{bg}"/>'
    lw = h * 2.9
    step = lw * 1.9
    xx = x + 24
    while xx < x + w + step:
        o += logo(kind, xx, y + (h - lh(kind, lw)) / 2, lw, mono=mono)
        mw = h * .5
        o += logo(mark, xx + lw + (step - lw - mw) / 2, y + (h - lh(mark, mw)) / 2, mw, op=.9, mono=mono)
        xx += step
    o += '</g>' + f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="{SV if bg == WHITE else T2}" stroke-width="1"/>'
    return o, step


def sheet_tape():
    s1, step = tape_strip(40, 136, 920, 84, 'a')
    s2, _ = tape_strip(40, 290, 920, 84, 'b')
    s3, _ = tape_strip(40, 444, 920, 84, 'c')
    b = text(40, 122, 'ВАРИАНТ А — бирюзовая лента, белый логотип · 1 краска (советую)', 12, G, 600, ls=.5) + s1
    b += dim(960, 136, 960, 220, '48 мм', 1, 14)
    b += dim(64, 220, 64 + step, 220, 'повтор рисунка 23 см', 1, 20)
    b += text(40, 276, 'ВАРИАНТ Б — бирюзовая лента, графитовый логотип · 2 краски', 12, G, 600, ls=.5) + s2
    b += text(40, 430, 'ВАРИАНТ В — белая лента, бирюзовый логотип · 1 краска', 12, G, 600, ls=.5) + s3
    b += text(40, 580, 'Что заказывать', 14, G, 600)
    for i, s in enumerate(['Лента полипропиленовая (PP) белая, клей каучуковый (hot-melt), 48 мм × 60–66 м',
                           'Готовой бирюзовой ленты у поставщиков нет: бирюзовый фон печатают краской по белой ленте',
                           'Вариант А: одна краска Pantone 3252 C закрывает фон, логотип остаётся белым — так дешевле всего',
                           'Поставщику отправить файл «skotch-48mm» из папки «В печать» и этот лист, попросить пробный оттиск']):
        b += f'<circle cx="46" cy="{602 + i * 24}" r="3" fill="{T2}"/>' + text(58, 606 + i * 24, s, 13, '#2B3642')
    return sheet('09-skotch', 'Фирменный скотч', 'Упаковочная лента 48 мм с логотипом — три варианта печати', b, h=700)


# ---------------------------------------------------------------- коробка
def box_iso(x, y, s=1.0, two=True):
    # изометрия: ширина 60, глубина 40, высота 40 (см) → 1 см = 4.2 px
    import math
    k = 4.2 * s
    c, sn = math.cos(math.radians(30)), math.sin(math.radians(30))

    def pt(X, Y, Z):
        return (x + (X - Y) * c * k, y + (X + Y) * sn * k - Z * k)
    W, D, H = 60, 40, 40
    A, B, C, D0 = pt(0, D, 0), pt(W, D, 0), pt(W, 0, 0), pt(0, 0, 0)
    A1, B1, C1, D1 = pt(0, D, H), pt(W, D, H), pt(W, 0, H), pt(0, 0, H)
    poly = lambda pts, f: '<polygon points="' + ' '.join(f'{p[0]:.1f},{p[1]:.1f}' for p in pts) + f'" fill="{f}" stroke="{ST}" stroke-width="1.2" stroke-linejoin="round"/>'
    o = poly([A, B, B1, A1], '#FFFFFF') + poly([B, C, C1, B1], '#EEF1F4') + poly([A1, B1, C1, D1], '#F8F9FB')
    # скотч по шву крышки и вниз на торцы
    m0, m1 = pt(0, D / 2, H), pt(W, D / 2, H)
    tw = 2.4
    a0, a1 = pt(0, D / 2 - tw, H), pt(0, D / 2 + tw, H)
    b0, b1 = pt(W, D / 2 - tw, H), pt(W, D / 2 + tw, H)
    e0, e1 = pt(W, D / 2 - tw, H - 9), pt(W, D / 2 + tw, H - 9)
    o += '<polygon points="' + ' '.join(f'{p[0]:.1f},{p[1]:.1f}' for p in [a0, b0, b1, a1]) + f'" fill="{T}"/>'
    o += '<polygon points="' + ' '.join(f'{p[0]:.1f},{p[1]:.1f}' for p in [b0, e0, e1, b1]) + f'" fill="{T}" opacity=".85"/>'
    # логотип на длинной стороне (скошен по изометрии)
    lw = 34 * k
    ox, oy = pt(13, D, 27)
    o += f'<g transform="matrix({c:.4f},{sn:.4f},0,1,{ox:.1f},{oy:.1f})">' + logo('melbus-light' if two else 'melbus-black', 0, 0, lw) + '</g>'
    # наклейка комнаты на торце
    lx, ly = pt(W, D - 7, 30)
    o += f'<g transform="matrix({c:.4f},{-sn:.4f},0,1,{lx:.1f},{ly:.1f})"><rect width="{24 * k * .42:.1f}" height="{14 * k * .42:.1f}" fill="#fff" stroke="{ST}" stroke-width=".8"/><rect width="{5 * k * .42:.1f}" height="{14 * k * .42:.1f}" fill="#F28A1D"/></g>'
    return o, (A, B, C, A1, B1, C1, D1)


def sheet_box():
    bx, pts = box_iso(250, 300, 1.15)
    A, B, C, A1, B1, C1, D1 = pts
    b = bx
    b += dim(A[0], A[1], B[0], B[1], '60 см', -1, 18) + dim(B[0], B[1], C[0], C[1], '40 см', -1, 18) + dim(A[0], A[1], A1[0], A1[1], '40 см', 1, 18)
    # развёртка печати: длинная сторона
    fx, fy, fw, fh = 600, 150, 360, 240
    b += text(fx, fy - 14, 'ПЕЧАТЬ НА ДЛИННОЙ СТОРОНЕ (обе стороны одинаково)', 11, ST, 600, ls=1)
    b += f'<rect x="{fx}" y="{fy}" width="{fw}" height="{fh}" fill="#fff" stroke="{ST}"/>'
    b += logo('melbus-light', fx + 78, fy + 62, 204)
    b += dim(fx + 78, fy + 62 + lh('melbus-light', 204), fx + 282, fy + 62 + lh('melbus-light', 204), '34 см', 1, 14)
    b += dim(fx, fy + fh, fx + fw, fy + fh, '60 см', 1, 16)
    b += dim(fx + fw, fy, fx + fw, fy + fh, '40 см', 1, 16)
    # значки ухода внизу
    ix = fx + 24
    b += f'<g stroke="{G}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">'
    b += f'<path d="M{ix + 8},{fy + 208} V{fy + 184} M{ix + 2},{fy + 192} L{ix + 8},{fy + 184} L{ix + 14},{fy + 192} M{ix + 26},{fy + 208} V{fy + 184} M{ix + 20},{fy + 192} L{ix + 26},{fy + 184} L{ix + 32},{fy + 192} M{ix},{fy + 212} H{ix + 34}"/>'      # вверх
    b += f'<path d="M{ix + 54},{fy + 186} H{ix + 74} Q{ix + 74},{fy + 200} {ix + 64},{fy + 200} Q{ix + 54},{fy + 200} {ix + 54},{fy + 186} M{ix + 64},{fy + 200} V{fy + 210} M{ix + 57},{fy + 212} H{ix + 71}"/></g>'                                        # хрупкое
    b += text(fx + fw - 20, fy + 210, 'max 25 kg', 12, G, 600, 'end')
    b += text(600, 452, 'Что заказывать', 14, G, 600)
    for i, s in enumerate(['Короб клапанный FEFCO 0201, 600×400×400 мм,', 'картон 5-слойный, снаружи белый',
                           'Печать: 2 краски (графит + бирюза)', 'или 1 краска (графит) — дешевле',
                           'Малая для книг и посуды: 400×300×300 мм']):
        b += (f'<circle cx="606" cy="{474 + i * 22}" r="3" fill="{T2}"/>' if i in (0, 2, 4) else '') + text(618, 478 + i * 22, s, 12.5, '#2B3642')
    b += marks([(A1[0] + 150, A1[1] - 62, 'Бирюзовый скотч по шву и на торцы'), (B[0] + 62, B[1] - 150, 'Наклейка комнаты с QR — на торце'), (A[0] + 150, A[1] - 110, 'Логотип на обеих длинных сторонах')], 580, x0=40, col_w=470, per_col=3)
    return sheet('10-korobka', 'Коробка белая с логотипом', 'Основная коробка переезда: 60 × 40 × 40 см, до 25 кг', b, h=690)


# ---------------------------------------------------------------- наклейка комнаты
def qr_fake(x, y, s, n=21, seed=7):
    """Рисунок-заглушка QR для эскиза (настоящие коды печатает Пульт → «Наклейки»)."""
    import random
    r = random.Random(seed)
    c = s / n
    o = f'<rect x="{x}" y="{y}" width="{s}" height="{s}" fill="#fff"/>'
    def finder(fx, fy):
        return (f'<rect x="{x + fx * c:.1f}" y="{y + fy * c:.1f}" width="{7 * c:.1f}" height="{7 * c:.1f}" fill="{G}"/>'
                f'<rect x="{x + (fx + 1) * c:.1f}" y="{y + (fy + 1) * c:.1f}" width="{5 * c:.1f}" height="{5 * c:.1f}" fill="#fff"/>'
                f'<rect x="{x + (fx + 2) * c:.1f}" y="{y + (fy + 2) * c:.1f}" width="{3 * c:.1f}" height="{3 * c:.1f}" fill="{G}"/>')
    for i in range(n):
        for j in range(n):
            if (i < 8 and j < 8) or (i > n - 9 and j < 8) or (i < 8 and j > n - 9):
                continue
            if r.random() < .48:
                o += f'<rect x="{x + i * c:.1f}" y="{y + j * c:.1f}" width="{c + .2:.1f}" height="{c + .2:.1f}" fill="{G}"/>'
    return o + finder(0, 0) + finder(n - 7, 0) + finder(0, n - 7)


def label(x, y, k, col, room, num, code, seed):
    w, h = 99 * k, 57 * k
    o = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{2 * k}" fill="#fff" stroke="{ST}"/>'
    o += f'<path d="M{x + 2 * k},{y} H{x + 15 * k} V{y + h} H{x + 2 * k} Q{x},{y + h} {x},{y + h - 2 * k} V{y + 2 * k} Q{x},{y} {x + 2 * k},{y} Z" fill="{col}"/>'
    o += text(x + 20 * k, y + 13 * k, room, 5.2 * k, G, 600, ls=.3) + head(x + 20 * k, y + 36 * k, num, 17 * k, G, 500)
    o += text(x + 20 * k, y + 50 * k, code, 4.6 * k, '#5A6672', 500, ls=.6)
    o += qr_fake(x + w - 37 * k, y + 6 * k, 32 * k, seed=seed)
    o += logo('melbus-light', x + w - 37 * k, y + 43 * k, 32 * k)
    return o


def sheet_label():
    k = 3.4
    b = label(40, 120, k, '#F28A1D', 'KUCHNIA', '07', 'MB-7F3K2', 3)
    b += dim(40, 120 + 57 * k, 40 + 99 * k, 120 + 57 * k, '99 мм', 1, 16) + dim(40 + 99 * k, 120, 40 + 99 * k, 120 + 57 * k, '57 мм', -1, 22)
    rooms = [('#F28A1D', 'Кухня'), ('#2563EB', 'Спальня'), ('#16A34A', 'Гостиная'), ('#EAB308', 'Детская'), ('#9333EA', 'Ванная'), ('#8B5A2B', 'Кабинет'), ('#DC2626', 'Прихожая'), ('#8F9AA7', 'Другое')]
    b += text(440, 132, 'ЦВЕТА КОМНАТ', 11, ST, 600, ls=1)
    for i, (c, n) in enumerate(rooms):
        cx, cy = 440 + (i % 4) * 136, 150 + (i // 4) * 44
        b += f'<rect x="{cx}" y="{cy}" width="26" height="26" rx="3" fill="{c}"/>' + text(cx + 34, cy + 18, n, 13, G, 500)
    b += text(440, 268, 'Как это работает', 14, G, 600)
    for i, s in enumerate(['Лист A4 = 10 наклеек 99×57 мм (обычные листы самоклеящихся этикеток)',
                           'Печатаются из Пульта, раздел «Наклейки»: у каждой свой код и QR',
                           'Бригада сканирует при упаковке, погрузке и выгрузке — ничего не теряется',
                           'Клиент наводит камеру на QR и видит фото содержимого своей коробки']):
        b += f'<circle cx="446" cy="{290 + i * 24}" r="3" fill="{T2}"/>' + text(458, 294 + i * 24, s, 12.5, '#2B3642')
    return sheet('11-nakleyka', 'Наклейка комнаты с QR', '99 × 57 мм · цветная полоса = комната · номер коробки · код и QR', b, h=420)


# ---------------------------------------------------------------- стартовый комплект: готовые вещи без канта
def plain(fragment):
    """Тот же эскиз без бирюзового канта — так выглядит готовая вещь со склада, на которую наносят только логотип."""
    fragment = re.sub(r'<path d="[^"]*" fill="none" stroke="#14DCD5"[^>]*/>', '', fragment)
    return fragment.replace(f'fill="{T}"', f'fill="{SV}"')


def sheet_kit():
    k = .5
    items = [
        ('Футболка', plain(tee()) + logo('melbus-dark', 222, 120, 37)),
        ('Футболка, спина', plain(tee(True)) + logo('melbus-dark', 148, 96, 104)),
        ('Поло', plain(tee(polo=True)) + logo('melbus-dark', 222, 124, 37)),
        ('Кофта на молнии', plain(hoodie()) + logo('melbus-dark', 224, 118, 34)),
        ('Софтшелл', plain(hoodie(hood=False, soft=True)) + logo('melbus-dark', 118, 118, 34)),
        ('Жилет тёплый', plain(hoodie(hood=False, vest=True)) + logo('melbus-dark', 124, 78, 34)),
        ('Штаны', plain(pants())),
        ('Шорты', plain(pants(short=True))),
        ('Кепка', plain(cap()) + logo('mark-dark', 174, 66, 52)),
        ('Шапка', plain(beanie()) + logo('mark-dark', 186, 160, 28)),
    ]
    b = ''
    for i, (name, frag) in enumerate(items):
        col, row = i % 5, i // 5
        x, y = 44 + col * 224, 118 + row * 290
        dy = 30 if name in ('Кепка', 'Шапка') else 0
        b += g(x, y + dy, frag, k) + text(x + 100, y + 246, name, 13, G, 600, 'middle')
    return sheet('00-komplekt-start', 'Стартовый комплект', 'Готовые вещи графитового цвета со склада + наш логотип. Кант появится при своём пошиве от 30–50 штук на модель', b, w=1180, h=720, legend=[(CLOTH, 'графит'), (T, 'логотип: бирюза и белый')])


# ---------------------------------------------------------------- магнитные таблички на бус
def magnet(x, y, w, h, kind, k):
    """Табличка на графитовом фоне. k — пикселей в 1 см. kind: door | side | rear | phone"""
    r = 2 * k
    o = f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r:.1f}" fill="{G}"/>'
    if kind == 'phone':
        o += f'<rect x="{x + 1.2 * k:.1f}" y="{y + 1.2 * k:.1f}" width="{w - 2.4 * k:.1f}" height="{h - 2.4 * k:.1f}" rx="{r * .6:.1f}" fill="none" stroke="{T}" stroke-width="{max(.6, .18 * k):.2f}" stroke-dasharray="{1.2 * k:.1f} {1.2 * k:.1f}" opacity=".7"/>'
        o += head(x + w / 2, y + h / 2 + 2.3 * k, 'TELEFON  ·  STRONA', 6.4 * k, WHITE, 400, 'middle', .5 * k, .55)
        return o
    lw = w * (.70 if kind == 'side' else .74)
    lhh = lh('melbus-dark', lw)
    th = lhh * (.30 if kind == 'side' else .32)                         # высота букв подписи
    gap = lhh * .42
    top = y + (h - (lhh + gap + th)) / 2
    o += logo('melbus-dark', x + (w - lw) / 2, top, lw)
    o += head(x + w / 2, top + lhh + gap + th, 'PRZEPROWADZKI', th * 1.36, WHITE, 400, 'middle', th * .34, .95)
    o += f'<rect x="{x + (w - lw) / 2:.1f}" y="{y + h - 1.6 * k:.1f}" width="{lw:.1f}" height="{.5 * k:.2f}" fill="{T}"/>'
    return o


def van_side(X0, Y0, k, left=False):
    """Fiat Ducato L3H2 сбоку, 1 см = k px. Длина 600 см, высота 252 см, оси на 95 и 498 см."""
    def V(x, hgt):
        xx = (600 - x) if left else x
        return X0 + xx * k, Y0 - hgt * k

    def pts(lst):
        return ' '.join(f'{V(x, hh)[0]:.1f},{V(x, hh)[1]:.1f}' for x, hh in lst)

    def rect(x1, h1, x2, h2, **kw):
        ax, ay = V(x1, h2)
        bx, by = V(x2, h1)
        x, w = min(ax, bx), abs(bx - ax)
        at = ' '.join(f'{a.replace("_", "-")}="{v}"' for a, v in kw.items())
        return f'<rect x="{x:.1f}" y="{ay:.1f}" width="{w:.1f}" height="{by - ay:.1f}" {at}/>'
    body = [(4, 34), (0, 62), (6, 96), (72, 128), (150, 236), (196, 250), (590, 252), (598, 244), (600, 70), (597, 34)]
    o = f'<polygon points="{pts(body)}" fill="#FFFFFF" stroke="{ST}" stroke-width="1.4" stroke-linejoin="round"/>'
    o += f'<polygon points="{pts([(4, 34), (0, 62), (3, 70), (108, 70), (108, 34)])}" fill="#2B3642"/>'                      # передний бампер
    o += rect(108, 62, 596, 84, fill='#2B3642')                                                                               # пластиковая полоса
    o += rect(108, 34, 598, 62, fill='#E7EBEF')
    o += f'<polygon points="{pts([(84, 134), (152, 228), (214, 228), (214, 134)])}" fill="#C9D3DC" stroke="{ST}" stroke-width="1"/>'   # стекло кабины
    for x in (108, 220, 228, 378, 594):                                                                                       # стыки дверей
        ax, ay = V(x, 84 if x != 108 else 62)
        bx, by = V(x, 246)
        o += f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" stroke="{SV}" stroke-width="1.2"/>'
    ax, ay = V(108, 122)
    bx, by = V(594, 122)
    o += f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" stroke="{SV}" stroke-width="1.2"/>'                               # поясная линия
    for x1, x2 in ((234, 372), (386, 480), (488, 586)):                                                                       # выштамповки под окна
        o += rect(x1, 130, x2, 197, rx=6 * k, fill='#F7F9FB', stroke=SV, stroke_width=1.2)
    if not left:
        o += rect(372, 118, 520, 122, fill=ST, opacity='.7')                                                                  # рельс сдвижной двери
    for x in (200, 240):                                                                                                      # ручки
        o += rect(x, 112, x + 12, 117, rx=2, fill=ST)
    o += rect(592, 110, 600, 190, fill='#C0392B', opacity='.75')                                                              # задний фонарь
    o += rect(0, 100, 10, 112, fill='#F2C94C', opacity='.8')
    for ax_ in (95, 498):
        cx, cy = V(ax_, 37)
        o += f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{46 * k:.1f}" fill="{PAPER}" stroke="{SV}" stroke-width="1"/>'
        o += f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{37 * k:.1f}" fill="{G}"/><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{20 * k:.1f}" fill="{SV}"/><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{6 * k:.1f}" fill="{ST}"/>'
    gx, gy = V(0, 0)
    o += f'<path d="M{X0 - 20:.1f},{gy:.1f} H{X0 + 600 * k + 20:.1f}" stroke="{SV}" stroke-width="1.5"/>'
    return o, V


def van_rear(X0, Y0, k):
    def V(x, hgt):
        return X0 + x * k, Y0 - hgt * k

    def rect(x1, h1, x2, h2, **kw):
        ax, ay = V(x1, h2)
        bx, by = V(x2, h1)
        at = ' '.join(f'{a.replace("_", "-")}="{v}"' for a, v in kw.items())
        return f'<rect x="{ax:.1f}" y="{ay:.1f}" width="{bx - ax:.1f}" height="{by - ay:.1f}" {at}/>'
    o = rect(0, 40, 205, 252, rx=10 * k, fill='#FFFFFF', stroke=ST, stroke_width=1.4)
    o += rect(2, 34, 203, 62, rx=4, fill='#2B3642')
    o += rect(0, 100, 12, 190, fill='#C0392B', opacity='.75') + rect(193, 100, 205, 190, fill='#C0392B', opacity='.75')
    ax, ay = V(102.5, 62)
    bx, by = V(102.5, 246)
    o += f'<path d="M{ax:.1f},{ay:.1f} L{bx:.1f},{by:.1f}" stroke="{SV}" stroke-width="1.4"/>'
    for x1 in (16, 106):
        o += rect(x1, 130, x1 + 83, 197, rx=6 * k, fill='#F7F9FB', stroke=SV, stroke_width=1.2)
    o += rect(30, 76, 82, 88, rx=2, fill='#FFFFFF', stroke=ST, stroke_width=1)                                               # место под номер
    o += rect(108, 104, 122, 109, rx=2, fill=ST)
    for cx_ in (22, 183):
        cx, cy = V(cx_, 34)
        o += f'<rect x="{cx - 12 * k:.1f}" y="{cy - 4 * k:.1f}" width="{24 * k:.1f}" height="{34 * k + 4 * k:.1f}" rx="4" fill="{G}"/>'
    gx, gy = V(0, 0)
    o += f'<path d="M{X0 - 16:.1f},{gy:.1f} H{X0 + 205 * k + 16:.1f}" stroke="{SV}" stroke-width="1.5"/>'
    return o, V


def sheet_van():
    k = 1.22
    side, V = van_side(60, 470, k)
    b = text(60, 122, 'ПРАВЫЙ БОРТ (со сдвижной дверью)', 11, ST, 600, ls=1) + side
    # магниты на борту: передняя дверь 60×40, сдвижная дверь 120×50
    x, y = V(128, 118)
    b += magnet(x, y, 60 * k, 30 * k, 'door', k)
    x, y = V(243, 189)
    b += magnet(x, y, 120 * k, 50 * k, 'side', k)
    b += text(V(158, 0)[0], V(0, 96)[1] + 30, '60 × 30 см', 12, T2, 600, 'middle')
    b += dim(V(243, 139)[0], V(243, 139)[1], V(363, 139)[0], V(363, 139)[1], '120×50 см', 1, 10)
    rear, R = van_rear(60 + 600 * k + 40, 470, k)
    b += text(60 + 600 * k + 40, 122, 'СЗАДИ', 11, ST, 600, ls=1) + rear
    for x1 in (27.5, 117.5):
        x, y = R(x1, 184)
        b += magnet(x, y, 60 * k, 40 * k, 'rear', k)
    b += dim(V(0, 0)[0], V(0, 0)[1], V(600, 0)[0], V(600, 0)[1], 'длина 5,998 м', 1, 22, ST)
    # таблички крупно
    y0 = 560
    b += text(60, y0 - 16, 'ТАБЛИЧКИ (все — магнитная плёнка 0,7–0,8 мм, скруглённые углы R 2 см, ламинат)', 11, ST, 600, ls=1)
    kk = 2.3
    cap = lambda x, yy, a, b_: text(x, yy + 20, a, 12.5, '#2B3642', 600) + text(x, yy + 38, b_, 12.5, '#5A6672')
    x1, x2, x3, x4 = 60, 60 + 60 * kk + 36, 60 + 120 * kk + 72, 60 + 240 * kk + 108
    b += magnet(x1, y0, 60 * kk, 30 * kk, 'door', kk) + cap(x1, y0 + 50 * kk, 'Двери кабины', '60 × 30 см · 2 шт.')
    b += magnet(x2, y0, 60 * kk, 40 * kk, 'rear', kk) + cap(x2, y0 + 50 * kk, 'Задние двери', '60 × 40 см · 2 шт.')
    b += magnet(x3, y0, 120 * kk, 50 * kk, 'side', kk) + cap(x3, y0 + 50 * kk, 'Борта: сдвижная дверь и панель слева за кабиной', '120 × 50 см · 2 шт.')
    b += magnet(x4, y0, 100 * kk, 15 * kk, 'phone', kk) + cap(x4, y0 + 15 * kk, 'Полоса с телефоном и сайтом', '100 × 15 см · закажем, когда будет номер')
    rules = ['Только на ровный металл: целиком внутри выштамповки или целиком на гладкой полосе — не через рёбра и стыки дверей',
             'Перед заказом приложить к бусу картонный шаблон и проверить магнитом холодильника, что под ним сталь, а не шпаклёвка',
             'Снимать перед мойкой и минимум раз в неделю, протирать бус и табличку насухо, хранить ровно (не скручивать)',
             'Первый заказ — один комплект на пробу: 2–3 недели езды, в том числе по трассе и в мороз']
    for i, t_ in enumerate(rules):
        b += f'<circle cx="66" cy="{y0 + 50 * kk + 76 + i * 24:.0f}" r="3" fill="{T2}"/>' + text(78, y0 + 50 * kk + 80 + i * 24, t_, 12.5, '#2B3642')
    return sheet('12-magnity-na-bus', 'Магнитные таблички на бус', 'Fiat Ducato L3H2 · съёмные: поставил на переезд — снял после · комплект 6 шт., около 2 м²', b, w=1180, h=y0 + 50 * kk + 184)


def print_files():
    """Файлы «в печать» в настоящем размере (1 единица = 1 мм), всё в кривых."""
    PR = os.path.join(ROOT, 'brand', 'merch', 'print')
    os.makedirs(PR, exist_ok=True)

    def save(name, w, h, body, note_=''):
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" viewBox="0 0 {w} {h}">{body}</svg>'
        open(os.path.join(PR, name + '.svg'), 'w', encoding='utf-8').write(svg)
        return (name, w, h, note_)
    out = []
    for kind, w, h, name in (('door', 600, 300, 'magnit-dver-kabiny-600x300mm'), ('rear', 600, 400, 'magnit-zadnyaya-dver-600x400mm'), ('side', 1200, 500, 'magnit-bort-1200x500mm'), ('phone', 1000, 150, 'magnit-polosa-1000x150mm-zagotovka')):
        out.append(save(name, w, h, magnet(0, 0, w, h, kind, 10), 'магнитная плёнка, скруглить углы R 20 мм'))
    # скотч: один повтор рисунка 264 × 48 мм, три варианта
    for var, name in (('a', 'A-biryuzovyi-fon-belyi-logotip-1-kraska'), ('b', 'B-biryuzovyi-fon-grafitovyi-logotip-2-kraski'), ('c', 'V-belaya-lenta-biryuzovyi-logotip-1-kraska')):
        bg, kind, mark, mono = TAPES[var]
        lw = 139.0
        body = f'<rect width="264" height="48" fill="{bg}"/>' + logo(kind, 12, (48 - lh(kind, lw)) / 2, lw, mono=mono) + logo(mark, 12 + lw + (264 - 12 - lw - 24) / 2 - 6, (48 - lh(mark, 24)) / 2, 24, op=.9, mono=mono)
        out.append(save(f'skotch-48mm-povtor-264mm-{name}', 264, 48, body, 'один повтор рисунка; лента 48 мм'))
    # коробка: печать на длинной стороне 600 × 400 мм
    for var, kind in (('2-kraski', 'melbus-light'), ('1-kraska', 'melbus-black')):
        body = '<rect width="600" height="400" fill="#FFFFFF"/>' + logo(kind, 130, 105, 340)
        body += f'<g stroke="{G}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M52,350 V312 M43,324 L52,312 L61,324 M80,350 V312 M71,324 L80,312 L89,324 M40,356 H92"/><path d="M122,314 H154 Q154,336 138,336 Q122,336 122,314 M138,336 V352 M127,356 H149"/></g>'
        body += text(560, 354, 'max 25 kg', 20, G, 600, 'end')
        out.append(save(f'korobka-600x400mm-{var}', 600, 400, body, 'печать на двух длинных сторонах короба 600×400×400'))
    # логотип для нанесения на одежду
    for kind, w, name in (('melbus-dark', 100, 'logo-grud-100mm-na-temnoe'), ('melbus-dark', 280, 'logo-spina-280mm-na-temnoe'), ('melbus-white', 100, 'logo-grud-100mm-belyi-odnocvet'), ('mark-dark', 50, 'znak-kepka-50mm')):
        h = round(lh(kind, w), 1)
        out.append(save(name, w, h, logo(kind, 0, 0, w), 'для вышивки / DTF; фон прозрачный'))
    return out


if __name__ == '__main__':
    made = [sheet_kit(), sheet_tee(), sheet_polo(), sheet_hoodie(), sheet_soft(), sheet_vest(), sheet_pants(), sheet_shorts(), sheet_small(), sheet_tape(), sheet_box(), sheet_label(), sheet_van()]
    print('\n'.join(made))
    for n, w, h, t_ in print_files():
        print(f'print/{n}.svg  {w}×{h} мм  {t_}')
    if _missing:
        print('НЕТ ЗНАКОВ В ШРИФТЕ:', ' '.join(sorted(_missing)))
