import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from packages.pixel import convert, export


def encode(image, fmt="PNG", **kwargs):
    stream = BytesIO()
    image.save(stream, fmt, **kwargs)
    return stream.getvalue()


class Pixel(unittest.TestCase):
    def test_grid(self):
        sprite = Image.new("RGBA", (2, 2))
        sprite.putdata([(234, 7, 2, 255), (0, 178, 7, 255),
                        (0, 0, 0, 0), (2, 11, 217, 255)])
        source = encode(sprite.resize((8, 8), Image.Resampling.NEAREST))
        png, _ = convert(source, width=2, height=2, colors=3)
        with Image.open(BytesIO(png)) as saved:
            self.assertEqual((saved.mode, saved.size), ("RGBA", (2, 2)))
            self.assertEqual(saved.tobytes(), sprite.tobytes())

    def test_fit(self):
        image = Image.new("RGBA", (2, 4), "red")
        image.putpixel((0, 0), (12, 50, 20, 127))
        image.putpixel((1, 0), (0, 255, 0, 128))
        image.putpixel((0, 3), (0, 0, 255, 255))
        args = dict(width=8, height=8, colors=2)
        source = encode(image)
        png, report = convert(source, **args)
        self.assertEqual(convert(source, **args), (png, report))
        with Image.open(BytesIO(png)) as saved:
            self.assertEqual(saved.getbbox(), (2, 0, 6, 8))
            self.assertEqual(saved.getpixel((2, 0)), (0, 0, 0, 0))
            self.assertEqual(saved.getpixel((4, 0))[3], 255)
            self.assertEqual(saved.getpixel((2, 7))[3], 255)
            self.assertEqual(set(saved.getchannel("A").get_flattened_data()), {0, 255})
            self.assertEqual(len(set(saved.get_flattened_data())), 3)

    def test_crop_and_padding(self):
        image = Image.new("RGBA", (4, 1), "blue")
        image.putpixel((0, 0), (255, 0, 0, 255))
        png, report = convert(encode(image), width=4, height=6, crop=[1, 0, 2, 1])
        self.assertTrue(report["opaque_source"])
        with Image.open(BytesIO(png)) as saved:
            self.assertEqual(saved.getbbox(), (0, 4, 4, 6))
            self.assertEqual(saved.getpixel((0, 4)), (0, 0, 255, 255))

    def test_invalid(self):
        data = encode(Image.new("RGB", (2, 2)))
        for opts in (dict(width=0), dict(height=513), dict(colors=1),
                     dict(alpha_cutoff=256), dict(crop=(1, 1, 2, 1))):
            with self.subTest(opts=opts), self.assertRaises(ValueError):
                convert(data, **opts)
        self.assertRaises(ValueError, convert, encode(Image.new("RGBA", (2, 2))))
        self.assertRaises(OSError, convert, b"broken")
        frames = encode(Image.new("RGB", (2, 2)), save_all=True,
                        append_images=[Image.new("RGB", (2, 2), "red")])
        self.assertRaises(ValueError, convert, frames)

    def test_export(self):
        with TemporaryDirectory() as folder:
            source = Path(folder) / "mão original.jpg"
            target = Path(folder) / "mão final.png"
            source.write_bytes(encode(Image.new("RGB", (2, 3), "gold"), "JPEG"))
            export(source, target)
            before = target.read_bytes()
            self.assertRaises(FileExistsError, export, source, target)
            self.assertEqual(before, target.read_bytes())
            with Image.open(target) as saved:
                self.assertEqual((saved.format, saved.size), ("PNG", (64, 96)))
