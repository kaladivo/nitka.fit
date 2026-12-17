"""Run python3 scripts/setup-video/render.py with Pillow, FFmpeg (libx264)
and the tracker's dependencies installed. No browser session is required.
"""
import json
import subprocess
from math import sin, pi
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

root = Path(__file__).resolve().parents[2]
public = root / 'tracker/public'
modules = root / 'tracker/node_modules'
feather = modules / '@expo/vector-icons/build/vendor/react-native-vector-icons'
glyphs = json.loads((feather / 'glyphmaps/Feather.json').read_text())
fonts = {
    'title': modules / '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2',
    'body': modules / '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    'icon': feather / 'Fonts/Feather.ttf',
}
mark = Image.open(root / 'assets/brand/split-app.webp')
tile = Image.open(root / 'assets/brand/split-app-icon.png')
size = (960, 720)
ink, stone, muted, accent = '#191B1B', '#F3F3EF', '#62655F', '#FF4D23'
fps, seconds = 30, 17


def text(x, y, value, px, weight=600, color=ink, face='body', align='l'):
    font = ImageFont.truetype(fonts[face], px)
    if face == 'body':
        font.set_variation_by_axes([weight])
    draw.text((x, y), value, font=font, fill=color, anchor=align + 'm')


def icon(x, y, name, px=48, color=ink):
    text(x, y, chr(glyphs[name]), px, face='icon', color=color, align='m')


def logo(x, y, px=86, app=False):
    image = (tile if app else mark).convert('RGBA').resize((px, px), Image.Resampling.LANCZOS)
    if app:
        mask = Image.new('L', image.size)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, px, px), px // 4, fill=255)
        image.putalpha(mask)
    canvas.paste(image, (x, y - px // 2), image)


def button(y, label, left=96, fill=accent):
    draw.rounded_rectangle((left, y - 59, 864, y + 59), 27 if fill == accent else 59, fill)
    text((left + 864) // 2, y - 1, label, 46, color=ink if fill == accent else 'white', align='m')


def screen(step, heading, address='app.nitka.fit'):
    global draw, canvas
    canvas = Image.new('RGB', size, ink)
    draw = ImageDraw.Draw(canvas)
    text(44, 75, f'0{step}', 76, face='title', color=accent)
    text(152, 75, heading, 72, face='title', color=stone)
    draw.rounded_rectangle((40, 160, 920, 648), 36, stone if address == 'app.nitka.fit' else 'white')
    for x in (94, 127, 160):
        draw.ellipse((x - 10, 198, x + 10, 218), '#C9CAC7')
    text(506, 206, address, 36, 500, muted, align='m')
    draw.line((40, 254, 920, 254), '#DADCD8', 3)
    return canvas


def download(done=False):
    image = screen(1, 'GET THE PLUGIN')
    logo(93, 338)
    text(209, 330, 'CONNECTIONS', 74, face='title')
    if done:
        icon(250, 461, 'check-circle', 52)
        text(302, 457, 'nitka-plugin.zip', 47)
    else:
        draw.rounded_rectangle((96, 402, 864, 520), 27, accent)
        icon(151, 461, 'download', 52)
        text(202, 459, 'Download ChatGPT plugin', 45)
    text(99, 580, 'Open ChatGPT Plugins', 44)
    icon(622, 581, 'external-link', 42)
    return image


def plugins():
    image = screen(2, 'ADD THE ZIP IN CHATGPT', 'chatgpt.com/plugins')
    text(97, 363, 'Plugins', 72, 650)
    button(521, 'Add ZIP file', fill=ink)
    icon(306, 522, 'plus', 52, 'white')
    return image


def choose(selected=False):
    image = screen(2, 'CHOOSE THE FILE', 'Downloads')
    if selected:
        draw.rounded_rectangle((85, 299, 876, 424), 22, '#E0EBFF')
        icon(803, 362, 'check', 53, '#165CC3')
    icon(153, 362, 'archive', 58)
    text(215, 358, 'nitka-plugin.zip', 51)
    button(535, 'Open', left=539, fill='#1666D4' if selected else '#9A9D9F')
    return image


def setup(install):
    image = screen(3, 'INSTALL IF PROMPTED' if install else 'CONNECT IF ASKED', 'chatgpt.com/plugins')
    logo(94, 371, 125, app=True)
    text(254, 331, 'Nitka', 60, 650)
    text(254, 406, 'Plan and log your training', 42, 450, muted)
    button(532, 'Install plugin' if install else 'Connect', fill=ink)
    return image


def approve():
    image = screen(4, 'REVIEW ACCESS')
    logo(94, 343)
    text(209, 334, 'CONNECT CHATGPT?', 72, face='title')
    text(96, 442, 'Read and change your entire record', 43)
    button(549, 'Allow ChatGPT')
    return image


def connected():
    image = screen(4, 'BACK IN CHATGPT', 'chatgpt.com')
    logo(94, 371, 125, app=True)
    text(254, 331, 'Nitka', 60, 650)
    icon(278, 411, 'check-circle', 48, '#23744D')
    text(320, 406, 'Connected', 44, 500, muted)
    draw.rounded_rectangle((94, 485, 864, 601), 58, stone)
    text(144, 539, 'Help me plan my week', 45, 450)
    icon(793, 544, 'arrow-up-circle', 70)
    return image


# Each new panel dissolves in just after the pointer clicks.
start = download()
panels = [(0, start), (1.3, download(True)), (3, plugins()), (4.9, choose()),
          (6, choose(True)), (7.4, setup(True)), (9.4, setup(False)),
          (11.7, approve()), (14.8, connected()), (16.65, start)]
clicks = [(1.1, 777, 486), (2.8, 635, 592), (4.7, 657, 542), (5.9, 671, 385),
          (7.2, 778, 557), (9.2, 671, 549), (11.5, 739, 557), (14.6, 686, 573)]


def smooth(value):
    v = min(1, max(0, value))
    return v * v * (3 - 2 * v)


def pointer(image, t):
    x, y = 870, 746
    for at, tx, ty in clicks:
        move = smooth(1 + (t - at + .13) / .77)
        x += (tx - x) * move
        y += (ty - y) * move - 43 * sin(pi * move)
        if at <= t < at + .35:
            pulse = (t - at) / .35
            r = round(15 + pulse * 66)
            ImageDraw.Draw(image, 'RGBA').ellipse((tx-r, ty-r, tx+r, ty+r),
                outline=(255, 255, 255, round(215 * (1 - pulse))), width=6)
    age = min(abs(t - at) for at, _, _ in clicks)
    scale = .94 - .22 * (1 - smooth(age / .14))
    layer = Image.new('RGBA', (420, 420))
    pen = ImageDraw.Draw(layer)
    points = [(0, 0), (12, 72), (29, 55), (48, 86), (63, 76), (44, 46), (68, 42), (0, 0)]
    points = [(126 + dx * scale * 3, 126 + dy * scale * 3) for dx, dy in points]
    pen.line(points + [points[1]], 'white', width=32, joint='curve')
    pen.polygon(points, ink)
    shadow = Image.new('RGBA', layer.size)
    shadow.putalpha(layer.getchannel('A').filter(ImageFilter.GaussianBlur(10)).point(lambda a: a // 2))
    shadow.alpha_composite(layer, (0, -8))
    cursor = shadow.resize((140, 140), Image.Resampling.LANCZOS)
    mask = cursor.getchannel('A').point(lambda a: a * smooth((15.2 - t) / .46))
    image.paste(cursor, (round(x) - 42, round(y) - 39), mask)


def frame(t):
    i = max(i for i, (at, _) in enumerate(panels) if t >= at)
    at, panel = panels[i]
    blend = smooth((t - at) / .28) if i else 1
    image = Image.blend(panels[i - 1][1], panel, blend) if blend < 1 else panel.copy()
    pen = ImageDraw.Draw(image, 'RGBA')
    for n, (begin, end) in enumerate([(0, 3), (3, 7.4), (7.4, 11.7), (11.7, 17)]):
        x = 41 + n * 224
        pen.rounded_rectangle((x, 679, x + 206, 687), 4, '#505250')
        if t > begin:
            width = round(206 * min(1, (t - begin) / (end - begin)))
            alpha = round(255 * smooth((seconds - t) / .35))
            pen.rounded_rectangle((x, 679, x + width, 687), 4, (255, 77, 35, alpha))
    pointer(image, t)
    return image


if __name__ == '__main__':
    frame(.87).save(public / 'setup-poster.webp', quality=94)
    command = ['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
               '-s', '960x720', '-r', str(fps), '-i', '-', '-vcodec', 'libx264', '-crf', '16',
               '-vf', 'scale=out_color_matrix=bt709,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709',
               '-pix_fmt', 'yuv420p', '-movflags', '+faststart', public / 'setup.mp4']
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for index in range(seconds * fps):
            encoder.stdin.write(frame(index / fps).tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise SystemExit(encoder.returncode)
