"""用本机的 DJI 航拍 JPEG 照片制作图库和五个平面的纹理。

请在仓库外准备 JSON 配置文件，并指定一个新建的输出目录。
演示程序不会自动载入这些文件。
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import re


def meta(f):
    with f.open("rb") as source:
        data = source.read(130000).decode("utf8", "ignore")
    attrs = dict(re.findall(r'drone-dji:([A-Za-z0-9]+)="([^"]*)"', data))
    return (f, float(attrs["GimbalYawDegree"]), float(attrs["GimbalPitchDegree"]),
            float(attrs["RelativeAltitude"]))


def face(v):
    if v[2] < -72:
        return 4
    if abs(v[2]) > 35 or abs((v[1] + 45) % 90 - 45) > 30:
        return 5
    return [0,3,2,1][int((v[1] % 360) / 90 + .5) % 4]


def sensor_record(v):
    from PIL import Image
    with Image.open(v[0]) as im:
        size = list(im.size)
    return [v[0].name, v[0].parent.name, face(v), v[1], v[2], v[3], size]


def jpeg_payload(f):
    """保留压缩后的像素数据，移除 JPEG 扫描段前的部分应用标记。"""
    buf = f.read_bytes()
    if buf[:2] != b'\xff\xd8':
        raise ValueError("请使用 JPEG 格式的照片。")
    i, dst = 2, bytearray(buf[:2])
    while i + 4 <= len(buf):
        if buf[i] != 255:
            raise ValueError("遇到无法识别的 JPEG 标记。")
        code = buf[i+1]
        if code == 0xda:
            end = buf.index(b'\xff\xd9', i)
            dst.extend(buf[i:end+2])
            return dst
        length = 2 + int.from_bytes(buf[i+2:i+4], 'big')
        if length < 4 or i + length > len(buf):
            raise ValueError("JPEG 数据段长度无效。")
        if code not in (0xe1, 0xe2, 0xed, 0xfe):
            dst.extend(buf[i:i+length])
        i += length
    raise ValueError("未找到 JPEG 扫描段。")


def prepare(spec, out):
    import numpy as np
    import cv2
    from PIL import Image
    if out.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("请在仓库外选择仅供本地使用的输出目录。")
    cfg = json.loads(spec.read_text(encoding="utf-8-sig"))
    photos = [(spec.parent / s).resolve(strict=True) for s in cfg["gallery"]]
    planes, selected = cfg["planes"], cfg["included"]
    if len(planes) != 5 or not photos or len({p.name for p in photos}) != len(photos):
        raise ValueError("需配置五个平面。图库中至少要有一张照片，且文件名不能重复。")
    if any(type(i) is not int or not 0 <= i < len(photos) for i in selected):
        raise ValueError("图库序号无效。序号从 0 开始，必须为整数且小于照片总数。")
    rows = [sensor_record(meta(p)) for p in photos]
    out.mkdir(parents=True, exist_ok=False)
    dst = out / 'photos'
    dst.mkdir()
    for i in selected:
        name = dst / f'p{i}.jpg'
        name.write_bytes(jpeg_payload(photos[i]))
        with Image.open(name) as im, Image.open(photos[i]) as original:
            if im.getexif() or not np.array_equal(np.asarray(im), np.asarray(original)):
                raise ValueError("输出照片仍有 EXIF 信息，或像素与原片不一致。")
    def writejpg(name, arr, quality=93):
        ok, coded = cv2.imencode('.jpg', arr, [cv2.IMWRITE_JPEG_QUALITY,quality])
        if not ok:
            raise ValueError("JPEG 编码失败。")
        (dst / (name+'.jpg')).write_bytes(coded.tobytes())
    aerial = []
    for k, plane in enumerate(planes):
        f = (spec.parent / plane["image"]).resolve(strict=True)
        aerial.append(f.name)
        im = cv2.imdecode(np.fromfile(f,np.uint8),1)
        w,h = plane["size"]
        pts = np.float32(plane["points"])
        if im is None or pts.shape != (4,2) or not np.isfinite(pts).all() or not cv2.isContourConvex(pts):
            raise ValueError("请确认平面照片可读取，且依次提供了构成凸四边形的四个角点。")
        if not (0 < w <= 8192 and 0 < h <= 8192):
            raise ValueError("平面纹理的宽和高均应在 1 至 8192 像素之间。")
        mat = cv2.getPerspectiveTransform(pts, np.float32([[0,0],[w,0],[w,h],[0,h]]))
        writejpg('plane'+str(k), cv2.warpPerspective(im,mat,(w,h),flags=cv2.INTER_CUBIC))
        if k == 4:
            margin=440
            terrain=cv2.warpPerspective(im,np.float64([[1,0,margin],[0,1,margin],[0,0,1]])@mat,(w+2*margin,h+2*margin))
            writejpg('ground',cv2.resize(terrain,(1040,1155),interpolation=cv2.INTER_AREA),86)
        if k != 1:
            writejpg('air'+str(k),cv2.resize(im,(1600,1200),interpolation=cv2.INTER_AREA),88)
    data = dict(gallery=rows, included=selected, aerial=aerial, media="photos/", extension=".jpg")
    (out/'data.js').write_text('window.A4='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
    print('各朝向组的照片数', dict(sorted(Counter(row[2] for row in rows).items())))


class ChineseParser(argparse.ArgumentParser):
    """保留命令名称，统一帮助页中的默认标题。"""

    def format_help(self):
        return (super().format_help()
                .replace("usage: ", "用法  ")
                .replace("positional arguments:", "位置参数")
                .replace("optional arguments:", "可选参数")
                .replace("options:", "选项")
                .replace("show this help message and exit", "显示本页帮助并退出"))


if __name__ == '__main__':
    parser = ChineseParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('spec', type=Path, metavar='配置文件', help='描述图库、选片和五个平面的 JSON 文件')
    parser.add_argument('output', type=Path, metavar='输出目录', help='仓库外尚不存在的目录')
    args = parser.parse_args()
    prepare(args.spec.resolve(strict=True), args.output.expanduser().resolve())

