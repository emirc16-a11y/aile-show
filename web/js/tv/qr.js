// QR-Code als SVG (Bibliothek liegt im Repo unter vendor/).
import qrcode from '../../vendor/qrcode.mjs';

export function qrSvg(text, size) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    }
  }
  return '<svg role="img" aria-label="QR-Code zum Beitreten" viewBox="-1 -1 ' + (n + 2) + ' ' + (n + 2) + '" width="' + size + '" height="' + size +
    '" shape-rendering="crispEdges"><path fill="#0A1433" d="' + d + '"/></svg>';
}
