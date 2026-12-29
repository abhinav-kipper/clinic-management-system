// Made-up practice data. No real patients, staff, prices or payments.
// Times are minutes after midnight. The practice clock is stopped at 1:20 PM.
let NOW = 13 * 60 + 20; const NOON = NOW, OPEN = 10 * 60, CLOSE = 22 * 60;
const at = (h, m = 0) => h * 60 + m;

const STAFF = [
  { id: 'joy', short: 'Joy', name: 'Joy, aesthetician', role: 'Aesthetician' },
  { id: 'lea', short: 'Lea', name: 'Lea, aesthetician', role: 'Aesthetician' },
  { id: 'carla', short: 'Carla', name: 'Carla, nurse', role: 'Nurse' },
  { id: 'reyes', short: 'Dr. Reyes', name: 'Dr. Reyes', role: 'Doctor' },
];

const NORMAL = () => ({
  visits: [
    { id: 'v1', t: at(10), len: 60, who: 'joy', patient: 'Bea Santiago', service: 'Facial', short: 'Facial', price: 1500, status: 'done', pay: 'Paid in cash' },
    { id: 'v2', t: at(10, 30), len: 45, who: 'reyes', patient: 'Marco Villanueva', service: 'Consultation', short: 'Visit', price: 500, status: 'done', pay: 'Paid by GCash' },
    { id: 'v3', t: at(11), len: 45, who: 'lea', patient: 'Trisha Mae Dela Cruz-Evangelista', service: 'Laser hair removal, underarm', short: 'Laser', price: 2500, status: 'unbilled', pay: 'Not paid yet' },
    { id: 'v4', t: at(11, 30), len: 45, who: 'reyes', patient: 'Kim Navarro', service: 'Consultation', short: 'Visit', price: 500, status: 'noshow', pay: 'Nothing to pay' },
    { id: 'v5', t: at(12), len: 60, who: 'joy', patient: 'Nina Robles', service: 'Facial', short: 'Facial', price: 0, pack: 'p14k0', status: 'done', pay: 'Used one package session' },
    { id: 'v6', t: at(12, 45), len: 60, who: 'carla', patient: 'Andrea Lim', service: 'Skin booster', short: 'Boost', price: 6500, status: 'now', pay: 'To pay after the treatment' },
    { id: 'v7', t: at(13, 30), len: 60, who: 'joy', patient: 'Paolo Garcia', service: 'Facial', short: 'Facial', price: 1500, status: 'here', pay: 'Waiting for the discount decision' },
    { id: 'v8', t: at(14), len: 45, who: 'lea', patient: 'Camille Ocampo', service: 'Laser hair removal, legs', short: 'Laser', price: 4000, status: 'booked', pay: 'Deposit of ₱1,000.00 not checked yet' },
    { id: 'v9', t: at(15), len: 45, who: 'reyes', patient: 'Jun Mercado', service: 'Consultation', short: 'Visit', price: 500, status: 'booked', pay: 'To pay on the day' },
    { id: 'v10', t: at(16, 30), len: 60, who: 'joy', patient: 'Rica Aquino', service: 'Facial', short: 'Facial', price: 1500, status: 'unsure', pay: 'To pay on the day' },
    { id: 'v11', t: at(18), len: 60, who: 'lea', patient: 'Liza Fernandez', service: 'Chemical peel', short: 'Peel', price: 3000, status: 'booked', pay: 'To pay on the day' },
    { id: 'v12', t: at(19, 30), len: 60, who: 'joy', patient: 'Grace Tolentino', service: 'Facial', short: 'Facial', price: 1500, status: 'booked', pay: 'To pay on the day' },
  ],
  payments: [
    { how: 'Cash', amount: 1500, bill: 'v1' },
    { how: 'GCash', amount: 500, bill: 'v2', ref: '7730' },
    { how: 'Card', amount: 6000, bill: 's1' },
    { how: 'Card', amount: 850, bill: 's2' },
    { id: 'p1', how: 'GCash', amount: 1000, bill: 'v8', ref: '4821', unchecked: true, t: at(12, 40) },
  ],
  bills: {
    v1: { id: 'v1', visit: 'v1', patient: 'Bea Santiago', items: [], done: at(11, 5), invoice: '1041' },
    v2: { id: 'v2', visit: 'v2', patient: 'Marco Villanueva', items: [], done: at(11, 20), invoice: '1042' },
    s1: { id: 's1', visit: '', patient: 'Nina Robles', items: [{ kind: 'pack', ref: 'facial5', qty: 1 }], done: at(11, 55), invoice: '1043' },
    s2: { id: 's2', visit: '', patient: 'Ella Pascual', items: [{ kind: 'product', ref: 'sun', qty: 1 }], done: at(12, 30), invoice: '' },
  },
  tasks: [
    { id: 't1', kind: 'discount', patient: 'Paolo Garcia', visit: 'v7', service: 'Facial', price: 1500, pct: 15, why: 'Regular patient, sixth visit this year', by: 'Front desk', t: at(13, 12), waiting: true },
    { id: 't2', kind: 'gcash', patient: 'Camille Ocampo', visit: 'v8', payment: 'p1', what: 'Deposit for laser hair removal at 2:00 PM', amount: 1000, ref: 'ending in 4821', t: at(12, 40) },
    { id: 't3', kind: 'unbilled', patient: 'Trisha Mae Dela Cruz-Evangelista', visit: 'v3', service: 'Laser hair removal, underarm', price: 2500, staff: 'Lea', t: at(11, 45) },
    { id: 't4', kind: 'stock', item: 'Numbing cream', left: 2, low: 5, unit: 'tubes', t: at(10, 5) },
  ],
  log: [], reorder: [],
});

const QUIET = () => {
  const d = NORMAL();
  d.visits = d.visits.filter(v => ['v1', 'v2', 'v9', 'v12'].includes(v.id));
  d.payments = d.payments.slice(0, 2);
  d.tasks = [];
  delete d.bills.s1; delete d.bills.s2;
  return d;
};

const BUSY = () => {
  const d = NORMAL();
  d.visits.push(
    { id: 'b1', t: at(10), len: 45, who: 'lea', patient: 'Maria Concepcion Bautista-Villafuerte', service: 'Chemical peel', short: 'Peel', price: 3250, status: 'unbilled', pay: 'Not paid yet' },
    { id: 'b2', t: at(10, 15), len: 60, who: 'carla', patient: 'Dina Salazar', service: 'Skin booster', short: 'Boost', price: 6500, status: 'done', pay: 'Paid by card' },
    { id: 'b3', t: at(14, 45), len: 60, who: 'joy', patient: 'Ella Pascual', service: 'Facial', short: 'Facial', price: 1500, status: 'booked', pay: 'To pay on the day' },
    { id: 'b4', t: at(15), len: 60, who: 'carla', patient: 'Tess Manalo', service: 'Skin booster', short: 'Boost', price: 6500, status: 'booked', pay: 'To pay on the day' },
    { id: 'b5', t: at(15), len: 60, who: 'lea', patient: 'Mika Soriano', service: 'Laser hair removal, arms', short: 'Laser', price: 3500, status: 'booked', pay: 'To pay on the day' },
    { id: 'b6', t: at(20), len: 60, who: 'lea', patient: 'Hazel Domingo', service: 'Chemical peel', short: 'Peel', price: 3000, status: 'booked', pay: 'To pay on the day' },
  );
  d.payments.push({ how: 'Card', amount: 6500, bill: 'b2' }, { how: 'Bank transfer', amount: 124999, bill: 's3', ref: '6604' }, { id: 'p2', how: 'GCash', amount: 3000, bill: 'b6', ref: '0937', unchecked: true, t: at(11, 20) });
  d.bills.b2 = { id: 'b2', visit: 'b2', patient: 'Dina Salazar', items: [], done: at(11, 25), invoice: '1044' };
  d.bills.s3 = { id: 's3', visit: '', patient: 'Maria Concepcion Bautista-Villafuerte', items: [{ kind: 'other', name: 'Full-year skin program', price: 124999 }], done: at(12, 50), invoice: '1045' };
  d.tasks.splice(1, 0, { id: 't5', kind: 'refund', bill: 'v1', patient: 'Bea Santiago', what: 'Facial, paid today', paid: 1500, amount: 500, how: 'Cash', why: 'Extra mask was charged but not done', by: 'Front desk', t: at(13, 5), waiting: true });
  d.tasks.push(
    { id: 't6', kind: 'gcash', patient: 'Hazel Domingo', visit: 'b6', payment: 'p2', what: 'Advance payment for chemical peel at 8:00 PM', amount: 3000, ref: 'ending in 0937', t: at(11, 20) },
    { id: 't7', kind: 'unbilled', patient: 'Maria Concepcion Bautista-Villafuerte', visit: 'b1', service: 'Chemical peel', price: 3250, staff: 'Lea', t: at(10, 45) },
    { id: 't8', kind: 'stock', item: 'Vitamin C serum', left: 1, low: 4, unit: 'bottles', t: at(10, 5) },
  );
  return d;
};
// 10:05 PM: everyone has gone home, one patient still has to pay, one GCash payment is not checked, one sale has no invoice number
const EVENING = () => {
  const d = NORMAL(), v = id => d.visits.find(x => x.id === id);
  d.visits.forEach(x => { if (x.status !== 'noshow') x.status = 'done'; });
  Object.assign(v('v7'), { full: 1500, price: 1275 }); v('v12').status = 'unbilled'; v('v12').pay = 'Not paid yet';
  const paid = (id, done, invoice, ...pays) => { d.bills[id] = { id, visit: id, patient: v(id).patient, items: [], done, invoice }; pays.forEach(([how, amount, ref, more]) => d.payments.push({ how, amount, bill: id, t: done, ...(ref ? { ref } : {}), ...more })); };
  d.payments = d.payments.filter(p => p.bill !== 'v8');
  paid('v3', at(13, 25), '1044', ['Cash', 500], ['GCash', 2000, '3318']);
  paid('v6', at(13, 50), '1045', ['Card', 6500]);
  paid('v7', at(14, 35), '1046', ['Cash', 1275]); d.bills.v7.off = { pct: 15, base: 1500, why: 'Regular patient, sixth visit this year', state: 'ok' };
  paid('v8', at(14, 50), '1047', ['GCash', 1000, '4821', { t: at(12, 40) }], ['Cash', 3000]);
  paid('v9', at(15, 50), '1048', ['Cash', 500]);
  paid('v10', at(17, 35), '1049', ['GCash', 1500, '9054', { id: 'p3', unchecked: true }]);
  paid('v11', at(19, 5), '1050', ['Card', 3000]);
  d.tasks = [
    { id: 't2', kind: 'gcash', patient: 'Rica Aquino', payment: 'p3', what: 'Facial', amount: 1500, ref: 'ending in 9054', t: at(17, 35) },
    { id: 't3', kind: 'unbilled', patient: 'Grace Tolentino', visit: 'v12', service: 'Facial', price: 1500, staff: 'Joy', t: at(20, 30) },
  ];
  d.outs = [{ what: 'Drinking water', amount: 350, t: at(15, 10) }];
  return d;
};
const DAYS = { normal: ['Normal day', NORMAL], quiet: ['Quiet day', QUIET], busy: ['Busy day', BUSY], evening: ['Closing time', EVENING, at(22, 5)] };
const FLOAT = 2000; // cash left in the drawer each morning

/* ---------- Appointments ---------- */
// Who may do what, how long it takes, and whether it needs the one laser machine.
const SERVICES = [
  { id: 'facial', name: 'Facial', short: 'Facial', len: 60, price: 1500, who: ['joy', 'lea'] },
  { id: 'peel', name: 'Chemical peel', short: 'Peel', len: 60, price: 3000, who: ['lea', 'joy'] },
  { id: 'laser1', name: 'Laser hair removal, underarm', short: 'Laser', len: 45, price: 2500, who: ['lea', 'carla'] },
  { id: 'laser2', name: 'Laser hair removal, legs', short: 'Laser', len: 45, price: 4000, who: ['lea', 'carla'] },
  { id: 'boost', name: 'Skin booster', short: 'Boost', len: 60, price: 6500, who: ['carla', 'reyes'] },
  { id: 'visit', name: 'Consultation', short: 'Visit', len: 45, price: 500, who: ['reyes'] },
];
/* ---------- Checkout ---------- */
const PRODUCTS = [
  { id: 'sun', name: 'Sunscreen SPF 50', price: 850 }, { id: 'clean', name: 'Gentle cleanser', price: 620 },
  { id: 'moist', name: 'Moisturizer', price: 980 }, { id: 'vitc', name: 'Vitamin C serum', price: 1450 },
];
const PACKAGES = [
  { id: 'facial5', name: 'Facial package', sid: 'facial', total: 5, months: 6, price: 6000 },
  { id: 'peel4', name: 'Chemical peel package', sid: 'peel', total: 4, months: 6, price: 10000 },
  { id: 'under6', name: 'Laser underarm package', sid: 'laser1', total: 6, months: 6, price: 12000 },
  { id: 'legs6', name: 'Laser legs package', sid: 'laser2', total: 6, months: 6, price: 20000 },
  { id: 'boost3', name: 'Skin booster package', sid: 'boost', total: 3, months: 6, price: 18000 },
];
/* ---------- Patients ---------- */
const TODAY = '2026-12-29';
// name | birthday | patient since | heard about us | past visits: date service staff (pk = package session)
const PEOPLE = () => {
  const extra = {
    'Nina Robles': { packs: [['Facial package', 'facial', 5, '2026-12-29', '2027-06-29', 6000]] },
    'Mika Soriano': { packs: [['Laser underarm package', 'laser1', 6, '2026-08-20', '2027-02-20', 12000]] },
    'Mariel Santos': { packs: [['Facial package', 'facial', 5, '2026-07-10', '2027-01-10', 6000]] },
    'Liza Fernandez': { packs: [['Chemical peel package', 'peel', 4, '2026-06-15', '2026-12-15', 10000]] },
    'Tess Manalo': { packs: [['Skin booster package', 'boost', 3, '2026-10-01', '2027-04-01', 18000]] },
    'Benjie Uy': { packs: [['Laser legs package', 'laser2', 6, '2026-09-10', '2027-03-10', 20000]], due: '2026-12-10' },
    'Cora Yap': { due: '2026-11-30' },
    'Camille Ocampo': { alert: true, clinical: { allergies: 'Lidocaine (numbing cream)', conditions: 'None reported', medicines: 'None', skin: 'Type IV, sensitive', notes: [['2026-11-24', 'Lea, checked by Dr. Reyes', 'Done without numbing cream. Slight redness, gone after 20 minutes.'], ['2026-09-02', 'Dr. Reyes', 'Rash after numbing cream during a patch test. Do not use lidocaine.']] } },
    'Marco Villanueva': { clinical: { allergies: 'None known', conditions: 'Mild acne', medicines: 'None', skin: 'Type III, oily', notes: [['2026-12-29', 'Dr. Reyes', 'First visit. Suggested a facial every four weeks and a review in two months.']] } },
    'Hazel Domingo': { alert: true, clinical: { allergies: 'None known', conditions: 'Cold sores in the past', medicines: 'Asked to bring a list', skin: 'Type III', notes: [['2026-11-15', 'Dr. Reyes', 'Ask about cold sores before every peel.']] } },
    'Kim Navarro': { unsigned: true }, 'Jun Mercado': { unsigned: true },
  };
  return `Andrea Lim|1988-04-12|2025-09|Friend|2026-06-20 boost carla;2025-12-18 boost carla
Bea Santiago|1995-08-03|2026-02|Instagram|2026-11-28 facial joy;2026-10-27 facial joy;2026-02-14 facial lea
Camille Ocampo|1992-01-25|2026-09|Facebook|2026-11-24 laser2 lea;2026-10-13 laser2 lea;2026-09-02 visit reyes
Dina Salazar|1984-11-30|2025-06|Friend|2026-12-02 boost carla;2026-08-29 boost carla
Ella Pascual|1999-05-17|2026-07|TikTok|2026-12-01 facial joy;2026-10-30 facial joy
Grace Tolentino|1979-03-08|2025-04|Friend|2026-11-28 facial joy;2026-10-24 facial joy;2026-09-19 facial lea
Hazel Domingo|1990-07-21|2026-04|Facebook|2026-11-15 peel lea;2026-09-06 peel lea
Jun Mercado|1986-10-02|2026-12|Walked in|
Kim Navarro|2000-02-19|2026-12|Instagram|
Liza Fernandez|1983-06-11|2025-11|Friend|2026-12-09 facial joy;2026-09-22 peel lea pk;2026-07-18 peel lea pk
Marco Villanueva|1997-12-05|2026-12|TikTok|
Maria Concepcion Bautista-Villafuerte|1971-09-14|2025-03|Friend|2026-11-18 peel lea;2026-08-15 peel lea
Mariel Santos|1994-04-27|2026-07|Facebook|2026-12-05 facial lea pk;2026-10-31 facial joy pk;2026-07-10 facial joy pk
Mika Soriano|1998-01-09|2026-08|Instagram|2026-11-20 laser1 lea pk;2026-10-02 laser1 lea pk;2026-08-20 laser1 lea pk
Nina Robles|1991-10-16|2026-10|Friend|2026-11-20 facial joy;2026-10-18 facial joy
Paolo Garcia|1989-02-28|2025-08|Walked in|2026-12-01 facial joy;2026-10-20 facial joy;2026-08-11 facial lea;2026-05-23 facial joy;2026-03-07 facial joy;2025-08-30 facial joy
Rica Aquino|1996-06-24|2026-05|Facebook|2026-11-30 facial joy;2026-05-16 facial joy
Tess Manalo|1981-12-19|2026-10|Friend|2026-12-03 boost carla pk;2026-11-03 boost carla pk;2026-10-01 boost carla pk
Trisha Mae Dela Cruz-Evangelista|1993-03-31|2026-06|Instagram|2026-10-14 laser1 lea;2026-06-09 laser1 lea
Benjie Uy|1987-07-07|2026-09|Friend|2026-11-10 laser2 carla pk;2026-09-10 laser2 lea pk
Cora Yap|1976-11-22|2025-10|Friend|2026-11-02 facial lea;2026-09-28 facial lea`.split('\n').map((row, i) => {
    const [name, born, since, source, past] = row.split('|'), { packs = [], ...x } = extra[name] || {};
    return {
      id: 'p' + i, name, born, since, source, phone: `0917 000 ${String(101 + i * 7).padStart(4, '0')}`, signed: !x.unsigned, due: x.due, alert: x.alert,
      clinical: x.clinical || (past ? { allergies: 'None known', conditions: 'None reported', medicines: 'None', skin: 'Type III', notes: [] } : null),
      packs: packs.map(([title, sid, total, bought, ends, price], k) => ({ id: `p${i}k${k}`, title, sid, total, bought, ends, price })),
      past: past ? past.split(';').map(v => { const [date, sid, who, pk] = v.split(' '); return { date, sid, who, pack: pk ? `p${i}k0` : '' }; }) : [],
    };
  });
};

const WEEK = people => {
  let n = 0;
  const make = (t, who, patient, sid, status = 'booked', pack = '') => { const s = SERVICES.find(x => x.id === sid); return { id: 'w' + ++n, t, len: s.len, who, patient, service: s.name, short: s.short, price: pack ? 0 : s.price, pack, status, pay: pack ? 'Uses one package session' : 'To pay on the day' }; };
  const first = ['Ana', 'Bianca', 'Carlo', 'Dani', 'Erika', 'Faye', 'Gino', 'Hanna', 'Ivy', 'Jessa', 'Karl', 'Lara'], last = ['Abad', 'Belmonte', 'Cortez', 'Diaz'];
  const full = STAFF.flatMap((s, i) => first.map((f, h) => make(at(10 + h), s.id, `${f} ${last[(i + h) % 4]}`, ['facial', 'peel', 'boost', 'visit'][i])));
  const near = [null,
    [make(at(10), 'joy', 'Mariel Santos', 'facial', 'booked', 'p12k0'), make(at(10, 30), 'lea', 'Mika Soriano', 'laser1', 'unsure', 'p13k0'), make(at(13), 'carla', 'Tess Manalo', 'boost'), make(at(14), 'joy', 'Ella Pascual', 'facial', 'unsure'), make(at(15), 'reyes', 'Kim Navarro', 'visit'), make(at(17), 'lea', 'Hazel Domingo', 'peel')],
    full, [], [],
    [make(at(11), 'joy', 'Liza Fernandez', 'facial'), make(at(13), 'lea', 'Trisha Mae Dela Cruz-Evangelista', 'laser1'), make(at(16), 'carla', 'Dina Salazar', 'boost')],
    [make(at(10), 'reyes', 'Marco Villanueva', 'visit'), make(at(12), 'joy', 'Bea Santiago', 'facial'), make(at(14), 'lea', 'Camille Ocampo', 'laser2'), make(at(18), 'joy', 'Grace Tolentino', 'facial')],
  ];
  // Every other day is filled by a fixed recipe, so it looks the same each time
  const dice = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const more = ['Enriquez', 'Flores', 'Galang', 'Hizon', 'Ilagan', 'Javier', 'Lazaro'], able = { joy: ['facial', 'facial', 'peel'], lea: ['laser1', 'laser2', 'facial'], carla: ['boost'], reyes: ['visit'] }, days = {};
  for (const i of SPAN) {
    if (!i) continue;
    if (i > 0 && near[i]) { days[i] = near[i]; continue; }
    const l = days[i] = []; if (DATES[i].shut) continue;
    STAFF.forEach((s, x) => {
      let t = OPEN + Math.floor(dice(i * 7 + x) * 5) * 15;
      const add = (name, sid, pack, z) => {
        const past = i < 0, gone = past && !pack && z !== undefined && dice(z + 3) < .07;
        const v = make(t, s.id, name, sid, past ? gone ? 'noshow' : 'done' : 'booked', pack); t += v.len + Math.floor(dice(i * 5 + x + t) * 9) * 15;
        if (z !== undefined) v.phone = `0917 000 ${1000 + Math.floor(dice(z + 9) * 8999)}`;
        if (past && !gone) v.how = pack ? 'Package' : ['Cash', 'GCash', 'Card'][Math.floor(dice(t + i) * 3)];
        if (v.t + v.len <= CLOSE) l.push(v);
      };
      people.forEach(p => p.past.filter(y => y.who === s.id && y.date === DATES[i].iso).forEach(y => add(p.name, y.sid, y.pack)));
      const many = i < -30 ? (1 + dice(i * 3 + x) * 3) * (1 + i / 520) + (DATES[i].dow % 6 ? 0 : .8) : i < 0 ? 1 + dice(i * 3 + x) * 3.4 : Math.max(dice(i * 3 + x) * 1.45, 2.6 - i / 14 + dice(i * 3 + x) * 1.6 - 1);
      for (let q = 0; q < Math.floor(many); q++) { const z = i * 40 + x * 10 + q, pick = able[s.id]; let f = Math.floor(dice(z) * 12), name; do name = `${first[f++ % 12]} ${more[Math.floor(dice(z + 1) * 7)]}`; while (l.some(v => v.patient === name)); add(name, pick[Math.floor(dice(z + 2) * pick.length)], '', z); }
    });
  }
  return days;
};
// The calendar runs in whole weeks, Sunday to Saturday: 26 back and eight ahead. Day 0 is today.
const DATES = {}, SPAN = [], SHUT = { '2026-12-25': 'Christmas Day', '2027-01-01': 'New Year’s Day' };
for (let i = -184; i <= 60; i++) {
  const day = new Date(Date.parse(TODAY) + i * 864e5), say = o => day.toLocaleDateString('en-GB', { timeZone: 'UTC', ...o }), iso = day.toISOString().slice(0, 10), n = day.getUTCDate();
  SPAN.push(i); DATES[i] = { iso, n, dow: day.getUTCDay(), wd: say({ weekday: 'short' }), full: `${say({ weekday: 'long' })}, ${n} ${say({ month: 'long' })}`, shut: SHUT[iso] };
}

// Products and packages sold on past days, so the reports have something to add up
const SHOP = (days, people) => {
  const dice = n => { const x = Math.sin(n * 78.233) * 43758.5453; return x - Math.floor(x); }, out = {};
  for (const i of SPAN.filter(i => i < 0 && !DATES[i].shut)) {
    const buyers = days[i].filter(v => v.status === 'done' && !people.some(p => p.name === v.patient)), l = out[i] = [];
    if (!buyers.length) continue;
    const add = (k, kind, x) => { const v = buyers[Math.floor(dice(i * 11 + k) * buyers.length)]; l.push({ id: `x${-i}-${k}`, t: Math.min(CLOSE - 5, v.t + v.len + 5), patient: v.patient, kind, name: x.name, price: x.price, how: kind === 'pack' && dice(i + k) > .7 ? 'Bank transfer' : ['Cash', 'GCash', 'Card'][Math.floor(dice(i * 3 + k) * 3)] }); };
    for (let k = 0; k < Math.floor(dice(i) * 3.2); k++) add(k, 'product', PRODUCTS[Math.floor(dice(i * 5 + k) * PRODUCTS.length)]);
    if (dice(i * 2 + 1) > .8) add(9, 'pack', PACKAGES[Math.floor(dice(i * 7) ** 1.6 * PACKAGES.length)]);
  }
  people.forEach(p => p.packs.forEach(k => { const i = SPAN.find(i => DATES[i].iso === k.bought); if (i < 0) (out[i] ||= []).push({ id: k.id, t: OPEN + 45, patient: p.name, kind: 'pack', name: k.title, price: k.price, how: 'Card' }); }));
  return out;
};
