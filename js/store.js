/* LocalStorage 저장소 + JSON 백업/복원 */
App.store = (function () {
  const C = App.config;
  let projects = [];
  let persistent = true;
  const listeners = [];

  function canUseStorage() {
    try { const k = '__pi_test__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  }

  function load() {
    persistent = canUseStorage();
    let raw = null;
    if (persistent) { try { raw = localStorage.getItem(C.STORAGE_KEY); } catch (e) { raw = null; } }
    if (raw) {
      try {
        const data = JSON.parse(raw);
        projects = (Array.isArray(data) ? data : data.projects || []).map(normalize);
        return { firstRun: false };
      } catch (e) { console.warn('저장 데이터 손상 — 샘플로 초기화합니다', e); }
    }
    projects = App.sample.generate().map(normalize);
    save();
    return { firstRun: true };
  }

  function save() {
    if (!persistent) return;
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify({ version: C.SCHEMA_VERSION, savedAt: new Date().toISOString(), projects }));
    } catch (e) {
      persistent = false;
      console.warn('저장 실패', e);
    }
  }

  /** 누락 필드 보정 — 수치 미입력은 null 로 유지(0과 구분) */
  function normalize(p) {
    const n = v => (v === '' || v === undefined || v === null || Number.isNaN(Number(v))) ? null : Number(v);
    return {
      id: String(p.id || ''), name: p.name || '', team: p.team || '', type: C.TYPES.includes(p.type) ? p.type : '기타',
      owner: p.owner || '', startDate: p.startDate || '', endDate: p.endDate || '',
      kpiName: p.kpiName || '', kpiUnit: p.kpiUnit || '', kpiDirection: p.kpiDirection === '감소형' ? '감소형' : '증가형',
      baseline: n(p.baseline), target: n(p.target), actual: n(p.actual),
      unitValue: n(p.unitValue), annualQty: n(p.annualQty),
      formulaType: C.FORMULAS[p.formulaType] ? p.formulaType : 'default', customFormula: p.customFormula || '',
      p1: n(p.p1), p2: n(p.p2), p3: n(p.p3),
      effectPeriod: C.PERIODS.includes(p.effectPeriod) ? p.effectPeriod : '연간 환산', periodNote: p.periodNote || '',
      progress: Math.min(100, Math.max(0, n(p.progress) || 0)),
      status: C.STATUSES.includes(p.status) ? p.status : '계획',
      activities: p.activities || '', remarks: p.remarks || '',
      isSample: !!p.isSample, createdAt: p.createdAt || new Date().toISOString(), updatedAt: p.updatedAt || new Date().toISOString(),
      createdBy: p.createdBy || null, updatedBy: p.updatedBy || null,
      history: Array.isArray(p.history) ? p.history.slice(-20) : []
    };
  }

  function emit() { save(); listeners.forEach(fn => fn()); }

  function nextId() {
    const max = projects.reduce((m, p) => { const k = parseInt(String(p.id).replace(/\D/g, ''), 10); return isNaN(k) ? m : Math.max(m, k); }, 0);
    return 'PRJ-' + String(max + 1).padStart(3, '0');
  }

  return {
    load, normalize, nextId,
    isPersistent: () => persistent,
    all: () => projects,
    get: id => projects.find(p => p.id === id),
    onChange: fn => listeners.push(fn),
    add(p) {
      const now = new Date().toISOString();
      const rec = normalize(Object.assign({}, p, { isSample: !!p.isSample, createdAt: now, updatedAt: now }));
      if (!rec.id || projects.some(x => x.id === rec.id)) rec.id = nextId();
      rec.history = App.makeHistory(null, rec, '등록', null, now);
      projects.push(rec); emit(); return rec;
    },
    update(id, p) {
      const i = projects.findIndex(x => x.id === id);
      if (i < 0) return null;
      const now = new Date().toISOString();
      const next = normalize(Object.assign({}, projects[i], p, { updatedAt: now }));
      next.history = App.makeHistory(projects[i], next, '수정', null, now);
      projects[i] = next;
      emit(); return projects[i];
    },
    remove(id) { projects = projects.filter(p => p.id !== id); emit(); },
    removeSamples() { const n = projects.filter(p => p.isSample).length; projects = projects.filter(p => !p.isSample); emit(); return n; },
    /** 샘플만 새로 넣기 — 실제 데이터는 유지 */
    resetSamples() {
      const real = projects.filter(p => !p.isSample);
      projects = real.concat(App.sample.generateAvoiding(real.map(p => p.id)).map(normalize));
      emit();
    },
    clear() { projects = []; emit(); },

    /**
     * 엑셀 업로드 적용
     * mode: 'merge'(같은 ID 갱신, 나머지 추가) | 'replaceSamples'(샘플 삭제 후 병합) | 'replace'(전체 교체)
     */
    importProjects(records, mode) {
      const now = new Date().toISOString();
      let removed = 0, added = 0, updated = 0;
      if (mode === 'replace') { removed = projects.length; projects = []; }
      else if (mode === 'replaceSamples') { removed = projects.filter(p => p.isSample).length; projects = projects.filter(p => !p.isSample); }
      records.forEach(r => {
        const i = r.id ? projects.findIndex(p => p.id === r.id) : -1;
        if (i >= 0) {
          const next = normalize(Object.assign({}, r, { createdAt: projects[i].createdAt, createdBy: projects[i].createdBy, updatedAt: now }));
          next.history = App.makeHistory(projects[i], next, '엑셀 업로드로 수정', null, now);
          projects[i] = next;
          updated++;
        } else {
          const rec = normalize(Object.assign({}, r, { createdAt: now, updatedAt: now, history: [] }));
          if (!rec.id) rec.id = nextId();
          rec.history = App.makeHistory(null, rec, '엑셀 업로드로 등록', null, now);
          projects.push(rec);
          added++;
        }
      });
      emit();
      return { added, updated, removed, failed: 0 };
    },

    /* ---- JSON 백업/복원 ---- */
    backupJSON() {
      return JSON.stringify({ app: 'pi-project-manager', version: C.SCHEMA_VERSION, exportedAt: new Date().toISOString(), count: projects.length, projects }, null, 2);
    },
    /** mode: 'replace' | 'merge'(같은 ID는 덮어쓰기) */
    restoreJSON(text, mode) {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : data.projects;
      if (!Array.isArray(arr)) throw new Error('projects 배열이 없는 파일입니다');
      const bad = arr.findIndex(p => !p || typeof p !== 'object' || !p.name);
      if (bad >= 0) throw new Error(`${bad + 1}번째 항목에 프로젝트명이 없습니다`);
      const incoming = arr.map(normalize);
      if (mode === 'merge') {
        incoming.forEach(p => {
          if (!p.id) p.id = nextId();
          const i = projects.findIndex(x => x.id === p.id);
          if (i >= 0) projects[i] = p; else projects.push(p);
        });
      } else {
        projects = incoming;
        projects.forEach(p => { if (!p.id) p.id = nextId(); });
      }
      emit();
      return incoming.length;
    }
  };
})();
