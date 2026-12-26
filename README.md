# lenskey

A browser photo booth with a 4:5 mirrored camera preview and adjustable screen lighting. Start the camera and press Space or Shoot. The timer defaults to five seconds and also offers three and ten seconds. Press Esc to cancel. The contact sheet holds up to 16 photos in memory, so download your photos before refreshing or closing the page.

Choose a filter on a captured frame. It grades the entire picture, including the portrait backdrop. The camera-inspired looks are original approximations. Select photos in print order, then choose a layout, paper and photo size. Every export carries the hand-drawn lenskey watermark at 85% opacity.

Still images export as PNG. Live photo plays two to four frames in order and exports a short, silent MP4 or WebM clip, depending on browser support. Downloads use local dates and session export numbers, such as `lenskey-12-27-2026-01.png`. Hyphens are safe filename separators.

Share opens the device's file sharing menu where supported. The share dialog also offers a download and links to social services so you can attach the file manually. The device controls which apps appear in its share menu.

Serve the static files over HTTPS or localhost for camera access. The virtual portrait backgrounds load MediaPipe on demand from jsDelivr and process the image in the browser.

On phones and tablets, still-image exports open the system share sheet when it accepts PNG files. Choose the photo-library save action when offered. Browsers without file sharing show the image for touch-and-hold saving, with a file download available as a fallback.

Screen light offers nine color-fill looks inspired by the [Rednote lighting reference](https://xhslink.com/o/5IO3UzdmdqQ), plus three soft pastels and a custom color picker. Light Tint blends the selected color with white without changing the device brightness or the portrait backdrop. Black-and-white film offers Classic, Soft Matte, Deep Noir and Fine Grain.

Four-shot sessions run four countdowns and automatically arrange the resulting strip. Cancel from the booth or press Esc. Import photos adds existing images locally without camera permission, up to the same 16-frame limit.
