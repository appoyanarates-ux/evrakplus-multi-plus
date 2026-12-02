/**
 * Ekran çözünürlüğü, DPI ölçeklemesi ve çoklu monitör düzenine göre
 * pencere boyutlarını ve konumunu uyarlayan saf yardımcı fonksiyon.
 */
export function computeAdaptiveWindowBounds(workArea = { x: 0, y: 0, width: 1366, height: 768 }, saved = null) {
  const waX = Number.isFinite(workArea.x) ? workArea.x : 0;
  const waY = Number.isFinite(workArea.y) ? workArea.y : 0;
  const waW = Math.max(640, Number(workArea.width) || 1366);
  const waH = Math.max(480, Number(workArea.height) || 768);
  const minW = Math.min(680, waW);
  const minH = Math.min(500, waH);

  let width = Math.min(1540, Math.max(minW, Math.round(waW * 0.94)));
  let height = Math.min(960, Math.max(minH, Math.round(waH * 0.92)));
  let x;
  let y;
  let maximized = waW <= 1366 || waH <= 768;

  if (saved && typeof saved === 'object') {
    if (Number.isFinite(saved.width) && saved.width >= 400) {
      width = Math.max(minW, Math.min(waW, Math.round(saved.width)));
    }
    if (Number.isFinite(saved.height) && saved.height >= 350) {
      height = Math.max(minH, Math.min(waH, Math.round(saved.height)));
    }
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const maxX = waX + Math.max(0, waW - 120);
      const maxY = waY + Math.max(0, waH - 80);
      if (saved.x >= waX - 40 && saved.x <= maxX && saved.y >= waY - 20 && saved.y <= maxY) {
        x = Math.max(waX, Math.min(waX + Math.max(0, waW - width), Math.round(saved.x)));
        y = Math.max(waY, Math.min(waY + Math.max(0, waH - height), Math.round(saved.y)));
      }
    }
    if (typeof saved.maximized === 'boolean') {
      maximized = saved.maximized;
    }
  }

  return { width, height, minWidth: minW, minHeight: minH, x, y, maximized };
}
