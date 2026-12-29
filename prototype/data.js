// Practice data. The treatments and prices are the clinic's own menu. Patients, staff, visits and payments are made up.
// Times are minutes after midnight. The practice clock is stopped at 1:20 PM.
let NOW = 13 * 60 + 20; const NOON = NOW, OPEN = 10 * 60, CLOSE = 22 * 60;
const at = (h, m = 0) => h * 60 + m;
const GAP = 15; // minutes between two different patients of the same person. Treatments of one patient may follow each other directly.
const SOURCES = ['Referral', 'Facebook', 'Instagram', 'Google Maps', 'Walk-in']; // how somebody booked, for the marketing report

const STAFF = [
  { id: 'joy', short: 'Joy', name: 'Joy, aesthetician', role: 'Aesthetician' },
  { id: 'lea', short: 'Lea', name: 'Lea, aesthetician', role: 'Aesthetician' },
  { id: 'carla', short: 'Carla', name: 'Carla, nurse', role: 'Nurse' },
  { id: 'reyes', short: 'Dr. Reyes', name: 'Dr. Reyes', role: 'Doctor' },
];

// One visit, with its name, price and length taken from the menu
const book = (id, t, who, patient, sid, status, pay, more) => { const s = SERVICES.find(x => x.id === sid); return { id, t, len: s.len, who, patient, service: s.name, short: s.short, price: more?.pack ? 0 : s.price, status, pay, ...more }; };
const NORMAL = () => ({
  visits: [
    book('v1', at(10), 'joy', 'Bea Santiago', 'basic', 'done', 'Paid in cash'),
    book('v2', at(10, 30), 'reyes', 'Marco Villanueva', 'visit', 'done', 'Paid by GCash'),
    book('v3', at(11), 'lea', 'Trisha Mae Dela Cruz-Evangelista', 'd-underarm', 'unbilled', 'Not paid yet', { began: at(11, 4), took: 41 }),
    book('v4', at(11, 30), 'reyes', 'Kim Navarro', 'visit', 'noshow', 'Nothing to pay'),
    book('v5', at(12), 'joy', 'Nina Robles', 'diamond', 'done', 'Used one package session', { pack: 'p14k0' }),
    book('v6', at(12, 45), 'carla', 'Andrea Lim', 'b-skin', 'now', 'To pay after the treatment', { began: at(12, 45) }),
    book('v7', at(13, 30), 'joy', 'Paolo Garcia', 'diamond', 'here', 'Waiting for the discount decision'),
    book('v8', at(14), 'lea', 'Camille Ocampo', 'd-legs', 'booked', 'Deposit of ₱1,000.00 not checked yet'),
    book('v9', at(15), 'reyes', 'Jun Mercado', 'visit', 'booked', 'To pay on the day'),
    book('v10', at(16, 30), 'joy', 'Rica Aquino', 'diamond', 'unsure', 'To pay on the day'),
    book('v11', at(18), 'lea', 'Liza Fernandez', 'carbon', 'booked', 'To pay on the day'),
    book('v12', at(19, 30), 'joy', 'Grace Tolentino', 'collagen', 'booked', 'To pay on the day'),
    // Two treatments in one visit: they share the group, which is the id of the first one
    book('v13', at(16), 'reyes', 'Nora Quizon', 'x-jaw', 'booked', 'To pay on the day', { group: 'v13' }),
    book('v14', at(16, 45), 'lea', 'Nora Quizon', 'd-underarm', 'booked', 'To pay on the day', { group: 'v13' }),
  ],
  payments: [
    { how: 'Cash', amount: 1399, bill: 'v1' },
    { how: 'GCash', amount: 500, bill: 'v2', ref: '7730' },
    { how: 'Card', amount: 4999, bill: 's1' },
    { how: 'Card', amount: 850, bill: 's2' },
    { id: 'p1', how: 'GCash', amount: 1000, bill: 'v8', ref: '4821', unchecked: true, photo: 'sample', t: at(12, 40) },
  ],
  bills: {
    v1: { id: 'v1', visit: 'v1', patient: 'Bea Santiago', items: [], done: at(11, 5), invoice: '1041' },
    v2: { id: 'v2', visit: 'v2', patient: 'Marco Villanueva', items: [], done: at(11, 20), invoice: '1042' },
    s1: { id: 's1', visit: '', patient: 'Nina Robles', items: [{ kind: 'pack', ref: 'offer3', qty: 1 }], done: at(11, 55), invoice: '1043' },
    s2: { id: 's2', visit: '', patient: 'Ella Pascual', items: [{ kind: 'product', ref: 'sun', qty: 1 }], done: at(12, 30), invoice: '' },
  },
  tasks: [
    { id: 't1', kind: 'discount', patient: 'Paolo Garcia', visit: 'v7', service: 'Diamond Peel Facial', price: 1699, pct: 200 / 1699 * 100, pesos: 200, why: 'Regular patient, sixth visit this year', by: 'Front desk', t: at(13, 12), waiting: true },
    { id: 't2', kind: 'gcash', patient: 'Camille Ocampo', visit: 'v8', payment: 'p1', what: 'Deposit for Full Legs Ice Diode at 2:00 PM', amount: 1000, ref: 'ending in 4821', t: at(12, 40) },
    { id: 't3', kind: 'unbilled', patient: 'Trisha Mae Dela Cruz-Evangelista', visit: 'v3', service: 'Underarm Ice Diode', price: 1199, staff: 'Lea', t: at(11, 45) },
    { id: 't4', kind: 'stock', item: 'Numbing cream', left: 2, low: 5, unit: 'tubes', t: at(10, 5) },
  ],
  // What the owner asked the front desk to do. rang: the front desk has already heard it
  calls: [{ id: 'c1', kind: 'call', patient: 'Cora Yap', phone: '0917 000 0241', note: 'Cora messaged me on Facebook. Asks if the HydraFacial can be on Friday.', t: at(12, 55), tries: 0, rang: 1 }],
  log: [], reorder: [],
});

const QUIET = () => {
  const d = NORMAL();
  d.visits = d.visits.filter(v => ['v1', 'v2', 'v9', 'v12'].includes(v.id));
  d.payments = d.payments.slice(0, 2);
  d.tasks = []; d.calls = [];
  delete d.bills.s1; delete d.bills.s2;
  return d;
};

const BUSY = () => {
  const d = NORMAL();
  d.visits.push(
    book('b1', at(10), 'lea', 'Maria Concepcion Bautista-Villafuerte', 'carbon', 'unbilled', 'Not paid yet', { began: at(10), took: 45 }),
    book('b2', at(10, 15), 'carla', 'Dina Salazar', 'b-eye', 'done', 'Paid by card'),
    book('b3', at(14, 45), 'joy', 'Ella Pascual', 'acne', 'booked', 'To pay on the day'),
    book('b4', at(15), 'carla', 'Tess Manalo', 'exilift', 'booked', 'To pay on the day'),
    book('b5', at(15, 15), 'lea', 'Mika Soriano', 'd-arms', 'booked', 'To pay on the day'),
    book('b6', at(20), 'lea', 'Hazel Domingo', 'pico', 'booked', 'To pay on the day'),
  );
  d.payments.push({ how: 'Card', amount: 14999, bill: 'b2' }, { how: 'Bank transfer', amount: 10000, bill: 's3', ref: '6604' }, { id: 'p2', how: 'GCash', amount: 1999, bill: 'b6', ref: '0937', unchecked: true, t: at(11, 20) });
  d.bills.b2 = { id: 'b2', visit: 'b2', patient: 'Dina Salazar', items: [], done: at(11, 25), invoice: '1044' };
  d.bills.s3 = { id: 's3', visit: '', patient: 'Maria Concepcion Bautista-Villafuerte', items: [{ kind: 'other', name: 'Spa party, 3 hours', price: 10000 }], done: at(12, 50), invoice: '1045' };
  d.tasks.splice(1, 0, { id: 't5', kind: 'refund', bill: 'v1', patient: 'Bea Santiago', what: 'Basic Facial, paid today', paid: 1399, amount: 500, how: 'Cash', why: 'Extra mask was charged but not done', by: 'Front desk', t: at(13, 5), waiting: true });
  d.tasks.push(
    { id: 't6', kind: 'gcash', patient: 'Hazel Domingo', visit: 'b6', payment: 'p2', what: 'Advance payment for Pico Laser Whitening at 8:00 PM', amount: 1999, ref: 'ending in 0937', t: at(11, 20) },
    { id: 't7', kind: 'unbilled', patient: 'Maria Concepcion Bautista-Villafuerte', visit: 'b1', service: 'Carbon Black Doll', price: 1999, staff: 'Lea', t: at(10, 45) },
    { id: 't8', kind: 'stock', item: 'Vitamin C serum', left: 1, low: 4, unit: 'bottles', t: at(10, 5) },
  );
  return d;
};
// 10:05 PM: everyone has gone home, one patient still has to pay, one GCash payment is not checked, one sale has no invoice number
const EVENING = () => {
  const d = NORMAL(), v = id => d.visits.find(x => x.id === id);
  d.visits = d.visits.filter(x => !x.group);
  d.visits.forEach(x => { if (x.status !== 'noshow') x.status = 'done'; });
  Object.assign(v('v7'), { full: 1699, price: 1499 }); v('v12').status = 'unbilled'; Object.assign(v('v12'), { pay: 'Not paid yet', began: at(19, 35), took: 55 }); delete v('v6').began;
  const paid = (id, done, invoice, ...pays) => { d.bills[id] = { id, visit: id, patient: v(id).patient, items: [], done, invoice }; pays.forEach(([how, amount, ref, more]) => d.payments.push({ how, amount, bill: id, t: done, ...(ref ? { ref } : {}), ...more })); };
  d.payments = d.payments.filter(p => p.bill !== 'v8');
  paid('v3', at(13, 25), '1044', ['Cash', 500], ['GCash', 699, '3318']);
  paid('v6', at(13, 50), '1045', ['Card', 17999]);
  paid('v7', at(14, 35), '1046', ['Cash', 1499]); d.bills.v7.off = { pct: 200 / 1699 * 100, pesos: 200, base: 1699, why: 'Regular patient, sixth visit this year', state: 'ok' };
  paid('v8', at(14, 50), '1047', ['GCash', 1000, '4821', { t: at(12, 40) }], ['Cash', 1399]);
  paid('v9', at(15, 50), '1048', ['Cash', 500]);
  paid('v10', at(17, 35), '1049', ['GCash', 1699, '9054', { id: 'p3', unchecked: true }]);
  paid('v11', at(19, 5), '1050', ['Card', 1999]);
  d.tasks = [
    { id: 't2', kind: 'gcash', patient: 'Rica Aquino', payment: 'p3', what: 'Diamond Peel Facial', amount: 1699, ref: 'ending in 9054', t: at(17, 35) },
    { id: 't3', kind: 'unbilled', patient: 'Grace Tolentino', visit: 'v12', service: 'Collagen Facial', price: 1899, staff: 'Joy', t: at(20, 30) },
  ];
  d.calls = [];
  d.outs = [{ what: 'Drinking water', amount: 350, t: at(15, 10) }];
  return d;
};
const DAYS = { normal: ['Normal day', NORMAL], quiet: ['Quiet day', QUIET], busy: ['Busy day', BUSY], evening: ['Closing time', EVENING, at(22, 5)] };
const FLOAT = 2000; // cash left in the drawer each morning

/* ---------- The menu ---------- */
// Names and prices are from the clinic's printed Treatment Menu (Alabang, year-end 2026). One row: id, name as printed, price, minutes, more.
// The menu gives a time for four facials only (50 or 55 minutes). Every other time, who does what, the machines and how long a package
// stays valid are OUR GUESS until the owners tell us. So is the consultation fee, which is not on the menu.
// more: s5 / s10 = price for 5 or 10 sessions, from = the price depends on the size, per = priced for each piece or mL, info = small print.
// full: how the name reads outside its group. med: "only after assessment and informed consent".
const MENU = [
  { cat: 'Consultation', short: 'Visit', who: ['reyes'], list: [['visit', 'Consultation', 500, 45]] },
  { cat: 'Facials', short: 'Facial', who: ['joy', 'lea'], list: [
    ['basic', 'Basic Facial', 1399, 50], ['diamond', 'Diamond Peel Facial', 1699, 50], ['collagen', 'Collagen Facial', 1899, 50],
    ['gold', 'Gold Facial', 1999, 50, { info: 'Gold mask and LED' }], ['acne', 'Acne Facial', 1999, 50, { info: 'Acne-focused mask and LED' }],
    ['signature', 'MB Signature Facial', 1999, 50, { info: 'Signature mask and massage' }], ['hydra', 'MB Celebrity Hydrafacial', 2499, 55, { info: 'Deep cleanse, hydration and LED' }],
    ['backclean', 'Full Back Cleaning', 2999, 60]] },
  { cat: 'HIFU 7D', short: 'HIFU', who: ['carla', 'lea'], machine: 'HIFU machine', full: n => `${n} HIFU 7D`, list: [
    ['h-eye', 'Eye Area', 5599, 45], ['h-face', 'Face', 10199, 60], ['h-neck', 'Neck Area', 10199, 45], ['h-both', 'Face and neck', 15999, 90],
    ['h-arms', 'Arms or Thighs', 15999, 60], ['h-abdomen', 'Abdomen', 15999, 60]] },
  { cat: 'Exilis', short: 'Exilis', who: ['carla', 'lea'], machine: 'Exilis machine', list: [
    ['exilift', 'Exilift Face', 2199, 45, { s5: 7999 }], ['exilis', 'Exilis 360 Body', 2499, 60, { s5: 8999 }]] },
  { cat: 'Hair removal', short: 'Ice Diode', who: ['lea', 'carla'], machine: 'Ice Diode machine', full: n => `${n} Ice Diode`, list: [
    ['d-lip', 'Upper Lip', 1199, 30, { s5: 4199, s10: 7999 }], ['d-face', 'Full Face', 1699, 30, { s5: 6199, s10: 12499 }],
    ['d-underarm', 'Underarm', 1199, 30, { s5: 4199, s10: 7999 }], ['d-halfarm', 'Half Arm', 1699, 30, { s5: 7999, s10: 13299 }],
    ['d-arms', 'Full Arms', 2299, 45, { s5: 10999, s10: 18299 }], ['d-chest', 'Chest', 2499, 45, { s5: 10999, s10: 18299 }],
    ['d-halfback', 'Half Back', 2499, 45, { s5: 10999, s10: 17899 }], ['d-back', 'Full Back', 2999, 60, { s5: 11999, s10: 21999 }],
    ['d-brazilian', 'Brazilian', 1699, 45, { s5: 7199, s10: 13299 }], ['d-halfleg', 'Half Leg', 1799, 45, { s5: 7999, s10: 13299 }],
    ['d-legs', 'Full Legs', 2399, 60, { s5: 10999, s10: 18299 }]] },
  { cat: 'Laser', short: 'Laser', who: ['lea', 'joy'], machine: 'laser machine', list: [
    ['carbon', 'Carbon Black Doll', 1999, 45, { s5: 7199, s10: 14999, info: 'Carbon peel for texture' }],
    ['pico', 'Pico Laser Whitening', 1999, 45, { s5: 7299, s10: 14999, info: 'For selected pigmentation' }],
    ['melasma', 'Laser Melasma', 1999, 45, { s5: 7499, info: 'For dark patches' }],
    ['tattoo', 'Laser Tattoo Removal', 1699, 45, { from: 1, info: 'Small tattoos' }], ['brow', 'Eyebrow Tattoo Removal', 1999, 45], ['scar', 'Laser Scar Removal', 3999, 45, { from: 1 }]] },
  { cat: 'Botox', short: 'Botox', who: ['reyes'], med: 1, list: [
    ['x-forehead', 'Forehead Botox', 6999, 45], ['x-eye', 'Eye Botox', 6999, 45], ['x-undereye', 'Undereye Botox', 6999, 45], ['x-alar', 'Alar Botox', 6999, 45, { info: 'Nostril flaring' }],
    ['x-gummy', 'Gummy Smile Botox', 6999, 45, { info: 'Excess gum display when smiling' }], ['x-jaw', 'Jaw Botox', 17999, 45], ['x-neck', 'Neck Botox', 17999, 45],
    ['x-trapezius', 'Trapezius Botox', 17999, 45], ['x-arms', 'Barbie Arms Botox', 17999, 45], ['x-legs', 'Barbie Legs Botox', 17999, 45], ['x-sweat', 'Sweat Botox', 17999, 45, { info: 'Excessive sweating' }]] },
  { cat: 'Fillers', short: 'Filler', who: ['reyes'], med: 1, list: [
    ['f-nose', 'Nose Fillers', 17999, 60], ['f-cheek', 'Cheek Fillers', 17999, 60], ['f-undereye', 'Undereye Fillers', 17999, 60], ['f-lip', 'Lip Fillers', 17999, 60],
    ['f-laugh', 'Laugh Line Fillers', 17999, 60], ['f-frown', 'Frown Lines Fillers', 17999, 60], ['f-chin', 'Chin Fillers', 17999, 60], ['f-jaw', 'Jaw Line Fillers', 17999, 60]] },
  { cat: 'Nose', short: 'Nose', who: ['reyes'], med: 1, list: [['n-tip', 'Diamond Tip', 12999, 60], ['n-hiko', 'Hiko Nose', 17999, 60], ['n-both', 'Hiko Nose with Diamond Tip', 19999, 90]] },
  { cat: 'Threadlift', short: 'Threads', who: ['reyes'], med: 1, list: [
    ['t-mono', 'Mono Threadlift', 15999, 60, { info: '10 threads, collagen stimulation' }], ['t-liquid', 'Liquid Face Threadlift', 16999, 60],
    ['t-cog', 'COG Threadlift', 17999, 60, { info: '2 threads, tissue lifting' }], ['t-foxeye', 'Foxeye Threadlift', 18999, 60, { info: '2 threads, outer brow and eye area' }]] },
  { cat: 'Skin boosters', short: 'Booster', who: ['carla', 'reyes'], med: 1, list: [
    ['b-eye', 'Advanced Bright Eye Booster', 14999, 60], ['b-skin', 'Advanced Bright Skin Booster', 17999, 60], ['b-luhilo', 'MB Dual Clear with Luhilo', 29999, 60],
    ['b-snow', 'MB Dual Clear with L Snow', 32999, 60], ['b-rejuran', 'Rejuran I, S, H, HB', 32999, 60]] },
  { cat: 'PRP', short: 'PRP', who: ['reyes', 'carla'], med: 1, list: [['p-face', 'PRP Face Treatment', 15999, 60], ['p-undereye', 'PRP Undereye Treatment', 15999, 60], ['p-scalp', 'PRP Scalp Treatment', 17999, 60]] },
  { cat: 'Peels', short: 'Peel', who: ['reyes'], med: 1, list: [['hollywood', 'Hollywood Peel', 11999, 60], ['biorepeel', 'Biorepeel', 12999, 60]] },
  { cat: 'Injections', short: 'Injection', who: ['reyes'], med: 1, list: [
    ['pimple', 'Pimple Injection', 219, 30, { per: 'piece' }], ['keloid', 'Keloid Injection', 1999, 30, { from: 1, info: 'Raised scar treatment' }],
    ['sclero', 'Sclerotherapy', 2999, 45, { per: 'mL', info: 'Spider and varicose veins' }], ['dissolve', 'Dissolving', 6999, 45]] },
  { cat: 'Wart removal', short: 'Cautery', who: ['reyes'], med: 1, full: n => `${n} Wart Removal`, list: [
    ['w-face', 'Face Area', 1699, 30], ['w-neck', 'Neck Area', 1699, 30], ['w-hands', 'Hands Area', 1999, 30], ['w-feet', 'Feet Area', 1999, 30], ['w-chest', 'Chest Area', 2299, 30],
    ['w-both', 'Face and neck', 2499, 45], ['w-arms', 'Arms or Thighs', 2599, 45], ['w-abdomen', 'Abdomen', 2899, 45], ['w-back', 'Full Back', 3999, 60], ['w-private', 'Private Area', 3999, 45]] },
  { cat: 'Other', short: 'Other', who: ['reyes'], med: 1, list: [['hair', 'Hair Regrowth', 19999, 60], ['balance', 'Facial Balancing', 20999, 60]] },
];
// cat: which group it is in, item: the name inside that group, name: the name everywhere else. Every name is different, so a visit can be found back by it.
const SERVICES = MENU.flatMap(({ list, full, ...g }) => list.map(([id, item, price, len, more]) => ({ id, ...g, item, name: full ? full(item) : item, price, len, ...more })));
// Free with every year-end offer, and not sold on the menu, so it can only be booked from the card
SERVICES.push({ id: 'led', cat: '', short: 'LED', item: 'PDT LED Light Therapy', name: 'PDT LED Light Therapy', price: 0, len: 30, who: ['joy', 'lea'], gift: 1 });
const BYNAME = new Map(SERVICES.map(s => [s.name, s])), serviceOf = v => BYNAME.get(v.service), inDoctors = s => s.who.length === 1 && s.who[0] === 'reyes';

const PACKAGES = SERVICES.flatMap(s => [5, 10].filter(n => s['s' + n]).map(n => ({ id: `${s.id}-${n}`, name: `${s.name} package`, sid: s.id, total: n, months: n === 5 ? 6 : 12, price: s['s' + n] })));
// "End of Year Beauty Offers", 7 days, ₱4,999 each. The numbers are the ones on the menu (it has no 04, 06 or 07).
PACKAGES.push(...[[1, 'Pico Laser', 'pico', 10], [2, 'Carbon Black Doll', 'carbon', 10], [3, 'Diamond Peel', 'diamond', 5], [5, 'Ultraformer HIFU 7D + HIFU Vmax', 'h-face', 1], [8, 'Underarm & Upper Lip', 'd-underarm', 10, 'd-lip'], [9, 'Exilift Face', 'exilift', 6], [10, 'Exilis Body', 'exilis', 6]]
  .map(([n, item, sid, total, also]) => ({ id: 'offer' + n, offer: n, item, name: `${item} year-end offer`, sid, also, total, months: total > 6 ? 12 : 6, price: 4999, gift: { sid: 'led', total: 5 } })));
/* ---------- Checkout ---------- */
// Made up: the menu has no products
const PRODUCTS = [
  { id: 'sun', name: 'Sunscreen SPF 50', price: 850 }, { id: 'clean', name: 'Gentle cleanser', price: 620 },
  { id: 'moist', name: 'Moisturizer', price: 980 }, { id: 'vitc', name: 'Vitamin C serum', price: 1450 },
];
/* ---------- Patients ---------- */
const TODAY = '2026-12-29';
// name | birthday | patient since | heard about us | past visits: date service staff (pk = package session)
const PEOPLE = () => {
  const extra = {
    'Nina Robles': { packs: [['Diamond Peel year-end offer', 'diamond', 5, '2026-12-29', '2027-06-29', 4999], ['PDT LED Light Therapy', 'led', 5, '2026-12-29', '2027-06-29', 0]] },
    'Mika Soriano': { packs: [['Underarm Ice Diode package', 'd-underarm', 5, '2026-08-20', '2027-02-20', 4199]] },
    'Mariel Santos': { packs: [['Carbon Black Doll package', 'carbon', 5, '2026-07-10', '2027-01-10', 7199]] },
    'Liza Fernandez': { packs: [['Carbon Black Doll package', 'carbon', 5, '2026-06-15', '2026-12-15', 7199]] },
    'Tess Manalo': { packs: [['Exilift Face package', 'exilift', 5, '2026-10-01', '2027-04-01', 7999]] },
    'Benjie Uy': { packs: [['Full Legs Ice Diode package', 'd-legs', 5, '2026-09-10', '2027-03-10', 10999]], due: '2026-12-10' },
    'Cora Yap': { due: '2026-11-30' },
    'Camille Ocampo': { alert: true, clinical: { allergies: 'Lidocaine (numbing cream)', conditions: 'None reported', medicines: 'None', skin: 'Type IV, sensitive', notes: [['2026-11-24', 'Lea, checked by Dr. Reyes', 'Done without numbing cream. Slight redness, gone after 20 minutes.'], ['2026-09-02', 'Dr. Reyes', 'Rash after numbing cream during a patch test. Do not use lidocaine.']] } },
    'Marco Villanueva': { clinical: { allergies: 'None known', conditions: 'Mild acne', medicines: 'None', skin: 'Type III, oily', notes: [['2026-12-29', 'Dr. Reyes', 'First visit. Suggested a facial every four weeks and a review in two months.']] } },
    'Hazel Domingo': { alert: true, clinical: { allergies: 'None known', conditions: 'Cold sores in the past', medicines: 'Asked to bring a list', skin: 'Type III', notes: [['2026-11-15', 'Dr. Reyes', 'Ask about cold sores before every peel.']] } },
    'Kim Navarro': { unsigned: true }, 'Jun Mercado': { unsigned: true },
  };
  return `Andrea Lim|1988-04-12|2025-09|Referral|2026-06-20 b-skin carla;2025-12-18 b-skin carla
Bea Santiago|1995-08-03|2026-02|Instagram|2026-11-28 basic joy;2026-10-27 basic joy;2026-02-14 basic lea
Camille Ocampo|1992-01-25|2026-09|Facebook|2026-11-24 d-legs lea;2026-10-13 d-legs lea;2026-09-02 visit reyes
Dina Salazar|1984-11-30|2025-06|Referral|2026-12-02 b-eye carla;2026-08-29 b-eye carla
Ella Pascual|1999-05-17|2026-07|Google Maps|2026-12-01 acne joy;2026-10-30 acne joy
Grace Tolentino|1979-03-08|2025-04|Referral|2026-11-28 collagen joy;2026-10-24 collagen joy;2026-09-19 collagen lea
Hazel Domingo|1990-07-21|2026-04|Facebook|2026-11-15 pico lea;2026-09-06 pico lea
Jun Mercado|1986-10-02|2026-12|Walk-in|
Kim Navarro|2000-02-19|2026-12|Instagram|
Liza Fernandez|1983-06-11|2025-11|Referral|2026-12-09 basic joy;2026-09-22 carbon lea pk;2026-07-18 carbon lea pk
Marco Villanueva|1997-12-05|2026-12|Google Maps|
Maria Concepcion Bautista-Villafuerte|1971-09-14|2025-03|Referral|2026-11-18 carbon lea;2026-08-15 carbon lea
Mariel Santos|1994-04-27|2026-07|Facebook|2026-12-05 carbon lea pk;2026-10-31 carbon joy pk;2026-07-10 carbon joy pk
Mika Soriano|1998-01-09|2026-08|Instagram|2026-11-20 d-underarm lea pk;2026-10-02 d-underarm lea pk;2026-08-20 d-underarm lea pk
Nina Robles|1991-10-16|2026-10|Referral|2026-11-20 gold joy;2026-10-18 gold joy
Paolo Garcia|1989-02-28|2025-08|Walk-in|2026-12-01 diamond joy;2026-10-20 diamond joy;2026-08-11 diamond lea;2026-05-23 diamond joy;2026-03-07 diamond joy;2025-08-30 diamond joy
Rica Aquino|1996-06-24|2026-05|Facebook|2026-11-30 basic joy;2026-05-16 basic joy
Tess Manalo|1981-12-19|2026-10|Referral|2026-12-03 exilift carla pk;2026-11-19 exilift carla pk;2026-11-05 exilift carla pk;2026-10-15 exilift carla pk;2026-10-01 exilift carla pk
Trisha Mae Dela Cruz-Evangelista|1993-03-31|2026-06|Instagram|2026-10-14 d-underarm lea;2026-06-09 d-underarm lea
Benjie Uy|1987-07-07|2026-09|Referral|2026-11-10 d-legs carla pk;2026-09-10 d-legs lea pk
Cora Yap|1976-11-22|2025-10|Referral|2026-11-02 hydra lea;2026-09-28 hydra lea
Nora Quizon|1985-09-26|2026-12|Google Maps|2026-12-08 visit reyes`.split('\n').map((row, i) => {
    const [name, born, since, source, past] = row.split('|'), { packs = [], ...x } = extra[name] || {};
    return {
      id: 'p' + i, name, born, since, source, phone: `0917 000 ${String(101 + i * 7).padStart(4, '0')}`, signed: !x.unsigned, wa: !!past && i % 4 !== 1, offers: !!past && i % 4 !== 1 && i % 3 !== 1, due: x.due, alert: x.alert,
      clinical: x.clinical || (past ? { allergies: 'None known', conditions: 'None reported', medicines: 'None', skin: 'Type III', notes: [] } : null),
      packs: packs.map(([title, sid, total, bought, ends, price], k) => ({ id: `p${i}k${k}`, title, sid, total, bought, ends, price })),
      past: past ? past.split(';').map(v => { const [date, sid, who, pk] = v.split(' '); return { date, sid, who, pack: pk ? `p${i}k0` : '' }; }) : [],
    };
  });
};

const WEEK = people => {
  let n = 0;
  const make = (t, who, patient, sid, status = 'booked', pack = '') => book('w' + ++n, t, who, patient, sid, status, pack ? 'Uses one package session' : 'To pay on the day', { pack });
  const first = ['Ana', 'Bianca', 'Carlo', 'Dani', 'Erika', 'Faye', 'Gino', 'Hanna', 'Ivy', 'Jessa', 'Karl', 'Lara'], last = ['Abad', 'Belmonte', 'Cortez', 'Diaz'];
  const full = STAFF.flatMap((s, i) => first.map((f, h) => make(at(10 + h), s.id, `${f} ${last[(i + h) % 4]}`, ['carbon', 'd-arms', 'exilift', 'visit'][i]))); // 45 minutes and a 15 minute break: every hour is taken
  const near = [null,
    [make(at(10), 'joy', 'Mariel Santos', 'carbon', 'booked', 'p12k0'), make(at(10, 30), 'lea', 'Mika Soriano', 'd-underarm', 'unsure', 'p13k0'), make(at(13), 'carla', 'Tess Manalo', 'exilift'), make(at(14), 'joy', 'Ella Pascual', 'acne', 'unsure'), make(at(15), 'reyes', 'Kim Navarro', 'visit'), make(at(17), 'lea', 'Hazel Domingo', 'pico')],
    full, [], [],
    [make(at(11), 'joy', 'Liza Fernandez', 'basic'), make(at(13), 'lea', 'Trisha Mae Dela Cruz-Evangelista', 'd-underarm'), make(at(16), 'carla', 'Dina Salazar', 'b-eye')],
    [make(at(10), 'reyes', 'Marco Villanueva', 'visit'), make(at(12), 'joy', 'Bea Santiago', 'basic'), make(at(14), 'lea', 'Camille Ocampo', 'd-legs'), make(at(18), 'joy', 'Grace Tolentino', 'collagen')],
  ];
  // Every other day is filled by a fixed recipe, so it looks the same each time
  const dice = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const more = ['Enriquez', 'Flores', 'Galang', 'Hizon', 'Ilagan', 'Javier', 'Lazaro'], able = { joy: ['basic', 'diamond', 'gold', 'acne', 'signature', 'hydra', 'collagen'], lea: ['d-underarm', 'carbon', 'd-brazilian', 'pico', 'd-legs', 'd-lip', 'melasma'], carla: ['exilift', 'exilis', 'exilift', 'h-eye', 'exilis', 'b-eye'], reyes: ['visit', 'visit', 'visit', 'pimple', 'x-forehead', 'visit', 'w-face'] }, days = {};
  for (const i of SPAN) {
    if (!i) continue;
    if (i > 0 && near[i]) { days[i] = near[i]; continue; }
    const l = days[i] = []; if (DATES[i].shut) continue;
    STAFF.forEach((s, x) => {
      let t = OPEN + Math.floor(dice(i * 7 + x) * 5) * 15;
      const add = (name, sid, pack, z) => {
        const past = i < 0, gone = past && !pack && z !== undefined && dice(z + 3) < .07;
        const v = make(t, s.id, name, sid, past ? gone ? 'noshow' : 'done' : 'booked', pack); t += Math.max(Math.ceil((v.len + GAP) / 15) * 15, Math.ceil(v.len / 15) * 15 + Math.floor(dice(i * 5 + x + t) * 9) * 15);
        if (z !== undefined) v.phone = `0917 000 ${1000 + Math.floor(dice(z + 9) * 8999)}`;
        if (past && !gone) v.how = pack ? 'Package' : ['Cash', 'GCash', 'Card'][Math.floor(dice(t + i) * 3)];
        if (v.t + v.len <= CLOSE && !(v.short === 'Laser' && l.some(b => b.short === 'Laser' && v.t < b.t + b.len && b.t < v.t + v.len))) l.push(v); // there is one laser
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
    if (dice(i * 2 + 1) > .8) { const l1 = PACKAGES.filter(p => !p.offer); add(9, 'pack', l1[Math.floor(dice(i * 7) * l1.length)]); } // the offers are new this week
  }
  people.forEach(p => p.packs.filter(k => k.price).forEach(k => { const i = SPAN.find(i => DATES[i].iso === k.bought); if (i < 0) (out[i] ||= []).push({ id: k.id, t: OPEN + 45, patient: p.name, kind: 'pack', name: k.title, price: k.price, how: 'Card' }); }));
  return out;
};

// Fills in what the sample visits do not say themselves: how the patient booked, and how long the treatment really took.
// The same name or visit always gets the same answer, so the reports do not change by themselves.
const dice1 = text => { let h = 7; for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 9973; const x = Math.sin(h * 12.9898) * 43758.5453; return x - Math.floor(x); };
const fillIn = (v, people) => {
  const r = dice1(v.id + v.patient);
  v.from ||= people.find(p => p.name === v.patient)?.source || SOURCES[[.22, .5, .74, .9, 1].findIndex(x => dice1(v.patient) < x)];
  if (['done', 'unbilled'].includes(v.status) && !v.took) { v.began = v.t + Math.floor(r * 6); v.took = Math.round(v.len * (.84 + dice1(v.patient + v.id) * .36)); }
};
// A made-up transfer slip, so there is a photo to look at
const SLIP = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="560" font-family="Arial,sans-serif" fill="#3B332B"><rect width="360" height="560" fill="#F1ECE5"/><rect x="24" y="24" width="312" height="512" rx="22" fill="#fff"/><circle cx="180" cy="98" r="32" fill="#3E7352"/><path d="M166 98l10 11 19-22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><g text-anchor="middle"><text x="180" y="166" font-size="17" fill="#6B6259">Money sent</text><text x="180" y="212" font-size="38" font-weight="700">₱1,000.00</text></g><path d="M48 244h264M48 456h264" stroke="#E4DDD4" stroke-width="2"/><g font-size="16" fill="#6B6259"><text x="48" y="284">To</text><text x="48" y="328">From</text><text x="48" y="372">Date</text><text x="48" y="416">Reference</text></g><g font-size="16" font-weight="700" text-anchor="end"><text x="312" y="284">Max Beaut Alabang</text><text x="312" y="328">Camille O.</text><text x="312" y="372">29 Dec 2026, 12:38 PM</text><text x="312" y="416">9000 152 4821</text></g><text x="180" y="494" font-size="16" text-anchor="middle" fill="#8A5A24">Practice slip, not a real payment</text></svg>`);
