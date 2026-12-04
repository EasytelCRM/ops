/**
 * The QA booking call script, as lines to read out.
 *
 * This is the master script (Claude Doc "QA booking call script — draft",
 * https://claude.ai/artifact/1tU73dShWjJu9oBpuFvWaL) turned into rules: the plain lines, and from
 * each table only the row that matches the deal. Wording follows the reference QA booking
 * Ray edited on 4 Dec 2026. When the master script changes, change it here too.
 *
 * A line is a list of segments:
 *   'plain text'
 *   { b: 'value' }        a filled-in value, bold
 *   { fill: '[Agent]' }   filled in on the call (or missing from the paperwork): bold, yellow
 *   { cue: '...' }        a note for the caller, not read out: grey italic
 *
 * `reading` is { extracted, checks } — extracted has the shape of ExtractedDeal in
 * app/src/lib/dealImport.ts.
 */

const BRAND_NAME = { easytel: 'Easytel Australia', budget: 'Budget Communications' };

/** $145, $2,000, $38.50: cents only when there are some. */
function dollars(n) {
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString('en-AU', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** $35.00: totals always show cents. */
const dollars2 = (n) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const gst = (n) => Math.round(n * 110) / 100;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';

/** "a, b and c" */
function list(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The business's spoken name: trading name, else the entity without Pty Ltd. */
function shortName(client) {
  const n = (client?.trading_name || client?.company || '').trim();
  return n.replace(/\s*(pty\.?\s*ltd\.?|pty\.?\s*limited|limited|ltd\.?)\s*$/i, '').trim() || n;
}

function scriptLines(reading) {
  const x = reading.extracted || {};
  const brand = BRAND_NAME[x.brand === 'budget' ? 'budget' : 'easytel'];
  const client = x.client || {};
  const contact = x.contact || {};
  const hw = x.hardware || {};
  const voice = x.voice || {};
  const internet = x.internet || {};
  const porting = x.porting || {};
  const mode = hw.mode || 'none';
  const renewal = x.deal_type === 'renewal';
  const airtime = x.deal_type === 'airtime';
  // No install booking on this call: Airtime books once the port date is known, and a renewal
  // with no new hardware has nothing to install (so no training either)
  const nothingToInstall = renewal && mode === 'none';
  const noBooking = airtime || nothingToInstall;

  // A value from the paperwork, or a yellow gap the caller fills in
  const v = (value, gap) => (has(value) ? { b: String(value).trim() } : { fill: gap });
  const first = v((contact.name || '').trim().split(/\s+/)[0], '[Contact first name]');
  const rep = v((x.sales_rep || '').trim().split(/\s+/)[0], '[Sales rep]');
  const term = num(x.term_months) ? { b: `${x.term_months} months` } : { fill: '[Term] months' };
  const carrier = v(porting.losing_carrier, '[Losing carrier]');
  const hasVoice = !!voice.kind;
  const hasInternet = has(internet.plan) || num(internet.total) !== null;
  const items = (hw.items || []).map((s) => String(s).trim()).filter(Boolean);
  // "a Cisco 8841 handset and 2 cordless phones": the items bold, the words between them plain
  const covers = items.length
    ? items.flatMap((it, i) => {
        const sep = i === 0 ? [] : [i === items.length - 1 ? ' and ' : ', '];
        const m = /^(an?|the)\s+(.+)$/i.exec(it);
        return [...sep, ...(m ? [`${m[1]} `, { b: m[2] }] : [{ b: it }])];
      })
    : [{ fill: '[Hardware list]' }];
  const numbers = (porting.numbers || []).filter(has);

  const L = [];

  // Header for the caller: who to ring
  const phones = [contact.phone || client.phone, contact.mobile].filter(has).filter((p, i, a) => a.indexOf(p) === i);
  L.push([{ b: `${client.company || client.trading_name || '[Client]'} – ${phones.join(' or ') || '[Phone]'}` }]);

  // 2. Opening
  L.push(['Hi, is ', first, ' there please? It\'s ', { fill: '[Agent]' }, ' from ', { b: brand }, '.']);
  L.push([
    'Hi ', first, ', how are you today? I\'m calling about the agreement you signed with ', rep,
    nothingToInstall
      ? '. I\'d love to run through a few details with you. Is now a good time?'
      : '. I\'d love to run through a few details with you and get your installation booked in. Is now a good time?',
  ]);
  L.push(['Before we start, just so you know, this call is recorded for quality and training purposes.']);

  // 3. Hardware
  const rental = num(hw.monthly_rental);
  const outright = num(hw.outright_price);
  if (mode === 'finance') {
    const fin = v(hw.finance_company, '[Finance company]');
    L.push([
      'Good news, your finance application with ', fin, ' has been approved. The rental is ',
      rental !== null ? { b: dollars(rental) } : { fill: '$[Monthly rental]' },
      ' a month ex GST over ', term, ', and it\'ll show on your bank statement as equipment hire. That\'s a separate agreement with ',
      fin, ', and it covers ', ...covers, '.',
    ]);
  } else if (mode === 'outright') {
    L.push([
      'I can see you\'ve purchased your hardware outright for ',
      outright !== null ? { b: `${dollars(outright)} ex GST` } : { fill: '$[Outright] ex GST' },
      ', which is ',
      outright !== null ? { b: `${dollars(gst(outright))} including GST` } : { fill: '$[Outright × 1.1] including GST' },
      '. That covers ', ...covers, '.',
    ]);
  }

  // 4. Services: the rate card
  const what = hasVoice && hasInternet ? 'phone and internet' : hasInternet ? 'internet' : 'phone';
  const tncs = ', and the terms and conditions are included in the paperwork you signed, and a copy is available if you ever need one.';
  if (renewal) L.push([`Thanks for re-signing your rate card to continue your ${what} services with us${tncs}`]);
  else L.push([`You've${mode === 'none' ? '' : ' also'} signed a rate card for your ${what} services${tncs}`]);

  // Voice
  const vTotal = num(voice.total);
  const disc = num(voice.discount) || 0;
  if (hasVoice) {
    const qty = num(voice.qty);
    const what =
      voice.kind === 'nec'
        ? [qty !== null ? { b: `${qty} voice line${qty === 1 ? '' : 's'}` } : { fill: '[Qty] voice lines' },
           ...(num(voice.hunt_lines) ? [' with a ', { b: `${voice.hunt_lines}-line` }, ' hunt group'] : [])]
        : [qty !== null ? { b: `${qty} Webex licence${qty === 1 ? '' : 's'}` } : { fill: '[Qty] Webex licences' }];
    const price = vTotal !== null ? { b: dollars(vTotal) } : { fill: '$[Voice total]' };
    if (disc > 0)
      L.push([
        'That\'s ', ...what, ' at ', price, ' a month, and ', rep, ' has applied a discount of ', { b: dollars(disc) },
        ' a month for the full term, so you\'ll pay ',
        vTotal !== null ? { b: dollars(Math.max(0, vTotal - disc)) } : { fill: '$[Voice total − Discount]' }, ' a month.',
      ]);
    else L.push(['That\'s ', ...what, ' at ', price, ' a month.']);
  }

  // Calls
  const calls = x.calls || {};
  if (calls.plan === 'unlimited') L.push(['Calls to local, national and Australian mobile numbers are included.']);
  else if (calls.plan === 'allowance')
    L.push([
      'Your plan includes a ', num(calls.allowance) !== null ? { b: dollars(calls.allowance) } : { fill: '$[Allowance]' },
      ' call allowance for local, national and Australian mobile calls.',
    ]);

  // Internet
  const iTotal = num(internet.total);
  if (hasInternet)
    L.push([
      'Your internet is NBN ', v(internet.plan, '[Plan]'), ' with unlimited data at ',
      iTotal !== null ? { b: dollars(iTotal) } : { fill: '$[Internet total]' }, ' a month.',
    ]);

  // 5. Totals and term
  const servicesKnown = (!hasVoice || vTotal !== null) && (!hasInternet || iTotal !== null);
  const services = (hasVoice ? Math.max(0, (vTotal || 0) - disc) : 0) + (hasInternet ? iTotal || 0 : 0);
  if (hasVoice || hasInternet) {
    L.push([
      'So all up, your monthly services come to ',
      servicesKnown ? { b: `${dollars2(services)} ex GST` } : { fill: '$[Services total] ex GST' },
      ', which is ',
      servicesKnown ? { b: `${dollars2(gst(services))} including GST` } : { fill: '$[Services total × 1.1] including GST' },
      ' and your agreement runs for ', term, '.',
    ]);
    if (mode === 'finance')
      L.push([
        'With the equipment rental, that\'s ',
        servicesKnown && rental !== null ? { b: `${dollars2(services + rental)} ex GST` } : { fill: '$[Services + rental] ex GST' },
        ', or ',
        servicesKnown && rental !== null
          ? { b: `${dollars2(gst(services + rental))} including GST` }
          : { fill: '$[(Services + rental) × 1.1] including GST' },
        '.',
      ]);
  }

  // 6. Porting (only if numbers are moving). No line announcing the port request.
  if (numbers.length) {
    if (mode !== 'none')
      L.push([
        'On the day, our technician may need to set up a diversion on your number. They\'ll try to do it through your current phone system, but if they can\'t, they may ask you to give ',
        carrier, ' a call to set it up.',
      ]);
    else
      L.push([
        'Once ', carrier, ' gives us a port date, I\'ll give you a call to book a technician for that day. It\'d be a big help if you could have the logins for your current phone system and router ready, as we\'ll need them to make a few changes on the day.',
      ]);
  }

  // 7. IT (only if the NBN is new or changing). A renewal may keep its NBN: the notes say to check.
  if (hasInternet && !renewal)
    L.push([
      'Do you have an IT provider? If so, it\'s a good idea to let them know you\'re getting a new NBN connection and router. And if you use your own router or firewall, it\'d be great to have them available on the day, on site or over the phone, so everything goes smoothly.',
    ]);

  // 8. Booking (skipped for Airtime and for a renewal with no new hardware)
  if (!noBooking) {
    L.push([
      hasVoice || mode !== 'none'
        ? 'Now let\'s get your installation booked in. It\'s best to have everyone who\'ll be using the phones there on the day, as our technician will run a training session on how to use them.'
        : 'Now let\'s get your installation booked in.',
    ]);
    L.push([{ cue: 'Check technician availability' }]);
    L.push(['Perfect, I\'ve got you booked in for ', { fill: '[Day, date]' }, ' at ', { fill: '[Time]' }, '.']);
  }

  // 9. Close
  L.push(['Before I let you go, can I just confirm ', nothingToInstall ? 'your site address' : 'the installation address', ' is ', v(x.site && x.site.address, '[Site address]'), '?']);
  L.push([
    'I\'ll send a welcome email to ', v(contact.email || client.email, '[Email]'),
    ` with a summary of everything we've covered${noBooking ? '' : ' and your booking details'}. If you have any questions or concerns in the meantime, please feel free to give us a call, or you're welcome to contact `,
    rep, ' directly.',
  ]);
  if (renewal) L.push(['Thanks again, ', first, '. We really appreciate you continuing with ', { b: brand }, '.']);
  else L.push(['Thanks so much, ', first, '. We look forward to having you on board with the ', { b: brand }, ' family.']);

  return L;
}

/** Things for the caller that the builder itself notices, added after the reader's checks. */
function builderChecks(reading) {
  const x = reading.extracted || {};
  const out = [];
  const internet = x.internet || {};
  if (x.deal_type === 'renewal' && (has(internet.plan) || num(internet.total) !== null))
    out.push({ label: 'IT line:', detail: 'left out because this is a renewal. If their NBN is new or changing, add the IT provider question from the master script.' });
  if (x.deal_type === 'airtime')
    out.push({ label: 'Booking:', detail: 'Airtime, so no install booking on this call. Book the technician once the port date is known.' });
  else if (x.deal_type === 'renewal' && (!x.hardware || !x.hardware.mode || x.hardware.mode === 'none'))
    out.push({ label: 'Booking:', detail: 'renewal with no new hardware, so no install booking or training on this call.' });
  return out;
}

/** File-name-safe short client name, e.g. "Acme Plumbing". */
function fileStem(reading) {
  const x = reading.extracted || {};
  return (shortName(x.client) || 'Unknown client').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}

module.exports = { scriptLines, builderChecks, fileStem, shortName, dollars, dollars2, BRAND_NAME };
