/*
 * 엑셀(.xlsx/.xls/.csv) 업로드 → 열 이름 자동 매칭 → 값 변환·검증 → 미리보기 → 적용
 * 이 앱에서 내려받은 엑셀과 업로드 양식을 그대로 다시 올릴 수 있고,
 * 열 순서가 달라도, 비슷한 열 이름(예: '과제명', '진행률', '종료일')도 인식한다.
 * 개선수치·달성률·효과금액 같은 계산 열은 읽지 않고 항상 다시 계산한다.
 */
App.importer = (function () {
  const C = App.config, K = App.calc;
  const $ = id => document.getElementById(id);
  const esc = s => App.table.esc(s);

  /* 필드 → 인식할 열 이름(앞에 있을수록 우선) */
  const FIELDS = [
    ['id', '프로젝트 ID', ['프로젝트 ID', 'ID', '과제번호', '과제 ID', '프로젝트번호', '관리번호']],
    ['name', '프로젝트명', ['프로젝트명', '과제명', '프로젝트 이름', '과제 이름']],
    ['team', '담당팀', ['담당팀', '담당부서', '부서', '팀', '주관팀']],
    ['type', '프로젝트 유형', ['프로젝트 유형', '유형', '과제 유형', '분류', '구분 유형']],
    ['owner', '담당자', ['담당자', '책임자', 'PM', '과제리더', '리더']],
    ['startDate', '시작일', ['시작일', '착수일', '시작 일자', '시작예정일']],
    ['endDate', '완료 예정일', ['완료 예정일', '완료예정일', '종료 예정일', '종료일', '완료일', '마감일']],
    ['kpiName', 'KPI 항목', ['KPI 항목', 'KPI', 'KPI명', '성과지표', '지표']],
    ['kpiUnit', 'KPI 단위', ['KPI 단위', '단위']],
    ['kpiDirection', 'KPI 유형', ['KPI 유형', 'KPI 방향', '지표 유형', '증감 유형', '개선 방향']],
    ['baseline', '개선 전 기준값', ['개선 전 기준값', '기준값', '개선전', '개선 전', 'Baseline']],
    ['target', 'KPI 목표', ['KPI 목표', 'KPI 목표값', '목표값', '목표']],
    ['actual', 'KPI 실적', ['KPI 실적', 'KPI 실적값', '실적값', '실적']],
    ['progress', '프로젝트 진행률(%)', ['프로젝트 진행률(%)', '진행률(%)', '진행률', '프로젝트 진행률', '진척률']],
    ['status', '프로젝트 상태', ['입력 상태', '프로젝트 상태', '상태', '진행 상태']],
    ['statusDisp', '표시 상태', ['표시 상태']],
    ['formulaType', '산출식 유형', ['산출식 유형', '산출 방식', '효과 산출식 유형']],
    ['customFormula', '산출식', ['산출식', '사용자 정의 산출식', '효과금액 산출식']],
    ['unitValue', '단위당 효과금액(원)', ['단위당 효과금액(원)', '단위당 효과금액', '단가', '단위 효과금액']],
    ['annualQty', '연간 적용 수량', ['연간 적용 수량', '연간 적용 횟수', '연간 적용 시간', '적용 수량', '수량']],
    ['p1', '변수1', ['변수1']], ['p2', '변수2', ['변수2']], ['p3', '변수3', ['변수3']],
    ['effectPeriod', '산출 기간', ['산출 기간', '효과 산출 기간', '산출기간 구분']],
    ['periodNote', '산출 기간 설명', ['산출 기간 설명', '산출기간 비고']],
    ['activities', '주요 추진내용', ['주요 추진내용', '주요 추진 내용', '추진내용', '추진 내용']],
    ['remarks', '비고', ['비고', '메모', '특이사항']],
    ['isSample', '데이터 구분', ['데이터 구분']]
  ];
  /* 이 앱이 계산하는 열 — 업로드 시 무시(재계산) */
  const COMPUTED = ['KPI 개선수치', '개선수치', 'KPI 달성률(%)', 'KPI 달성률', '달성률', '발생효과금액(원)', '발생효과금액', '효과금액', '산출 결과'];

  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^0-9a-z가-힣]/g, '');

  /* ---------- 값 변환 ---------- */
  function toNum(v, warn, label) {
    if (v == null) return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v).replace(/[,\s원%]/g, '').replace(/[−–]/g, '-');
    if (s === '' || s === '-' || s === '미입력') return null;
    const n = Number(s);
    if (Number.isNaN(n)) { warn(`${label} "${v}"는 숫자가 아니어서 미입력으로 처리`); return null; }
    return n;
  }
  const pad = n => String(n).padStart(2, '0');
  function toDate(v, warn, label) {
    if (v == null || v === '') return '';
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    if (typeof v === 'number') {
      const d = XLSX.SSF.parse_date_code(v);
      if (d && d.y > 1900) return `${d.y}-${pad(d.m)}-${pad(d.d)}`;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
    if (!m) m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad(mo)}-${pad(d)}`;
    }
    warn(`${label} "${v}"를 날짜로 읽을 수 없어 미입력으로 처리`);
    return '';
  }
  function toType(v, warn) {
    const s = String(v || '').trim();
    if (!s) { warn('프로젝트 유형이 없어 "기타"로 지정'); return '기타'; }
    const hit = C.TYPES.find(t => norm(t) === norm(s));
    if (hit) return hit;
    const rules = [['생산성', '생산성 향상'], ['품질', '품질 개선'], ['불량', '품질 개선'], ['원가', '원가 절감'], ['비용', '원가 절감'],
      ['에너지', '에너지 절감'], ['전력', '에너지 절감'], ['설비', '설비 효율 개선'], ['안전', '안전 및 환경 개선'], ['환경', '안전 및 환경 개선']];
    const r = rules.find(([k]) => s.includes(k));
    if (r) return r[1];
    warn(`프로젝트 유형 "${s}"를 인식하지 못해 "기타"로 지정`);
    return '기타';
  }
  function toStatus(v, progress, warn) {
    const s = norm(String(v || '').replace('(자동)', ''));
    const map = { '계획': '계획', '대기': '계획', '예정': '계획', '진행중': '진행 중', '진행': '진행 중', '추진중': '진행 중',
      '완료': '완료', '종료': '완료', '지연': '지연', '보류': '보류', '중단': '보류' };
    if (map[s]) return map[s];
    const guess = progress >= 100 ? '완료' : progress > 0 ? '진행 중' : '계획';
    warn(v ? `상태 "${v}"를 인식하지 못해 진행률 기준으로 "${guess}" 지정` : `상태가 없어 진행률 기준으로 "${guess}" 지정`);
    return guess;
  }
  function toDirection(v, b, t, warn) {
    const s = String(v || '');
    if (/감소|↓|낮을수록|down/i.test(s)) return '감소형';
    if (/증가|↑|높을수록|up/i.test(s)) return '증가형';
    if (b != null && t != null) {
      const d = t < b ? '감소형' : '증가형';
      warn(`KPI 유형이 없어 목표값 기준으로 "${d}" 판단`);
      return d;
    }
    return '증가형';
  }
  function toFormula(typeVal, exprVal, warn) {
    const t = norm(typeVal), e = String(exprVal || '').trim();
    let key = Object.keys(C.FORMULAS).find(k => norm(k) === t || norm(C.FORMULAS[k].name) === t);
    if (!key && t) { if (t.includes('사용자')) key = 'custom'; else warn(`산출식 유형 "${typeVal}"를 인식하지 못함`); }
    if (key && key !== 'custom') return { formulaType: key, customFormula: '' };
    if (e) {
      // 템플릿 식과 같은 식이면 템플릿으로, 다르면 사용자 정의로
      if (!key) {
        const same = Object.keys(C.FORMULAS).find(k => k !== 'custom' && norm(C.FORMULAS[k].expr) === norm(e));
        if (same) return { formulaType: same, customFormula: '' };
      }
      const err = App.formula.validate(e);
      if (err) warn(`산출식 "${e}" 오류: ${err}`);
      return { formulaType: 'custom', customFormula: e };
    }
    if (key === 'custom') warn('사용자 정의 산출식인데 산출식이 비어 있음');
    return { formulaType: key || 'default', customFormula: '' };
  }

  /* ---------- 시트 읽기 ---------- */
  function pickSheet(wb) {
    const named = wb.SheetNames.find(n => /프로젝트|목록|과제|업로드|입력/.test(n));
    // 프로젝트명 열이 있는 첫 시트
    const ordered = named ? [named, ...wb.SheetNames.filter(n => n !== named)] : wb.SheetNames;
    for (const n of ordered) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true });
      const h = findHeaderRow(rows);
      if (h >= 0) return { name: n, rows, headerRow: h };
    }
    return null;
  }
  function findHeaderRow(rows) {
    const names = ['프로젝트명', '과제명', '프로젝트이름', '과제이름'];
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      if ((rows[i] || []).some(c => names.includes(norm(c)))) return i;
    }
    return -1;
  }

  function mapColumns(headers) {
    const used = new Set(), map = {}, matched = [];
    FIELDS.forEach(([field, label, aliases]) => {
      for (const a of aliases) {
        const idx = headers.findIndex((h, i) => !used.has(i) && norm(h) && norm(h) === norm(a));
        if (idx >= 0) { used.add(idx); map[field] = idx; matched.push({ header: headers[idx], label }); break; }
      }
    });
    const computed = [], ignored = [];
    headers.forEach((h, i) => {
      if (used.has(i) || !String(h == null ? '' : h).trim()) return;
      (COMPUTED.some(c => norm(c) === norm(h)) ? computed : ignored).push(String(h));
    });
    return { map, matched, computed, ignored };
  }

  /** 워크북 → { records, issues, ... } */
  function parseWorkbook(wb) {
    const sheet = pickSheet(wb);
    if (!sheet) throw new Error('"프로젝트명" 열을 찾지 못했습니다. 첫 15행 안에 열 제목 행이 있어야 합니다. [엑셀 양식]을 내려받아 참고하세요.');
    const headers = sheet.rows[sheet.headerRow].map(h => h == null ? '' : String(h).trim());
    const cols = mapColumns(headers);
    const data = sheet.rows.slice(sheet.headerRow + 1);
    const get = (row, f) => cols.map[f] == null ? null : row[cols.map[f]];
    const blank = v => v == null || String(v).trim() === '';

    // 진행률이 0~1 사이 소수로만 들어있으면(엑셀 % 서식) ×100
    let progressScale = 1;
    if (cols.map.progress != null) {
      const vals = data.map(r => get(r, 'progress')).filter(v => typeof v === 'number');
      if (vals.length && vals.every(v => v >= 0 && v <= 1) && vals.some(v => v > 0)) progressScale = 100;
    }

    const records = [], issues = [], seenIds = new Set();
    let skipped = 0, emptyRows = 0;
    data.forEach((row, i) => {
      const excelRow = sheet.headerRow + i + 2;
      if (!row || row.every(blank)) { emptyRows++; return; }
      const warns = [];
      const warn = m => warns.push(m);
      const name = String(get(row, 'name') == null ? '' : get(row, 'name')).trim();
      if (!name) { skipped++; issues.push({ row: excelRow, level: 'error', msg: '프로젝트명이 없어 제외' }); return; }

      const baseline = toNum(get(row, 'baseline'), warn, '기준값');
      const target = toNum(get(row, 'target'), warn, 'KPI 목표');
      const actual = toNum(get(row, 'actual'), warn, 'KPI 실적');
      let progress = toNum(get(row, 'progress'), warn, '진행률');
      if (progress != null) progress = Math.round(progress * progressScale * 10) / 10;
      if (progress != null && (progress < 0 || progress > 100)) { warn(`진행률 ${progress}%를 0~100 범위로 보정`); progress = Math.min(100, Math.max(0, progress)); }
      const statusSrc = !blank(get(row, 'status')) ? get(row, 'status') : get(row, 'statusDisp');
      const startDate = toDate(get(row, 'startDate'), warn, '시작일');
      const endDate = toDate(get(row, 'endDate'), warn, '완료 예정일');
      if (startDate && endDate && endDate < startDate) warn('완료 예정일이 시작일보다 빠름');
      if (!endDate) warn('완료 예정일 미입력 — 자동 지연 판정 불가');
      if (baseline != null && target != null && baseline === target) warn('목표값이 기준값과 같아 달성률 산출불가');

      let id = String(get(row, 'id') == null ? '' : get(row, 'id')).trim();
      if (id && !/^[A-Za-z0-9_\-.~:@+]{1,100}$/.test(id) || id === '.' || id === '..') { warn(`ID "${id}"에 쓸 수 없는 문자(한글·공백 등)가 있어 새 ID를 부여`); id = ''; }
      if (id && seenIds.has(id)) { warn(`파일 안에서 ID ${id}가 중복되어 새 ID를 부여`); id = ''; }
      if (id) seenIds.add(id);

      const f = toFormula(get(row, 'formulaType'), get(row, 'customFormula'), warn);
      const rec = {
        id, name,
        team: String(get(row, 'team') || '').trim(),
        type: toType(get(row, 'type'), warn),
        owner: String(get(row, 'owner') || '').trim(),
        startDate, endDate,
        kpiName: String(get(row, 'kpiName') || '').trim(),
        kpiUnit: String(get(row, 'kpiUnit') || '').trim(),
        kpiDirection: toDirection(get(row, 'kpiDirection'), baseline, target, warn),
        baseline, target, actual,
        unitValue: toNum(get(row, 'unitValue'), warn, '단위당 효과금액'),
        annualQty: toNum(get(row, 'annualQty'), warn, '연간 적용 수량'),
        formulaType: f.formulaType, customFormula: f.customFormula,
        p1: toNum(get(row, 'p1'), warn, '변수1'), p2: toNum(get(row, 'p2'), warn, '변수2'), p3: toNum(get(row, 'p3'), warn, '변수3'),
        effectPeriod: /실적/.test(String(get(row, 'effectPeriod') || '')) ? '실적 기간' : '연간 환산',
        periodNote: String(get(row, 'periodNote') || '').trim(),
        progress: progress == null ? 0 : progress,
        status: toStatus(statusSrc, progress || 0, warn),
        activities: String(get(row, 'activities') || '').trim(),
        remarks: String(get(row, 'remarks') || '').trim(),
        isSample: String(get(row, 'isSample') || '').trim() === '샘플'
      };
      records.push({ rec, row: excelRow });
      warns.forEach(m => issues.push({ row: excelRow, level: 'warn', msg: m, name }));
    });

    if (!records.length) throw new Error('가져올 프로젝트 행이 없습니다. (프로젝트명이 있는 행만 가져옵니다)');
    return { sheetName: sheet.name, headerRow: sheet.headerRow + 1, cols, records, issues, skipped, emptyRows, progressScale };
  }

  /* ---------- 미리보기 ---------- */
  let pending = null;

  function defaultMode() {
    const all = App.store.all();
    return all.length && all.every(p => p.isSample) ? 'replaceSamples' : 'merge';
  }

  function countFor(mode) {
    const cur = App.store.all();
    const base = mode === 'replace' ? [] : mode === 'replaceSamples' ? cur.filter(p => !p.isSample) : cur;
    const ids = new Set(base.map(p => p.id));
    let upd = 0, add = 0;
    pending.parsed.records.forEach(({ rec }) => { if (rec.id && ids.has(rec.id)) upd++; else add++; });
    const removed = mode === 'replace' ? cur.length : mode === 'replaceSamples' ? cur.length - base.length : 0;
    return { add, upd, removed, after: base.length + add };
  }

  function renderPreview() {
    const P = pending.parsed;
    const mode = document.querySelector('input[name="impMode"]:checked').value;
    const c = countFor(mode);
    const warnRows = new Set(P.issues.filter(x => x.level === 'warn').map(x => x.row)).size;

    $('impSummary').innerHTML = `
      <div class="co"><span>파일 / 시트</span><strong style="font-size:14px">${esc(pending.fileName)}<br><small class="muted">시트 "${esc(P.sheetName)}" · 제목 ${P.headerRow}행</small></strong></div>
      <div class="co"><span>가져올 프로젝트</span><strong>${P.records.length}건</strong></div>
      <div class="co"><span>신규 추가 / ID 일치 갱신</span><strong>${c.add} / ${c.upd}건</strong></div>
      <div class="co"><span>적용 후 전체</span><strong>${c.after}건</strong>${c.removed ? `<small class="rate-bad"> (기존 ${c.removed}건 삭제)</small>` : ''}</div>`;

    $('impColumns').innerHTML =
      `<div><b>인식한 열 ${P.cols.matched.length}개</b> ${P.cols.matched.map(m => `<span class="chip" title="→ ${esc(m.label)}">${esc(m.header)}${norm(m.header) !== norm(m.label) ? ' → ' + esc(m.label) : ''}</span>`).join(' ')}</div>` +
      (P.cols.computed.length ? `<div class="hint">자동 계산되는 열(파일 값 대신 다시 계산): ${P.cols.computed.map(esc).join(', ')}</div>` : '') +
      (P.cols.ignored.length ? `<div class="hint">인식하지 못해 무시한 열: ${P.cols.ignored.map(esc).join(', ')}</div>` : '') +
      (P.progressScale === 100 ? `<div class="hint">진행률이 0~1 소수(엑셀 % 서식)로 되어 있어 ×100 했습니다.</div>` : '');

    const errs = P.issues.filter(x => x.level === 'error');
    const warns = P.issues.filter(x => x.level === 'warn');
    $('impIssues').innerHTML = (errs.length || warns.length)
      ? `<div class="hint"><b class="rate-bad">제외 ${P.skipped}행</b> · <b class="rate-warn">확인 필요 ${warnRows}행(${warns.length}건)</b> — 경고 행도 가져오며, 가져온 뒤 목록에서 수정할 수 있습니다.</div>
         <ul class="issue-list">${P.issues.slice(0, 60).map(x => `<li class="${x.level === 'error' ? 'rate-bad' : ''}">${x.row}행${x.name ? ' · ' + esc(x.name) : ''}: ${esc(x.msg)}</li>`).join('')}${P.issues.length > 60 ? `<li>… 외 ${P.issues.length - 60}건</li>` : ''}</ul>`
      : `<div class="hint rate-ok">모든 행이 문제없이 인식되었습니다.</div>`;

    const rows = P.records.slice(0, 8).map(({ rec, row }) => {
      const e = K.enrich(rec);
      return `<tr><td>${row}</td><td>${esc(rec.id) || '<i class="na">자동</i>'}</td><td>${esc(rec.name)}</td><td>${esc(rec.type)}</td>
        <td>${e._status}${e._autoDelay ? '(자동)' : ''}</td><td class="r">${K.fmtNum(rec.baseline)} → ${K.fmtNum(rec.target)} / ${K.fmtNum(rec.actual)}</td>
        <td class="r ${C.rateClass(e._rate)}">${e._rate == null ? '산출불가' : K.pct(e._rate)}</td>
        <td class="r">${e._eff.state === 'ok' ? K.won(e._amount) : e._eff.state === 'noEffect' ? '효과 없음' : '<i class="na">산출불가</i>'}</td></tr>`;
    }).join('');
    $('impPreview').innerHTML = `<table class="grid"><thead><tr><th>엑셀 행</th><th>ID</th><th>프로젝트명</th><th>유형</th><th>상태</th><th class="r">기준 → 목표 / 실적</th><th class="r">달성률</th><th class="r">효과금액</th></tr></thead><tbody>${rows}</tbody></table>` +
      (P.records.length > 8 ? `<div class="hint">처음 8건만 표시 — 전체 ${P.records.length}건을 가져옵니다.</div>` : '');

    $('btnImpApply').textContent = `${P.records.length}건 적용`;
  }

  function openPreview(fileName, parsed) {
    pending = { fileName, parsed };
    const replaceOpt = document.querySelector('input[name="impMode"][value="replace"]');
    if (replaceOpt) replaceOpt.closest('label').hidden = !!(App.perm && !App.perm.admin);
    const m = defaultMode();
    document.querySelectorAll('input[name="impMode"]').forEach(r => { r.checked = r.value === m; });
    $('importModal').hidden = false;
    renderPreview();
  }

  async function apply() {
    if (!pending) return;
    const mode = document.querySelector('input[name="impMode"]:checked').value;
    const c = countFor(mode);
    if (c.removed && !await App.ui.confirm(`기존 데이터 ${c.removed}건이 삭제됩니다. 되돌릴 수 없습니다.\n필요하면 먼저 JSON 백업을 받으세요.`, { ok: '삭제하고 적용', danger: true })) return;
    const records = pending.parsed.records.map(x => x.rec);
    $('importModal').hidden = true;
    pending = null;
    let r;
    try { r = await App.store.importProjects(records, mode); }
    catch (e) { App.ui.alert('엑셀 내용을 저장하지 못했습니다.\n\n' + (e.message || e), '적용 실패'); return; }
    App.state.filters = { search: '', owner: '', type: '', status: '', source: '', flag: '' };
    App.state.page = 1; App.table.syncControls(); App.render();
    App.toast(`엑셀 적용 완료 — 신규 ${r.added}건, 갱신 ${r.updated}건${r.removed ? `, 삭제 ${r.removed}건` : ''}${r.failed ? `, 실패 ${r.failed}건` : ''}`);
  }

  /* ---------- 파일 처리 ---------- */
  function handleFile(file) {
    if (typeof XLSX === 'undefined') { App.ui.alert('엑셀 라이브러리를 불러오지 못했습니다.'); return; }
    if (App.perm && !App.perm.write) { App.ui.alert('보기 권한만 있어 데이터를 올릴 수 없습니다. 편집 권한은 페이지 소유자에게 요청하세요.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const wb = XLSX.read(new Uint8Array(reader.result), { type: 'array', cellDates: true });
        openPreview(file.name, parseWorkbook(wb));
      } catch (e) {
        App.ui.alert('엑셀을 읽지 못했습니다.\n\n' + e.message, '엑셀 업로드');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  /* ---------- 업로드 양식 ---------- */
  function downloadTemplate() {
    const head = ['프로젝트 ID', '프로젝트명', '담당팀', '프로젝트 유형', '담당자', '시작일', '완료 예정일',
      'KPI 항목', 'KPI 단위', 'KPI 유형', '개선 전 기준값', 'KPI 목표', 'KPI 실적',
      '프로젝트 진행률(%)', '프로젝트 상태', '산출식 유형', '산출식', '단위당 효과금액(원)', '연간 적용 수량', '변수1', '변수2', '변수3',
      '산출 기간', '산출 기간 설명', '주요 추진내용', '비고'];
    const ex = [
      ['', '(예시) 냉연 1라인 불량률 저감', '품질보증팀', '품질 개선', '홍길동', '2026-03-02', '2026-12-31',
        '불량률', '%', '감소형', 3.2, 2.0, 2.4, 70, '진행 중', '불량률 개선', '', 15000, 500000, '', '', '',
        '연간 환산', '현재 실적 기준 연간 환산', '불량 유형 파레토 분석 및 검사기준 강화', '예시 행 — 삭제 후 사용'],
      ['', '(예시) 조립 A라인 재작업 시간 단축', '생산1팀', '생산성 향상', '홍길동', '2026-05-01', '2027-02-28',
        '재작업 시간', '시간/월', '감소형', 200, 120, 150, 40, '진행 중', '사용자 정의', '개선수치 × 12 × 단가', 45000, '', '', '', '',
        '연간 환산', '월 절감시간 × 12개월', '초품 검사 강화', '예시 행 — 삭제 후 사용']
    ];
    const ws = XLSX.utils.aoa_to_sheet([head, ...ex]);
    ws['!cols'] = head.map(h => ({ wch: Math.max(12, h.length * 2) }));
    ws['!cols'][1] = { wch: 34 }; ws['!cols'][24] = { wch: 36 };

    const guide = [
      ['항목', '입력 방법'],
      ['필수', '프로젝트명 (없는 행은 제외). 나머지는 비워도 가져오며 "미입력"으로 표시됩니다.'],
      ['프로젝트 ID', '비우면 PRJ-### 자동 부여. 기존과 같은 ID면 [병합] 시 그 프로젝트를 갱신합니다.'],
      ['프로젝트 유형', C.TYPES.join(' / ')],
      ['프로젝트 상태', C.STATUSES.join(' / ') + ' (완료 예정일이 지났는데 미완료면 화면에 자동 지연 표시)'],
      ['KPI 유형', '증가형(높을수록 좋음) / 감소형(낮을수록 좋음). 비우면 목표값과 기준값으로 판단'],
      ['진행률', '0~100 숫자 또는 % 서식 모두 가능'],
      ['날짜', '2026-03-02, 2026.3.2, 20260302, 엑셀 날짜 서식 모두 가능'],
      ['산출식 유형', Object.values(C.FORMULAS).map(f => `${f.name}: ${f.desc}`).join('\n')],
      ['산출식', '산출식 유형이 "사용자 정의"일 때만 입력. 사용 가능 변수: ' + C.FORMULA_VARS.join(', ') + ' / 연산자 + − × ÷ ( )'],
      ['단위당 효과금액 / 연간 적용 수량', '산출식 유형에 따라 의미가 달라집니다 (예: 에너지 절감 → 에너지 단가 / 연간 적용 횟수)'],
      ['산출 기간', '연간 환산 / 실적 기간'],
      ['자동 계산 열', 'KPI 개선수치, 달성률, 발생효과금액은 입력하지 않아도 자동 계산됩니다 (입력해도 무시하고 다시 계산).'],
      ['다른 양식', '열 순서가 달라도 되고, 과제명·진행률·종료일 같은 비슷한 열 이름도 인식합니다. 이 앱의 [엑셀 다운로드] 파일도 그대로 다시 올릴 수 있습니다.']
    ];
    const ws2 = XLSX.utils.aoa_to_sheet(guide);
    ws2['!cols'] = [{ wch: 26 }, { wch: 110 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '프로젝트 입력');
    XLSX.utils.book_append_sheet(wb, ws2, '작성 안내');
    return App.saveWorkbook(wb, '성과개선_프로젝트_업로드양식.xlsx');
  }

  /* ---------- 초기화: 버튼·드래그앤드롭 ---------- */
  function init() {
    $('btnImport').addEventListener('click', () => $('fileImport').click());
    $('fileImport').addEventListener('change', e => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ''; });
    $('btnTemplate').addEventListener('click', downloadTemplate);
    $('btnImpApply').addEventListener('click', apply);
    $('btnImpCancel').addEventListener('click', () => { $('importModal').hidden = true; pending = null; });
    $('impClose').addEventListener('click', () => { $('importModal').hidden = true; pending = null; });
    document.querySelectorAll('input[name="impMode"]').forEach(r => r.addEventListener('change', renderPreview));

    const overlay = $('dropOverlay');
    let depth = 0;
    const hasFile = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', e => { if (!hasFile(e)) return; e.preventDefault(); depth++; overlay.hidden = false; });
    window.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
    window.addEventListener('dragleave', e => { if (!hasFile(e)) return; depth--; if (depth <= 0) { depth = 0; overlay.hidden = true; } });
    window.addEventListener('drop', e => {
      if (!hasFile(e)) return;
      e.preventDefault(); depth = 0; overlay.hidden = true;
      const f = e.dataTransfer.files[0]; if (!f) return;
      if (/\.json$/i.test(f.name)) App.io.restoreFromFile(f);
      else if (/\.(xlsx|xlsm|xls|csv)$/i.test(f.name)) handleFile(f);
      else App.ui.alert('엑셀(.xlsx, .xls, .csv) 또는 JSON 백업 파일만 올릴 수 있습니다.');
    });
  }

  return { init, handleFile, parseWorkbook, downloadTemplate };
})();
