#!/usr/bin/env python3
"""Статичная OG-картинка 1200×630 (ФТ-25.3) в стиле «Пульт». Без секретов: вместо пароля — точки.

Запуск из корня репозитория (нужен Pillow и установленные npm-зависимости со шрифтами):
    python3 scripts/gen-og-image.py frontend/public/og-image.png
Шрифты Tektur/Onest — SIL OFL 1.1 (THIRD_PARTY_LICENSES.md).
"""
import re
import sys

from PIL import Image, ImageDraw, ImageFont

FS = 'node_modules/@fontsource'
W, H = 1200, 630
BG, PLATE, EDGE, TEXT, MUTED, OR, LCD, LCDT = (
    '#d9d5ca', '#ede9df', '#b5af9f', '#1d1c19', '#57534a', '#ff5b14', '#1c1b18', '#f6f1e6',
)


def font(family, weight, script, size):
    return ImageFont.truetype(f'{FS}/{family}/files/{family}-{script}-{weight}-normal.woff2', size)


def draw_mixed(d, xy, text, family, weight, size, fill):
    """Кириллические и латинские подмножества шрифта лежат в разных файлах — рисуем по частям."""
    x, y = xy
    for run in re.findall(r'[\u0400-\u04FF]+|[^\u0400-\u04FF]+', text):
        f = font(family, weight, 'cyrillic' if re.match(r'[\u0400-\u04FF]', run) else 'latin', size)
        d.text((x, y), run, font=f, fill=fill)
        x += d.textlength(run, font=f)
    return x


def main(out):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((40, 40, W - 40, H - 40), radius=28, fill=PLATE, outline=EDGE, width=3)
    d.rounded_rectangle((84, 84, 132, 132), radius=10, fill=OR)
    draw_mixed(d, (152, 82), 'Генератор паролей', 'tektur', 700, 46, TEXT)
    draw_mixed(d, (84, 180), 'Пароли, фразы и PIN —', 'tektur', 700, 64, TEXT)
    draw_mixed(d, (84, 258), 'генерация в браузере', 'tektur', 700, 64, TEXT)
    d.rounded_rectangle((84, 372, W - 84, 472), radius=16, fill=LCD)
    dots = '•' * 20
    f = font('tektur', 700, 'latin', 56)
    d.text((120, 388), dots, font=f, fill=LCDT)
    d.text((W - 300, 402), '128 bit', font=font('tektur', 700, 'latin', 40), fill=OR)
    draw_mixed(d, (84, 512), 'Password generator · passphrases · PIN · open source', 'onest', 400, 30, MUTED)
    img.save(out, 'PNG', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'frontend/public/og-image.png')
