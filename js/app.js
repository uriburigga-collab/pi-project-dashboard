/* 앱 초기화 및 전체 재렌더 */
(function () {
  const K = App.calc;

  App.state = {
    filters: { search: '', owner: '', type: '', status: '', source: '', flag: '' },
    sort: { key: 'id', dir: 'asc' },
    page: 1,
    lastFiltered: []
  };

  /** 권한: 로컬 실행은 모두 허용. 공유 페이지에서는 shared-boot.js 가 바꾼다 */
  App.perm = App.perm || { write: true, admin: true };

  App.render = function () {
    const today = K.todayStr();
    const enriched = App.store.all().map(p => K.enrich(p, today));
    App.dashboard.render(enriched);
    App.typeAnalysis.render(enriched);
    App.table.render(enriched);

    const all = App.store.all();
    const samples = all.filter(p => p.isSample).length;
    const badge = document.getElementById('dataModeBadge');
    badge.className = 'badge ' + (samples ? 'badge-sample' : 'badge-real');
    badge.textContent = samples ? `샘플 ${samples}건 · 실제 ${all.length - samples}건` : `실제 데이터 ${all.length}건`;
    if (App.renderExtras) App.renderExtras(enriched);
  };

  /** 유형/상태 카드·차트 클릭 → 하단 목록 필터 */
  App.filterBy = function (f) {
    Object.assign(App.state.filters, f);
    App.state.page = 1;
    App.table.syncControls();
    App.render();
    document.getElementById('sec-list').scrollIntoView();
  };

  let toastTimer;
  App.toast = function (msg, ms) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
  };

  /** 권한에 따라 버튼 표시 */
  App.applyPermissions = function () {
    const $ = id => document.getElementById(id);
    const w = App.perm.write, a = App.perm.admin;
    ['btnAdd', 'btnImport', 'btnRestore'].forEach(id => { if ($(id)) $(id).hidden = !w; });
    if ($('btnDataMenu')) $('btnDataMenu').closest('.dropdown').hidden = !w;
    document.querySelectorAll('#dataMenu [data-admin]').forEach(b => { b.hidden = !a; });
    App.render();
  };

  async function loadSamples() {
    const all = App.store.all(), samples = all.filter(p => p.isSample).length;
    const msg = samples
      ? `기존 샘플 ${samples}건을 지우고 새 샘플 100건을 넣습니다. 실제 데이터 ${all.length - samples}건은 그대로 둡니다.`
      : `연습용 샘플 프로젝트 100건을 넣습니다. 샘플은 "샘플" 표시가 붙고, 나중에 [샘플 데이터만 삭제]로 한 번에 지울 수 있습니다.`;
    if (!await App.ui.confirm(msg, { ok: '샘플 넣기', title: '샘플 데이터' })) return;
    try { await App.store.resetSamples(); App.toast('샘플 100건을 넣었습니다.'); }
    catch (e) { App.ui.alert('샘플을 넣지 못했습니다.\n\n' + ((e && e.message) || e)); }
  }
  App.loadSamples = loadSamples;

  function initActions() {
    const $ = id => document.getElementById(id);
    $('btnAdd').addEventListener('click', () => App.modal.open());
    $('btnExcel').addEventListener('click', async () => {
      const f = App.state.filters;
      const filtered = Object.values(f).some(v => v);
      let useFiltered = false;
      if (filtered) {
        const v = await App.ui.choose(`어떤 범위를 내려받을까요?`, [
          { label: `전체 ${App.store.all().length}건`, value: 'all' },
          { label: `현재 필터 결과 ${App.state.lastFiltered.length}건`, value: 'filtered', primary: true }
        ], '엑셀 다운로드');
        if (!v) return;
        useFiltered = v === 'filtered';
      }
      const list = useFiltered ? App.state.lastFiltered : App.store.all().map(p => K.enrich(p));
      App.io.exportExcel(list, useFiltered ? '필터' : '전체');
    });
    $('btnBackup').addEventListener('click', App.io.backup);
    $('btnRestore').addEventListener('click', () => $('fileRestore').click());
    $('fileRestore').addEventListener('change', e => {
      if (e.target.files[0]) App.io.restoreFromFile(e.target.files[0]);
      e.target.value = '';
    });

    // 목록이 비었을 때의 시작 버튼
    $('tableBody').addEventListener('click', e => {
      const b = e.target.closest('[data-start]'); if (!b) return;
      e.stopPropagation();
      if (b.dataset.start === 'import') $('fileImport').click();
      else if (b.dataset.start === 'samples') loadSamples();
    });

    const menu = $('dataMenu');
    $('btnDataMenu').addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; });
    document.addEventListener('click', () => { menu.hidden = true; });
    menu.addEventListener('click', async e => {
      const act = e.target.dataset.act; if (!act) return;
      menu.hidden = true;
      const all = App.store.all(), samples = all.filter(p => p.isSample).length;
      try {
        if (act === 'deleteSamples') {
          if (!samples) return App.toast('삭제할 샘플 데이터가 없습니다.');
          if (await App.ui.confirm(`샘플 데이터 ${samples}건을 삭제합니다. 실제 데이터 ${all.length - samples}건은 그대로 둡니다.`, { ok: '샘플 삭제', danger: true })) {
            App.toast(`샘플 ${await App.store.removeSamples()}건을 삭제했습니다.`);
          }
        } else if (act === 'resetSamples') {
          await loadSamples();
        } else if (act === 'deleteAll') {
          if (await App.ui.confirm(`전체 ${all.length}건을 삭제합니다. 되돌릴 수 없습니다.\n필요하면 먼저 JSON 백업을 받으세요.`, { ok: '전체 삭제', danger: true, title: '전체 데이터 삭제' })) {
            await App.store.clear(); App.toast('전체 데이터를 삭제했습니다.');
          }
        }
      } catch (err) {
        App.ui.alert('작업을 끝내지 못했습니다.\n\n' + ((err && err.message) || err));
      }
    });
  }

  async function boot() {
    document.getElementById('todayLabel').textContent = '기준일 ' + K.todayStr();
    if (typeof Chart === 'undefined') console.warn('Chart.js 로드 실패 — 차트 없이 동작합니다.');

    App.table.init();
    App.typeAnalysis.init();
    App.modal.init();
    App.importer.init();
    initActions();
    App.store.onChange(App.render);
    App.render();

    const res = await App.store.load();
    if (!App.store.isPersistent()) document.getElementById('storageWarning').hidden = false;
    if (App.afterLoad) await App.afterLoad(res);
    App.render();
    if (res && res.firstRun) App.toast('샘플 프로젝트 100건을 불러왔습니다. (샘플 배지로 구분)');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
