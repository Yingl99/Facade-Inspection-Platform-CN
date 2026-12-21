"""仅使用程序生成的样例。请在仓库根目录运行 python -B tools/test_photos.py。"""
from pathlib import Path
import io
import json
import tempfile
import unittest

from PIL import Image
import photos


class PhotoTests(unittest.TestCase):
    def test_private_output(self):
        with self.assertRaises(ValueError):
            photos.private_output(photos.REPO / "example.jpg")

    def test_generated_images(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dataset = root / "input"
            dataset.mkdir()
            image = Image.new("RGB", (20, 20), "white")
            buf = io.BytesIO()
            image.save(buf, format="JPEG")
            stub = b'fake drone-dji:GpsLatitude="1" drone-dji:GpsLongitude="1" '
            stub += b'drone-dji:GimbalYawDegree="0" drone-dji:GimbalPitchDegree="-90" '
            (dataset / "sample.jpg").write_bytes(stub + buf.getvalue())
            out = root / "local"
            photos.index(dataset, out, (1, 1), (1, 1))
            row, = json.loads((out / "index.json").read_text())
            self.assertEqual(row[1:7], [0, 0, None, None, 0, -90])
            self.assertEqual((out / "thumbs.bin").read_bytes(), buf.getvalue())
            photos.mosaic(out, root / "preview.jpg", (-5, 5, -5, 5), 1, 10)
            with Image.open(root / "preview.jpg") as preview:
                self.assertGreater(preview.getpixel((5, 5))[0], 240)
            image.save(root / "input.jpg")
            photos.rectify(root / "input.jpg", root / "wall.jpg",
                           [0, 0, 19, 0, 19, 19, 0, 19], (12, 8))
            with Image.open(root / "wall.jpg") as wall:
                self.assertEqual(wall.size, (12, 8))


if __name__ == "__main__":
    unittest.main()
