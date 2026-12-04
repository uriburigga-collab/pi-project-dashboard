/* 프로젝트 등록/수정 모달 + 산출식 실시간 미리보기 */
App.modal = (function () {
  const C = App.config, K = App.calc;
  let editingId = null;
  let openedAt = null;   // 창을 열 때의 updatedAt — 동시 수정 감지용
  const $ = id => document.getElementById(id);
  const esc = s => App.table.esc(s);

  const opt = (arr, v) => arr.map(x => `<option ${x === v ? 'selected' : ''}>${x}</option>`).join('');
  const val = v => v == null ? '' : esc(v);

  function formHTML(p) {
    const fOpts = Object.entries(C.FORMULAS).map(([k, f]) => `<option value="${k}" ${k === p.formulaType ? 'selected' : ''}>${f.name}</option>`).join('');
    return `
      <div class="modal-meta" id="modalMeta"></div>
      <div class="form-errors" id="formErrors"></div>
      <fieldset class="fs"><legend>기본정보 · 분류정보</legend>
        <div class="form-grid">
          <label>프로젝트 ID<input name="id" value="${val(p.id)}" readonly></label>
          <label class="span2"><span class="req">프로젝트명</span><input name="name" value="${val(p.name)}" maxlength="80"></label>
          <label><span class="req">프로젝트 유형</span><select name="type">${opt(C.TYPES, p.type)}</select></label>
          <label><span class="req">담당팀</span><input name="team" value="${val(p.team)}"></label>
          <label><span class="req">담당자</span><input name="owner" value="${val(p.owner)}"></label>
          <label>데이터 구분<select name="isSample"><option value="0" ${!p.isSample ? 'selected' : ''}>실제 데이터</option><option value="1" ${p.isSample ? 'selected' : ''}>샘플 데이터</option></select></label>
        </div>
      </fieldset>
      <fieldset class="fs"><legend>일정정보 · 진행정보</legend>
        <div class="form-grid">
          <label><span class="req">시작일</span><input type="date" name="startDate" value="${val(p.startDate)}"></label>
          <label><span class="req">완료 예정일</span><input type="date" name="endDate" value="${val(p.endDate)}"></label>
          <label>프로젝트 진행률(%)<input type="number" name="progress" min="0" max="100" step="1" value="${val(p.progress)}"></label>
          <label>프로젝트 상태<select name="status">${opt(C.STATUSES, p.status)}</select></label>
        </div>
        <div class="hint" id="statusHint"></div>
      </fieldset>
      <fieldset class="fs"><legend>KPI 정보 · 성과정보</legend>
        <div class="form-grid">
          <label class="span2"><span class="req">KPI 항목</span><input name="kpiName" value="${val(p.kpiName)}" placeholder="예: 불량률, 시간당 생산량"></label>
          <label>KPI 단위<input name="kpiUnit" value="${val(p.kpiUnit)}" placeholder="예: %, EA/h"></label>
          <label>KPI 유형<select name="kpiDirection">${opt(C.DIRECTIONS, p.kpiDirection)}</select></label>
          <label>개선 전 기준값<input type="number" step="any" name="baseline" value="${val(p.baseline)}"></label>
          <label>KPI 목표값<input type="number" step="any" name="target" value="${val(p.target)}"></label>
          <label>KPI 실적값<input type="number" step="any" name="actual" value="${val(p.actual)}" placeholder="미입력 가능"></label>
        </div>
      </fieldset>
      <fieldset class="fs"><legend>재무성과 · 효과금액 산출식</legend>
        <div class="form-grid">
          <label>산출식 유형<select name="formulaType">${fOpts}</select></label>
          <label class="span2" id="customWrap">사용자 정의 산출식<input name="customFormula" value="${val(p.customFormula)}" placeholder="예: 개선수치 × 12 × 단가"></label>
          <label id="lblUnit"><span id="lblUnitText">단위당 효과금액(원)</span><input type="number" step="any" name="unitValue" value="${val(p.unitValue)}"></label>
          <label id="lblQty"><span id="lblQtyText">연간 적용 수량</span><input type="number" step="any" name="annualQty" value="${val(p.annualQty)}"></label>
          <label>변수1<input type="number" step="any" name="p1" value="${val(p.p1)}"></label>
          <label>변수2<input type="number" step="any" name="p2" value="${val(p.p2)}"></label>
          <label>변수3<input type="number" step="any" name="p3" value="${val(p.p3)}"></label>
          <label>효과 산출 기간<select name="effectPeriod">${opt(C.PERIODS, p.effectPeriod)}</select></label>
          <label class="span2">산출 기간 설명<input name="periodNote" value="${val(p.periodNote)}" placeholder="예: 완료 후 12개월 기준, 2026.1~6월 실적"></label>
        </div>
        <div class="hint" id="formulaDesc"></div>
        <div class="formula-box" id="formulaPreview"></div>
        <div class="calc-out" id="calcOut"></div>
        <div class="hint">사용 가능 변수: ${C.FORMULA_VARS.join(', ')} · 연산자: + − × ÷ ( ) — 계산 결과는 저장 시 목록·대시보드에 자동 반영됩니다.</div>
      </fieldset>
      <fieldset class="fs"><legend>기타</legend>
        <div class="form-grid">
          <label class="span4">주요 추진내용<textarea name="activities" rows="2">${esc(p.activities)}</textarea></label>
          <label class="span4">비고<textarea name="remarks" rows="2">${esc(p.remarks)}</textarea></label>
        </div>
      </fieldset>`;
  }

  function readForm() {
    const f = $('projectForm');
    const g = n => f.elements[n] ? f.elements[n].value : '';
    const n = name => { const v = g(name).trim(); return v === '' ? null : Number(v); };
    return {
      id: g('id'), name: g('name').trim(), type: g('type'), team: g('team').trim(), owner: g('owner').trim(),
      isSample: g('isSample') === '1',
      startDate: g('startDate'), endDate: g('endDate'), progress: n('progress'), status: g('status'),
      kpiName: g('kpiName').trim(), kpiUnit: g('kpiUnit').trim(), kpiDirection: g('kpiDirection'),
      baseline: n('baseline'), target: n('target'), actual: n('actual'),
      formulaType: g('formulaType'), customFormula: g('customFormula').trim(),
      unitValue: n('unitValue'), annualQty: n('annualQty'), p1: n('p1'), p2: n('p2'), p3: n('p3'),
      effectPeriod: g('effectPeriod'), periodNote: g('periodNote').trim(),
      activities: g('activities').trim(), remarks: g('remarks').trim()
    };
  }

  function validate(p) {
    const errs = [], bad = [];
    if (!p.name) { errs.push('프로젝트명을 입력하세요.'); bad.push('name'); }
    if (!p.team) { errs.push('담당팀을 입력하세요.'); bad.push('team'); }
    if (!p.owner) { errs.push('담당자를 입력하세요.'); bad.push('owner'); }
    if (!p.kpiName) { errs.push('KPI 항목을 입력하세요.'); bad.push('kpiName'); }
    if (!p.startDate) { errs.push('시작일을 입력하세요.'); bad.push('startDate'); }
    if (!p.endDate) { errs.push('완료 예정일을 입력하세요.'); bad.push('endDate'); }
    if (p.startDate && p.endDate && p.endDate < p.startDate) { errs.push('완료 예정일이 시작일보다 빠릅니다.'); bad.push('endDate'); }
    if (p.progress != null && (p.progress < 0 || p.progress > 100)) { errs.push('진행률은 0~100 사이여야 합니다.'); bad.push('progress'); }
    if (p.baseline != null && p.target != null && p.baseline === p.target) { errs.push('KPI 목표값이 기준값과 같아 달성률을 계산할 수 없습니다.'); bad.push('target'); }
    if (p.formulaType === 'custom') {
      const e = App.formula.validate(p.customFormula);
      if (e) { errs.push('사용자 정의 산출식 오류: ' + e); bad.push('customFormula'); }
    }
    return { errs, bad };
  }

  /* 실시간 계산 미리보기 */
  function refresh() {
    const p = readForm();
    const fdef = C.FORMULAS[p.formulaType] || C.FORMULAS.default;
    $('customWrap').style.display = p.formulaType === 'custom' ? '' : 'none';
    $('lblUnitText').textContent = fdef.labels.단가 || '단가 (이 산출식에서는 미사용)';
    $('lblQtyText').textContent = fdef.labels.수량 || '수량 (이 산출식에서는 미사용)';
    $('formulaDesc').textContent = `${fdef.name}: ${fdef.desc}`;

    const e = K.enrich(p);
    const eff = e._eff;
    const fmt = v => K.fmtNum(v, 4);
    let html = `<span class="muted">산출식</span>  발생효과금액 = ${esc(eff.expr || '(입력 필요)')}\n`;
    if (eff.state === 'error') html += `<span class="err">⚠ ${esc(eff.error)}</span>`;
    else {
      html += `<span class="muted">대입값</span>  ${esc(App.formula.substitute(eff.expr, eff.scope, fmt))}`;
      if (eff.state === 'ok') html += ` = <span class="ok">${K.won(eff.amount)}</span>`;
      else if (eff.state === 'noEffect') html += `\n<span class="err">⚠ KPI 개선수치가 0 이하(${K.fmtNum(e._imp)})이므로 효과금액은 0원(효과 없음)으로 처리됩니다.</span>`;
      else html += `\n<span class="err">⚠ 미입력 값: ${esc(eff.missing.join(', '))} → 효과금액 산출불가</span>`;
    }
    html += `\n<span class="muted">산출기간</span>  ${esc(p.effectPeriod)}${p.periodNote ? ' · ' + esc(p.periodNote) : ''}`;
    $('formulaPreview').innerHTML = html;

    const impTxt = e._imp == null ? '미입력' : `${e._imp > 0 ? '+' : ''}${K.fmtNum(e._imp)} ${esc(p.kpiUnit)}`;
    const rateCls = C.rateClass(e._rate);
    $('calcOut').innerHTML = `
      <div class="co"><span>KPI 개선수치 (${p.kpiDirection === '감소형' ? '기준값 − 실적값' : '실적값 − 기준값'})</span><strong>${impTxt}</strong></div>
      <div class="co"><span>KPI 목표 달성률</span><strong class="${rateCls}">${e._rate == null ? '산출불가' : K.pct(e._rate)}</strong></div>
      <div class="co"><span>발생효과금액 (${esc(p.effectPeriod)})</span><strong>${eff.state === 'ok' || eff.state === 'noEffect' ? K.won(eff.amount) : '산출불가'}</strong></div>
      <div class="co"><span>표시 상태</span><strong>${e._status}${e._autoDelay ? ' (자동)' : ''}</strong></div>`;

    $('statusHint').innerHTML = e._autoDelay
      ? `<span class="rate-bad">완료 예정일(${esc(p.endDate)})이 지났으나 완료되지 않아 화면에는 '지연'으로 자동 표시됩니다.</span>`
      : `진행률 구간: ${C.progressLabel(p.progress || 0)} (80~100% 정상 / 50~79% 중간 / 0~49% 초기)`;
  }

  function open(id) {
    editingId = id || null;
    const base = id ? App.store.get(id) : {
      id: App.store.nextId(), name: '', type: App.state.filters.type || C.TYPES[0], team: '', owner: '',
      isSample: false, startDate: K.todayStr(), endDate: '', progress: 0, status: '계획',
      kpiName: '', kpiUnit: '', kpiDirection: '증가형', baseline: null, target: null, actual: null,
      formulaType: 'default', customFormula: '', unitValue: null, annualQty: null, p1: null, p2: null, p3: null,
      effectPeriod: '연간 환산', periodNote: '', activities: '', remarks: ''
    };
    if (!base) return;
    const readOnly = !!(App.perm && !App.perm.write);
    if (readOnly && !id) return;
    openedAt = id ? (base.updatedAt || null) : null;
    $('modalTitle').textContent = readOnly ? `프로젝트 보기 — ${base.id}` : id ? `프로젝트 수정 — ${base.id}` : '프로젝트 신규 등록';
    $('projectForm').innerHTML = formHTML(base);
    $('projectForm').querySelectorAll('input, select, textarea').forEach(el => { el.disabled = readOnly || el.disabled; });
    $('btnDelete').style.display = id && !readOnly ? '' : 'none';
    $('btnSave').style.display = readOnly ? 'none' : '';
    $('btnCancel').textContent = readOnly ? '닫기' : '취소';
    $('modal').hidden = false;
    refresh();
    renderMeta();
    if (!readOnly) setTimeout(() => $('projectForm').elements.name.focus(), 0);
  }

  function close() { $('modal').hidden = true; editingId = null; openedAt = null; }

  async function save() {
    const p = readForm();
    const { errs, bad } = validate(p);
    $('projectForm').querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
    if (errs.length) {
      $('formErrors').innerHTML = errs.map(esc).join('<br>');
      bad.forEach(n => $('projectForm').elements[n] && $('projectForm').elements[n].classList.add('invalid'));
      $('formErrors').scrollIntoView({ block: 'nearest' });
      return;
    }
    if (p.progress == null) p.progress = 0;
    const btn = $('btnSave');
    btn.disabled = true;
    try {
      if (editingId) {
        await App.store.update(editingId, p, { expectUpdatedAt: openedAt });
        App.toast('수정 내용을 저장했습니다.');
      } else {
        const rec = await App.store.add(p);
        App.toast(`${rec.id} 프로젝트를 등록했습니다.`);
      }
      close();
    } catch (e) {
      if (e && e.code === 'conflict') {
        const who = App.people.name(e.by) || '다른 사람';
        const v = await App.ui.choose(
          `내가 이 창을 연 뒤에 ${who}이(가) ${fmtTime(e.at)}에 이 프로젝트를 먼저 수정했습니다.\n\n· 최신 내용 보기: 내가 입력한 내용은 버리고 최신 내용을 다시 엽니다.\n· 내 내용으로 저장: 상대방의 수정 내용을 내 입력으로 덮어씁니다.`,
          [{ label: '최신 내용 보기', value: 'reload', primary: true }, { label: '내 내용으로 저장', value: 'force', danger: true }],
          '다른 사람이 먼저 수정함');
        if (v === 'reload') open(editingId);
        else if (v === 'force') { openedAt = e.at; btn.disabled = false; return save(); }
      } else {
        App.ui.alert('저장하지 못했습니다.\n\n' + ((e && e.message) || e), '저장 실패');
      }
    } finally {
      btn.disabled = false;
    }
  }

  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /** 수정 이력 + 다른 사람이 편집 중 변경했는지 표시 */
  function renderMeta() {
    const box = $('modalMeta');
    if (!box) return;
    const cur = editingId ? App.store.get(editingId) : null;
    if (!cur) { box.innerHTML = ''; return; }
    const parts = [];
    if (openedAt && cur.updatedAt && cur.updatedAt !== openedAt) {
      parts.push(`<div class="meta-warn">⚠ 이 창을 연 뒤 ${esc(App.people.name(cur.updatedBy) || '다른 사람')}이(가) ${fmtTime(cur.updatedAt)}에 이 프로젝트를 수정했습니다. 저장하면 어떻게 할지 묻습니다.</div>`);
    }
    const hist = Array.isArray(cur.history) ? cur.history.slice().reverse() : [];
    const who = id => esc(App.people.name(id) || (id ? '알 수 없는 사용자' : ''));
    const head = `최초 등록 ${cur.createdBy ? who(cur.createdBy) + ' · ' : ''}${fmtTime(cur.createdAt)} &nbsp;|&nbsp; 최종 수정 ${cur.updatedBy ? who(cur.updatedBy) + ' · ' : ''}${fmtTime(cur.updatedAt)}`;
    parts.push(`<div class="meta-line">${head}</div>`);
    if (hist.length) {
      parts.push(`<details class="meta-hist"><summary>수정 기록 ${hist.length}건</summary><ul>${hist.map(h =>
        `<li><b>${fmtTime(h.at)}</b> ${who(h.by) || '-'} — ${esc(h.action || '수정')}${h.fields && h.fields.length ? ': ' + esc(h.fields.join(', ')) : ''}</li>`).join('')}</ul></details>`);
    }
    box.innerHTML = parts.join('');
  }

  function init() {
    $('projectForm').addEventListener('input', refresh);
    $('projectForm').addEventListener('change', refresh);
    $('modalClose').addEventListener('click', close);
    $('btnCancel').addEventListener('click', close);
    $('btnSave').addEventListener('click', save);
    $('btnDelete').addEventListener('click', async () => {
      const id = editingId;
      const p = App.store.get(id);
      if (!p) return;
      if (!await App.ui.confirm(`[${p.id}] ${p.name}\n\n이 프로젝트를 삭제합니다. 되돌릴 수 없습니다.`, { ok: '삭제', danger: true, title: '프로젝트 삭제' })) return;
      try { await App.store.remove(id); close(); App.toast('삭제했습니다.'); }
      catch (e) { App.ui.alert('삭제하지 못했습니다.\n\n' + ((e && e.message) || e), '삭제 실패'); }
    });
    App.store.onChange(() => { if (!$('modal').hidden && editingId) renderMeta(); });
    $('modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden) close(); });
  }

  return { init, open, close, refreshMeta: () => { if (!$('modal').hidden && editingId) renderMeta(); } };
})();
