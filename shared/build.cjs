/*
 * 공유 페이지 빌드: 로컬 웹앱 파일을 한 장짜리 HTML(claude.ai 공유 페이지용)로 합친다.
 *   node shared/build.cjs
 * 결과: shared/dist/pi-shared.html
 * 저장소(store.js)는 공유 저장소 버전(shared/js/store.shared.js)이 덮어쓰고,
 * 차트·엑셀 라이브러리는 cdnjs에서 불러온다.
 */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = p => fs.readFileSync(path.join(root, p), 'utf8');

const html = rd('index.html');
let bodyHtml = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script src="lib/'));

// 공유 페이지용 화면 조정
bodyHtml = bodyHtml
  .replace('<span id="dataModeBadge" class="badge"></span>',
    '<span class="me-chip" id="meChip" hidden><img alt=""><span></span></span>\n        <span id="dataModeBadge" class="badge"></span>')
  .replace('<div class="list-summary" id="listSummary"></div>',
    '<div class="recent" id="recentChanges"></div>\n      <div class="list-summary" id="listSummary"></div>')
  .replace(/<footer class="footer muted">[\s\S]*?<\/footer>/,
    '<footer class="footer muted">\n      이 페이지를 연 동료 모두가 같은 데이터를 봅니다. 저장하면 다른 사람 화면에도 바로 반영되고, 프로젝트마다 마지막 수정자와 수정 기록이 남습니다.\n    </footer>');
['meChip', 'recentChanges', 'storageWarning'].forEach(id => { if (!bodyHtml.includes(`id="${id}"`)) throw new Error('missing #' + id); });

const css = rd('css/style.css') + '\n' + rd('shared/shared.css');

const jsFiles = [
  'js/ui.js', 'js/config.js', 'js/formula.js', 'js/calc.js', 'js/sample.js',
  'js/store.js', 'shared/js/store.shared.js',
  'js/dashboard.js', 'js/typeAnalysis.js', 'js/table.js', 'js/modal.js', 'js/export.js', 'js/import.js',
  'shared/js/shared-boot.js', 'js/app.js'
];
const js = jsFiles.map(f => `/* ===== ${f} ===== */\n` + rd(f)).join('\n').replace(/<\/script/gi, '<\\/script');

const out = `<title>성과개선 프로젝트 종합관리</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${css}
</style>
${bodyHtml.trim()}
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<script>
${js}
</script>
`;
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
const dest = path.join(__dirname, 'dist', 'pi-shared.html');
fs.writeFileSync(dest, out);
console.log('built', dest, (out.length / 1024).toFixed(0) + ' KB');

// 로컬 테스트판: 가짜 claude 를 먼저 넣고, 라이브러리는 로컬 lib/ 사용
const test = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="../test/mock-claude.js"></script></head><body>
${out.replace('https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js', '../../lib/chart.umd.min.js')
     .replace('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', '../../lib/xlsx.full.min.js')}
</body></html>`;
fs.writeFileSync(path.join(__dirname, 'dist', 'pi-shared.test.html'), test);
