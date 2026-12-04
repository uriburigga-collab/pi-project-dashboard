/*
 * 공유 페이지 전용 연결부
 * - 접속자 확인과 권한(보기 전용 / 편집 / 관리)
 * - 수정자 이름 표시(저장은 사용자 ID만, 이름은 볼 때마다 조회)
 * - 파일 저장을 claude.ai 다운로드 기능으로 연결
 * - 최근 변경 내역 패널
 */
App.SHARED = true;
App.perm = { write: false, admin: false };   // 확인 전에는 편집 버튼을 숨긴다
App.loading = true;

(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let user = null;

  /* ---------- 사람 이름 ---------- */
  const names = {};
  let pendingIds = new Set();
  let resolving = false;
  App.people = {
    name: id => (id && names[id]) || (id && id === App.myId ? '나' : ''),
    async refresh(ids) {
      if (!user) return;
      ids.forEach(id => { if (id && !(id in names)) pendingIds.add(id); });
      if (resolving || !pendingIds.size) return;
      resolving = true;
      const batch = [...pendingIds]; pendingIds = new Set();
      try {
        const ps = await user.profiles(batch);
        let changed = false;
        batch.forEach(id => { const n = (ps[id] && ps[id].name) || ''; if (names[id] !== n) { names[id] = n; changed = true; } });
        if (changed) { App.render(); App.modal.refreshMeta(); }
      } catch (e) { /* 이름을 못 가져와도 화면은 그대로 */ }
      resolving = false;
      if (pendingIds.size) App.people.refresh([]);
    }
  };

  /* ---------- 파일 저장 ---------- */
  App.saveFile = async function (filename, data, mime) {
    const dl = await claude.use('downloads');
    if (!dl) { App.ui.alert('이 화면에서는 파일을 내려받을 수 없습니다. claude.ai에서 페이지를 열어 다시 시도하세요.'); return false; }
    try {
      await dl.save({ filename, data: data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' }) });
      return true;
    } catch (e) {
      const code = e && e.code;
      if (code === 'declined') return false;
      if (code === 'rate_limited') { App.toast('이미 저장 창이 열려 있습니다. 잠시 후 다시 시도하세요.'); return false; }
      if (code === 'host_unavailable') { App.ui.alert('이 앱에서는 파일을 저장할 수 없습니다. 브라우저나 PC에서 페이지를 열어 내려받으세요.'); return false; }
      App.ui.alert('파일을 내려받지 못했습니다.\n\n' + ((e && e.message) || code || e));
      return false;
    }
  };

  /* ---------- 연결 상태 안내 ---------- */
  function setBanner(text, kind) {
    const b = $('storageWarning');
    if (!b) return;
    b.hidden = !text;
    b.className = 'banner ' + (kind === 'info' ? 'banner-info' : 'banner-warn');
    b.textContent = text || '';
  }

  /* ---------- 최근 변경 ---------- */
  function fmt(iso) {
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return sameDay ? `오늘 ${p(d.getHours())}:${p(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  App.renderExtras = function (list) {
    // 이름 조회 대상
    const ids = new Set();
    list.forEach(p => { if (p.updatedBy) ids.add(p.updatedBy); if (p.createdBy) ids.add(p.createdBy); (p.history || []).forEach(h => h.by && ids.add(h.by)); });
    App.people.refresh([...ids]);

    // 연결 상태
    const st = App.sharedState;
    if (st === 'offline') setBanner('공유 저장소에 연결할 수 없습니다. claude.ai에 로그인한 상태로 이 페이지를 열어야 동료와 같은 데이터를 볼 수 있습니다.');
    else if (st === 'slow') setBanner('공유 데이터에 아직 연결되지 않았습니다. 네트워크를 확인하세요. 연결되면 자동으로 표시됩니다.');
    else if (st === 'error') setBanner('공유 데이터 연결이 끊겼습니다. 페이지를 새로 고쳐 주세요. ' + (App.sharedError || ''));
    else if (st === 'live' && !App.perm.write) setBanner('보기 전용으로 열었습니다. 프로젝트를 등록하거나 고치려면 페이지 소유자에게 편집 권한을 요청하세요.', 'info');
    else setBanner('');

    // 최근 변경 5건
    const box = $('recentChanges');
    if (!box) return;
    const recent = list.filter(p => p.updatedAt).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
    if (!recent.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<span class="recent-title">최근 변경</span>` + recent.map(p => {
      const h = (p.history || []).slice(-1)[0] || {};
      const who = App.people.name(p.updatedBy) || '알 수 없는 사용자';
      return `<button type="button" class="recent-item" data-id="${esc(p.id)}" title="${esc(h.fields && h.fields.length ? h.fields.join(', ') : '')}">
        <b>${esc(who)}</b> ${esc(h.action || '수정')} · <span class="pn">${esc(p.name)}</span> <span class="muted">${esc(fmt(p.updatedAt))}</span></button>`;
    }).join('');
  };

  /* ---------- 접속자·권한 ---------- */
  App.afterLoad = async function () {
    user = await claude.use('user');
    const dbOk = App.store.isPersistent();
    let canWrite = null, admin = false, me = null;
    if (user) {
      canWrite = await user.can('data.write');
      admin = (await user.canEdit()) || (await user.isOwner());
      me = await user.me();
    }
    // can() 이 null 이면 판단 보류 → 편집을 허용하고 실제 저장 결과로 판단
    App.perm.write = dbOk && canWrite !== false;
    App.perm.admin = dbOk && App.perm.write && admin;

    const chip = $('meChip');
    if (chip && me) {
      chip.hidden = false;
      chip.querySelector('img').src = me.avatarUrl;
      chip.querySelector('span').textContent = (me.name || '나') + (App.perm.admin ? ' · 관리' : App.perm.write ? ' · 편집' : ' · 보기');
    }
    App.applyPermissions();
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('.recent-item');
    if (b) App.modal.open(b.dataset.id);
  });
})();
