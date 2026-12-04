/* [하단] 세부 프로젝트 리스트: 검색·필터·정렬·페이지 */
App.table = (function () {
  const C = App.config, K = App.calc;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const na = '<i class="na">미입력</i>';
  const numCell = (v, unit) => v == null ? na : `${K.fmtNum(v)}${unit ? ' <span class="muted">' + esc(unit) + '</span>' : ''}`;

  const COLS = [
    { key: 'id', label: 'ID', sort: p => p.id, html: p => `<span class="num">${esc(p.id)}</span>` },
    { key: 'src', label: '구분', sort: p => p.isSample ? 1 : 0, html: p => p.isSample ? '<span class="badge badge-sample">샘플</span>' : '<span class="badge badge-real">실제</span>' },
    { key: 'name', label: '프로젝트명', sort: p => p.name, html: p => `<span class="pname" title="${esc(p.name)}">${esc(p.name)}</span>` },
    { key: 'type', label: '유형', sort: p => C.TYPES.indexOf(p.type), html: p => esc(p.type) },
    { key: 'team', label: '담당팀', sort: p => p.team, html: p => esc(p.team) },
    { key: 'owner', label: '담당자', sort: p => p.owner, html: p => esc(p.owner) },
    { key: 'startDate', label: '시작일', sort: p => p.startDate, html: p => esc(p.startDate) || na },
    { key: 'endDate', label: '완료 예정일', sort: p => p.endDate, html: p => esc(p.endDate) || na },
    { key: 'kpi', label: 'KPI 항목', sort: p => p.kpiName, html: p => `${esc(p.kpiName) || na} <span class="muted">(${p.kpiDirection === '감소형' ? '▼감소' : '▲증가'})</span>` },
    { key: 'baseline', label: '기준값', r: 1, sort: p => p.baseline, html: p => numCell(p.baseline) },
    { key: 'target', label: 'KPI 목표', r: 1, sort: p => p.target, html: p => numCell(p.target) },
    { key: 'actual', label: 'KPI 실적', r: 1, sort: p => p.actual, html: p => numCell(p.actual, p.kpiUnit) },
    { key: 'imp', label: '개선수치', r: 1, sort: p => p._imp, html: p => p._imp == null ? na : `<span class="${p._imp <= 0 ? 'rate-bad' : ''}">${p._imp > 0 ? '+' : ''}${K.fmtNum(p._imp)}</span>` },
    { key: 'rate', label: 'KPI 달성률', r: 1, sort: p => p._rate, html: p => p._rate == null ? '<i class="na">산출불가</i>' : `<span class="${C.rateClass(p._rate)}">${K.pct(p._rate)}</span>` },
    { key: 'progress', label: '진행률', sort: p => p.progress, html: p => progressBar(p.progress) },
    { key: 'status', label: '상태', sort: p => C.STATUSES.indexOf(p._status), html: p => statusBadge(p) },
    { key: 'unitValue', label: '단위당 효과금액', r: 1, sort: p => p.unitValue, html: p => p.unitValue == null ? (p.formulaType === 'cost' ? '<span class="muted">-</span>' : na) : `<span class="num">${K.won(p.unitValue)}</span>` },
    { key: 'amount', label: '발생효과금액', r: 1, sort: p => p._amount, html: p => effectCell(p) },
    { key: 'period', label: '산출기간', sort: p => p.effectPeriod, html: p => `<span class="badge">${esc(p.effectPeriod)}</span>` },
    { key: 'activities', label: '주요 추진내용', cls: 'wrap', sort: p => p.activities, html: p => esc(p.activities) },
    { key: 'remarks', label: '비고', cls: 'wrap', sort: p => p.remarks, html: p => esc(p.remarks) },
    { key: 'updated', label: '최종 수정', sort: p => p.updatedAt, html: p => {
        const who = App.people.name(p.updatedBy);
        return `${who ? `<span class="who">${esc(who)}</span> ` : ''}<span class="muted num">${esc(shortTime(p.updatedAt))}</span>`;
      } }
  ];

  function shortTime(iso) {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return `${String(d.getFullYear()).slice(2)}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function progressBar(v) {
    v = v == null ? 0 : v;
    return `<div class="pbar-cell" title="${C.progressLabel(v)}"><div class="pbar"><i class="${C.progressClass(v)}" style="width:${v}%"></i></div><span>${v}%</span></div>`;
  }
  function statusBadge(p) {
    const cls = 'st-' + p._status.replace(/\s/g, '');
    return `<span class="badge ${cls}" ${p._autoDelay ? 'title="완료 예정일 경과로 자동 지연 처리 (입력 상태: ' + esc(p.status) + ')"' : ''}>${p._status}${p._autoDelay ? '(자동)' : ''}</span>`;
  }
  function effectCell(p) {
    const e = p._eff;
    if (e.state === 'noEffect') return `<span class="badge noeffect" title="KPI 개선수치가 0 이하이므로 효과금액을 산출하지 않습니다">효과 없음 · 0원</span>`;
    if (e.state === 'missing') return `<i class="na" title="미입력: ${esc((e.missing || []).join(', '))}">산출불가(미입력)</i>`;
    if (e.state === 'error') return `<i class="na" title="${esc(e.error)}">산출식 오류</i>`;
    return `<span class="money">${K.won(e.amount)}</span>`;
  }

  /* ---------- 필터/정렬 ---------- */
  function applyFilters(list, f) {
    const q = (f.search || '').trim().toLowerCase();
    const o = (f.owner || '').trim().toLowerCase();
    return list.filter(p => {
      if (q && ![p.id, p.name, p.team, p.kpiName, p.activities].some(v => String(v || '').toLowerCase().includes(q))) return false;
      if (o && !String(p.owner || '').toLowerCase().includes(o)) return false;
      if (f.type && p.type !== f.type) return false;
      if (f.status && p._status !== f.status) return false;
      if (f.source === 'sample' && !p.isSample) return false;
      if (f.source === 'real' && p.isSample) return false;
      if (f.flag === 'under' && !p._under) return false;
      if (f.flag === 'noEffect' && p._eff.state !== 'noEffect') return false;
      if (f.flag === 'missing' && p._rate != null) return false;
      return true;
    });
  }

  function applySort(list, s) {
    const col = COLS.find(c => c.key === s.key);
    if (!col) return list;
    const dir = s.dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      const va = col.sort(a), vb = col.sort(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;          // 미입력은 항상 뒤로
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'ko') * dir;
    });
  }

  function renderHead() {
    const s = App.state.sort;
    document.getElementById('tableHead').innerHTML = COLS.map(c =>
      `<th class="sortable ${c.r ? 'r' : ''}" data-key="${c.key}">${c.label}${s.key === c.key ? `<span class="arrow">${s.dir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`
    ).join('');
  }

  function render(enriched) {
    const st = App.state;
    const filtered = applySort(applyFilters(enriched, st.filters), st.sort);
    App.state.lastFiltered = filtered;
    renderHead();

    const pages = Math.max(1, Math.ceil(filtered.length / C.PAGE_SIZE));
    if (st.page > pages) st.page = pages;
    const rows = filtered.slice((st.page - 1) * C.PAGE_SIZE, st.page * C.PAGE_SIZE);

    const body = document.getElementById('tableBody');
    body.innerHTML = rows.length ? rows.map(p => {
      const cls = p._status === '지연' || (p._rate != null && p._rate < 50) ? 'row-danger' : (p._under ? 'row-under' : '');
      return `<tr data-id="${esc(p.id)}" class="${cls}">${COLS.map(c => `<td class="${c.r ? 'r' : ''} ${c.cls || ''}">${c.html(p)}</td>`).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${COLS.length}" class="empty">${emptyMessage(enriched.length)}</td></tr>`;

    // 요약
    const sum = K.summarize(filtered);
    const f = st.filters;
    const chips = [];
    if (f.type) chips.push(`<span class="chip">유형: ${esc(f.type)} <button data-clear="type" title="해제">✕</button></span>`);
    if (f.status) chips.push(`<span class="chip">상태: ${esc(f.status)} <button data-clear="status" title="해제">✕</button></span>`);
    document.getElementById('listSummary').innerHTML =
      `<span>조회 <b>${filtered.length}</b>건 / 전체 ${enriched.length}건</span>` +
      `<span>효과금액 합계 <b>${K.won(sum.totalEffect)}</b></span>` +
      `<span>평균 달성률 <b>${K.pct(sum.avgRate)}</b></span>` +
      `<span>목표 미달 <b>${filtered.filter(p => p._under).length}</b>건</span>` + chips.join('');

    renderPager(pages);
  }

  function emptyMessage(total) {
    if (total) return '조건에 맞는 프로젝트가 없습니다.';
    if (App.loading) return '공유 데이터를 불러오는 중입니다…';
    const w = !App.perm || App.perm.write;
    return `<div class="empty-start"><strong>아직 등록된 프로젝트가 없습니다.</strong>
      <span>${w ? '엑셀 파일을 올리거나, 연습용 샘플로 먼저 둘러보세요. [+ 신규 등록]으로 한 건씩 넣을 수도 있습니다.' : '편집 권한이 있는 동료가 프로젝트를 등록하면 여기에 바로 나타납니다.'}</span>
      ${w ? `<span class="empty-actions"><button type="button" class="btn btn-primary" data-start="import">엑셀 업로드</button><button type="button" class="btn" data-start="samples">샘플 100건 넣기</button></span>` : ''}</div>`;
  }

  function renderPager(pages) {
    const cur = App.state.page;
    const btn = (label, page, opts = {}) => `<button data-page="${page}" ${opts.disabled ? 'disabled' : ''} class="${opts.on ? 'on' : ''}">${label}</button>`;
    let html = btn('‹', cur - 1, { disabled: cur === 1 });
    for (let i = 1; i <= pages; i++) html += btn(i, i, { on: i === cur });
    html += btn('›', cur + 1, { disabled: cur === pages });
    document.getElementById('pager').innerHTML = pages > 1 ? html : '';
  }

  function init() {
    const typeSel = document.getElementById('fType');
    C.TYPES.forEach(t => typeSel.insertAdjacentHTML('beforeend', `<option>${t}</option>`));
    const stSel = document.getElementById('fStatus');
    C.STATUSES.forEach(s => stSel.insertAdjacentHTML('beforeend', `<option>${s}</option>`));

    const bind = (id, key, ev) => document.getElementById(id).addEventListener(ev || 'input', e => {
      App.state.filters[key] = e.target.value; App.state.page = 1; App.render();
    });
    bind('fSearch', 'search'); bind('fOwner', 'owner');
    bind('fType', 'type', 'change'); bind('fStatus', 'status', 'change');
    bind('fSource', 'source', 'change'); bind('fFlag', 'flag', 'change');

    document.getElementById('btnResetFilter').addEventListener('click', () => {
      App.state.filters = { search: '', owner: '', type: '', status: '', source: '', flag: '' };
      App.state.page = 1; syncControls(); App.render();
    });
    document.getElementById('tableHead').addEventListener('click', e => {
      const th = e.target.closest('th[data-key]'); if (!th) return;
      const s = App.state.sort;
      if (s.key === th.dataset.key) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
      else { s.key = th.dataset.key; s.dir = ['rate', 'amount', 'progress', 'imp', 'unitValue'].includes(s.key) ? 'desc' : 'asc'; }
      App.render();
    });
    document.getElementById('tableBody').addEventListener('click', e => {
      const tr = e.target.closest('tr[data-id]'); if (tr) App.modal.open(tr.dataset.id);
    });
    document.getElementById('pager').addEventListener('click', e => {
      const b = e.target.closest('button[data-page]'); if (!b || b.disabled) return;
      App.state.page = Number(b.dataset.page); App.render();
      document.getElementById('sec-list').scrollIntoView();
    });
    document.getElementById('listSummary').addEventListener('click', e => {
      const b = e.target.closest('button[data-clear]'); if (!b) return;
      App.state.filters[b.dataset.clear] = ''; App.state.page = 1; syncControls(); App.render();
    });
  }

  function syncControls() {
    const f = App.state.filters;
    document.getElementById('fSearch').value = f.search;
    document.getElementById('fOwner').value = f.owner;
    document.getElementById('fType').value = f.type;
    document.getElementById('fStatus').value = f.status;
    document.getElementById('fSource').value = f.source;
    document.getElementById('fFlag').value = f.flag;
  }

  return { init, render, syncControls, progressBar, esc };
})();
