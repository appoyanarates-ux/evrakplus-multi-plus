/* =========================================================================
 * DersMatrix Ultimate — Operasyon, Analiz, Nöbet, Sistem Görünümleri & Modallar
 * app.js dosyasından modüler biçimde ayrıştırılmıştır; tüm state/işlem çağrıları
 * explicit C (UI Context) köprüsü üzerinden yürütülür.
 * ========================================================================= */
(function (root) {
  'use strict';
  const EP = (root.EP = root.EP || {});

  EP.createUiOps = function (C) {
    const $ = C.$;
    const esc = C.esc;
    const uid = C.uid;
    const GUN = C.GUN;
    const GK = C.GK;

    function loadBalanceCardHtml(bals, titleText) {
      const S = C.S;
      if (!bals) bals = typeof EP.balanceLoadSuggestions === 'function' ? EP.balanceLoadSuggestions(S) : [];
      return `<div class="card" style="margin-top:14px">
        <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px">
          <div>
            <h2>${esc(titleText || 'Öğretmen Yük Dengeleme Önerileri')} (${bals.length})</h2>
            <p class="small muted" style="margin-top:2px">Kapasitesi aşan veya yükü yüksek öğretmenlerden aynı branş / TTKB 9 Sayılı Karar kapsamındaki müsait öğretmenlere ders aktarım önerileri.</p>
          </div>
          ${bals.length > 1 ? '<button class="btn sm pri" data-act="applyAllLoadBalance">Tüm Önerileri Uygula</button>' : ''}
        </div>
        ${bals.length ? `<div class="scroll"><table class="tbl tbl-compact"><thead><tr><th>Şube &amp; Ders</th><th class="n">Saat</th><th>Kimden (Yük)</th><th>Kime (Yük)</th><th>Neden / Uyum</th><th style="text-align:right">İşlem</th></tr></thead><tbody>
          ${bals.map(b => `<tr>
            <td><b>${esc(b.className)}</b> · <span class="tag ${C.colorOf(b.subj)}">${esc(C.SS(b.subj))}</span> ${esc(b.subjName)}</td>
            <td class="n">${b.hours} sa</td>
            <td><b>${esc(b.fromName)}</b> <span class="small muted">(${b.fromLoad} → ${b.fromAfter} sa)</span></td>
            <td><b style="color:var(--ok)">${esc(b.toName)}</b> <span class="small muted">(${b.toLoad} → ${b.toAfter} sa)</span></td>
            <td class="small">${b.matchKind === 'ttkb' ? '<span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB ✓</span> ' : '<span class="tag" style="background:var(--okBg);color:var(--ok)">Ana Branş</span> '}${esc(b.reason)}</td>
            <td style="text-align:right"><button class="btn sm pri" data-act="applyLoadBalance" data-id="${b.cardId}" data-t="${b.toId}">Aktar →</button></td>
          </tr>`).join('')}
        </tbody></table></div>` : '<div class="msg ok"><span class="ic">✓</span><div><b>Dengeli!</b> Şu an yükü aşırı olan veya aynı branş/TTKB havuzunda acil dengeleme gerektiren öğretmen görünmüyor.</div><span></span></div>'}
      </div>`;
    }

    function savedPlansCard(compact) {
      const S = C.S;
      const plans = Array.isArray(S.savedPlans) ? S.savedPlans : [];
      const inner = `<div class="row" style="gap:8px;align-items:flex-end;margin-top:10px;flex-wrap:wrap">
          <label class="f" style="flex:1;min-width:220px">Dağıtım adı<input id="spName_${compact ? 'd' : 'p'}" placeholder="ör. 1. Dönem Kesin Program, Alternatif A"></label>
          <label class="f" style="flex:1;min-width:180px">Not (isteğe bağlı)<input id="spNote_${compact ? 'd' : 'p'}" placeholder="ör. Sıfır boşluk, Cuma boş"></label>
          <button class="btn pri" data-act="savePlanNow" data-src="${compact ? 'd' : 'p'}">Mevcut Dağıtımı Kaydet</button>
          ${plans.length ? `<button class="btn" data-act="comparePlans" title="Kayıtlı dağıtımları yan yana karşılaştır">Karşılaştır</button>` : ''}
        </div>
        ${plans.length ? `<div class="scroll" style="margin-top:12px"><table class="tbl"><thead><tr><th>Kayıt Adı</th><th>Tarih</th><th class="n">Yerleşen</th><th class="n">Kilitli</th><th style="text-align:right">İşlemler</th></tr></thead><tbody>
          ${plans.map(sp => `<tr>
            <td><b>${esc(sp.name)}</b>${sp.note ? `<br><small class="muted">${esc(sp.note)}</small>` : ''}</td>
            <td class="small muted">${new Date(sp.savedAt).toLocaleString('tr-TR')}</td>
            <td class="n"><b>${sp.placed}</b>/${sp.total}</td>
            <td class="n">${sp.locked || 0}</td>
            <td style="text-align:right;white-space:nowrap">
              <button class="btn sm pri" data-act="loadSavedPlan" data-id="${sp.id}" title="Bu kayıtlı dağıtımı programa geri yükle">Uygula</button>
              <button class="btn sm" data-act="dlSavedPlan" data-id="${sp.id}" title="Bu dağıtımı JSON dosyası olarak indir">İndir</button>
              <button class="btn sm ghost" data-act="delSavedPlan" data-id="${sp.id}">Sil</button>
            </td>
          </tr>`).join('')}
        </tbody></table></div>` : '<p class="small muted" style="margin-top:10px">Henüz kayıtlı dağıtım yok. Beğendiğiniz bir ders dağıtımını ad vererek kaydedip dilediğiniz zaman tek tıkla geri yükleyebilirsiniz.</p>'}`;
      if (compact) {
        return `<details class="card" style="margin-bottom:12px;padding:12px 16px"><summary><b>Kayıtlı ders dağıtımları (${plans.length})</b> <span class="small muted">· yaptığınız dağıtımları ad vererek saklayın ve sonradan tek tıkla geri yükleyin</span></summary>${inner}</details>`;
      }
      return `<div class="card" style="margin-top:14px"><h2>Kayıtlı Ders Dağıtımları (${plans.length})</h2>
        <p class="small muted" style="margin-top:4px">Farklı dağıtım senaryolarını adlandırıp kaydedin; istediğiniz zaman programa geri yükleyin veya ayrı JSON dosyası olarak paylaşın.</p>${inner}</div>`;
    }

    /* 9. Analiz ve İstatistikler */
    function vAnalytics() {
      const S = C.S;
      const o = EP.occ(S), tot = o.m.blocks.length;
      return C.H('Analiz ve İstatistikler', 'Öğretmen günlük yük dağılımı, boş pencere analizi, ardışık ders sayıları, yük dengeleme önerileri ve sınıf çizelge uyumu. Öğretmen adına tıklayarak programına doğrudan geçebilirsiniz.',
        `<button class="btn pri" data-act="goQualityReport">Kalite Raporu / Yazdır</button>`) +
        EP.vQuality(S, o, tot) +
        loadBalanceCardHtml(null, 'Öğretmen Yük Dengeleme Önerileri (Branş & TTKB)') +
        `<div class="card scroll" style="margin-top:14px"><h2 style="margin-bottom:8px">Sınıf Doluluk ve Çizelge Uyumu</h2>
          <table class="tbl"><thead><tr><th>Şube</th><th class="n">Düzey</th><th class="n">Zorunlu</th><th class="n">Seçmeli</th><th class="n">Toplam</th><th class="n">Açık Saat</th><th class="n">Öğretmensiz</th></tr></thead><tbody>
          ${S.classes.map(c => { const st = EP.clsStat(S, c); return `<tr><td><b>${esc(c.name)}</b></td><td class="n">${EP.gradeShort(c.grade)}</td><td class="n">${st.z}</td><td class="n">${st.s}${st.lim ? '/' + st.lim : ''}</td><td class="n"><b>${st.tot}</b>${st.tg ? '/' + st.tg : ''}</td><td class="n">${EP.classOpen(S, c).tot}</td><td class="n" style="color:${st.noT ? 'var(--err)' : 'inherit'}">${st.noT}</td></tr>`; }).join('')}
          </tbody></table></div>`;
    }

    /* 10. Okul Nöbeti (Haftalık & Aylık Nöbet Oluşturma) */
    function vDuty() {
      const S = C.S;
      const D = +S.school.D || 5, pl = EP.dutyPlaces(S), dCfg = S.duty || {};
      const adm = dCfg.admin || {}, strategy = dCfg.strategy || 'max_lessons';
      const avoidZeroDay = dCfg.avoidZeroDay !== false;
      const dtab = S.ui.dutyTab === 'monthly' ? 'monthly' : 'weekly';
      const ym = dCfg.month || EP.defaultYearMonth();
      const mMode = dCfg.monthlyMode || 'rotate';
      const o = EP.occ(S), loadsByT = EP.teacherDailyLoads(S, o);
      const vpNames = [...new Set([S.school.mudurYardimcisi, ...EP.myList(S).map(m => m.name), ...S.teachers.filter(t => t.role === 'mudur_yardimcisi').map(t => t.name)].filter(Boolean))];
      const eligibleCount = S.teachers.filter(t => !EP.isDutyExempt(S, t)).length;
      const exemptCount = S.teachers.length - eligibleCount;
      const assignedCount = S.teachers.filter(t => !EP.isDutyExempt(S, t) && EP.dutyOf(t).d >= 0).length;
      const stratLbl = strategy === 'min_lessons' ? 'En az dersli gün' : strategy === 'max_lessons' ? 'En çok dersli gün' : 'Dengeli';

      const head = C.H('Okul Nöbeti Oluşturma', 'Öğretmenlerin haftalık ders programına göre haftalık veya aylık nöbet çizelgesi oluşturun. Nöbet tutar/tutmaz ayarını tek tıkla yönetin.',
        dtab === 'monthly'
          ? `<button class="btn pri" data-act="buildMonthlyDuty">Aylık Nöbeti Oluştur</button><button class="btn" data-act="clubAuto">Sosyal Kulüpleri Dağıt</button>`
          : `<button class="btn pri" data-act="dutyAuto">Haftalık Nöbeti Oluştur</button><button class="btn" data-act="clubAuto">Sosyal Kulüpleri Dağıt</button>`);

      const tabs = `<div class="tabs" style="margin-bottom:12px;display:inline-flex">
        <button data-act="dutyTab" data-v="weekly" class="${dtab === 'weekly' ? 'on' : ''}">Haftalık Nöbet (Sabit Haftalık)</button>
        <button data-act="dutyTab" data-v="monthly" class="${dtab === 'monthly' ? 'on' : ''}">Aylık Nöbet Çizelgesi (${esc(ym)})</button>
      </div>`;

      const kpis = `<div class="kpis">
        <div class="kpi"><small>Nöbet Tutan Öğretmen</small><b>${eligibleCount}</b><span>${assignedCount} kişiye gün atandı</span></div>
        <div class="kpi"><small>Nöbet Tutmayan / Muaf</small><b>${exemptCount}</b><span>Okul müdürü, müdür yrd. &amp; muaf</span></div>
        <div class="kpi"><small>Nöbet Yeri</small><b>${pl.length}</b><span>${esc(pl.join(', '))}</span></div>
        <div class="kpi"><small>Dağıtım Kuralı</small><b style="font-size:15px">${stratLbl}</b><span>${avoidZeroDay ? 'Boş güne verilmez' : 'Tüm açık günler'}</span></div>
      </div>`;

      const settingsCard = `<details class="card" id="dutySets" data-details-ui="dutySetsOpen" style="margin-bottom:14px;padding:12px 16px" ${S.ui.dutySetsOpen ? 'open' : ''}>
        <summary>Nöbet Ayarları, Yerler ve İdareciler <span class="small muted">· ${esc(pl.join(', '))} · ${stratLbl}</span></summary>
        <div class="fields" style="margin-top:12px">
          <label class="f" style="grid-column:span 2">Nöbet yerleri (virgülle ayırın)<input data-dplaces="1" value="${esc(pl.join(', '))}" placeholder="Bahçe, 1. Kat Koridor, 2. Kat Koridor, Zemin Kat"></label>
          <label class="f" style="grid-column:span 2">Öğretmen ders programına göre dağıtım kuralı<select data-dutycfg="strategy">${EP.DUTY_STRATEGIES.map(([k, l]) => `<option value="${k}" ${strategy === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="f" style="grid-column:span 2">Boş gün kuralı<span class="row small" style="min-height:40px;padding:0 10px;border:1px solid var(--line);border-radius:9px"><input type="checkbox" data-dutycfg="avoidZeroDay" ${avoidZeroDay ? 'checked' : ''}> 0 dersli (boş) gününe nöbet verme</span></label>
        </div>
        <h3 style="margin:14px 0 8px">Günlük Nöbetçi İdareciler (Müdür Yardımcıları)</h3>
        <div class="fields"><datalist id="mylistDuty">${vpNames.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
          ${GUN.slice(0, D).map((g, d) => `<label class="f">${g}<input list="mylistDuty" data-dadmin="${d}" value="${esc(adm[d] || '')}" placeholder="Müdür Yardımcısı"></label>`).join('')}
        </div>
      </details>`;

      if (dtab === 'monthly') {
        const mRows = (dCfg.monthly && dCfg.monthly[ym]) || EP.buildMonthlyDuty(S, ym, mMode);
        const [yr, mo] = ym.split('-').map(Number);
        const ayTxt = `${(EP.AY_AD || [])[(mo || 1) - 1] || ''} ${yr}`;
        const reassignClosed = dCfg.reassignClosedDay !== false;
        const openRowsCount = mRows.filter(r => !r.closed).length;
        const closedRowsCount = mRows.filter(r => r.closed).length;
        const rowByDate = new Map(mRows.map(r => [r.date, r]));
        const firstDowJs = new Date(yr, mo - 1, 1, 12, 0, 0).getDay();
        const leadEmpty = firstDowJs === 0 ? 6 : firstDowJs - 1;
        const daysInMo = new Date(yr, mo, 0).getDate();
        const calCells = [];
        for (let i = 0; i < leadEmpty; i++) calCells.push('<div class="dcal-day empty"></div>');
        for (let day = 1; day <= daysInMo; day++) {
          const dt = new Date(yr, mo - 1, day, 12, 0, 0);
          const jsDow = dt.getDay();
          const dow = jsDow === 0 ? 6 : jsDow - 1;
          const iso = `${yr}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const row = rowByDate.get(iso);
          if (dow >= D || !row) {
            calCells.push(`<button type="button" class="dcal-day wknd" disabled><div class="dn"><span>${day}</span><span class="small muted">Tatil</span></div><div class="ds">Hafta sonu</div></button>`);
          } else if (row.closed) {
            calCells.push(`<button type="button" class="dcal-day closed" data-act="toggleDutyDate" data-id="${iso}" title="Günü tekrar açmak için tıklayın"><div class="dn"><span>${day}</span><span class="tag" style="background:var(--errBg);color:var(--err)">Kapalı</span></div><div class="ds">Tatil / Kapalı · Açmak için tıkla</div></button>`);
          } else {
            const tCnt = Object.values(row.posts || {}).reduce((a, arr) => a + (arr || []).length, 0);
            calCells.push(`<button type="button" class="dcal-day" data-act="toggleDutyDate" data-id="${iso}" title="Bu günü kapatmak (tatil yapmak) için tıklayın"><div class="dn"><span>${day}</span><span class="tag" style="background:var(--okBg);color:var(--ok)">${tCnt} kişi</span></div><div class="ds">${row.admin ? esc(row.admin) : 'Açık okul günü'}</div></button>`);
          }
        }

        const monthlyCard = `<div class="card" style="margin-bottom:14px">
          <div class="row" style="justify-content:space-between;margin-bottom:10px">
            <div>
              <h2>${esc(ayTxt)} Aylık Nöbet Takvimi (${openRowsCount} açık · ${closedRowsCount} kapalı gün)</h2>
              <p class="small muted" style="margin-top:3px">Takvimde herhangi bir okul gününe tıklayarak o günü <b>kapatabilir</b> (resmî tatil, ara tatil, kar tatili vb.) veya tekrar <b>açabilirsiniz</b>. <b>Kesin kural:</b> Bir öğretmen bir takvim haftasında <b>en fazla 1 gün</b> nöbet tutar.</p>
            </div>
            <div class="row">
              <button class="btn sm" data-act="applyMebHolidays" title="Bu aydaki resmî bayram ve MEB ara tatil günlerini otomatik kapalı işaretle">MEB Resmî Tatillerini İşle</button>
              ${closedRowsCount ? `<button class="btn sm ghost" data-act="clearMonthClosed">Bu Aydaki Kapalı Günleri Aç (${closedRowsCount})</button>` : ''}
              <button class="btn pri" data-act="exMonthlyPdf">Aylık PDF İndir (.pdf)</button>
              <button class="btn" data-act="exMonthlyPrint">Yazdır</button>
              <button class="btn" data-act="exMonthlyWord">Word (.doc)</button>
            </div>
          </div>
          <div class="row" style="margin-bottom:10px;gap:10px;align-items:flex-end;flex-wrap:wrap">
            <label class="f" style="width:180px">Ay / Yıl seçin<input type="month" data-dutycfg="month" value="${esc(ym)}"></label>
            <label class="f" style="min-width:260px">Aylık dağıtım biçimi<select data-dutycfg="monthlyMode">
              <option value="rotate" ${mMode === 'rotate' ? 'selected' : ''}>Haftadan haftaya nöbet yerlerini döndür (Adil rotasyon)</option>
              <option value="fixed" ${mMode === 'fixed' ? 'selected' : ''}>Her hafta aynı gün ve aynı nöbet yeri (Sabit)</option>
            </select></label>
            <label class="f" style="min-width:290px">Kapalı gün kuralı<span class="row small" style="min-height:40px;padding:0 10px;border:1px solid var(--line);border-radius:9px"><input type="checkbox" data-dutycfg="reassignClosedDay" ${reassignClosed ? 'checked' : ''}> Günü kapanan öğretmeni o haftanın uygun açık gününe kaydır</span></label>
            <button class="btn pri" data-act="buildMonthlyDuty">Aylık Çizelgeyi Yeniden Dağıt</button>
          </div>
          <div class="dcal">
            ${['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'].map(g => `<div class="dcal-hd">${g}</div>`).join('')}
            ${calCells.join('')}
          </div>
        </div>
        <div class="card scroll">
          <div class="row" style="justify-content:space-between;margin-bottom:10px">
            <div>
              <h2>${esc(ayTxt)} Günlük Nöbet Dağılım Tablosu</h2>
              <p class="small muted" style="margin-top:2px">Hücreleri elle düzenleyebilirsiniz; aynı takvim haftasında bir öğretmene ikinci kez nöbet yazılması otomatik engellenir.</p>
            </div>
          </div>
          <table class="tbl"><thead><tr><th style="width:110px">Tarih</th><th style="width:105px">Gün</th>${pl.map(p => `<th>${esc(p)}</th>`).join('')}<th>Nöbetçi İdareci</th><th style="width:86px">Durum</th></tr></thead><tbody>
          ${mRows.map((row, rIdx) => row.closed
            ? `<tr style="opacity:.65;background:var(--soft)">
                <td><b>${esc(row.date.split('-').reverse().join('.'))}</b></td>
                <td>${GUN[row.dow]} <span class="small muted">(${row.weekNum}. hf)</span></td>
                <td colspan="${pl.length + 1}" class="small" style="color:var(--err);font-weight:600">KAPALI / TATİL GÜNÜ — Bu güne nöbet dağıtılmaz</td>
                <td><button class="btn sm ghost" data-act="toggleDutyDate" data-id="${row.date}">Günü Aç</button></td>
              </tr>`
            : `<tr>
                <td><b>${esc(row.date.split('-').reverse().join('.'))}</b></td>
                <td>${GUN[row.dow]} <span class="small muted">(${row.weekNum}. hf)</span></td>
                ${pl.map(p => `<td><input data-mcell="${esc(ym)}|${rIdx}|${esc(p)}" value="${esc(((row.posts || {})[p] || []).join(', '))}" style="width:100%;min-width:130px"></td>`).join('')}
                <td><input data-madmin="${esc(ym)}|${rIdx}" value="${esc(row.admin || '')}" style="width:100%;min-width:120px"></td>
                <td><button class="btn sm ghost" data-act="toggleDutyDate" data-id="${row.date}" title="Günü kapat (tatil yap)">Kapat</button></td>
              </tr>`).join('')}
          </tbody></table>
        </div>`;
        return head + tabs + kpis + settingsCard + monthlyCard;
      }

      const tsDuty = S.teachers.filter(t => !EP.isDutyExempt(S, t) && EP.dutyOf(t).d >= 0);
      const cellNames = (d, p) => tsDuty.filter(t => EP.dutyOf(t).d === d && (EP.dutyOf(t).place || pl[0]) === p).map(t => `<span class="tag" style="background:var(--okBg);color:var(--ok);margin:2px">${esc(t.name)}</span>`).join('') || '<span class="small muted">—</span>';

      const weeklyGrid = `<div class="card scroll" style="margin-bottom:14px">
        <div class="row" style="justify-content:space-between;margin-bottom:10px">
          <div>
            <h2>Haftalık Sabit Nöbet Tablosu</h2>
            <p class="small muted" style="margin-top:2px">Her hafta aynı gün ve nöbet yerinde uygulanacak çizelge.</p>
          </div>
          <div class="row">
            <button class="btn pri" data-act="exDutyPdf">Haftalık PDF İndir (.pdf)</button>
            <button class="btn" data-act="exDutyPrint">Yazdır</button>
            <button class="btn" data-act="exDutyWord">Word (.doc)</button>
            <button class="btn danger-ghost" data-act="dutyClear">Nöbetleri Temizle</button>
          </div>
        </div>
        <table class="tbl"><thead><tr><th style="width:120px">Gün</th>${pl.map(p => `<th>${esc(p)}</th>`).join('')}<th>Nöbetçi İdareci</th></tr></thead><tbody>
        ${GUN.slice(0, D).map((g, d) => `<tr><td><b>${g}</b></td>${pl.map(p => `<td>${cellNames(d, p)}</td>`).join('')}<td><b>${esc(adm[d] || '—')}</b></td></tr>`).join('')}
        </tbody></table>
      </div>`;

      const staffTable = `<div class="card scroll">
        <h2>Öğretmen Nöbet Tutar / Tutmaz Listesi ve Ders Yoğunlukları (${S.teachers.length})</h2>
        <p class="small muted" style="margin:4px 0 10px">Okul müdürü, müdür yardımcıları ve rehber öğretmenler otomatik muaftır. Diğer öğretmenler için <b>Nöbet Tutar / Tutmaz</b> anahtarını tek tıkla değiştirebilirsiniz. Yeşil etiket öğretmenin en az dersli gününü, sarı etiket en çok dersli gününü gösterir.</p>
        <table class="tbl"><thead><tr><th>Öğretmen / İdareci</th><th>Nöbet Durumu</th><th>Ders Programı (Günlük Ders)</th><th>Nöbet Günü</th><th>Nöbet Yeri</th><th>Sosyal Kulüp</th></tr></thead><tbody>
        ${S.teachers.map(t => {
          const du = EP.dutyOf(t), ak = EP.staffAdminKind(S, t), exempt = EP.isDutyExempt(S, t);
          const dl = loadsByT[t.id] || Array(D).fill(0);
          const pos = dl.filter(n => n > 0);
          const minV = pos.length ? Math.min(...pos) : -1;
          const maxV = pos.length ? Math.max(...pos) : -1;
          const chips = dl.map((n, di) => {
            const cls = n === 0 ? 'z' : n === minV ? 'min' : n === maxV ? 'max' : '';
            return `<span class="duty-day-chip ${cls}" title="${GUN[di]}: ${n} saat ders">${GK[di]}:${n}</span>`;
          }).join(' ');
          return `<tr>
            <td><b>${esc(t.name)}</b><br><small class="muted">${esc(t.branch || '')}${ak ? ' · ' + esc(EP.dutyExemptReason(S, t)) : ''}</small></td>
            <td>
              <div class="row" style="gap:8px;flex-wrap:nowrap">
                <button class="sw sw-ok ${exempt ? '' : 'on'}" data-act="toggleDutyExempt" data-id="${t.id}" ${ak ? 'disabled title="İdareci ve rehber öğretmenler otomatik muaftır"' : 'title="Nöbet Tutar / Nöbet Tutmaz değiştir"'}></button>
                <span class="pill ${exempt ? 'warn' : 'ok'}">${exempt ? 'Nöbet Tutmaz' : 'Nöbet Tutar'}</span>
              </div>
            </td>
            <td><div class="row" style="gap:4px">${chips}</div></td>
            <td>${exempt ? `<span class="small muted">${esc(EP.dutyExemptReason(S, t))}</span>` : `<select data-t="${t.id}" data-f="dutyD"><option value="">— Seçilmedi —</option>${GUN.slice(0, D).map((g, d) => `<option value="${d}" ${du.d === d ? 'selected' : ''}>${g} (${dl[d]} ders)</option>`).join('')}</select>`}</td>
            <td>${exempt ? '<span class="small muted">—</span>' : `<select data-t="${t.id}" data-f="dutyP">${pl.map(p => `<option ${(du.place || pl[0]) === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`}</td>
            <td><select data-t="${t.id}" data-f="kulup" style="max-width:220px">${EP.clubOptions(S, t.kulup || '')}</select></td>
          </tr>`;
        }).join('')}</tbody></table>
      </div>`;

      return head + tabs + kpis + settingsCard + weeklyGrid + staffTable;
    }

    /* 12. Yedekleme ve Senkronizasyon */
    function vProje() {
      const S = C.S;
      const h = C.getHist();
      return C.H('Yedekleme ve Senkronizasyon', 'Yerel JSON yedekleme ve geri yükleme tamamen ücretsiz ve girişsizdir. Hem eski Çarşaf (v2) hem DersMatrix Ultimate (v3) dosyalarını kayıpsız açar.') +
        `<div class="grid2">
          <div class="card"><h2>Yerel Dosya (Ücretsiz · Girişsiz)</h2>
            <div class="row" style="margin-top:12px">
              <button class="btn pri" data-act="saveJson">Proje dosyasını indir (.json)</button>
              <label class="btn">Proje dosyası aç<input type="file" accept=".json,application/json" id="openFile" hidden></label>
              <button class="btn ghost" data-act="copyJson">JSON’u kopyala</button>
            </div>
            <label class="f" style="margin-top:14px">Proje (senaryo) adı<input data-k="school.name" value="${esc(S.school.name)}"></label>
          </div>
          <div class="card"><h2>Yeni Başlangıç &amp; Örnekler</h2>
            <div class="row" style="margin-top:12px">
              <button class="btn danger-ghost" data-act="newEmpty" title="Mevcut tüm verileri temizleyip sıfırdan boş proje başlatır">Boş proje</button>
              <button class="btn" data-act="demo">Örnek okul</button>
              <button class="btn" data-act="demoX">Çakışmalı örnek</button>
            </div>
            <p class="small muted" style="margin-top:10px">“Çakışmalı örnek”, tek tek öğretmenlere bakınca sorunsuz görünen ama Çarşamba–Cuma gün grubunda öğretmen yetmeyen bir okuldur.</p>
          </div>
        </div>
        <div class="card" style="margin-top:14px">
          <div class="row" style="justify-content:space-between">
            <div><h2>EvrakPlus Bulut Senkronizasyonu</h2><p class="small muted" style="margin-top:4px">Masaüstü, Web ve Mobil cihazlarınız arasında senkronizasyon için ücretsiz EvrakPlus hesabınızla giriş yapın.</p></div>
            <button class="btn" data-act="cloudSync">Buluta Senkronize Et</button>
          </div>
        </div>
        ${savedPlansCard(false)}
        <div class="card" style="margin-top:14px"><h2>Otomatik Yerel Geçmiş (Son 8 Kayıt)</h2>
          ${h.length ? `<table class="tbl" style="margin-top:8px"><tbody>${h.map((x, i) => `<tr><td>${new Date(x.at).toLocaleString('tr-TR')}</td><td>${esc(x.label)}</td><td style="text-align:right"><button class="btn sm" data-act="restore" data-i="${i}">Geri yükle</button></td></tr>`).join('')}</tbody></table>` : '<p class="small muted" style="margin-top:6px">Henüz kayıt yok.</p>'}
        </div>`;
    }

    /* 13. EvrakPlus Hesabım */
    function vAccount() {
      const logged = C.isMember();
      const authUser = C.authUser;
      return C.H('EvrakPlus Hesabım', 'Tüm yerel okul planlama, ders dağıtımı, JSON yedekleme ve filigranlı çıktı alma girişsizdir. Ücretsiz EvrakPlus girişiyle tüm çıktılarınız tamamen temiz ve filigransız olur.') +
        `<div class="grid2">
          <div class="card"><h2>Oturum Durumu</h2>
            <p class="small muted" style="margin:8px 0 14px">${logged
              ? `<span class="pill ok">Üye Girişi Aktif</span> &nbsp;<b>${esc(authUser.displayName || authUser.username || 'EvrakPlus Üyesi')}</b>${authUser.username && authUser.displayName && authUser.displayName !== authUser.username ? ` <span class="muted">(${esc(authUser.username)})</span>` : ''} — Tüm çıktılarınız filigransız ve temizdir.`
              : 'Şu an giriş yapılmadı. Üyesiz çıktılarda EVRAK PLUS filigranı görünür. Uygulama içinden giriş yaptığınızda oturumunuz otomatik kaydedilir.'}</p>
            ${logged ? `<div class="row" style="margin-bottom:12px;gap:8px;align-items:flex-end">
              <label class="f" style="flex:1;max-width:290px">Üst çubukta görünecek adınız<input id="authDispName" value="${esc(authUser.displayName || '')}" placeholder="ör. Abdullah Yanarateş"></label>
              <button class="btn sm pri" data-act="saveDisplayName">Adı Kaydet</button>
            </div>` : ''}
            <div class="row">
              ${logged
                ? `<button class="btn" data-act="refreshAuth">Oturumu Doğrula</button><button class="btn ghost" data-act="logoutAuth">Çıkış Yap</button>`
                : `<button class="btn pri" data-act="openLogin">EvrakPlus ile Giriş Yap / Üye Ol</button><button class="btn" data-act="refreshAuth">Oturumu Kontrol Et</button>`}
            </div>
          </div>
          <div class="card"><h2>Özellik Erişimi</h2>
            <table class="tbl" style="margin-top:8px"><tbody>
              <tr><td>Okul, öğretmen, sınıf, ders ve kurallar</td><td><span class="pill ok">Girişsiz Ücretsiz</span></td></tr>
              <tr><td>Otomatik ve manuel ders dağıtımı</td><td><span class="pill ok">Girişsiz Ücretsiz</span></td></tr>
              <tr><td>PDF, Yazdır, Word ve WhatsApp PNG çıktıları</td><td><span class="pill ${logged ? 'ok' : 'warn'}">${logged ? 'Filigransız Temiz' : 'Filigranlı Ücretsiz'}</span></td></tr>
              <tr><td>Filigransız Resmi Çıktı &amp; Bulut Senkronizasyonu</td><td><span class="pill ok">Ücretsiz EvrakPlus Üyeliği</span></td></tr>
            </tbody></table>
          </div>
        </div>`;
    }

    /* 14. Sistem ve Güncellemeler */
    function vSystem() {
      const S = C.S;
      const info = C.sysInfo;
      const upd = C.updateInfo;
      const updateProgress = C.updateProgress;
      const bridge = C.bridge;
      const webApi = C.webApi;
      const plansCnt = Array.isArray(S.savedPlans) ? S.savedPlans.length : 0;
      const uiStyle = S.ui.uiStyle === 'modern' ? 'modern' : 'classic';
      return C.H('Sistem ve Güncellemeler', 'Uygulama sürümü, hızlı mini yama güncellemeleri, görünüm teması ve arayüz stili ayarları.') +
        `<div class="grid2">
          <div class="card"><h2>Görünüm, Tema ve Arayüz Stili</h2>
            <p class="small muted" style="margin-top:6px">Üst çubuktaki tema düğmesiyle de tek tıkla açık ve koyu tema arasında geçiş yapabilirsiniz.</p>
            <div class="row" style="margin-top:12px">
              <button class="btn ${(S.ui.theme || 'auto') === 'auto' ? 'pri' : ''}" data-act="setTheme" data-v="auto">Sistem Varsayılanı</button>
              <button class="btn ${S.ui.theme === 'light' ? 'pri' : ''}" data-act="setTheme" data-v="light">Açık Tema</button>
              <button class="btn ${S.ui.theme === 'dark' ? 'pri' : ''}" data-act="setTheme" data-v="dark">Koyu Tema</button>
            </div>
            <h3 style="margin:16px 0 6px">Arayüz Stili</h3>
            <p class="small muted" style="margin-bottom:10px">Klasik koyu antrasit sol menü ile açık/koyu temaya tam uyumlu modern web görünümü arasında anında geçiş yapın.</p>
            <div class="row">
              <button class="btn ${uiStyle === 'classic' ? 'pri' : ''}" data-act="setUiStyle" data-v="classic">Klasik Antrasit</button>
              <button class="btn ${uiStyle === 'modern' ? 'pri' : ''}" data-act="setUiStyle" data-v="modern">Modern Web (Tema Uyumlu)</button>
            </div>
          </div>
          <div class="card"><h2>Uygulama ve Otomatik Güncelleme</h2>
            <table class="tbl" style="margin-top:8px"><tbody>
              <tr><td>Uygulama Sürümü</td><td><b>v${esc(C.APP_VER)}</b></td></tr>
              <tr><td>Çalışma Ortamı</td><td>${bridge ? 'Windows Masaüstü Uygulaması' : webApi ? 'Web Uygulaması' : 'Tarayıcı Önizleme'}</td></tr>
              ${info ? `<tr><td>İşlemci / Bellek</td><td>${info.cpus} çekirdek · ${info.freeMemGB}/${info.totalMemGB} GB RAM</td></tr>` : ''}
              <tr><td>Güncelleme Durumu</td><td>${updateProgress ? esc(updateProgress.message) : upd ? (upd.updateAvailable ? `<span class="pill ok">Yeni sürüm hazır: v${esc(upd.latestVersion)}${C.fmtUpdateSize(upd) ? ` (${upd.supportsPatch ? 'Hızlı Mini Yama · ' : ''}${esc(C.fmtUpdateSize(upd))})` : ''}</span>` : (upd.error ? `<span class="small muted">${esc(upd.error)}</span>` : `<span class="pill ok">Güncel (v${esc(upd.latestVersion || C.APP_VER)})</span>`)) : '<span class="small muted">Henüz kontrol edilmedi</span>'}</td></tr>
            </tbody></table>
            ${updateProgress ? `<div class="bar" style="margin-top:10px"><i style="width:${updateProgress.percent || 0}%;background:var(--ok)"></i></div>` : ''}
            <div class="row" style="margin-top:12px">
              ${bridge ? `<button class="btn" data-act="checkUpdate" ${updateProgress ? 'disabled' : ''}>Güncellemeleri Denetle</button>` : ''}
              ${bridge && upd && upd.updateAvailable ? `<button class="btn pri" data-act="installUpdate" ${updateProgress ? 'disabled' : ''}>v${esc(upd.latestVersion)} ${upd.supportsPatch ? 'Hızlı Güncelle' : 'İndir ve Kur'}${C.fmtUpdateSize(upd) ? ` (${esc(C.fmtUpdateSize(upd))})` : ''}</button>` : ''}
              <a class="btn sm ghost" href="${EP.EVRAKPLUS_SITE_URL}" target="_blank" rel="noopener">evrakplus.com</a>
            </div>
          </div>
        </div>
        <div class="card" style="margin-top:14px">
          <h2>Altyapı ve Yerel Veri Durumu</h2>
          <div class="kpis" style="margin:12px 0 0">
            <div class="kpi"><small>Güncelleme Altyapısı</small><b style="font-size:16px;color:var(--ok)">Akıllı Mini Yama</b><span>~1–2 MB hızlı güncelleme</span></div>
            <div class="kpi"><small>Yerel Veri Güvenliği</small><b style="font-size:16px">${bridge ? 'SQLite + Otomatik Kayıt' : 'Tarayıcı Yerel Deposu'}</b><span>${plansCnt} kayıtlı dağıtım</span></div>
            <div class="kpi"><small>Çevrimdışı Dağıtım</small><b style="font-size:16px;color:var(--ok)">Hazır</b><span>İnternetsiz tam çalışma</span></div>
          </div>
        </div>`;
    }

    /* 15. Yardım ve Destek */
    function vHelp() {
      return C.H('Yardım ve Destek', 'Klavye ve fare kısayolları, 5 adımda hızlı başlangıç rehberi ve EvrakPlus destek bağlantıları.') +
        `<div class="grid2">
          <div class="card"><h2>Klavye &amp; Fare Kısayolları</h2>
            <table class="tbl" style="margin-top:8px"><tbody>
              <tr><td><b>Ctrl + K</b></td><td>Hızlı Git: Menü, öğretmen veya şubeye anında atla</td></tr>
              <tr><td><b>Çift tık (dolu hücre)</b></td><td>Dersi anında kilitle / kilidi aç</td></tr>
              <tr><td><b>Çift tık (gün başlığı)</b></td><td>O günü tamamen kapat / aç</td></tr>
              <tr><td><b>Çift tık (boş hücre)</b></td><td>O ders saatini kapat / aç</td></tr>
              <tr><td><b>Ctrl + Tık / Toplu Kilit</b></td><td>Birden fazla dersi seçip topluca kilitle veya aç</td></tr>
              <tr><td><b>Sol tık (dolu hücre)</b></td><td>İşlem menüsü: kilitle, öğretmen değiştir, çıkar veya sil</td></tr>
              <tr><td><b>Sağ tık (boş hücre)</b></td><td>O sınıfın zorunlu/seçmeli derslerini blok seçerek yerleştir</td></tr>
              <tr><td><b>Sürükle-Bırak</b></td><td>Dersi yeşil boş hücreye taşı veya yeşil çerçeveli dersle yer değiştir</td></tr>
              <tr><td><b>Ctrl + B</b></td><td>Sol menüyü aç / gizle (tam ekran şablon görünümü)</td></tr>
              <tr><td><b>Ctrl + S</b></td><td>Mevcut ders dağıtımını kayıtlı dağıtımlara anında ekle</td></tr>
              <tr><td><b>Ctrl + Z / Ctrl + Y</b></td><td>40 adımlı Geri Al / Yinele</td></tr>
              <tr><td><b>Esc</b></td><td>Açık pencere, menü veya seçimi kapat</td></tr>
            </tbody></table>
          </div>
          <div class="card"><h2>5 Adımda Hızlı Başlangıç</h2>
            <table class="tbl" style="margin-top:8px"><tbody>
              <tr><td><b>1. Okul Ayarları</b></td><td>Okul türü, günlük ders sayısı, zil saatleri, şubeler ve yöneticileri girin.</td></tr>
              <tr><td><b>2. Öğretmenler</b></td><td>Excel / e-Okul'dan toplu aktarın veya tek tıkla ekleyin.</td></tr>
              <tr><td><b>3. Görevlendirmeler</b></td><td>Boştaki derslere otomatik öğretmen atayıp gerekirse düzenleyin.</td></tr>
              <tr><td><b>4. Dağıtım &amp; Kilit</b></td><td><b>Baştan dağıt</b> ile programı oluşturun, beğendiklerinizi çift tıkla kilitleyin.</td></tr>
              <tr><td><b>5. Resmi Çıktılar</b></td><td>PDF, Yazdır, Word, Ek Ders Özeti veya toplu WhatsApp PNG alın.</td></tr>
            </tbody></table>
            <div class="row" style="margin-top:14px">
              <button class="btn pri" data-step="account">EvrakPlus Hesabım</button>
              <a class="btn" href="${EP.EVRAKPLUS_SITE_URL}" target="_blank" rel="noopener">EvrakPlus Ana Sayfa (evrakplus.com)</a>
            </div>
          </div>
        </div>`;
    }

    function openComparePlansModal() {
      const S = C.S;
      const plans = Array.isArray(S.savedPlans) ? S.savedPlans : [];
      if (!plans.length) { C.toast('Karşılaştırmak için önce en az 1 dağıtım kaydedin.'); return; }
      const curPlan = {
        id: '__current__',
        name: 'Mevcut Aktif Program',
        savedAt: S.updatedAt || new Date().toISOString(),
        place: S.place || {},
        cardPatterns: Object.fromEntries((S.cards || []).map(c => [c.id, c.pattern]))
      };
      const allOpts = [curPlan, ...plans];
      let selA = plans.length >= 2 ? plans[0].id : '__current__';
      let selB = plans.length >= 2 ? plans[1].id : plans[0].id;

      const M = $('#modalRoot');
      const draw = () => {
        const pA = allOpts.find(x => x.id === selA) || allOpts[0];
        const pB = allOpts.find(x => x.id === selB) || allOpts[allOpts.length - 1];
        const cmp = EP.compareSavedPlans(S, pA, pB);
        const A = cmp.a, B = cmp.b;
        const winCell = (av, bv, higherBetter) => {
          if (av === bv) return ['', ''];
          const aWin = higherBetter ? av > bv : av < bv;
          return [
            aWin ? ' style="color:var(--ok);font-weight:700"' : '',
            !aWin ? ' style="color:var(--ok);font-weight:700"' : ''
          ];
        };
        const [cP1, cP2] = winCell(A.placed, B.placed, true);
        const [cG1, cG2] = winCell(A.teacherGaps, B.teacherGaps, false);
        const [cF1, cF2] = winCell(A.teacherFreeDays, B.teacherFreeDays, true);
        const [cS1, cS2] = winCell(A.classSpread, B.classSpread, false);
        const [cQ1, cQ2] = winCell(A.score, B.score, true);

        M.innerHTML = `<div class="modal"><div class="box" style="width:min(720px,100%)">
          <h2>Kayıtlı Dağıtımları Karşılaştır</h2>
          <p class="small muted">İki ders dağıtımını yerleşim oranı, öğretmen ara boşlukları (pencere), boş gün sayısı ve kalite puanı açısından yan yana inceleyin.</p>
          <div class="grid2" style="gap:10px;margin:10px 0">
            <label class="f">1. Dağıtım (A)<select id="cmpSelA">${allOpts.map(x => `<option value="${esc(x.id)}" ${x.id === pA.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
            <label class="f">2. Dağıtım (B)<select id="cmpSelB">${allOpts.map(x => `<option value="${esc(x.id)}" ${x.id === pB.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
          </div>
          <div class="scroll"><table class="tbl">
            <thead><tr><th>Ölçüt</th><th class="n">${esc(A.name)}</th><th class="n">${esc(B.name)}</th></tr></thead>
            <tbody>
              <tr><td><b>Yerleşen / Toplam Blok</b></td><td class="n"${cP1}>${A.placed} / ${A.total}</td><td class="n"${cP2}>${B.placed} / ${B.total}</td></tr>
              <tr><td><b>Dağıtılamayan Blok</b></td><td class="n">${A.unplaced}</td><td class="n">${B.unplaced}</td></tr>
              <tr><td><b>Kilitli Blok</b></td><td class="n">${A.locked}</td><td class="n">${B.locked}</td></tr>
              <tr><td><b>Öğretmen Ara Boşluğu (Pencere · az = iyi)</b></td><td class="n"${cG1}>${A.teacherGaps} saat</td><td class="n"${cG2}>${B.teacherGaps} saat</td></tr>
              <tr><td><b>Öğretmen Toplam Boş Günü (çok = iyi)</b></td><td class="n"${cF1}>${A.teacherFreeDays} gün</td><td class="n"${cF2}>${B.teacherFreeDays} gün</td></tr>
              <tr><td><b>Sınıf Gün Dağılım Farkı (az = dengeli)</b></td><td class="n"${cS1}>${A.classSpread}</td><td class="n"${cS2}>${B.classSpread}</td></tr>
              <tr><td><b>Genel Kalite Puanı</b></td><td class="n"${cQ1}><b>${A.score} / 100</b>${cmp.winner === 'A' ? ' <span class="pill ok">Önde</span>' : ''}</td><td class="n"${cQ2}><b>${B.score} / 100</b>${cmp.winner === 'B' ? ' <span class="pill ok">Önde</span>' : ''}</td></tr>
            </tbody>
          </table></div>
          <div class="row" style="justify-content:flex-end;margin-top:12px">
            ${pA.id !== '__current__' ? `<button class="btn" id="cmpApplyA">A'yı Uygula</button>` : ''}
            ${pB.id !== '__current__' ? `<button class="btn pri" id="cmpApplyB">B'yi Uygula</button>` : ''}
            <button class="btn ghost" id="cmpClose">Kapat</button>
          </div>
        </div></div>`;
        $('#cmpSelA').addEventListener('change', e => { selA = e.target.value; draw(); });
        $('#cmpSelB').addEventListener('change', e => { selB = e.target.value; draw(); });
        $('#cmpClose').addEventListener('click', () => { M.innerHTML = ''; });
        const applyById = pid => {
          const sp = plans.find(x => x.id === pid);
          if (!sp) return;
          C.snap();
          if (sp.cardPatterns) for (const c of S.cards || []) if (sp.cardPatterns[c.id]) c.pattern = sp.cardPatterns[c.id];
          S.place = JSON.parse(JSON.stringify(sp.place || {}));
          const { bad } = EP.placedCore(S);
          bad.forEach(b => delete S.place[b]);
          S.last = { status: bad.length ? 'partial' : 'ok', ms: 0, note: `Kayıtlı dağıtım yüklendi: ${sp.name}` };
          M.innerHTML = '';
          C.commit();
          C.toast(`"${sp.name}" programa uygulandı.`);
        };
        $('#cmpApplyA')?.addEventListener('click', () => applyById(pA.id));
        $('#cmpApplyB')?.addEventListener('click', () => applyById(pB.id));
      };
      draw();
    }

    function openBulkImportModal(mode) {
      const S = C.S;
      const isT = mode === 'teachers';
      const M = $('#modalRoot');
      let parsed = [];
      const sampleCsv = isT
        ? '\uFEFFAd Soyad;Branş;Görev;Nöbet\nAhmet Yılmaz;Matematik;Öğretmen;Evet\nAyşe Kaya;Türkçe;Öğretmen;Evet\nMehmet Demir;Fen Bilimleri;Müdür Yardımcısı;Hayır\nZeynep Ak;Rehberlik;Rehberlik;Hayır'
        : '\uFEFFŞube;Sınıf Düzeyi;Rehber Öğretmen;Devre\n5/A;5;Ahmet Yılmaz;Tam gün\n5/B;5;Ayşe Kaya;Tam gün\n6/A;6;;Tam gün\n6/B;6;;Tam gün';

      M.innerHTML = `<div class="modal"><div class="box" style="width:min(760px,100%)">
        <h2>${isT ? "Excel / e-Okul'dan Toplu Öğretmen İçe Aktar" : "Excel / e-Okul'dan Toplu Şube İçe Aktar"}</h2>
        <p class="small muted">${isT
          ? 'Excel veya e-Okul listenizden satırları doğrudan kopyalayıp yapıştırın ya da .csv/.txt dosyası yükleyin. Sütun sırası: <b>Ad Soyad · Branş · Görev (isteğe bağlı) · Nöbet (Evet/Hayır)</b>'
          : 'Excel veya e-Okul şube listenizi yapıştırın ya da .csv/.txt yükleyin. Sütun sırası: <b>Şube Adı (ör. 5/A, Hz/A) · Sınıf Düzeyi (isteğe bağlı) · Rehber Öğretmen · Devre</b>'}</p>
        <div class="row" style="gap:8px;margin:8px 0">
          <label class="btn sm" style="cursor:pointer">Dosya Seç (.csv / .txt)<input type="file" id="biFile" accept=".csv,.tsv,.txt,text/csv,text/plain" style="display:none"></label>
          <button class="btn sm ghost" id="biTpl">Örnek Excel/CSV Şablonu İndir</button>
          ${!isT ? `<label class="row small" style="margin-left:auto;gap:6px"><input type="checkbox" id="biApplyTpl" checked> Okul türü zorunlu derslerini ekle ve öğretmen ata</label>` : ''}
        </div>
        <textarea id="biText" rows="6" style="width:100%;font-family:var(--mono);font-size:12px" placeholder="${isT ? 'Ahmet Yılmaz\tMatematik\nAyşe Kaya\tTürkçe' : '5/A\t5\n5/B\t5\n6/A\t6'}"></textarea>
        <div id="biPrev" style="margin-top:10px;max-height:240px;overflow:auto"></div>
        <div class="row" style="justify-content:space-between;margin-top:12px">
          <span class="small muted" id="biCount">Veri yapıştırın veya dosya seçin.</span>
          <div class="row">
            <button class="btn" id="biCancel">Vazgeç</button>
            <button class="btn pri" id="biGo" disabled>İçe Aktar</button>
          </div>
        </div>
      </div></div>`;

      const refresh = () => {
        const txt = ($('#biText') || {}).value || '';
        parsed = isT ? EP.parseBulkTeachers(txt, S) : EP.parseBulkClasses(txt, S);
        const fresh = parsed.filter(r => !r.duplicate);
        const dups = parsed.length - fresh.length;
        const btn = $('#biGo');
        if (btn) {
          btn.disabled = !fresh.length;
          btn.textContent = fresh.length ? `${fresh.length} ${isT ? 'Öğretmeni' : 'Şubeyi'} Ekle` : 'İçe Aktar';
        }
        $('#biCount').textContent = parsed.length
          ? `${fresh.length} yeni kayıt eklenecek${dups ? ` · ${dups} mükerrer kayıt atlanacak` : ''}.`
          : 'Veri yapıştırın veya dosya seçin.';
        if (!parsed.length) { $('#biPrev').innerHTML = ''; return; }
        $('#biPrev').innerHTML = isT
          ? `<table class="tbl"><thead><tr><th>Ad Soyad</th><th>Branş</th><th>Görev</th><th>Nöbet</th><th>Durum</th></tr></thead><tbody>${parsed.map(r => `<tr style="${r.duplicate ? 'opacity:.55' : ''}"><td><b>${esc(r.name)}</b></td><td>${esc(r.branch)}</td><td class="small">${esc((EP.STAFF_ROLES.find(x => x[0] === r.role) || [])[1] || r.role)}</td><td class="small">${r.dutyExempt ? 'Muaf' : 'Tutar'}</td><td>${r.duplicate ? '<span class="tag" style="background:var(--warnBg);color:var(--warn)">Zaten var</span>' : '<span class="tag" style="background:var(--okBg);color:var(--ok)">Yeni</span>'}</td></tr>`).join('')}</tbody></table>`
          : `<table class="tbl"><thead><tr><th>Şube</th><th class="n">Düzey</th><th>Rehber Öğretmen</th><th>Devre</th><th>Durum</th></tr></thead><tbody>${parsed.map(r => `<tr style="${r.duplicate ? 'opacity:.55' : ''}"><td><b>${esc(r.name)}</b></td><td class="n">${esc(EP.gradeLabel(r.grade))}</td><td class="small">${esc(r.rehberName || '—')}</td><td class="small">${r.shift === 'morning' ? 'Sabahçı' : r.shift === 'afternoon' ? 'Öğlenci' : 'Tam gün'}</td><td>${r.duplicate ? '<span class="tag" style="background:var(--warnBg);color:var(--warn)">Zaten var</span>' : '<span class="tag" style="background:var(--okBg);color:var(--ok)">Yeni</span>'}</td></tr>`).join('')}</tbody></table>`;
      };

      $('#biText').addEventListener('input', refresh);
      $('#biFile').addEventListener('change', async e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        $('#biText').value = await f.text();
        refresh();
      });
      $('#biTpl').addEventListener('click', () => {
        C.downloadBlob(isT ? 'ornek-ogretmen-listesi.csv' : 'ornek-sube-listesi.csv', sampleCsv, 'text/csv;charset=utf-8');
      });
      $('#biCancel').addEventListener('click', () => { M.innerHTML = ''; });
      $('#biGo').addEventListener('click', () => {
        const fresh = parsed.filter(r => !r.duplicate);
        if (!fresh.length) return;
        C.snap();
        if (isT) {
          let lastId = '';
          for (const r of fresh) {
            const nt = { id: uid(), name: r.name, short: '', branch: r.branch, role: r.role, dutyExempt: r.dutyExempt, dmax: 7, cmax: 4, wmax: 30, av: {}, extra: [], dutyD: '', dutyP: '', kulup: '' };
            S.teachers.push(nt);
            lastId = nt.id;
          }
          if (lastId) S.ui.tsel = lastId;
          M.innerHTML = '';
          C.commit();
          C.toast(`${fresh.length} öğretmen başarıyla içe aktarıldı.`);
        } else {
          const applyTpl = Boolean($('#biApplyTpl') && $('#biApplyTpl').checked);
          const made = [];
          for (const r of fresh) {
            const nc = { id: uid(), name: r.name, grade: r.grade, shift: r.shift, studentCount: 28, homeRoomId: '', closed: [], rehber: r.rehberId || '' };
            S.classes.push(nc);
            EP.closeExtra(S, nc);
            if (applyTpl) made.push(...EP.applyTemplate(S, nc, true));
            if (r.rehberId) EP.setRehber(S, nc, r.rehberId);
          }
          if (applyTpl && made.length) {
            if (S.ui.amode !== 'off') EP.assignCards(S, made);
            EP.rehberAuto(S);
          }
          M.innerHTML = '';
          C.commit();
          C.toast(`${fresh.length} şube başarıyla içe aktarıldı${applyTpl && made.length ? ` (${made.length} zorunlu ders oluşturuldu)` : ''}.`);
        }
      });
    }

    function openQuickJump() {
      const S = C.S;
      const M = $('#modalRoot');
      const items = [
        ...EP.MENUS.map(m => ({ kind: 'Menü', label: m[1], sub: 'Sayfaya git', go: m[0], id: '' })),
        ...(S.teachers || []).map(t => ({ kind: 'Öğretmen', label: t.name, sub: t.branch || 'Öğretmen profili', go: 'teachers', id: t.id })),
        ...(S.classes || []).map(c => ({ kind: 'Şube', label: c.name, sub: `${EP.gradeLabel(c.grade)} · Görevlendirmeler`, go: 'assignments', id: c.id }))
      ];
      M.innerHTML = `<div class="modal"><div class="box" style="width:min(520px,100%)">
        <div class="row" style="justify-content:space-between">
          <h2>Hızlı Git</h2>
          <span class="small muted">Esc ile kapat</span>
        </div>
        <input id="qjInp" placeholder="Menü, öğretmen veya şube adı yazın…" style="width:100%" autofocus>
        <div id="qjList" style="display:flex;flex-direction:column;gap:6px;max-height:340px;overflow:auto">
          ${items.map((it, idx) => `<button class="qj-item" data-qj="${idx}" data-q="${esc((it.label + ' ' + it.sub + ' ' + it.kind).toLocaleLowerCase('tr'))}">
            <span>${esc(it.label)} <span class="small muted" style="font-weight:400">· ${esc(it.sub)}</span></span>
            <span class="tag" style="background:var(--soft);color:var(--mute)">${it.kind}</span>
          </button>`).join('')}
        </div>
        <div class="row" style="justify-content:flex-end"><button class="btn sm" id="qjClose">Kapat</button></div>
      </div></div>`;
      const inp = $('#qjInp');
      if (inp) {
        inp.focus();
        inp.addEventListener('input', () => {
          const q = inp.value.toLocaleLowerCase('tr').trim();
          M.querySelectorAll('.qj-item').forEach(b => { b.style.display = !q || b.dataset.q.includes(q) ? '' : 'none'; });
        });
        inp.addEventListener('keydown', ev => {
          if (ev.key === 'Escape') { M.innerHTML = ''; }
          else if (ev.key === 'Enter') {
            const first = [...M.querySelectorAll('.qj-item')].find(b => b.style.display !== 'none');
            if (first) first.click();
          }
        });
      }
      $('#qjClose').addEventListener('click', () => { M.innerHTML = ''; });
      M.querySelectorAll('[data-qj]').forEach(b => {
        b.addEventListener('click', () => {
          const it = items[+b.dataset.qj];
          M.innerHTML = '';
          if (!it) return;
          if (it.kind === 'Öğretmen') { S.ui.tsel = it.id; C.go('teachers'); }
          else if (it.kind === 'Şube') { S.ui.csel = it.id; S.ui.dtab = 'sinif'; C.go('assignments'); }
          else C.go(it.go);
        });
      });
    }

    return {
      loadBalanceCardHtml,
      savedPlansCard,
      vAnalytics,
      vDuty,
      vProje,
      vAccount,
      vSystem,
      vHelp,
      openComparePlansModal,
      openBulkImportModal,
      openQuickJump
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
