# 本地照片处理工具

浏览器演示可直接打开。只有自行处理航拍照片、校正墙面或筛选视图时，才需要本页的工具。仓库不含实拍照片、实测坐标或现场标定参数。

## 准备环境

从仓库根目录运行以下命令。使用 Python 3.10 或更新版本。建立索引只需 Python 标准库，拼接预览图和校正平面还需要图像处理依赖。几何计算工具使用 Node.js，无需额外安装软件包。

~~~sh
python -m pip install numpy Pillow opencv-python
python -B tools/photos.py index --help
python -B tools/photos.py mosaic --help
python -B tools/photos.py rectify --help
~~~

请把原片、本地配置和处理结果放在仓库之外。命令行工具要求使用尚不存在的输出目录或文件，避免覆盖已有成果。索引、缩略图及校正后的图像仍可能暴露地点或身份信息，请勿公开上传。

## 从照片生成预览图

以下示例假设仓库旁有一个名为 `local-data` 的文件夹，原片存放在其中的 `photos` 目录。所有数值仅用于说明参数顺序，运行前请换成实际数据。

### 1. 建立照片索引

~~~sh
python -B tools/photos.py index ../local-data/photos ../local-data/index --origin 0 0 --scale 111320 110574
~~~

`--origin` 依次指定局部原点的经度和纬度。`--scale` 依次指定当地经度和纬度每变化一度对应的米数。此处采用近似平面换算，精度随位置和范围变化。

程序读取每张 JPEG 文件前部的 DJI XMP 元数据，提取可用的内嵌缩略图。输出目录中会出现两个文件。

- `index.json` 按顺序记录相对路径、东向坐标、北向坐标、绝对高度、相对高度、云台偏航角、俯仰角和缩略图的字节偏移量与长度。缺失的相机参数以 `null` 表示。
- `thumbs.bin` 按顺序保存缩略图。若某张照片没有可用缩略图，对应长度为零。

### 2. 拼接俯拍预览图

~~~sh
python -B tools/photos.py mosaic ../local-data/index ../local-data/preview.jpg --bounds -50 50 -40 40 --scale 8 --footprint 32
~~~

`--bounds` 依次指定最小东向、最大东向、最小北向和最大北向坐标，单位为米。此命令中的 `--scale` 表示每米像素数，`--footprint` 表示估算的单张照片地面覆盖宽度，单位为米。

程序仅使用俯仰角小于或等于 −89.5°、位置和朝向信息齐全的俯拍缩略图。重叠区域优先选取靠近照片中心的像素。若提示没有可用影像，请检查缩略图长度、俯仰角和坐标范围。拼接结果仅供浏览，地形、镜头和透视误差仍会影响位置，不能据此量测。

### 3. 单独校正一面墙或一块屋面

这一步可直接读取原片，无需先建立索引。选点时关闭看图软件的自动旋转，按原始像素方向读取坐标。

~~~sh
python -B tools/photos.py rectify ../local-data/photos/wall.jpg ../local-data/wall-front.jpg --pts 100 80 900 120 860 700 140 660 --size 800 600
~~~

在 `--pts` 后依次填写左上、右上、右下、左下四个角点，每点先填横坐标，再填纵坐标。四点应位于同一平面并围成凸四边形。`--size` 依次指定输出宽度和高度，单位为像素。选取的长宽比会直接影响校正图的外观。

## 按投影面积筛选照片

在 Node.js 中加载 `tools/projection.cjs` 后，可使用以下函数。

- `project` 接收一行照片索引、一个三维点和相机参数。相机的 `width`、`height` 和 `focal` 均以像素为单位。世界坐标的高度须与照片的绝对高度采用同一高程基准。
- `rankViews` 按顺序接收照片索引、四个有序顶点、相机参数和可选的朝向筛选函数，按投影面积从大到小返回照片序号、投影面积与四角像素坐标。请人工复核方向和遮挡，尤其留意垂直俯拍时的方向翻转约定。
- `warp` 接收连续排列的 RGB 字节、原图宽高、输出宽高和四组有序像素坐标。函数采用双线性插值，若采样点周围的像素超出原图边界则会报错。

## 为早期查看器准备本地图库

另一个可选脚本 `facade-demo/tools/prepare.py` 读取仓库外的 JSON 配置。相对路径以配置文件所在目录为基准。配置中的 `gallery` 是文件名互不重复的 DJI 照片路径列表，`included` 是要导出的照片序号列表，序号从 0 开始。`planes` 需提供五个平面，每项包含原图路径 `image`、四组有序角点 `points` 和输出宽高 `size`。

~~~sh
python -B facade-demo/tools/prepare.py --help
python -B facade-demo/tools/prepare.py ../local-data/spec.json ../local-data/gallery
~~~

生成的 `data.js` 和 `photos` 目录仅供本地使用。演示页面不会自动加载这些数据。即使移除了部分元数据，照片内容和文件名也可能暴露现场信息。

## 验证工具

以下测试采用程序生成的数据，无需提供实拍照片。

~~~sh
python -B tools/test_photos.py
node tools/test_projection.cjs
~~~
