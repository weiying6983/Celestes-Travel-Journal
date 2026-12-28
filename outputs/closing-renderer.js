// Rasterize each page before the turn. No independently composited photo,
// stamp or text nodes participate in the 3D scene.
(function (root, factory) {
  const renderer = factory(typeof module === "object" && module.exports ? require("./photo-geometry") : root.PhotoGeometry);
  if (typeof module === "object" && module.exports) module.exports = renderer;
  else root.ClosingPageRenderer = renderer;
})(globalThis, function (photoGeometry) {
  function withPage(context, width, height, draw) {
    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    context.clip();
    draw();
    context.restore();
  }

  function rotated(context, x, y, degrees, draw) {
    context.save();
    context.translate(x, y);
    context.rotate(degrees * Math.PI / 180);
    draw();
    context.restore();
  }

  function contain(imageWidth, imageHeight, width, height) {
    const scale = Math.min(width / imageWidth, height / imageHeight);
    return { width: imageWidth * scale, height: imageHeight * scale };
  }

  function drawPhotos(context, width, height, photos, mobile) {
    withPage(context, width, height, () => {
      for (const photo of [...photos].sort((a, b) => a.order - b.order)) {
        const image = photo.reviewElement.querySelector("img");
        const w = width * photo.width / 100;
        const border = mobile ? 2 : 1;
        const padding = mobile ? 8 : 4;
        const frame = mobile
          ? photoGeometry.frameSize(w, image.naturalWidth / image.naturalHeight, padding, border, 18)
          : null;
        const h = frame ? frame.height : w / photo.aspect;
        rotated(context, width * photo.x / 100, height * photo.y / 100, photo.rotation, () => {
          context.save();
          context.shadowColor = "rgba(37, 30, 23, .2)";
          context.shadowOffsetX = mobile ? 2 : 1;
          context.shadowOffsetY = mobile ? 6 : 3;
          context.shadowBlur = mobile ? 14 : 7;
          context.fillStyle = "#fffdf8";
          context.fillRect(-w / 2, -h / 2, w, h);
          context.restore();
          context.strokeStyle = "rgba(23, 22, 21, .86)";
          context.lineWidth = border;
          context.strokeRect((-w + border) / 2, (-h + border) / 2, w - border, h - border);
          if (frame) {
            context.drawImage(image, -w / 2 + frame.imageLeft, -h / 2 + frame.imageTop,
              frame.imageWidth, frame.imageHeight);
          } else {
            const availableWidth = Math.max(1, w - 2 * (padding + border));
            const availableHeight = Math.max(1, h - 2 * (padding + border));
            const fit = contain(image.naturalWidth, image.naturalHeight, availableWidth, availableHeight);
            context.drawImage(image, -fit.width / 2, -fit.height / 2, fit.width, fit.height);
          }
        });
      }
    });
  }

  function drawNotes(context, width, height, lines, stamps) {
    withPage(context, width, height, () => {
      if (lines) {
        context.save();
        context.beginPath();
        context.rect(lines.padding, lines.padding, width - 2 * lines.padding, height - 2 * lines.padding);
        context.clip();
        context.font = lines.font;
        context.fillStyle = lines.color;
        context.textBaseline = "alphabetic";
        context.textAlign = "left";
        if (lines.direction) context.direction = lines.direction;
        const metrics = context.measureText("Mg");
        const ascent = metrics.fontBoundingBoxAscent || lines.fontSize * .8;
        for (const line of lines.items) context.fillText(line.text, line.x, line.y + ascent);
        context.restore();
      }
      for (const stamp of stamps) {
        const image = stamp.reviewElement;
        const w = Math.min(stamp.width, width * .72);
        const h = w * image.naturalHeight / image.naturalWidth;
        rotated(context, width * stamp.x / 100, height * stamp.y / 100, stamp.rotation, () => {
          context.drawImage(image, -w / 2, -h / 2, w, h);
        });
      }
    });
  }

  function createPage(width, height, density, draw, createCanvas) {
    const canvas = createCanvas();
    // Bound memory on very large displays while keeping the logical geometry.
    const scale = Math.min(density, 4096 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    draw(context);
    return canvas;
  }

  // Match the rotated slot's top-left corner without changing the cover's
  // layout size or typography during the final handover.
  function coverHandoff(bounds, target, size) {
    const angle = -0.2 * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    return {
      dx: target.left + target.width / 2 - size.width / 2 * c + size.height / 2 * s - bounds.left,
      dy: target.top + target.height / 2 - size.width / 2 * s - size.height / 2 * c - bounds.top,
      scaleX: size.width / (bounds.width / 2),
      scaleY: size.height / bounds.height,
    };
  }

  return { drawPhotos, drawNotes, createPage, coverHandoff };
});
