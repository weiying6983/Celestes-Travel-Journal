// Convert viewport pointer positions to the paper's coordinate system. Three
// points on the paper account for CSS zoom, translation and the book's tilt.
(function (root, factory) {
  const geometry = factory();
  if (typeof module === "object" && module.exports) module.exports = geometry;
  else root.PhotoGeometry = geometry;
})(globalThis, function () {
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function pageSpace(origin, right, bottom) {
    const ux = right.x - origin.x, uy = right.y - origin.y;
    const vx = bottom.x - origin.x, vy = bottom.y - origin.y;
    const width = Math.hypot(ux, uy), height = Math.hypot(vx, vy);
    const determinant = ux * vy - uy * vx;
    if (!width || !height || Math.abs(determinant) < 1e-6) return null;
    return {
      width, height,
      point(x, y) {
        const dx = x - origin.x, dy = y - origin.y;
        return {
          x: (dx * vy - dy * vx) / determinant * width,
          y: (ux * dy - uy * dx) / determinant * height,
        };
      },
    };
  }

  function extent(width, height, degrees) {
    const angle = degrees * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    return { x: (width * c + height * s) / 2, y: (width * s + height * c) / 2 };
  }

  // A previously clipped photo can move back onto the paper without snapping
  // on the first pointer move. Never increase its existing overhang.
  function constrainCenter(value, halfExtent, pageSize, initial) {
    const low = Math.min(pageSize / 2, halfExtent);
    const high = Math.max(pageSize / 2, pageSize - halfExtent);
    return clamp(value, Math.min(low, initial), Math.max(high, initial));
  }

  function resizedWidth(startWidth, frameWidth, frameHeight, dx, dy, degrees) {
    const a = degrees * Math.PI / 180;
    const localX = dx * Math.cos(a) + dy * Math.sin(a);
    const localY = -dx * Math.sin(a) + dy * Math.cos(a);
    const squared = frameWidth ** 2 + frameHeight ** 2;
    return squared ? startWidth * (1 + 2 * (localX * frameWidth + localY * frameHeight) / squared) : startWidth;
  }

  function maxResizeWidth(startPercent, frameWidth, frameHeight, aspect, degrees, centerX, centerY, pageWidth, pageHeight) {
    const a = degrees * Math.PI / 180;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    // The image height changes with its width; the paper margins stay fixed.
    const extraHeight = frameHeight - frameWidth / aspect;
    const maxX = (2 * Math.min(centerX, pageWidth - centerX) - s * extraHeight) / (c + s / aspect);
    const maxY = (2 * Math.min(centerY, pageHeight - centerY) - c * extraHeight) / (s + c / aspect);
    return Math.max(startPercent, Math.min(maxX, maxY) / pageWidth * 100);
  }

  function frameSize(width, aspect, padding, border, bottomPadding) {
    const imageWidth = Math.max(1, width - 2 * (padding + border));
    const imageHeight = imageWidth / aspect;
    return { width, height: imageHeight + padding + bottomPadding + 2 * border,
      imageWidth, imageHeight, imageLeft: padding + border, imageTop: padding + border };
  }

  return { pageSpace, extent, constrainCenter, resizedWidth, maxResizeWidth, frameSize };
});
