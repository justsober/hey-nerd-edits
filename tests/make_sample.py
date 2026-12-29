"""Regenerate the local Magic Cut practice clip on Windows (Pillow, SAPI, FFmpeg)."""
import array
import math
from pathlib import Path
import random
import subprocess
import tempfile
import wave

from PIL import Image, ImageDraw

APP = Path(__file__).resolve().parents[1]
DEST = APP / "examples" / "Last ride.mp4"
CACHE = APP.parents[1] / "Cache" / "Rendering"
W, H = 1280, 720
FPS = 30
RNG = random.Random(507)


def narration(folder):
    # One WAV per sentence lets us set the three gaps exactly, independently of the voice.
    script = r"""
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Speech
    $voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $voice.SelectVoice('Microsoft Zira Desktop')
    $voice.Rate = -1
    $lines = @('The last cable car leaves before sunset.', 'For a few seconds, the whole valley goes quiet.', 'Then the lights come on.', 'One window at a time.')
    for ($i=0; $i -lt $lines.Length; $i++) {
        $voice.SetOutputToWaveFile((Join-Path $pwd "$i.wav"))
        $voice.Speak($lines[$i])
        $voice.SetOutputToNull()
    }
    $voice.Dispose()
    """
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
                   check=True, cwd=folder)
    samples = array.array("h")
    for i, gap in enumerate([.16, 1.25, 1.75, 1.06]):
        with wave.open(str(folder / f"{i}.wav"), "rb") as part:
            assert part.getnchannels() == 1 and part.getsampwidth() == 2
            rate = part.getframerate()
            sound = array.array("h", part.readframes(part.getnframes()))
        first = next(j for j, x in enumerate(sound) if abs(x) > 160)
        last = next(j for j in reversed(range(len(sound))) if abs(sound[j]) > 160)
        samples.extend([0] * round(rate * gap))
        samples.extend(sound[max(0, first - rate // 32):last + rate // 16])
    frames = math.ceil((len(samples) / rate + .26) * FPS)
    samples.extend([0] * (round(frames * rate / FPS) - len(samples)))
    with wave.open(str(folder / "take.wav"), "wb") as take:
        take.setparams((1, 2, rate, 0, "NONE", ""))
        take.writeframes(samples.tobytes())
    return frames


def ridge(d, points, color, roughness=3):
    path = []
    for (a, b), (c, e) in zip(points, points[1:]):
        for x in range(a, c, 3):
            y = b + (e - b) * (x - a) / (c - a)
            path.append((x, round(y + RNG.uniform(-roughness, roughness))))
    d.polygon(path + [points[-1], (W, H), (0, H)], fill=color)


def pine(d, x, y, h, color):
    d.line((x, y - h, x, y), color, max(1, h // 34))
    for i in range(10):
        y0 = y - h + h * i * .077
        w = h * (.028 + .013 * i)
        d.polygon([(x, y0), (x - w, y0 + .185 * h), (x, y0 + .14 * h),
                   (x + w, y0 + .174 * h)], fill=color)


def landscape():
    sky = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(sky)
    stops = [(0, (68, 85, 148)), (136, (187, 132, 162)), (253, (255, 149, 108)),
             (392, (255, 213, 137)), (530, (255, 174, 118)), (H, (61, 62, 107))]
    for (a, start), (b, end) in zip(stops, stops[1:]):
        for y in range(a, b):
            color = tuple(round(l + (r - l) * (y - a) / (b - a)) for l, r in zip(start, end))
            d.line((0, y, W, y), fill=color)
    for _ in range(50):
        x, y = RNG.randrange(W), RNG.randrange(90)
        d.point((x, y), "#fce5d1")
    d.ellipse((305, 145, 553, 393), fill="#fff0b9")
    for x, y, w in [(8, 146, 274), (186, 178, 218), (486, 225, 168), (848, 116, 338),
                    (928, 127, 400), (215, 192, 94), (85, 219, 145), (645, 170, 184)]:
        d.polygon([(x, y), (x + w * .32, y - 5), (x + w * .54, y - 4),
                   (x + w * .65, y - 11), (x + w * .84, y - 7), (x + w, y)], "#ffbd9a")
    ridge(d, [(0,268),(88,232),(143,299),(262,252),(367,338),(415,310),(478,348),
              (592,250),(645,280),(742,188),(840,296),(905,237),(1120,290),(1280,197)], "#d47376")
    ridge(d, [(0,210),(140,260),(205,340),(280,317),(368,392),(461,363),(506,385),
              (627,326),(653,330),(745,258),(822,334),(927,265),(982,294),(1140,150),
              (1196,188),(1280,132)], "#915477")
    for x, y, w in [(745,258,76),(1140,150,102),(1280,132,88),(927,265,57)]:
        d.polygon([(x,y-1),(x-w,y+w*.83),(x-w*.42,y+w*.42),(x-w*.47,y+w*.57),
                   (x-w*.12,y+w*.28),(x+w*.14,y+w*.35)], "#ff9c86")
    ridge(d, [(0,259),(59,286),(133,360),(195,378),(326,438),(410,446),
              (542,407),(618,398),(764,344),(930,381),(1007,316),(1280,247)], "#65466b")
    ridge(d, [(0,328),(168,391),(224,446),(380,466),(486,469),(788,396),(1068,366),
              (1204,282),(1280,257)], "#393861")
    d.polygon([(180,464),(685,464),(628,477),(860,505),(941,574),(802,685),
               (341,660),(511,556),(298,520),(429,488)], fill="#d08088")
    for _ in range(580):
        x, y = RNG.randrange(160, 980), RNG.randrange(466, 648)
        if sky.getpixel((x, y)) == (208, 128, 136):
            color = RNG.choice(["#ffc491", "#f89b87", "#ffbe95"]) if abs(x - 457) < 92 else "#eda192"
            d.line((x, y, x + RNG.randrange(3,32), y), color)
    for front, col in [(False, "#303050"), (True, "#191f38")]:
        offset = 100 if front else 0
        for side in [-1, 1]:
            path = []
            for i in range(0, W + 6, 5):
                x = i if side == 1 else W - i
                y = int(354 + offset + .46 * i + math.sin(i / 55) * 18)
                path.append((x, y))
                if y < H + 80:
                    pine(d, x, y + 2, RNG.randrange(12, 55 if front else 29), col)
            d.polygon(path + [(path[-1][0], H+480),(path[0][0], H+480)], col)
    for x in [0,26,59,103,110,159,202,263,298,322,365,1048,1111,1131,1160,1207,1250,1270]:
        pine(d, x, H+28, int(376 - .76 * min(x, W-x) + RNG.uniform(-28,42)), "#11182b")
    for x in range(423, 878, 3):
        y = int(707 + 26 * math.sin(x/80))
        pine(d, x, H + 100, RNG.randrange(6, 34) + H + 100 - y, "#11182b")
    # A fixed, fine print texture keeps the still areas compact when encoded.
    texture = Image.frombytes("L", (W, H), RNG.randbytes(W*H))
    return Image.blend(sky, texture.convert(sky.mode), .032)


def gondola():
    img = Image.new("RGBA", (440, 550))
    d = ImageDraw.Draw(img)
    dark = "#191d31"
    d.line([(219,2),(209,117),(166,176)], dark, 21)
    d.line((147,172,275,172), dark, 17)
    d.polygon([(51,187),(311,164),(402,202),(416,437),(357,495),(127,524),
               (27,460),(22,322)], dark)
    d.polygon([(49,205),(305,184),(333,356),(41,385)], "#f36740")
    d.polygon([(310,184),(390,212),(402,363),(335,355)], "#a03041")
    d.polygon([(41,387),(332,357),(351,482),(129,508),(40,454)], "#dd3f32")
    d.polygon([(333,357),(402,363),(401,438),(351,483)], "#832639")
    d.polygon([(55,233),(286,209),(309,341),(46,368)], dark)
    for a in [0,1,2]:
        x = 65 + 77*a
        y = 243 - 8*a
        d.polygon([(x,y),(x+58,y-6),(x+65,y+94),(x-1,y+101)], "#5e6686")
        d.polygon([(x+3,y+25),(x+58,y+5),(x+59,y+37),(x+1,y+60)], "#9c93a0")
    d.polygon([(321,208),(379,227),(391,341),(342,337)], dark)
    d.line((43,406,333,377), "#ffc976", 10)
    d.line((334,377,401,383), "#da8057", 10)
    d.polygon([(27,182),(306,150),(415,191),(398,209),(304,176),(31,204)], dark)
    d.line((79,180,307,156), "#ff935e", 5)
    d.ellipse((258,414,287,443), "#fff0bc")
    return img.resize((160,200), Image.Resampling.LANCZOS)


def make():
    DEST.parent.mkdir(exist_ok=True)
    CACHE.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as temp:
        folder = Path(temp)
        count = narration(folder)
        base = landscape()
        cabin = gondola()
        dusk = Image.new("RGB", base.size, "#18245a")
        with subprocess.Popen(["ffmpeg", "-v", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgb24",
                               "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", folder / "take.wav",
                               "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p",
                               "-threads", "4", "-c:a", "aac", "-ar", "48000", "-movflags", "+faststart",
                               folder / "sample.mp4"], stdin=subprocess.PIPE) as ff:
            for n in range(count):
                t = n / count
                img = Image.blend(base, dusk, .32*t)
                d = ImageDraw.Draw(img)
                for i, (x, y) in enumerate([(527, 99), (558, 92), (574, 109), (620, 105), (654, 87)]):
                    x = round(x - t * 363)
                    y = round(y + 16 * math.sin(t*4+i))
                    rise = round(4*math.sin(n/6+i))
                    d.line([(x-8,y-rise),(x,y+3),(x+7,y-rise)], "#3b324b", 2)
                for offset in [0, 6]:
                    d.line((0, 326+offset, W, 6+offset), "#1d2035", 3)
                x = round(911 - t * 343)
                y = round(326 - x/4)
                d.line((x-30, y+14, x+32, y-2), "#171c2f", 10)
                for dx in [-23, 20]:
                    cy = y - dx//4
                    d.ellipse((x+dx-7,cy-7,x+dx+7,cy+7), "#191e2e")
                img.paste(cabin, (x-80,y+7), cabin)
                for j in range(3):
                    if t > .59 + j * .074:
                        xx, yy = x - 56 + j*28, y + 94 - j*3
                        d.polygon([(xx,yy),(xx+20,yy-2),(xx+23,yy+34),(xx,yy+36)], "#ffd182")
                if n == 45:
                    img.resize((960, 540), Image.Resampling.LANCZOS).save(
                        DEST.with_name("last-ride.jpg"), quality=93, optimize=True)
                ff.stdin.write(img.tobytes())
            ff.stdin.close()
            if ff.wait():
                raise SystemExit("FFmpeg failed")
        (folder / "sample.mp4").replace(DEST)
        print(f"{DEST}: {count} frames, {count/FPS:.2f} s")


if __name__ == "__main__":
    make()
