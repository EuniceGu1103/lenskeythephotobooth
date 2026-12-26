# lenskey

[Open the booth · 打开照相馆](https://eunicegu1103.github.io/lenskeythephotobooth/) · [中文](#中文) · [English](#english)

## 中文

lenskey 是一个网页版自拍照相馆。你可以用屏幕补光，拍单张或四连拍，也可以导入已有照片，再调色、排版并保存。

### 拍摄与选片

1. 打开网站，点 **Enter booth → Start camera**，允许摄像头权限。手机和平板默认使用前置 1× 取景。浏览器提供标准前置镜头或可验证的 1× 缩放时，优先使用它们。只提供超广角画面时，页面会裁切中央画面以接近 1×。如果 iPad 的前置镜头无法识别，页面也会默认采用较紧的取景。需要更宽的画面时，可在出现的 **Front framing** 菜单中选择 **Full sensor view**。
2. 在 **Screen light preset** 选补光色，用 **Light tint** 调整颜色浓度，或用 **Screen light color** 自选颜色。补光改变的是页面屏幕颜色。要换照片中的背景，请用 **Portrait backdrop**，可选现场背景、炭灰渐变、酒红丝绒、奶油白等。
3. 点 **Shoot** 或按空格，默认倒数 5 秒，可改为 3 秒或 10 秒。选 **Four-shot session** 会连续拍四张并自动排成长条。点 **Cancel** 或按 Esc 可中止，已拍的底片会保留。
4. 用 **Import photos** 导入已有照片也可以直接开始。底片区最多保留 16 张，每张拍完后可单独加滤镜，人物与背景一起调色。黑白菲林有 **Classic、Soft Matte、Deep Noir、Fine Grain**，其中 Soft Matte 反差最低，Deep Noir 黑位最深。

### 排版、保存与分享

- **拼图** · 按想要的顺序选照片，再选单张、2×2、四张竖条或 3×3。相纸可选纯色、格纹、牛仔布、豹纹或无边框。有相纸时可用 **Photo size** 改照片大小。
- **动态照片** · 选择 **Live photo** 并勾选 2–4 张，可预览循环切换。导出的是无声短片，浏览器支持时优先生成 MP4，否则生成 WebM。
- **保存与分享** · 单张和拼图可导出 PNG，右下角带手绘 lenskey 水印。手机或平板上点 **Save to Photos**，再选设备提供的存储图像操作。没有这一选项时，可在图片预览里长按保存，或下载文件。**Share** 可打开系统分享菜单，也提供 Rednote、Instagram 等平台的入口。
- **离开前先保存** · 底片仅保留在当前页面内存中，刷新或关闭页面后会清空。虚拟人像背景会按需加载 MediaPipe，人像分割在浏览器中完成。

## English

lenskey is a browser photo booth with screen lighting, single shots, timed four-shot sessions, and photo imports. Grade your photos after capture, arrange a print, and save or share the result.

### Capture and choose frames

1. Open **Enter booth → Start camera** and allow camera access. Phones and tablets start with front-facing 1× framing. When available, lenskey prefers the standard front camera or a verified hardware 1× setting. If the browser only exposes an ultra-wide feed, lenskey crops its center to approximate 1×. On an iPad with an unidentified front camera, tighter framing is the default as well. When **Front framing** is available, use **Full sensor view** for a wider shot.
2. Choose a **Screen light preset**, adjust **Light tint**, or choose a **Screen light color**. Use **Portrait backdrop** separately to keep the camera background or switch to options such as charcoal gradient, burgundy velvet, or cream.
3. Click **Shoot** or press Space. The default countdown is 5 seconds, with 3- and 10-second options. **Four-shot session** takes four timed shots and arranges them into a vertical strip. Press Esc or click **Cancel** to stop and keep any frames already captured.
4. Use **Import photos** to start with existing images. The contact sheet holds up to 16 frames. Each filter grades the full photo, including its background. Try **Classic**, lower-contrast **Soft Matte**, higher-contrast **Deep Noir**, or **Fine Grain** for black and white.

### Arrange, save, and share

- **Prints** · Select frames in order, then pick a single print, 2×2 grid, four-frame strip, or 3×3 grid. Choose solid, tartan, denim, leopard, or borderless paper. **Photo size** scales the frame group on patterned or solid paper.
- **Motion** · Choose **Live photo** and select 2–4 frames. The preview loops through them. Export creates a silent MP4 or WebM clip, depending on browser support.
- **Exports** · Individual frames and collages download as PNGs with the hand-drawn lenskey watermark. On mobile, choose **Save to Photos**, then select your device’s save-image action. If needed, touch and hold the image preview to save it or use the file-download option. **Share** offers the system share menu and links to services such as Rednote and Instagram.
- **Before you leave** · Save any images you want to keep. Frames are held in the current page and cleared when it closes or reloads. Virtual backgrounds load MediaPipe on demand and segment portraits in your browser.

### Run locally · 本地运行

Serve the files in the repository root on localhost or HTTPS for camera access.  
请通过 localhost 或 HTTPS 打开仓库根目录中的网页，浏览器才能申请摄像头权限。

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

[Open localhost · 打开本地预览](http://127.0.0.1:8765/) · [Screen-light reference · 补光参考](https://xhslink.com/o/5IO3UzdmdqQ)
