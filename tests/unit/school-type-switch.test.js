import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const uiDir = path.join(rootDir, 'packages', 'ui-shared', 'public');

function createAppHarness(initialStorage) {
  const storage = new Map(initialStorage ? Object.entries(initialStorage) : []);
  const listeners = { doc: {}, win: {} };
  const elements = new Map();

  function makeEl(id = '') {
    return {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      style: {},
      dataset: {},
      className: '',
      scrollLeft: 0,
      scrollTop: 0,
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute() {},
      addEventListener(ev, fn) { (this._ev || (this._ev = {}))[ev] = fn; },
      appendChild() {},
      remove() {},
      closest() { return null; },
      matches() { return false; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      click() { this._ev?.click?.(); }
    };
  }

  for (const id of ['sideMenu', 'topSchoolName', 'topPageName', 'sideFoot', 'topRuntime', 'bUndo', 'bRedo', 'topStatus', 'view', 'modalRoot', 'banner', 'bToggleTheme', 'bToggleSide', 'btnInstallPwa']) {
    elements.set('#' + id, makeEl(id));
  }

  const document = {
    documentElement: { setAttribute() {}, removeAttribute() {} },
    head: { appendChild() {} },
    body: { appendChild() {} },
    createElement(tag) { return makeEl(tag); },
    querySelector(sel) { return elements.get(sel) || null; },
    querySelectorAll() { return []; },
    addEventListener(ev, fn) { (listeners.doc[ev] || (listeners.doc[ev] = [])).push(fn); }
  };

  const localStorage = {
    getItem(k) { return storage.has(k) ? storage.get(k) : null; },
    setItem(k, v) { storage.set(k, String(v)); },
    removeItem(k) { storage.delete(k); }
  };

  const ctx = {
    console, Math, Date, Set, Map, Array, Object, Number, String, Boolean, JSON, RegExp,
    Int32Array, Int16Array, Int8Array, Uint8Array, Promise,
    setTimeout, clearTimeout, FileReader: function () {},
    document,
    localStorage,
    location: { hash: '#school' },
    history: { replaceState() {} },
    navigator: {},
    matchMedia: () => ({ matches: false }),
    scrollTo() {},
    fetch: () => Promise.reject(new Error('offline'))
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.window.addEventListener = (ev, fn) => { (listeners.win[ev] || (listeners.win[ev] = [])).push(fn); };

  // Avoid auto-starting browser WebWorker solve on boot
  ctx.EVRAKPLUS_WEB_API = { disabled: true };

  vm.createContext(ctx);
  for (const file of ['meb-data.js', 'ttkb-okutma.js', 'solver-bridge.js', 'reports-doc.js', 'ui-ops.js', 'app.js']) {
    const src = fs.readFileSync(path.join(uiDir, file), 'utf8');
    vm.runInContext(src, ctx, { filename: file });
  }

  async function dispatchChange(target) {
    for (const fn of (listeners.doc.change || [])) {
      await fn({ target });
    }
  }

  async function dispatchClick(actEl) {
    const ev = {
      target: {
        closest(sel) {
          if (sel === '[data-step]' && actEl && actEl.dataset && actEl.dataset.step) return actEl;
          if (sel === '[data-act]' && actEl && actEl.dataset && actEl.dataset.act) return actEl;
          return null;
        }
      },
      preventDefault() {}
    };
    for (const fn of (listeners.doc.click || [])) {
      await fn(ev);
    }
  }

  return { ctx, storage, elements, dispatchChange, dispatchClick, listeners };
}

test('app.js: switching school type opens clean workspace and allows resuming previous school type', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 30));

  const viewEl = h.elements.get('#view');
  const modalRoot = h.elements.get('#modalRoot');

  // Make modal choices controllable in tests
  function bindModalButtons(html) {
    const buttons = [];
    const re = /data-ch="(\d+)"[^>]*>([^<]+)</g;
    let m;
    while ((m = re.exec(html))) {
      buttons.push({ ch: m[1], label: m[2] });
    }
    return buttons;
  }

  // 1. Switch from initial untouched demo ('ilk') -> 'al' (Anadolu Lisesi)
  await h.dispatchChange({ dataset: { k: 'school.type' }, value: 'al', type: 'select-one' });
  let savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.school.type, 'al');
  assert.equal(savedCurrent.school.name, 'Yeni Okul');
  assert.equal(savedCurrent.school.P, h.ctx.EP.TYPES.al.P);
  assert.equal(savedCurrent.classes.length, 0);
  assert.equal(savedCurrent.teachers.length, 0);

  // 2. User edits Anadolu Lisesi (name + adds class & teacher)
  await h.dispatchChange({ dataset: { k: 'school.name' }, value: 'Atatürk Anadolu Lisesi', type: 'text' });
  // Wait for debounced save or trigger another action
  await new Promise(r => setTimeout(r, 400));

  // Add a class via click ('addCls') and rename it to 9/A
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'addCls' } });
  await new Promise(r => setTimeout(r, 400));
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.classes.length, 1);
  assert.equal(savedCurrent.classes[0].name, 'Yeni şube');
  await h.dispatchChange({ dataset: { cls: savedCurrent.classes[0].id, f: 'name' }, value: '9/A', type: 'text' });
  await new Promise(r => setTimeout(r, 400));

  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.school.name, 'Atatürk Anadolu Lisesi');
  assert.equal(savedCurrent.classes.length, 1);
  assert.equal(savedCurrent.classes[0].name, '9/A');

  // 3. Switch to Fen Lisesi ('fen') -> MUST open completely clean!
  await h.dispatchChange({ dataset: { k: 'school.type' }, value: 'fen', type: 'select-one' });
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.school.type, 'fen');
  assert.equal(savedCurrent.school.name, 'Yeni Okul');
  assert.equal(savedCurrent.school.P, h.ctx.EP.TYPES.fen.P);
  assert.equal(savedCurrent.classes.length, 0, 'Old classes from Anadolu Lisesi must NOT remain in Fen Lisesi');
  assert.equal(savedCurrent.teachers.length, 0);

  // Verify UI lists Anadolu Lisesi under "Daha Önce Çalışılan Okul Türleri" with "Devam Et"
  assert.ok(viewEl.innerHTML.includes('Daha Önce Çalışılan Okul Türleri'));
  assert.ok(viewEl.innerHTML.includes('Atatürk Anadolu Lisesi'));
  assert.ok(viewEl.innerHTML.includes('data-act="resumeSchoolProfile" data-type="al"'));

  // 4. User works on Fen Lisesi too
  await h.dispatchChange({ dataset: { k: 'school.name' }, value: 'Cumhuriyet Fen Lisesi', type: 'text' });
  await new Promise(r => setTimeout(r, 400));

  // 5. User clicks "Devam Et" on Anadolu Lisesi -> restores Atatürk AL + 9/A, while preserving Cumhuriyet Fen Lisesi!
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'resumeSchoolProfile', type: 'al' } });
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.school.type, 'al');
  assert.equal(savedCurrent.school.name, 'Atatürk Anadolu Lisesi');
  assert.equal(savedCurrent.classes.length, 1);
  assert.equal(savedCurrent.classes[0].name, '9/A');

  // Both profiles are preserved in schoolProfiles
  const profiles = JSON.parse(h.storage.get('evrakplus.multiplus.schoolProfiles.v1'));
  assert.equal(profiles.al.schoolName, 'Atatürk Anadolu Lisesi');
  assert.equal(profiles.fen.schoolName, 'Cumhuriyet Fen Lisesi');

  // 6. Selecting Fen Lisesi from dropdown again opens choice modal (resume vs clean vs cancel)
  const capturedChoices = [];
  const origQuerySelectorAll = h.ctx.document.querySelectorAll;
  const modalChoiceListeners = [];
  h.ctx.document.querySelector('#modalRoot').querySelectorAll = sel => {
    if (sel === '[data-ch]') {
      const btns = bindModalButtons(modalRoot.innerHTML);
      return btns.map(b => ({
        dataset: { ch: b.ch },
        addEventListener(ev, fn) {
          if (ev === 'click') modalChoiceListeners.push({ label: b.label, fn });
        }
      }));
    }
    return [];
  };

  const switchPromise = h.dispatchChange({ dataset: { k: 'school.type' }, value: 'fen', type: 'select-one' });
  // Choose "Temiz program aç"
  const cleanBtn = modalChoiceListeners.find(x => x.label === 'Temiz program aç');
  assert.ok(cleanBtn, 'Choice modal must offer "Temiz program aç"');
  assert.ok(modalChoiceListeners.some(x => x.label === 'Kaldığım yerden devam et'), 'Choice modal must offer "Kaldığım yerden devam et"');
  cleanBtn.fn();
  await switchPromise;
  await new Promise(r => setTimeout(r, 50));

  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.school.type, 'fen');
  assert.equal(savedCurrent.school.name, 'Yeni Okul');
  assert.equal(savedCurrent.classes.length, 0);
  void capturedChoices;
  void origQuerySelectorAll;
});

test('app.js: teacher wmax defaults to school limit, class-based missing tab renders, and fixAllClassGaps works', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 30));
  const viewEl = h.elements.get('#view');

  // Switch to clean Anadolu Lisesi (D=5, P=8 => 40)
  await h.dispatchChange({ dataset: { k: 'school.type' }, value: 'al', type: 'select-one' });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'addT' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'addCls' } });
  await new Promise(r => setTimeout(r, 400));

  let savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.teachers.length, 1);
  assert.equal(savedCurrent.teachers[0].wmax, 40, 'New teacher wmax must equal school D*P (5*8=40)');

  // Change school.P to 7 -> uncustomized teacher updates to 35
  await h.dispatchChange({ dataset: { k: 'school.P' }, value: '7', type: 'number' });
  await new Promise(r => setTimeout(r, 400));
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.teachers[0].wmax, 35);

  // Manually customize teacher wmax to 25 -> subsequent school.P change to 8 preserves 25
  await h.dispatchChange({ dataset: { t: savedCurrent.teachers[0].id, f: 'wmax' }, value: '25', type: 'number' });
  await h.dispatchChange({ dataset: { k: 'school.P' }, value: '8', type: 'number' });
  await new Promise(r => setTimeout(r, 400));
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedCurrent.teachers[0].wmax, 25);

  // Navigate to assignments -> 'eksik' tab (Sınıf Bazında Eksik ve Boşta)
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'assignments' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dtab', v: 'eksik' } });
  assert.ok(viewEl.innerHTML.includes('Sınıf Bazında Eksik ve Boşta Dersler'));
  assert.ok(viewEl.innerHTML.includes('Kolay Atama — Eksiklikleri Tek Tıkla Gider'));
  assert.ok(viewEl.innerHTML.includes('data-act="fixAllClassGaps"'));
  assert.ok(viewEl.innerHTML.includes('data-act="autoFillAllSec"'));

  // Run fixAllClassGaps -> adds mandatory + auto-fills electives + assigns teachers
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'fixAllClassGaps' } });
  await new Promise(r => setTimeout(r, 400));
  savedCurrent = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.ok(savedCurrent.cards.some(c => c.kind === 'zorunlu'), 'Mandatory courses should be added');
  assert.ok(savedCurrent.cards.some(c => c.kind === 'secmeli'), 'Elective courses should be auto-distributed');
  assert.ok(savedCurrent.cards.some(c => Boolean(c.teacherId)), 'Eligible cards should be assigned to teachers');
});

test('app.js: teacher free-day creation UI and unplaced lessons solution advisor tabs/actions work end-to-end', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 30));
  const viewEl = h.elements.get('#view');

  // 1) Navigate to teachers -> verify top Boş Gün Oluştur shortcut button & Müsaitlik panel
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'addT' } });
  assert.ok(viewEl.innerHTML.includes('data-act="openAvailFreeDay"'), 'Teachers header must expose Boş Gün Oluştur button');
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'openAvailFreeDay' } });
  assert.ok(viewEl.innerHTML.includes('Boş Gün Oluşturma'), 'Availability matrix must render free-day creation panel');
  assert.ok(viewEl.innerHTML.includes('data-act="makeTeacherFreeDay"'));
  assert.ok(viewEl.innerHTML.includes('data-act="autoFreeDaysSolver"'));
  assert.ok(viewEl.innerHTML.includes('data-act="autoFreeDaysClose"'));

  // Test wantFreeDays select & autoFreeDaysSolver on open teacher
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'autoFreeDaysSolver' } });
  await new Promise(r => setTimeout(r, 400));
  let saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  const addedT = saved.teachers[saved.teachers.length - 1];
  assert.equal(addedT.wantFreeDays, 1, 'autoFreeDaysSolver should set wantFreeDays=1 on open teacher');

  // Click makeTeacherFreeDay -> closes 1 full day (7 slots) on that open teacher
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'makeTeacherFreeDay', id: addedT.id } });
  await new Promise(r => setTimeout(r, 400));
  saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  const updatedT = saved.teachers.find(x => x.id === addedT.id);
  const closedSlotCount = Object.values(updatedT.av || {}).filter(v => v === 1).length;
  assert.equal(closedSlotCount, saved.school.P, 'makeTeacherFreeDay must close one complete day');

  // 2) Navigate to auto_schedule -> verify top Çözüm Önerileri button & top panel
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('data-act="dtool" data-v="sug"'), 'Top toolbar must include Çözüm Önerileri button');
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dtool', v: 'sug' } });
  assert.ok(viewEl.innerHTML.includes('id="sugBox"'), 'Top Çözüm Önerileri panel must render #sugBox');
  assert.ok(viewEl.innerHTML.includes('Öğretmen Bazında'));
  assert.ok(viewEl.innerHTML.includes('Sınıf Bazında'));
  assert.ok(viewEl.innerHTML.includes('Gün Bazında'));
  assert.ok(viewEl.innerHTML.includes('Diğer Öneriler'));

  // Switch suggestion tab to 'day' and 'other'
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'sugTab', v: 'day' } });
  assert.ok(viewEl.innerHTML.includes('data-act="openTeacherDay"'), 'Day tab should render actionable teacher day opening button');
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'sugTab', v: 'other' } });
  assert.ok(viewEl.innerHTML.includes('data-act="splitUnplacedCard"'), 'Other tab should render block split suggestion');

  // Apply openTeacherDay on first teacher with closed slots (teacher 0 in demo has day 3 closed)
  const demoT0 = saved.teachers[0];
  const beforeClosed = Object.values(demoT0.av || {}).filter(v => v === 1).length;
  assert.ok(beforeClosed > 0);
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'openTeacherDay', id: demoT0.id, d: '3' } });
  await new Promise(r => setTimeout(r, 400));
  saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  const afterClosed = Object.values(saved.teachers[0].av || {}).filter(v => v === 1).length;
  assert.ok(afterClosed < beforeClosed, 'openTeacherDay must clear closed slots on that day');
});

test('Ders Görevlendirmeleri renders equal-branch & elective auto-assign controls and Dağıtım renders Otomatik (-1) duration preset', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 40));
  const viewEl = h.elements.get('#view');

  // Navigate to Ders Görevlendirmeleri (demo state already loaded with classes, teachers, and cards)
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'assignments' } });
  assert.ok(viewEl.innerHTML.includes('data-act="autoAssignScratch"'), 'Missing Branşa Göre Sıfırdan Eşit Dağıt button');
  assert.ok(viewEl.innerHTML.includes('data-act="autoAssignRemaining"'), 'Missing Kalan Dersleri Branşa Göre Eşit Ata button');
  assert.ok(viewEl.innerHTML.includes('data-act="autoFillAssignSec"'), 'Missing Seçmeli Dersleri Otomatik Dağıt & Ata button');

  // Switch to Öğretmen bazında tab -> verify single-branch button
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dtab', v: 'ogretmen' } });
  assert.ok(viewEl.innerHTML.includes('data-act="autoAssignBranchScratch"'), 'Missing single-branch equal distribution button on Öğretmen bazında tab');

  // Click Seçmeli Dersleri Otomatik Dağıt & Ata -> fills missing electives and assigns teachers
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'autoFillAssignSec' } });
  await new Promise(r => setTimeout(r, 400));
  let saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  const secCards = saved.cards.filter(c => c.kind === 'secmeli');
  assert.ok(secCards.length > 0, 'Electives should be auto-added on Ders Görevlendirmeleri');

  // Click Kalan Dersleri Branşa Göre Eşit Ata
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'autoAssignRemaining' } });
  await new Promise(r => setTimeout(r, 400));
  saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.ok(saved.cards.every(c => Boolean(c.teacherId)), 'All eligible cards should have teachers after autoAssignRemaining');

  // Navigate to Dağıtım ve Program -> verify Otomatik (-1) duration option is present and selected
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('value="-1" selected>Otomatik (tamamlanınca bitir)'), 'Otomatik (-1) duration preset must be present and selected by default');
});

test('app.js: Dağıtım free-day advisor, autoFreeDays checkbox, gaps_max default, and fast cached menu/tab switching work cleanly', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 40));
  const viewEl = h.elements.get('#view');

  // 1) Navigate to Dağıtım ve Program and verify gaps_max + autoFreeDays + dtool=freeday button
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('value="gaps_max" selected'), 'gaps_max must be selected by default');
  assert.ok(viewEl.innerHTML.includes('data-ui="autoFreeDays"'), 'Mümkünse öğretmenlere boş gün ekle checkbox must render');
  assert.ok(viewEl.innerHTML.includes('data-act="dtool" data-v="freeday"'), 'Boş Gün Önerileri toolbar button must render');

  // Toggle autoFreeDays checkbox
  await h.dispatchChange({ type: 'checkbox', checked: true, dataset: { ui: 'autoFreeDays' } });
  await new Promise(r => setTimeout(r, 350));
  let saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(saved.ui.autoFreeDays, true, 'autoFreeDays checkbox must persist via saveUi()');

  // Clear closed slots on teacher 0 so they become an eligible open teacher without free day yet
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'clearTeacherClosed', id: saved.teachers[0].id } });
  await new Promise(r => setTimeout(r, 400));

  // Open Boş Gün Önerileri advisor panel and apply solver targets
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dtool', v: 'freeday' } });
  assert.ok(viewEl.innerHTML.includes('id="freeDaySugBox"'), 'Clicking freeday tool must open #freeDaySugBox');
  assert.ok(viewEl.innerHTML.includes('data-act="applyRecFreeDaysClose"'));
  assert.ok(viewEl.innerHTML.includes('data-act="applyRecFreeDaysSolver"'));
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'applyRecFreeDaysSolver' } });
  await new Promise(r => setTimeout(r, 450));
  saved = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.ok(saved.teachers.some(t => Number(t.wantFreeDays || 0) >= 1), 'applyRecFreeDaysSolver must assign wantFreeDays >= 1 to eligible teachers');

  // 2) Verify render cache prevents redundant precheck/occ recomputation during menu/tab navigation
  const EP = h.ctx.EP || h.ctx.EvrakPlus;
  let precheckCalls = 0;
  let occCalls = 0;
  const origPrecheck = EP.precheck;
  const origOcc = EP.occ;
  EP.precheck = (...args) => { precheckCalls++; return origPrecheck(...args); };
  EP.occ = (...args) => { occCalls++; return origOcc(...args); };

  try {
    // Switch across menus and sub-tabs without mutating school data
    await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
    await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'ttab', v: 'avail' } });
    await h.dispatchClick({ tagName: 'A', dataset: { step: 'subjects' } });
    await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'htab', v: 's' } });
    await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'htab', v: 'o' } });
    await h.dispatchClick({ tagName: 'A', dataset: { step: 'assignments' } });
    await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dtab', v: 'ogretmen' } });
    await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });

    assert.equal(precheckCalls, 0, `Menu/tab switches without data changes must reuse cached precheck (got ${precheckCalls} calls)`);
    assert.equal(occCalls, 0, `Menu/tab switches without data changes must reuse cached occ (got ${occCalls} calls)`);
  } finally {
    EP.precheck = origPrecheck;
    EP.occ = origOcc;
  }

  // 3) Verify teacher with 2 closed days and fitting load displays reassuring fit text + 'Ek Boş Gün Kapatılamaz'
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'ttab', v: 'avail' } });
  const savedAfter = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  // Ensure teacher 0 has high enough load to not allow a 3rd closed day, wait - clear & close 3 days on heavy teacher or verify open/closed messaging:
  const firstT = savedAfter.teachers[0];
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'tsel', id: firstT.id } });
  // Close days until pick.ok becomes false while curFitOk remains true (close full days via mxDay clicks)
  const P = +savedAfter.school.P || 7;
  const t0Load = savedAfter.cards.filter(c => c.teacherId === firstT.id).reduce((a, c) => a + (+c.hours || 0), 0);
  // Open all slots first, then close whole days until one more closed day would drop below load
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'clearTeacherClosed', id: firstT.id } });
  for (let d = 0; d < (+savedAfter.school.D || 5) - 1; d++) {
    const remainingDaysAfterNext = (+savedAfter.school.D || 5) - (d + 1);
    if (remainingDaysAfterNext * P < t0Load) break;
    await h.dispatchClick({ tagName: 'TH', dataset: { act: 'mxDay', kind: 't', id: firstT.id, d: String(d) } });
  }
  assert.ok(viewEl.innerHTML.includes('Ek Boş Gün Kapatılamaz'), 'Must distinguish extra closed day limit with Ek Boş Gün Kapatılamaz');
  assert.ok(viewEl.innerHTML.includes('kalan') && viewEl.innerHTML.includes('açık güne sığıyor'), 'Must reassure user that existing closed days fit teacher load');

  // 4) Verify 1,2,3,4 options in Öğretmenler and 'Maksimum boş gün' label + parallel checkbox sync on both pages
  assert.ok(viewEl.innerHTML.includes('value="3"') && viewEl.innerHTML.includes('value="4"'), 'Öğretmenler wantFreeDays select must expose 1, 2, 3, 4');
  assert.ok(viewEl.innerHTML.includes('data-ui="autoFreeDays"'), 'Öğretmenler #freeDayBox must render parallel Maksimum boş gün checkbox');
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('Maksimum boş gün'), 'Dağıtım must label autoFreeDays checkbox as Maksimum boş gün');
  assert.ok(viewEl.innerHTML.includes('data-act="applyRecFreeDaysMaxSolver"'), 'Dağıtım advisor must expose 1–4 max free-day assign button');

  // Toggle autoFreeDays off from Öğretmenler page and verify Dağıtım reflects it too
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchChange({ type: 'checkbox', checked: false, dataset: { ui: 'autoFreeDays' } });
  await new Promise(r => setTimeout(r, 320));
  const savedOff = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(savedOff.ui.autoFreeDays, false, 'Toggling autoFreeDays from Öğretmenler must update shared ui.autoFreeDays');
});

test('app.js: Değişiklik Algılandı banner can be closed manually, reappears on new edits, and can be closed again', async () => {
  // First create a realistic solved state using a clean temporary harness
  const seedHarness = createAppHarness();
  await new Promise(r => setTimeout(r, 30));
  const EP0 = seedHarness.ctx.EP || seedHarness.ctx.EvrakPlus;
  const demoState = EP0.demo();
  const m0 = EP0.buildModel(demoState);
  demoState.place = { [m0.bid[0]]: { d: 0, p: 0, lock: true } };
  demoState.lastSolvedHash = EP0.scheduleInputHash(demoState);
  demoState.pendingChangeMenus = [];
  demoState.dismissedChangeHash = '';

  const h = createAppHarness({ 'evrakplus.multiplus.ui.v3': JSON.stringify(demoState) });
  await new Promise(r => setTimeout(r, 40));
  const viewEl = h.elements.get('#view');

  // Initially solved -> banner must NOT appear
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(!viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must not show before any edit after solve');

  // Edit teacher wantFreeDays = 3 on Öğretmenler -> triggers Değişiklik Algılandı
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchChange({ value: '3', dataset: { t: demoState.teachers[0].id, f: 'wantFreeDays' } });
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must appear after teacher change');
  assert.ok(viewEl.innerHTML.includes('data-act="dismissChangeBanner"'), 'Banner must include manual Kapat button');

  // Click Kapat -> banner hides and stays hidden across tab switches
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dismissChangeBanner' } });
  assert.ok(!viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must disappear when dismissed manually');
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'subjects' } });
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(!viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must stay hidden when navigating without new changes');

  // Make a second edit (wantFreeDays = 2 on teacher 1) -> banner MUST reappear with Kapat button
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchChange({ value: '2', dataset: { t: demoState.teachers[1].id, f: 'wantFreeDays' } });
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must reappear after subsequent change');
  assert.ok(viewEl.innerHTML.includes('data-act="dismissChangeBanner"'), 'Reappeared banner must also allow closing again');

  // Dismiss the second banner too
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'dismissChangeBanner' } });
  assert.ok(!viewEl.innerHTML.includes('id="changeAlertBanner"'), 'Banner must close cleanly again after second dismissal');
});

test('app.js & solver-bridge: automatic all-engine UI (no user engine selector), Çarşaf Müsaitlik, free-day reconciliation, and direct-address guaranteed fixes', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 40));
  const EP = h.ctx.EP || h.ctx.EvrakPlus;
  const viewEl = h.elements.get('#view');

  // 1. User must NOT be asked to choose engines (all engines run automatically)
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'auto_schedule' } });
  assert.ok(!viewEl.innerHTML.includes('data-ui="solverMode"'), 'Dağıtım toolbar must NOT ask user to choose solver engines');

  // 2. Teachers -> Çarşaf Müsaitlik & Boş Gün renders master sheet across all teachers
  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'openAvailFreeDay' } });
  assert.ok(viewEl.innerHTML.includes('class="avail-sheet"'), 'Müsaitlik & Boş Gün must render Çarşaf table (.avail-sheet)');
  assert.ok(viewEl.innerHTML.includes('as-day-tog'), 'Çarşaf must expose whole-day toggle cells per teacher');
  assert.ok(viewEl.innerHTML.includes('data-act="availBrush"'), 'Çarşaf must expose click brush tools');
  assert.ok(viewEl.innerHTML.includes('Saatlik Açık Öğretmen'), 'Çarşaf must render hourly open-teacher supply footer');

  // 3. Manual day/hour closure reconciles wantFreeDays automatically without conflict
  const st = EP.demo();
  const t0 = st.teachers[0];
  t0.av = {};
  t0.dmax = 7;
  // Give t0 15h load -> initially fits in 3 days => max 2 free days; set stale wantFreeDays = 4
  st.cards.forEach(c => { if (c.teacherId === t0.id) c.teacherId = ''; });
  st.cards[0].teacherId = t0.id;
  st.cards[0].hours = 15;
  st.cards[0].pattern = '3+3+3+3+3';
  st.rules = st.rules.map(r => r.type === 'diff' ? Object.assign({}, r, { on: false }) : r);
  t0.wantFreeDays = 4;
  // Manually close 2 full days (Mon + Tue => 14 slots); remaining 3 days = 21h >= 15h => maxTotalFree = 2
  for (let d = 0; d < 2; d++) for (let p = 0; p < +st.school.P; p++) t0.av[`${d}-${p}`] = 1;
  const recRes = EP.reconcileTeacherFreeDayTarget(st, t0);
  assert.equal(recRes.clamped, true);
  assert.equal(t0.wantFreeDays, 2, 'reconcileTeacherFreeDayTarget must clamp stale wantFreeDays=4 down to feasible maxTotalFree=2');

  // 4. Direct-Address & Guaranteed-Fix simulation engine produces exact addresses and verified remedies
  const stUn = EP.demo();
  // Unplace one placed block where a direct or 1-step exact slot exists
  const placedKeys = Object.keys(stUn.place || {});
  if (placedKeys.length > 0) {
    const victimBid = placedKeys[0];
    delete stUn.place[victimBid];
    const sug = EP.analyzeUnplacedSuggestions(stUn);
    assert.ok(Array.isArray(sug.directFixes) && sug.directFixes.length >= 1, 'directFixes must analyze unplaced blocks');
    const fix0 = sug.byBlock[victimBid] || sug.directFixes[0];
    assert.ok(fix0.address && fix0.address.includes('→'), `Expected direct breadcrumb address, got: ${fix0.address}`);
    assert.equal(fix0.guaranteed, true, 'Freed valid slot must produce a verified guaranteed=true fix');
  }

  // 5. Verify stateToV3Project forwards dutyDay and candidatePatterns, and applyV3SolutionToState updates card.pattern
  st.teachers[0].role = 'ogretmen';
  st.teachers[0].dutyExempt = false;
  st.teachers[0].dutyD = '2';
  const card4h = st.cards.find(c => +c.hours >= 4) || st.cards[0];
  card4h.hours = 4;
  card4h.pattern = '1+1+1+1';
  card4h.bmode = 'auto';
  card4h.bpats = ['1+1+1+1', '2+2'];

  const v3 = EP.stateToV3Project(st);
  const v3T0 = v3.teachers.find(t => t.id === st.teachers[0].id);
  assert.equal(v3T0.dutyDay, 2, 'stateToV3Project must forward teacher dutyDay');
  const v3Card = v3.assignments.find(a => a.id === card4h.id);
  assert.ok(Array.isArray(v3Card.candidatePatterns) && v3Card.candidatePatterns.includes('2+2'), 'Auto block card must forward candidatePatterns');

  const fakeBest = {
    placements: {
      [`${card4h.id}:0`]: { day: 0, period: 0, roomId: null },
      [`${card4h.id}:1`]: { day: 1, period: 0, roomId: null }
    },
    chosenPatterns: { [card4h.id]: '2+2' }
  };
  EP.applyV3SolutionToState(st, fakeBest, true, v3);
  assert.equal(card4h.pattern, '2+2', 'applyV3SolutionToState must update card.pattern when solver selects an alternative pattern');
});

test('app.js & reports-doc.js: custom teacher ordering in Ogretmenler reflects in Ogretmen Carsaf export', async () => {
  const h = createAppHarness();
  await new Promise(r => setTimeout(r, 40));
  const viewEl = h.elements.get('#view');

  await h.dispatchClick({ tagName: 'A', dataset: { step: 'teachers' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'tViewMode', v: 'sort' } });
  assert.ok(viewEl.innerHTML.includes('tsort-row'), 'Teacher sort view must render sortable rows');
  assert.ok(viewEl.innerHTML.includes('data-act="sortTeachers"'), 'Teacher sort view must expose quick sort buttons');

  await new Promise(r => setTimeout(r, 320));
  let st = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.ok(st.teachers.length >= 3, 'Demo must have at least 3 teachers');
  const firstId = st.teachers[0].id;
  const thirdId = st.teachers[2].id;

  // Move 1st teacher down via button, and move 3rd teacher to #1 via rank input
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'moveTDown', id: firstId } });
  await h.dispatchChange({ dataset: { tsortPos: thirdId }, value: '1' });
  await new Promise(r => setTimeout(r, 320));

  st = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  assert.equal(st.teachers[0].id, thirdId, 'Teacher moved to position 1 via rank input must become first');
  assert.equal(st.teachers[2].id, firstId, 'Original first teacher moved down must shift accordingly');

  // Switch to Raporlar -> Öğretmen Çarşaf and verify rendered order matches S.teachers exactly
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'openTeacherSheetReport' } });
  assert.ok(viewEl.innerHTML.includes('data-act="goTeacherSort"'), 'Öğretmen Çarşaf tab must expose edit-order shortcut');

  const EP = h.ctx.EP || h.ctx.EvrakPlus;
  const sheetHtml = EP.docsFor(st, 'ts', '');
  const expectedNames = st.teachers.map(t => t.name.toLocaleUpperCase('tr'));
  let lastPos = -1;
  for (const nm of expectedNames) {
    const idx = sheetHtml.indexOf(`>${nm}<`);
    assert.ok(idx > lastPos, `Öğretmen Çarşaf row order mismatch for ${nm}`);
    lastPos = idx;
  }

  // Test A->Z quick sort
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'goTeacherSort' } });
  await h.dispatchClick({ tagName: 'BUTTON', dataset: { act: 'sortTeachers', v: 'name_asc' } });
  await new Promise(r => setTimeout(r, 320));
  const stSorted = JSON.parse(h.storage.get('evrakplus.multiplus.ui.v3'));
  const namesAfter = stSorted.teachers.map(t => t.name);
  const expectedAlpha = namesAfter.slice().sort((a, b) => a.localeCompare(b, 'tr', { sensitivity: 'base' }));
  assert.deepEqual(namesAfter, expectedAlpha, 'sortTeachers name_asc must sort teachers in Turkish A->Z order');
});



