/*
 * 공유 저장소 — claude.ai 공유 페이지의 db(문서 저장소)에 프로젝트를 보관한다.
 * 프로젝트 1건 = 문서 1개 (projects/<프로젝트 ID>). 모든 접속자에게 실시간으로 반영된다.
 * 로컬 store.js 와 같은 함수 이름을 제공하므로 화면 코드는 그대로 쓴다(모든 쓰기는 Promise).
 */
App.store = (function (base) {
  const C = App.config;
  const COL = 'projects';
  const normalize = base.normalize;
  let db = null, uid = null;
  let projects = [];
  const listeners = [];
  let emitTimer = null;

  const ID_OK = /^[A-Za-z0-9_\-.~:@+]{1,100}$/;
  const now = () => new Date().toISOString();
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function emitSoon() {
    clearTimeout(emitTimer);
    emitTimer = setTimeout(() => listeners.forEach(fn => fn()), 60);
  }

  function nextIdFrom(list, reserved) {
    let max = 0;
    list.forEach(p => { const k = parseInt(String(p.id).replace(/\D/g, ''), 10); if (!isNaN(k)) max = Math.max(max, k); });
    (reserved || []).forEach(id => { const k = parseInt(String(id).replace(/\D/g, ''), 10); if (!isNaN(k)) max = Math.max(max, k); });
    return 'PRJ-' + String(max + 1).padStart(3, '0');
  }

  function body(rec) {
    // 저장용 순수 JSON (undefined 제거)
    return JSON.parse(JSON.stringify(rec));
  }

  function need() {
    if (!db) throw new Error('공유 저장소에 연결되어 있지 않습니다. claude.ai에 로그인한 상태로 이 페이지를 여세요.');
    if (App.perm && !App.perm.write) throw new Error('보기 권한만 있어 데이터를 바꿀 수 없습니다. 편집 권한은 페이지 소유자에게 요청하세요.');
  }

  function explain(e) {
    const code = e && e.code;
    if (code === 'invalid_argument') return new Error('저장이 거부되었습니다. 이 페이지에 대한 편집 권한이 없거나 입력값이 너무 큽니다.');
    if (code === 'quota_exceeded') return new Error('공유 저장소 용량이 가득 찼습니다. 필요 없는 프로젝트를 삭제한 뒤 다시 시도하세요.');
    if (code === 'revoked') return new Error('이 페이지에 대한 접근 권한이 바뀌었습니다. 페이지를 다시 여세요.');
    return e instanceof Error ? e : new Error((e && e.message) || String(e));
  }

  /** 한 문서 쓰기 — 일시 오류는 한 번 재시도 */
  async function withRetry(fn) {
    try { return await fn(); }
    catch (e) {
      if (e && (e.code === 'unavailable' || e.code === 'resource_exhausted')) {
        await sleep(600 + Math.random() * 900);
        try { return await fn(); } catch (e2) { throw explain(e2); }
      }
      throw explain(e);
    }
  }

  /** 여러 문서 쓰기 — 동시 4건, 진행 상황 표시 */
  async function runMany(tasks, label) {
    let done = 0, failed = 0, i = 0;
    const errors = [];
    const show = () => { if (tasks.length > 5) App.toast(`${label} ${done + failed}/${tasks.length}`, 4000); };
    async function worker() {
      while (i < tasks.length) {
        const t = tasks[i++];
        try { await withRetry(t); done++; } catch (e) { failed++; errors.push(e); }
        show();
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, worker));
    if (failed && !done) throw errors[0];
    return { done, failed };
  }

  const ref = id => db.collection(COL).doc(id);

  /* ---------- 불러오기(실시간 구독) ---------- */
  async function load() {
    db = await claude.use('db');
    const user = await claude.use('user');
    uid = user ? await user.id() : null;
    App.myId = uid;
    if (!db) { App.loading = false; App.sharedState = 'offline'; return { firstRun: false }; }

    App.loading = true;
    App.sharedState = 'loading';
    let settle;
    const first = new Promise(r => { settle = r; });
    const timer = setTimeout(() => {
      App.sharedState = 'slow'; App.loading = false; emitSoon(); settle();
    }, 10000);

    db.collection(COL).onSnapshot(snap => {
      projects = snap.docs
        .filter(d => d.exists && d.data() && d.data().name)
        .map(d => normalize(Object.assign({}, d.data(), { id: d.id })))
        .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
      if (!snap.metadata.fromCache) {
        clearTimeout(timer);
        App.loading = false; App.sharedState = 'live';
        settle();
      }
      emitSoon();
    }, err => {
      clearTimeout(timer);
      App.loading = false;
      App.sharedState = 'error';
      App.sharedError = explain(err).message;
      emitSoon(); settle();
    });

    await first;
    return { firstRun: false };
  }

  /* ---------- 단건 ---------- */
  async function add(p) {
    need();
    let id = p.id && ID_OK.test(p.id) && !projects.some(x => x.id === p.id) ? p.id : nextIdFrom(projects);
    // 같은 순간 다른 사람이 같은 ID를 만들었는지 확인
    for (let k = 0; k < 5; k++) {
      const s = await ref(id).get();
      if (!s.exists) break;
      id = nextIdFrom(projects, [id]);
    }
    const t = now();
    const rec = normalize(Object.assign({}, p, { id, createdAt: t, updatedAt: t, createdBy: uid, updatedBy: uid, history: [] }));
    rec.history = App.makeHistory(null, rec, '등록', uid, t);
    await withRetry(() => ref(id).set(body(rec)));
    return rec;
  }

  async function update(id, p, opts) {
    need();
    const s = await withRetry(() => ref(id).get());
    if (!s.exists) throw Object.assign(new Error('다른 사람이 이 프로젝트를 삭제했습니다.'), { code: 'gone' });
    const cur = normalize(Object.assign({}, s.data(), { id }));
    if (opts && opts.expectUpdatedAt && cur.updatedAt !== opts.expectUpdatedAt) {
      throw { code: 'conflict', by: cur.updatedBy, at: cur.updatedAt, message: '다른 사람이 먼저 수정했습니다.' };
    }
    const t = now();
    const next = normalize(Object.assign({}, cur, p, { id, createdAt: cur.createdAt, createdBy: cur.createdBy, updatedAt: t, updatedBy: uid }));
    next.history = App.makeHistory(cur, next, (opts && opts.action) || '수정', uid, t);
    await withRetry(() => ref(id).set(body(next)));
    return next;
  }

  async function remove(id) { need(); await withRetry(() => ref(id).delete()); }

  /* ---------- 여러 건 ---------- */
  async function removeSamples() {
    need();
    const ids = projects.filter(p => p.isSample).map(p => p.id);
    await runMany(ids.map(id => () => ref(id).delete()), '샘플 삭제 중');
    return ids.length;
  }

  async function resetSamples() {
    need();
    const real = projects.filter(p => !p.isSample);
    const oldSamples = projects.filter(p => p.isSample).map(p => p.id);
    const samples = App.sample.generateAvoiding(real.map(p => p.id));
    const t = now();
    const keep = new Set(samples.map(s => s.id));
    const tasks = oldSamples.filter(id => !keep.has(id)).map(id => () => ref(id).delete());
    samples.forEach(sp => {
      const rec = normalize(Object.assign({}, sp, { createdAt: t, updatedAt: t, createdBy: uid, updatedBy: uid }));
      rec.history = App.makeHistory(null, rec, '샘플 등록', uid, t);
      tasks.push(() => ref(rec.id).set(body(rec)));
    });
    return runMany(tasks, '샘플 넣는 중');
  }

  async function clear() {
    need();
    const ids = projects.map(p => p.id);
    await runMany(ids.map(id => () => ref(id).delete()), '삭제 중');
  }

  /** 엑셀 업로드·JSON 복원 공통. mode: merge | replaceSamples | replace */
  async function importProjects(records, mode) {
    need();
    const t = now();
    let current = projects.slice();
    const tasks = [];
    let removed = 0, added = 0, updated = 0;
    const incomingIds = new Set(records.map(r => r.id).filter(Boolean));

    if (mode === 'replace' || mode === 'replaceSamples') {
      const drop = current.filter(p => (mode === 'replace' || p.isSample) && !incomingIds.has(p.id));
      removed = drop.length;
      drop.forEach(p => tasks.push(() => ref(p.id).delete()));
      const dropSet = new Set(drop.map(p => p.id));
      current = current.filter(p => !dropSet.has(p.id));
    }

    const reserved = [];
    records.forEach(r => {
      const old = r.id ? current.find(p => p.id === r.id) : null;
      if (old) {
        const next = normalize(Object.assign({}, r, { createdAt: old.createdAt, createdBy: old.createdBy, updatedAt: t, updatedBy: uid, history: old.history }));
        next.history = App.makeHistory(old, next, '엑셀/백업으로 수정', uid, t);
        tasks.push(() => ref(next.id).set(body(next)));
        updated++;
      } else {
        let id = r.id && ID_OK.test(r.id) ? r.id : '';
        if (!id || reserved.includes(id)) { id = nextIdFrom(current, reserved); }
        reserved.push(id);
        const rec = normalize(Object.assign({}, r, { id, createdAt: t, updatedAt: t, createdBy: uid, updatedBy: uid, history: [] }));
        rec.history = App.makeHistory(null, rec, '엑셀/백업으로 등록', uid, t);
        tasks.push(() => ref(id).set(body(rec)));
        added++;
      }
    });

    const res = await runMany(tasks, '저장 중');
    return { added, updated, removed, failed: res.failed };
  }

  function backupJSON() {
    return JSON.stringify({ app: 'pi-project-manager', version: C.SCHEMA_VERSION, exportedAt: now(), count: projects.length, projects }, null, 2);
  }

  async function restoreJSON(text, mode) {
    const data = JSON.parse(text);
    const arr = Array.isArray(data) ? data : data.projects;
    if (!Array.isArray(arr)) throw new Error('projects 배열이 없는 파일입니다');
    const bad = arr.findIndex(p => !p || typeof p !== 'object' || !p.name);
    if (bad >= 0) throw new Error(`${bad + 1}번째 항목에 프로젝트명이 없습니다`);
    const recs = arr.map(normalize);
    const r = await importProjects(recs, mode === 'replace' ? 'replace' : 'merge');
    return r.added + r.updated;
  }

  return {
    load, normalize,
    nextId: () => nextIdFrom(projects),
    isPersistent: () => !!db,
    all: () => projects,
    get: id => projects.find(p => p.id === id),
    onChange: fn => listeners.push(fn),
    add, update, remove, removeSamples, resetSamples, clear,
    importProjects, backupJSON, restoreJSON
  };
})(App.store);
