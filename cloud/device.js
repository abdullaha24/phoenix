'use strict';
// Runs before src/Client.html and stands in for google.script.run. It keeps a copy of the plan and
// history on this device, so Phoenix opens at once and checks for changes afterwards.
const Device = {
  key: 'phoenix:copy:v1', opening: null, seq: 0, logSeq: 0, writes: 0, checkedAt: 0,
  read() { try { return JSON.parse(localStorage.getItem(this.key)); } catch { return null; } },
  keep() {
    if (typeof App === 'undefined' || !App.data) return;
    // The copy only makes opening faster. If storage is full, saving a workout matters more.
    try { localStorage.setItem(this.key, JSON.stringify({ data: App.data, seq: this.seq, logSeq: this.logSeq })); } catch { localStorage.removeItem(this.key); }
  },
  async ask(path, body, timeout = 30_000) {
    let response;
    try { response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(timeout) }); } catch {
      throw new Error(navigator.onLine === false ? 'You are offline. Changes stay saved on this device.' : 'No connection to Phoenix. Changes stay saved on this device.');
    }
    const answer = await response.json().catch(() => ({ error: 'Phoenix is not answering properly. Changes stay saved on this device.' }));
    if (response.status === 401 && answer.signIn) SignIn.show();
    if (!response.ok) throw new Error(answer.error || 'Phoenix could not do that. Try again.');
    return answer;
  },
  async call(method, payload) {
    if (method === 'bootstrapApp') return this.open();
    if (this.opening) { // the first check is still running: act on the latest data, not the copy
      await this.opening;
      if (payload && payload.expectedRevision !== undefined) payload = { ...payload, expectedRevision: App.data.revision };
    }
    const answer = await this.ask(`call/${method}`, { payload });
    if (method === 'previewWorkout') return answer.result;
    this.writes++;
    // A gap means another device saved in between. Keep the old number so the next check fetches it.
    if (answer.seq === this.seq + 1) this.seq = answer.seq;
    setTimeout(() => this.keep(), 0); // after the page has taken in the result
    return answer.result;
  },
  // Called when Phoenix starts, and again after each finished save.
  async open() {
    const copy = App.data ? null : this.read();
    if (!copy?.data?.nextSession) return this.adopt(await this.fetchPlan(), !App.data);
    this.seq = copy.seq; this.logSeq = copy.logSeq;
    this.opening = new Promise(done => setTimeout(done, 0)).then(() => this.check()).finally(() => { this.opening = null; });
    return copy.data;
  },
  fetchPlan() { this.checkedAt = Date.now(); return this.ask('call/bootstrapApp', {}, 20_000); },
  async adopt(answer, first) {
    const old = App.data || {}, data = { ...answer.result, recentHistory: old.recentHistory || [], deletedHistory: old.deletedHistory || [], progress: old.progress || { strength: [], cardioWeeks: [] } };
    if (first) { const log = await this.ask('call/getLog', {}, 20_000); Object.assign(data, log.result); this.logSeq = log.log; }
    else if (answer.log !== this.logSeq) this.fetchLog().catch(() => {});
    this.seq = answer.seq;
    setTimeout(() => this.keep(), 0);
    return data;
  },
  async fetchLog() {
    const answer = await this.ask('call/getLog', {}, 20_000);
    Object.assign(App.data, answer.result); this.logSeq = answer.log; this.keep();
    await this.idle(); renderProgress();
  },
  // Quiet check after opening from the copy, or after coming back to the app.
  async check() {
    try {
      if (Sync.pending()) return; // the save in progress fetches the latest when it ends
      const writes = this.writes, answer = await this.fetchPlan();
      // If something was saved here meanwhile, this answer is already out of date.
      if (Sync.pending() || this.writes !== writes) return;
      // The plan is up to date, but the history may not be: its download can be cut off after the plan arrives.
      if (answer.seq === this.seq) { if (answer.log !== this.logSeq) await this.fetchLog(); return; }
      App.data = await this.adopt(answer, false);
      this.idle().then(() => this.redraw());
    } catch { /* The copy stays on screen. A failed save has its own message. */ }
  },
  redraw() {
    const active = App.data.activeSession;
    if (App.workout && App.workout.sessionId !== active?.id && !Sync.pending()) {
      clearDraft();
      if (document.getElementById('view-workout').classList.contains('active')) navigate('today');
    }
    renderAll();
    if (active && (!App.workout || Number(active.draftVersion || 0) > Number(App.workout._durableDraftVersion || 0))) loadWorkout(active);
  },
  // Never redraw under his thumb: wait until no popup is open and no field is being typed in.
  async idle() {
    const busy = () => document.querySelector('dialog[open]') || (document.activeElement?.matches('input,select,textarea') && document.activeElement.type !== 'checkbox');
    while (busy()) await new Promise(done => setTimeout(done, 400));
  }
};

window.google = { script: { run: new Proxy({}, { get: (_, first) => runner()[first] }) } };
function runner() {
  let good = () => {}, bad = () => {};
  const chain = new Proxy({}, { get: (_, name) => {
    if (name === 'withSuccessHandler') return handler => { good = handler; return chain; };
    if (name === 'withFailureHandler') return handler => { bad = handler; return chain; };
    return payload => { Device.call(name, payload).then(good, bad); };
  } });
  return chain;
}

const SignIn = {
  text: bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  code: () => new URLSearchParams(location.hash.slice(1)).get('setup'),
  show() {
    if (document.getElementById('sign-in')) return;
    const setup = this.code(), box = document.createElement('div');
    box.id = 'sign-in';
    box.innerHTML = `<div><h1>Phoenix</h1><p class="lede">${setup ? 'Set up this device once. After that, Phoenix opens straight away.' : 'Sign in with your fingerprint, face or screen lock.'}</p><button class="button primary wide" type="button">${setup ? 'Set up Phoenix' : 'Sign in'}</button><p class="guidance" role="alert"></p></div>`;
    document.body.append(box);
    const button = box.querySelector('button'), note = box.querySelector('[role=alert]');
    button.onclick = async () => {
      button.disabled = true; note.textContent = '';
      try { await (setup ? this.setUp(setup) : this.signIn()); location.reload(); } catch (error) {
        button.disabled = false;
        note.textContent = ['NotAllowedError', 'AbortError'].includes(error.name) ? 'That was cancelled. Try again when you are ready.' : error.message;
      }
    };
  },
  async challenge() { return new TextEncoder().encode((await Device.ask('challenge')).challenge); },
  async setUp(code) {
    const made = await navigator.credentials.create({ publicKey: {
      challenge: await this.challenge(), rp: { name: 'Phoenix' }, user: { id: new TextEncoder().encode('phoenix-owner'), name: 'Phoenix', displayName: 'Phoenix' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
    } });
    await Device.ask('register', { code, id: made.id, publicKey: this.text(made.response.getPublicKey()), algorithm: made.response.getPublicKeyAlgorithm(), clientData: this.text(made.response.clientDataJSON) });
    history.replaceState(null, '', '/');
  },
  async signIn() {
    const found = await navigator.credentials.get({ publicKey: { challenge: await this.challenge(), userVerification: 'required' } });
    await Device.ask('login', { id: found.id, clientData: this.text(found.response.clientDataJSON), authenticatorData: this.text(found.response.authenticatorData), signature: this.text(found.response.signature) });
  }
};

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && App.data && !Device.opening && Date.now() - Device.checkedAt > 30_000) Device.check(); });
window.addEventListener('DOMContentLoaded', () => { if (SignIn.code()) SignIn.show(); });
// Unsent workouts live here until they are saved, so ask the browser not to clear them.
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
