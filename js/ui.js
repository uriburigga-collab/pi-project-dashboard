/*
 * 화면 안 대화상자와 파일 저장.
 * 브라우저 기본 alert/confirm 대신 사용한다(공유 페이지에서는 기본 대화상자가 막혀 있음).
 */
window.App = window.App || {};
App.ui = (function () {
  let host = null, resolver = null;

  function ensure() {
    if (host) return host;
    host = document.createElement('div');
    host.className = 'modal-backdrop dlg-backdrop';
    host.hidden = true;
    host.innerHTML = `<div class="modal dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgTitle">
      <div class="modal-head"><h2 id="dlgTitle"></h2></div>
      <div class="modal-body"><p class="dlg-msg" id="dlgMsg"></p></div>
      <div class="modal-foot" id="dlgFoot"></div></div>`;
    document.body.appendChild(host);
    host.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } });
    return host;
  }

  function finish(v) {
    if (!host) return;
    host.hidden = true;
    const r = resolver; resolver = null;
    if (r) r(v);
  }

  /** 버튼 여러 개 중 하나 선택 → 선택한 value, 닫으면 null */
  function choose(message, buttons, title) {
    ensure();
    if (resolver) finish(null);
    host.querySelector('#dlgTitle').textContent = title || '확인';
    host.querySelector('#dlgMsg').textContent = message;
    const foot = host.querySelector('#dlgFoot');
    foot.innerHTML = '';
    const sp = document.createElement('span'); sp.className = 'spacer'; foot.appendChild(sp);
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn' + (b.primary ? ' btn-primary' : '') + (b.danger ? ' btn-danger-solid' : '');
      el.textContent = b.label;
      el.addEventListener('click', () => finish(b.value));
      foot.appendChild(el);
    });
    host.hidden = false;
    const focusBtn = foot.querySelector('.btn-primary, .btn-danger-solid') || foot.querySelector('button');
    setTimeout(() => focusBtn && focusBtn.focus(), 0);
    return new Promise(res => { resolver = res; });
  }

  async function confirm(message, opts) {
    opts = opts || {};
    const v = await choose(message, [
      { label: opts.cancel || '취소', value: false },
      { label: opts.ok || '확인', value: true, primary: !opts.danger, danger: !!opts.danger }
    ], opts.title);
    return v === true;
  }

  function alert(message, title) {
    return choose(message, [{ label: '확인', value: true, primary: true }], title || '알림');
  }

  return { choose, confirm, alert };
})();

/** 파일 저장 — 로컬 실행은 브라우저 다운로드, 공유 페이지는 shared-boot.js 가 바꿔 끼운다 */
App.saveFile = async function (filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
};

/** 엑셀 저장도 App.saveFile 을 거치게 한다 */
App.saveWorkbook = function (wb, filename) {
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return App.saveFile(filename, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
};

/** 수정 기록: 바뀐 항목 이름을 모아 history 끝에 추가(최근 20건 유지) */
App.FIELD_LABELS = {
  name: '프로젝트명', team: '담당팀', type: '유형', owner: '담당자', startDate: '시작일', endDate: '완료 예정일',
  kpiName: 'KPI 항목', kpiUnit: 'KPI 단위', kpiDirection: 'KPI 유형', baseline: '기준값', target: 'KPI 목표', actual: 'KPI 실적',
  unitValue: '단위당 효과금액', annualQty: '연간 적용 수량', formulaType: '산출식 유형', customFormula: '산출식',
  p1: '변수1', p2: '변수2', p3: '변수3', effectPeriod: '산출 기간', periodNote: '산출 기간 설명',
  progress: '진행률', status: '상태', activities: '주요 추진내용', remarks: '비고', isSample: '데이터 구분'
};
App.makeHistory = function (old, next, action, by, at) {
  const prev = old && Array.isArray(old.history) ? old.history : [];
  let fields = [];
  if (old) fields = Object.keys(App.FIELD_LABELS).filter(k => String(old[k] == null ? '' : old[k]) !== String(next[k] == null ? '' : next[k])).map(k => App.FIELD_LABELS[k]);
  if (old && !fields.length && action === '수정') return prev;   // 바뀐 것이 없으면 기록하지 않음
  const entry = { at, by: by || null, action, fields: fields.slice(0, 12) };
  return prev.concat([entry]).slice(-20);
};

/** 사람 이름 표시 — 로컬은 이름 정보가 없음, 공유 페이지에서 채워짐 */
App.people = App.people || { name: () => '' };
