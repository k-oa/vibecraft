#!/usr/bin/env python3
"""Builds client/ui/fonts/pixel.woff2 from pixelfont.txt (one letter per line: the sign, a space, its rows from the top, '/' between rows, '#' = dot).
Rows 1-7 stand on the line, 8 and 9 hang below it. One dot is a tenth of the font size: 20px = dots of 2 css px, like the pictures of blocks.
    pip install fonttools brotli && python3 tools/dev/pixelfont.py"""
import os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
here = os.path.dirname(os.path.abspath(__file__)); U = 100
rows = {}
for l in open(here + '/pixelfont.txt', encoding='utf8'):
    l = l.rstrip('\n')
    if l: rows[l[0]] = l[2:].split('/')
def draw(r):
    p = TTGlyphPen(None)
    for y, row in enumerate(r):
        x = 0
        while x < len(row):
            if row[x] != '#': x += 1; continue
            e = x
            while e < len(row) and row[e] == '#': e += 1
            a, b, t, d = x * U, e * U, (7 - y) * U, (6 - y) * U
            p.moveTo((a, d)); p.lineTo((a, t)); p.lineTo((b, t)); p.lineTo((b, d)); p.closePath(); x = e
    return p.glyph()
order, cmap, gl, hm = ['.notdef', 'space', 'nbsp'], {32: 'space', 160: 'nbsp'}, {}, {}
box = ['####', '#..#', '#..#', '#..#', '#..#', '#..#', '####']
gl['.notdef'], hm['.notdef'] = draw(box), (5 * U, 0)
for n in ('space', 'nbsp'): gl[n], hm[n] = draw([]), (3 * U, 0)
for ch, r in rows.items():
    n = 'u%04X' % ord(ch); order.append(n); cmap[ord(ch)] = n; g = gl[n] = draw(r); w = max(map(len, r))
    first = min((q.index('#') for q in r if '#' in q), default=0); hm[n] = ((w + 1) * U, first * U)
f = FontBuilder(10 * U, isTTF=True); f.setupGlyphOrder(order); f.setupCharacterMap(cmap); f.setupGlyf(gl); f.setupHorizontalMetrics(hm)
f.setupHorizontalHeader(ascent=800, descent=-200); f.setupNameTable({'familyName': 'VibeCraft Pixel', 'styleName': 'Regular'})
f.setupOS2(sTypoAscender=800, sTypoDescender=-200, sTypoLineGap=0, usWinAscent=800, usWinDescent=200, sxHeight=500, sCapHeight=700); f.setupPost(); f.font.flavor = 'woff2'
out = here + '/../../client/ui/fonts/pixel.woff2'; f.save(out); print(len(rows), 'letters,', os.path.getsize(out), 'bytes')
