"""在本机为建筑外立面巡检照片建立索引、拼接预览图或校正单个平面。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import partial
import io
import json
import math
from pathlib import Path
import re

REPO = Path(__file__).resolve().parents[1]


def private_output(path):
    path = path.expanduser().resolve()
    if path.is_relative_to(REPO):
        raise ValueError("请将输出目录或文件放在本仓库以外。")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def read(f, *, root, origin, scale):
    """返回含相对路径的照片记录和内嵌的 JPEG 缩略图。"""
    with f.open("rb") as fh:
        buf = fh.read(93000)
    attrs = dict(re.findall(r'drone-dji:([A-Za-z0-9]+)="([^"]*)"',
                            buf.decode("utf8", "ignore")))

    def v(s):
        value = attrs.get(s)
        if not value:
            return None
        n = float(value)
        return n if math.isfinite(n) else None

    lat, lon = v("GpsLatitude"), v("GpsLongitude")
    x = y = None
    if lat is not None and lon is not None:
        x = round((lon - origin[0]) * scale[0], 2)
        y = round((lat - origin[1]) * scale[1], 2)
    first = buf.find(b"\xff\xd8\xff", 4)
    end = buf.find(b"\xff\xd9", first + 3)
    thumb = buf[first:end + 2] if first > 0 and end > 0 else b""
    return [f.relative_to(root).as_posix(), x, y, v("AbsoluteAltitude"),
            v("RelativeAltitude"), v("GimbalYawDegree"), v("GimbalPitchDegree")], thumb


def index(root, out, origin, scale):
    root = root.expanduser().resolve(strict=True)
    if not all(math.isfinite(n) for n in (*origin, *scale)) or min(scale) <= 0:
        raise ValueError("原点经纬度和换算系数必须是有限数值，且换算系数必须大于零。")
    files = sorted(f for f in root.rglob("*") if f.suffix.lower() in (".jpg", ".jpeg")
                   and f.is_file() and f.resolve().is_relative_to(root))
    if not files:
        raise ValueError("未找到 JPEG 照片。")
    out = private_output(out)
    out.mkdir(exist_ok=False)
    rows = []
    worker = partial(read, root=root, origin=origin, scale=scale)
    with ThreadPoolExecutor(max_workers=4) as pool, (out / "thumbs.bin").open("xb") as sheet:
        for row, img in pool.map(worker, files):
            row.append([sheet.tell(), len(img)])
            sheet.write(img)
            rows.append(row)
    (out / "index.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")),
                                    encoding="utf8")
    print(f"已索引 {len(rows)} 张照片，其中 {sum(r[7][1] == 0 for r in rows)} 张没有可用缩略图。")


def mosaic(folder, output, bounds, scale, footprint):
    """拼接垂直俯拍的缩略图，重叠区域优先采用离影像中心近的像素。"""
    import numpy as np
    from PIL import Image
    x0, x1, y0, y1 = bounds
    width, height = round((x1 - x0) * scale), round((y1 - y0) * scale)
    if min(width, height, scale, footprint) <= 0:
        raise ValueError("请检查拼接范围、每米像素数和单张照片的地面覆盖宽度。")
    rgb = np.zeros((height, width, 3), np.uint8)
    penalty = np.full((height, width), np.inf)
    records = json.loads((folder / "index.json").read_text(encoding="utf8"))
    with (folder / "thumbs.bin").open("rb") as f:
        for _, x, y, _, _, yaw, pitch, (ofs, length) in records:
            if None in (x, y, yaw, pitch) or pitch > -89.5 or not length:
                continue
            f.seek(ofs)
            with Image.open(io.BytesIO(f.read(length))) as im:
                arr = np.asarray(im.convert("RGB"))
                w, h = im.size
            u, v = (x - x0) * scale, (y1 - y) * scale
            ratio = w / (scale * footprint)
            radius = math.ceil(math.hypot(w, h) / (2 * ratio))
            top, left = max(int(v) - radius, 0), max(int(u) - radius, 0)
            bottom, right = min(int(v) + radius + 1, height), min(int(u) + radius + 1, width)
            if top >= bottom or left >= right:
                continue
            Y, X = np.mgrid[top:bottom, left:right]
            S, C = np.sin(np.deg2rad(yaw + 180)), np.cos(np.deg2rad(yaw + 180))
            ix = np.rint((X-u)*ratio*C + (Y-v)*ratio*S + w*.5).astype(int)
            iy = np.rint((Y-v)*ratio*C - (X-u)*ratio*S + h*.5).astype(int)
            d = (X-u)**2 + (Y-v)**2
            ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h) & (d < penalty[Y, X])
            penalty[Y[ok], X[ok]] = d[ok]
            rgb[Y[ok], X[ok]] = arr[iy[ok], ix[ok]]
    if not np.isfinite(penalty).any():
        raise ValueError("指定范围内没有可用的垂直俯拍缩略图。")
    with private_output(output).open("xb") as stream:
        Image.fromarray(rgb).save(stream, format="JPEG", quality=92)


def rectify(photo, output, pts, size):
    """按原图像素坐标校正一面墙或一块屋面，输出 JPEG 照片。"""
    import cv2
    import numpy as np
    w, h = size
    im = cv2.imdecode(np.fromfile(photo, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
    quad = np.float32(pts).reshape(4, 2)
    if im is None or min(size) < 2 or not cv2.isContourConvex(quad):
        raise ValueError("请确认照片可读取、输出宽高至少为 2 像素，且四角依次构成凸四边形。")
    if not np.isfinite(quad).all() or np.any(quad < 0) or np.any(quad >= im.shape[1::-1]):
        raise ValueError("请检查四个角点的像素坐标，确保均在原图范围内。")
    mat = cv2.getPerspectiveTransform(quad, np.float32([[0, 0], [w-1, 0], [w-1, h-1], [0, h-1]]))
    front = cv2.warpPerspective(im, mat, (w, h), flags=cv2.INTER_CUBIC)
    ok, jpg = cv2.imencode(".jpg", front, [cv2.IMWRITE_JPEG_QUALITY, 93])
    if not ok:
        raise ValueError("JPEG 编码失败。")
    with private_output(output).open("xb") as stream:
        stream.write(jpg.tobytes())


class ChineseParser(argparse.ArgumentParser):
    """保留命令名称，统一帮助页中的默认标题。"""

    def format_help(self):
        return (super().format_help()
                .replace("usage: ", "用法  ")
                .replace("positional arguments:", "位置参数")
                .replace("optional arguments:", "可选参数")
                .replace("options:", "选项")
                .replace("show this help message and exit", "显示本页帮助并退出"))


def main():
    parser = ChineseParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True, title="子命令")
    p = sub.add_parser("index", help="读取 DJI XMP 元数据和内嵌缩略图")
    p.add_argument("root", type=Path, metavar="照片目录", help="递归查找 JPG 和 JPEG 文件")
    p.add_argument("out", type=Path, metavar="索引目录", help="在仓库外新建目录")
    p.add_argument("--origin", type=float, nargs=2, required=True, metavar=("经度", "纬度"),
                   help="局部坐标原点的经纬度，单位为度")
    p.add_argument("--scale", type=float, nargs=2, required=True, metavar=("经度系数", "纬度系数"),
                   help="经度和纬度每变化一度对应的地面距离，单位为米")
    p = sub.add_parser("mosaic", help="用垂直俯拍缩略图拼接 JPEG 预览图")
    p.add_argument("folder", type=Path, metavar="索引目录", help="由 index 命令生成的目录")
    p.add_argument("output", type=Path, metavar="预览图", help="仓库外的新 JPEG 文件")
    p.add_argument("--bounds", type=float, nargs=4, required=True, metavar=("最小X","最大X","最小Y","最大Y"),
                   help="地面范围，X 向东、Y 向北，单位为米")
    p.add_argument("--scale", type=float, required=True, metavar="分辨率", help="每米像素数")
    p.add_argument("--footprint", type=float, required=True, metavar="覆盖宽度",
                   help="单张照片在地面的估计覆盖宽度，单位为米")
    p = sub.add_parser("rectify", help="按原片四角坐标校正一个平面")
    p.add_argument("photo", type=Path, metavar="原片")
    p.add_argument("output", type=Path, metavar="校正图", help="仓库外的新 JPEG 文件")
    p.add_argument("--pts", type=float, nargs=8, required=True, metavar="坐标",
                   help="依次输入左上、右上、右下、左下四点的原图像素坐标，每点先 X 后 Y")
    p.add_argument("--size", type=int, nargs=2, required=True, metavar=("宽", "高"), help="输出尺寸，单位为像素")
    args = vars(parser.parse_args())
    action = args.pop("action")
    {"index": index, "mosaic": mosaic, "rectify": rectify}[action](**args)


if __name__ == "__main__":
    main()
