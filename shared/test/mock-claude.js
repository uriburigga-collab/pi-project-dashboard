/*
 * 로컬 테스트용 가짜 claude.use() — 공유 페이지에는 포함되지 않음.
 * 같은 브라우저의 탭끼리 localStorage 로 데이터를 주고받아 "여러 사용자"를 흉내낸다.
 * 주소 ?u=A&role=edit|view|admin
 */
(function () {
  const qs = new URLSearchParams(location.search);
  const me = 'u_' + (qs.get('u') || 'A');
  const role = qs.get('role') || 'admin';
  const NAMES = { u_A: '김선영', u_B: '박도윤', u_C: '최하늘' };
  const KEY = 'mockdb-v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const write = o => localStorage.setItem(KEY, JSON.stringify(o));
  const subs = new Set();
  const fire = () => subs.forEach(fn => fn());
  window.addEventListener('storage', e => { if (e.key === KEY) fire(); });
  const delay = () => new Promise(r => setTimeout(r, 15 + Math.random() * 30));
  const snap = (id, body) => ({ id, exists: body !== undefined, data: () => body, metadata: { fromCache: false, hasPendingWrites: false } });
  const denyWrite = () => role === 'view';

  function docRef(path) {
    return {
      id: path.split('/').pop(), path,
      async get() { await delay(); return snap(path.split('/').pop(), read()[path]); },
      async set(b) { await delay(); if (denyWrite()) throw { code: 'invalid_argument', message: 'denied' }; const o = read(); o[path] = JSON.parse(JSON.stringify(b)); write(o); fire(); },
      async update(b) { const o = read(); if (!o[path]) throw { code: 'invalid_argument' }; o[path] = Object.assign(o[path], b); write(o); fire(); },
      async delete() { await delay(); if (denyWrite()) throw { code: 'invalid_argument', message: 'denied' }; const o = read(); delete o[path]; write(o); fire(); }
    };
  }
  function colRef(col) {
    return {
      path: col,
      doc: id => docRef(col + '/' + id),
      onSnapshot(next) {
        const run = () => {
          const o = read();
          const docs = Object.keys(o).filter(k => k.startsWith(col + '/') && k.split('/').length === 2).sort().map(k => snap(k.split('/')[1], o[k]));
          next({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } });
        };
        setTimeout(run, 50); subs.add(run);
        return () => subs.delete(run);
      }
    };
  }
  const db = { doc: docRef, collection: colRef };
  const user = {
    id: async () => me, isOwner: async () => role === 'admin' && me === 'u_A', canEdit: async () => role === 'admin',
    can: async n => n === 'data.write' ? role !== 'view' : false,
    me: async () => ({ id: me, name: NAMES[me] || '', avatarUrl: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="11" fill="%232563eb"/></svg>', color: '#2563eb', email: null, isOwner: false, canEdit: role === 'admin' }),
    profiles: async ids => Object.fromEntries([].concat(ids).map(id => [id, { id, name: NAMES[id] || '', isMe: id === me }]))
  };
  window.__downloads = [];
  const downloads = { save: async ({ filename, data }) => { window.__downloads.push({ filename, size: data.size || data.length }); return { status: 'saved' }; } };
  window.claude = { use: async n => ({ db, user, downloads }[n] || null) };
})();
