"""Icon asset checks for the Iris icon swap (feature: icon-factory).

The swap replaces the template mark with the approved Iris ring. These checks read the files
directly and use only the standard library, so CI needs nothing extra: sizes, dark corners,
the brand.json hash, the Android layers and their safe zone, the desktop ICO, the phone JPG,
the PNGs embedded in the SVG marks, the mono ring, and the examples copies.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import struct
import unittest
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "apps" / "phone" / "android" / "app" / "src" / "main" / "res"
LEGACY_DP = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FOREGROUND_DP = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
ICO_SIZES = {16, 24, 32, 48, 64, 128, 256}
SKY_LUMA_MAX = 20  # the final master's sky is about luma 5; the old white corners were about 250
SKY_COLOUR = "#010315"  # mean of the four corners of the final master (v4 fill)
SAFE_RADIUS_DP = 33  # the 66 dp safe circle inside the 108 dp adaptive layer
RING_LUMA_MIN = 45  # the ring's anti-aliased outer edge is above this; the sky is about 5
OLD_MONO_TRIANGLE = "m16 40 l32 16 l48 40 z"

SQUARE_PNGS = {
    "branding/assets/app-icon-1024.png": 1024,
    "branding/assets/app-icon-512.png": 512,
    "apps/desktop/src-tauri/icons/icon.png": 512,
    "apps/phone/www/icon-512.png": 512,
}
SVG_EMBEDS = {
    "branding/assets/app-icon-512.svg": 512,
    "branding/assets/favicon.svg": 64,
    "branding/assets/logo-mark.svg": 256,
    "branding/assets/logo-lockup.svg": 256,
    "branding/assets/readme-hero.svg": 256,
    "branding/assets/social-preview.svg": 256,
    "examples/web/public/favicon.svg": 64,
    "examples/web/public/icon.svg": 256,
    "examples/web/public/logo.svg": 256,
    "examples/web/public/readme-hero.svg": 256,
    "examples/web/public/social-preview.svg": 256,
}
EXAMPLE_COPIES = {
    "examples/web/public/favicon.svg": "branding/assets/favicon.svg",
    "examples/web/public/icon.svg": "branding/assets/logo-mark.svg",
    "examples/web/public/logo.svg": "branding/assets/logo-mark.svg",
    "examples/web/public/readme-hero.svg": "branding/assets/readme-hero.svg",
    "examples/web/public/social-preview.svg": "branding/assets/social-preview.svg",
}


def _png_header(data: bytes) -> tuple[int, int, int, int]:
    """Return (width, height, bit depth, colour type) from the IHDR chunk."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise AssertionError("not a PNG")
    return struct.unpack(">IIBB", data[16:26])


def _decode_png(data: bytes) -> tuple[int, int, int, list[bytearray]]:
    """Decode an 8-bit, non-interlaced RGB or RGBA PNG into rows of raw bytes."""
    width, height, bit_depth, colour_type = _png_header(data)
    if bit_depth != 8 or colour_type not in (2, 6):
        raise AssertionError(f"unsupported PNG: bit depth {bit_depth}, colour type {colour_type}")
    channels = 4 if colour_type == 6 else 3
    idat = b""
    pos = 8
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        if kind == b"IDAT":
            idat += data[pos + 8:pos + 8 + length]
        if kind == b"IEND":
            break
        pos += 12 + length
    raw = zlib.decompress(idat)
    stride = width * channels
    rows: list[bytearray] = []
    prev = bytearray(stride)
    pos = 0
    for _ in range(height):
        filter_type = raw[pos]
        pos += 1
        cur = bytearray(raw[pos:pos + stride])
        pos += stride
        if filter_type:
            for x in range(stride):
                a = cur[x - channels] if x >= channels else 0
                b = prev[x]
                c = prev[x - channels] if x >= channels else 0
                if filter_type == 1:
                    cur[x] = (cur[x] + a) & 255
                elif filter_type == 2:
                    cur[x] = (cur[x] + b) & 255
                elif filter_type == 3:
                    cur[x] = (cur[x] + ((a + b) >> 1)) & 255
                elif filter_type == 4:
                    p = a + b - c
                    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                    pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                    cur[x] = (cur[x] + pred) & 255
                else:
                    raise AssertionError(f"bad filter type {filter_type}")
        rows.append(cur)
        prev = cur
    return width, height, channels, rows


def _corner_pixels(data: bytes) -> list[tuple[float, int]]:
    """Return (luminance, alpha) for the four corners."""
    width, height, channels, rows = _decode_png(data)
    out = []
    for x, y in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)):
        i = x * channels
        row = rows[y]
        r, g, b = row[i], row[i + 1], row[i + 2]
        alpha = row[i + 3] if channels == 4 else 255
        out.append((0.299 * r + 0.587 * g + 0.114 * b, alpha))
    return out


def _centre_alpha(data: bytes) -> int:
    width, height, channels, rows = _decode_png(data)
    if channels != 4:
        return 255
    return rows[height // 2][(width // 2) * 4 + 3]


def _jpeg_size(data: bytes) -> tuple[int, int]:
    if data[:2] != b"\xff\xd8":
        raise AssertionError("not a JPEG")
    pos = 2
    while pos + 4 <= len(data):
        if data[pos] != 0xFF:
            raise AssertionError("bad JPEG marker")
        marker = data[pos + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", data[pos + 5:pos + 9])
            return width, height
        (length,) = struct.unpack(">H", data[pos + 2:pos + 4])
        pos += 2 + length
    raise AssertionError("no frame header found")


def _read(path: Path) -> bytes:
    return path.read_bytes()


class IconSwapTests(unittest.TestCase):
    def test_brand_master_is_1024_and_brand_json_hash_matches(self) -> None:
        data = _read(ROOT / "branding/assets/app-icon-1024.png")
        width, height, _, _ = _png_header(data)
        self.assertEqual((width, height), (1024, 1024))
        brand = json.loads((ROOT / "branding" / "brand.json").read_text(encoding="utf-8"))
        self.assertEqual(brand["icon"], "branding/assets/app-icon-1024.png")
        self.assertEqual(brand["icon_sha256"], hashlib.sha256(data).hexdigest())

    def test_square_pngs_have_the_planned_sizes(self) -> None:
        for rel, size in SQUARE_PNGS.items():
            with self.subTest(rel=rel):
                width, height, _, _ = _png_header(_read(ROOT / rel))
                self.assertEqual((width, height), (size, size))
        for density, size in LEGACY_DP.items():
            with self.subTest(density=density):
                path = RES / f"mipmap-{density}" / "ic_launcher.png"
                width, height, _, _ = _png_header(_read(path))
                self.assertEqual((width, height), (size, size))

    def test_square_icon_corners_are_dark_and_opaque(self) -> None:
        paths = [ROOT / rel for rel in SQUARE_PNGS]
        paths += [RES / f"mipmap-{d}" / "ic_launcher.png" for d in LEGACY_DP]
        for path in paths:
            with self.subTest(path=path.name):
                for luma, alpha in _corner_pixels(_read(path)):
                    self.assertEqual(alpha, 255)
                    self.assertLess(luma, SKY_LUMA_MAX)

    def test_round_icons_are_circle_masked(self) -> None:
        for density, size in LEGACY_DP.items():
            with self.subTest(density=density):
                data = _read(RES / f"mipmap-{density}" / "ic_launcher_round.png")
                width, height, _, _ = _png_header(data)
                self.assertEqual((width, height), (size, size))
                self.assertTrue(all(alpha == 0 for _, alpha in _corner_pixels(data)))
                self.assertEqual(_centre_alpha(data), 255)

    def test_adaptive_foreground_has_planned_size_and_transparent_corners(self) -> None:
        for density, size in FOREGROUND_DP.items():
            with self.subTest(density=density):
                data = _read(RES / f"mipmap-{density}" / "ic_launcher_foreground.png")
                width, height, _, _ = _png_header(data)
                self.assertEqual((width, height), (size, size))
                self.assertTrue(all(alpha == 0 for _, alpha in _corner_pixels(data)))
                self.assertEqual(_centre_alpha(data), 255)

    def test_adaptive_ring_sits_inside_the_66_dp_safe_circle(self) -> None:
        # The launcher can show only the 66 dp circle of the 108 dp layer under every mask,
        # so the ring's outer edge must end inside it. The sky square may run past it,
        # because the background colour matches the sky.
        for density in FOREGROUND_DP:
            with self.subTest(density=density):
                width, height, channels, rows = _decode_png(
                    _read(RES / f"mipmap-{density}" / "ic_launcher_foreground.png")
                )
                centre = (width - 1) / 2
                furthest = 0.0
                for y in range(height):
                    row = rows[y]
                    for x in range(width):
                        i = x * channels
                        luma = 0.299 * row[i] + 0.587 * row[i + 1] + 0.114 * row[i + 2]
                        alpha = row[i + 3] if channels == 4 else 255
                        if alpha and luma > RING_LUMA_MIN:
                            furthest = max(furthest, math.hypot(x - centre, y - centre))
                self.assertLessEqual(furthest, width * SAFE_RADIUS_DP / 108)

    def test_adaptive_background_is_the_sky_colour(self) -> None:
        text = (RES / "values" / "ic_launcher_background.xml").read_text(encoding="utf-8")
        self.assertIn(SKY_COLOUR, text)
        self.assertNotIn("#FFFFFF", text)

    def test_desktop_ico_has_the_planned_sizes(self) -> None:
        data = _read(ROOT / "apps/desktop/src-tauri/icons/icon.ico")
        _, kind, count = struct.unpack("<HHH", data[:6])
        self.assertEqual(kind, 1)
        sizes = {data[6 + 16 * i] or 256 for i in range(count)}
        self.assertEqual(sizes, ICO_SIZES)

    def test_phone_jpg_is_1024(self) -> None:
        width, height = _jpeg_size(_read(ROOT / "apps/phone/www/icon-iris.jpg"))
        self.assertEqual((width, height), (1024, 1024))

    def test_svg_marks_embed_one_png_at_the_planned_size(self) -> None:
        pattern = re.compile(r"data:image/png;base64,([A-Za-z0-9+/=]+)")
        for rel, size in SVG_EMBEDS.items():
            with self.subTest(rel=rel):
                text = (ROOT / rel).read_text(encoding="utf-8")
                matches = pattern.findall(text)
                self.assertEqual(len(matches), 1)
                png = base64.b64decode(matches[0])
                width, height, _, _ = _png_header(png)
                self.assertEqual((width, height), (size, size))
                self.assertTrue(all(luma < SKY_LUMA_MAX for luma, _ in _corner_pixels(png)))

    def test_mono_mark_is_a_one_colour_ring(self) -> None:
        text = (ROOT / "branding/assets/logo-mark-mono.svg").read_text(encoding="utf-8")
        lowered = text.lower()
        self.assertNotIn("data:image", lowered)  # vector only, no raster
        self.assertIn("<circle", lowered)  # the ring
        self.assertNotIn(OLD_MONO_TRIANGLE, lowered)  # the old triangle is gone
        colours = {c.lower() for c in re.findall(r"#[0-9a-fA-F]{6}\b", text)}
        self.assertEqual(colours, {"#1a1a2e"})

    def test_examples_copies_match_the_branding_svgs(self) -> None:
        for dst, src in EXAMPLE_COPIES.items():
            with self.subTest(dst=dst):
                self.assertEqual(_read(ROOT / dst), _read(ROOT / src))

    def test_size_gate_exempts_the_master_by_exact_path(self) -> None:
        # The approved 904 KB master is exempt from the 500 KB gate by exact path, as the ladder
        # snapshot is. The pre-commit hook and the gate script must both name it, so they cannot drift.
        master = "branding/assets/app-icon-1024.png"
        hook = (ROOT / ".pre-commit-config.yaml").read_text(encoding="utf-8")
        gate = (ROOT / "scripts" / "check-large-tracked-files.sh").read_text(encoding="utf-8")
        self.assertIn(master.replace(".", r"\."), hook)
        self.assertIn(f'"{master}"', gate)


if __name__ == "__main__":
    unittest.main()
