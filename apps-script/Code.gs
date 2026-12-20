/**
 * MOONZ — Apps Script backend (Phase 4 → 15)
 * Sheets = DB. Apps Script = the only gateway. Deploy as Web App:
 *   Execute as: Me  |  Who has access: Anyone
 * Client calls: fetch(URL, {method:'POST', body: JSON.stringify({action, ...})})
 * (send as text/plain — no custom headers — to avoid CORS preflight)
 */

const CFG = {
  SHEET_ID: '1A-Gp1eWc_2dZCA--qMneeKRFuRzsUqK0UhC0euwofB4',
  SEED_ADMIN_PHONE: '01030764766',
  SEED_ADMIN_PASS: '12345678',     // must be changed on first login
  SEED_ADMIN_NAME: 'Admin',
  PHONE_LEN: 11,
  PW_MIN: 6,
  TOKEN_DAYS: 30,
  IMG_FOLDER_ID: '13lDvS027p92lnXDm-XJCWDmagrhLOPtD',   // public Drive folder for product/avatar/slider images
  IMG_MAX_BYTES: 520 * 1024,                            // client compresses to 500KB; small tolerance here
  PRIVACY_SHEET_ID: '1WfR0LtwUAkvDGQuI8WrKagkztQdFsklKpywrziFJMEw',   // A1 = Arabic policy, B1 = English policy
  IMG_KINDS: ['avatar', 'product', 'category', 'slider', 'ad']
};

/* ---------- Sheet structure ---------- */
const SCHEMA = {
  Users: ['id', 'name', 'passHash', 'role', 'avatarUrl', 'address', 'lat', 'lng', 'mustChange', 'createdAt'],
  ResetCodes: ['phone', 'code', 'used', 'createdAt'],
  Categories: ['id', 'nameAr', 'nameEn', 'covers', 'order', 'updatedAt'],
  Products: ['id', 'catId', 'nameAr', 'nameEn', 'descAr', 'descEn', 'dims', 'weight', 'price', 'colors', 'images', 'threads', 'accessories', 'bestSeller', 'active', 'updatedAt'],
  Materials_Threads: ['id', 'type', 'spoolPrice', 'color', 'weight'],
  Materials_Accessories: ['id', 'name', 'price'],
  Orders: ['id', 'userId', 'items', 'subtotal', 'shipping', 'total', 'cost', 'profit', 'status', 'createdAt'],
  Slider: ['id', 'imageUrl', 'link', 'order', 'updatedAt'],
  Ads: ['id', 'textAr', 'textEn', 'active', 'createdAt'],
  Notifications: ['id', 'toUser', 'title', 'body', 'read', 'createdAt'],
  Inquiries: ['id', 'userId', 'msg', 'reply', 'createdAt'],
  Settings: ['key', 'value']
};
const ORDER_STATUSES = ['new', 'processing', 'shipped', 'delivered', 'cancelled'];
const STATUS_TXT = { new: ['تم استلام طلبك', 'Order received'], processing: ['طلبك قيد التجهيز', 'Your order is being prepared'], shipped: ['طلبك اتشحن', 'Your order has been shipped'],
  delivered: ['تم تسليم طلبك', 'Your order was delivered'], cancelled: ['تم إلغاء طلبك', 'Your order was cancelled'] };
const SETTINGS_SEED = [['whatsapp', ''], ['shippingFee', '0'], ['version', '1']];

/**
 * RUN ONCE from the editor (Run > setup): creates tabs, headers, seeds admin + settings,
 * and generates the token secret.
 */
function setup() {
  const ss = SpreadsheetApp.openById(CFG.SHEET_ID);
  Object.keys(SCHEMA).forEach(name => {
    let sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const cols = SCHEMA[name];
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  // phone numbers must stay text (leading 0)
  ss.getSheetByName('Users').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('ResetCodes').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('Orders').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Notifications').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Inquiries').getRange('B:B').setNumberFormat('@');

  const st = ss.getSheetByName('Settings');
  if (st.getLastRow() < 2) st.getRange(2, 1, SETTINGS_SEED.length, 2).setValues(SETTINGS_SEED);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());

  if (!findUser_(CFG.SEED_ADMIN_PHONE)) {
    addRow_('Users', {
      id: CFG.SEED_ADMIN_PHONE, name: CFG.SEED_ADMIN_NAME, passHash: hashPw_(CFG.SEED_ADMIN_PASS),
      role: 'admin', avatarUrl: '', address: '', lat: '', lng: '', mustChange: true, createdAt: new Date().toISOString()
    });
  }
  const dflt = ss.getSheetByName('Sheet1');
  if (dflt && ss.getSheets().length > 1 && dflt.getLastRow() === 0) ss.deleteSheet(dflt);
  Logger.log('Moonz setup done.');
}

/**
 * RUN ONCE from the editor (Run > authorizeDrive) after pasting Phase 6, so Google asks for the Drive permission.
 */
function authorizeDrive() {
  Logger.log('Drive folder: ' + DriveApp.getFolderById(CFG.IMG_FOLDER_ID).getName());
}

/* ---------- HTTP entry ---------- */
function doGet() { return json_({ ok: true, app: 'Moonz API', time: new Date().toISOString() }); }

function doPost(e) {
  let req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'bad_json' }); }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const fn = ACTIONS[req.action];
    if (!fn) return json_({ ok: false, error: 'unknown_action' });
    return json_({ ok: true, data: fn(req) });
  } catch (err) {
    const code = (err && err.code) || 'server_error';
    if (!err.code) console.error(err && err.stack || err);
    return json_({ ok: false, error: code });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* ---------- Actions ---------- */
const ACTIONS = {
  ping: () => ({ pong: true }),

  // Phase 7. Public: everything the Home screen needs in ONE call.
  // Client sends its cached version `v`; if it still matches Settings.version we answer { same:true } (nothing to download).
  catalog(r) {
    const v = String(getSetting_('version') || '1');
    if (r.v && String(r.v) === v) return { v: v, same: true };
    const on = x => !(x === false || String(x).toUpperCase() === 'FALSE');   // blank = on
    const yes = x => x === true || String(x).toUpperCase() === 'TRUE';
    const ads = readAll_('Ads').filter(a => on(a.active) && (a.textAr || a.textEn))
      .map(a => ({ id: String(a.id), textAr: String(a.textAr || ''), textEn: String(a.textEn || '') }));
    const slider = readAll_('Slider').filter(x => x.imageUrl)
      .map(x => ({ id: String(x.id), imageUrl: String(x.imageUrl), link: String(x.link || ''), order: Number(x.order) || 0 }))
      .sort((a, b) => a.order - b.order);
    const categories = readAll_('Categories').filter(c => c.nameAr || c.nameEn)
      .map(c => ({ id: String(c.id), nameAr: String(c.nameAr || ''), nameEn: String(c.nameEn || ''), covers: list_(c.covers), order: Number(c.order) || 0 }))
      .sort((a, b) => a.order - b.order);
    // light product list (names/prices/first image) — used for instant search suggestions; Phase 8/9 extend it
    const products = readAll_('Products').filter(p => on(p.active) && (p.nameAr || p.nameEn))
      .map(p => ({ id: String(p.id), catId: String(p.catId), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''),
        price: Number(p.price) || 0, colors: list_(p.colors), image: list_(p.images)[0] || '', images: list_(p.images).slice(0, 4), bestSeller: yes(p.bestSeller),
        descAr: String(p.descAr || ''), descEn: String(p.descEn || ''), dims: String(p.dims || ''), weight: String(p.weight === undefined ? '' : p.weight) }));
    return { v: v, ads: ads, slider: slider, categories: categories, products: products };
  },

  // Public: only what the client needs before login (WhatsApp number for the forgot-password message).
  settings() {
    const m = {};
    readAll_('Settings').forEach(r => m[r.key] = String(r.value));
    return { whatsapp: m.whatsapp || '', shippingFee: Number(m.shippingFee || 0) };
  },

  // Admin only: generates a one-time reset code for a customer (valid 24h, shown once).
  adminResetCode(r) {
    auth_(r, 'admin');
    const phone = normPhone_(r.phone);
    const u = findUser_(phone);
    if (!u) throw E_('user_not_found');
    readAll_('ResetCodes').forEach(c => {
      if (String(c.phone) === phone && !(c.used === true || c.used === 'TRUE')) updateRow_('ResetCodes', c._row, { used: true });
    });
    const code = String(Math.floor(10000000 + Math.random() * 90000000));
    addRow_('ResetCodes', { phone: phone, code: sha256_(phone + ':' + code), used: false, createdAt: new Date().toISOString() });
    return { code: code, name: u.name };
  },

  // Phase 12 (admin). Customers list / edit / delete, add admin, WhatsApp number + shipping fee.
  adminUsers(r) {
    auth_(r, 'admin');
    return { users: readAll_('Users').map(u => ({ id: String(u.id), name: String(u.name), role: String(u.role), avatarUrl: String(u.avatarUrl || ''),
      address: String(u.address || ''), createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt || '') }))
      .sort((a, b) => (a.role === b.role ? 0 : a.role === 'admin' ? -1 : 1) || String(b.createdAt).localeCompare(String(a.createdAt))) };
  },
  // Edit name / phone (the phone is the ID, so linked rows are moved too) / address. Changing your OWN phone is blocked (your token is tied to it).
  adminSaveUser(r) {
    const me = auth_(r, 'admin');
    const u = findUser_(normPhone_(r.id));
    if (!u) throw E_('user_not_found');
    const name = String(r.name || '').trim();
    const phone = normPhone_(r.phone || u.id);
    if (name.length < 2) throw E_('name_invalid');
    if (!phoneOk_(phone)) throw E_('phone_invalid');
    const byName = findUserByName_(name);
    if (byName && String(byName.id) !== String(u.id)) throw E_('name_taken');
    const patch = { name: name, address: String(r.address || '').trim() };
    if (phone !== String(u.id)) {
      if (String(u.id) === String(me.id)) throw E_('forbidden');
      if (findUser_(phone)) throw E_('phone_taken');
      patch.id = phone;
      [['Orders', 'userId'], ['Notifications', 'toUser'], ['Inquiries', 'userId'], ['ResetCodes', 'phone']].forEach(x =>
        readAll_(x[0]).forEach(row => { if (String(row[x[1]]) === String(u.id)) { const pt = {}; pt[x[1]] = phone; updateRow_(x[0], row._row, pt); } }));
    }
    updateRow_('Users', u._row, patch);
    const o = Object.assign({}, u, patch);
    return { user: { id: String(o.id), name: o.name, role: String(o.role), avatarUrl: String(o.avatarUrl || ''), address: String(o.address || ''),
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '') } };
  },
  // No admin can delete an admin. Orders stay (history); reset codes of that phone are removed.
  adminDeleteUser(r) {
    auth_(r, 'admin');
    const u = findUser_(normPhone_(r.id));
    if (!u) throw E_('user_not_found');
    if (u.role === 'admin') throw E_('forbidden');
    const codes = readAll_('ResetCodes').filter(c => String(c.phone) === String(u.id)).map(c => c._row).sort((a, b) => b - a);
    codes.forEach(row => sheet_('ResetCodes').deleteRow(row));
    sheet_('Users').deleteRow(u._row);
    return { deleted: true };
  },
  // The new admin must change the password on first login (same rule as the seed admin).
  adminAddAdmin(r) {
    auth_(r, 'admin');
    const name = String(r.name || '').trim(), phone = normPhone_(r.phone), pw = normPw_(r.password);
    if (name.length < 2) throw E_('name_invalid');
    if (!phoneOk_(phone)) throw E_('phone_invalid');
    if (pw.length < CFG.PW_MIN) throw E_('password_short');
    if (findUser_(phone)) throw E_('phone_taken');
    if (findUserByName_(name)) throw E_('name_taken');
    const u = { id: phone, name: name, passHash: hashPw_(pw), role: 'admin', avatarUrl: '', address: '', lat: '', lng: '', mustChange: true, createdAt: new Date().toISOString() };
    addRow_('Users', u);
    return { user: { id: phone, name: name, role: 'admin', avatarUrl: '', address: '', createdAt: u.createdAt } };
  },
  adminSaveSettings(r) {
    auth_(r, 'admin');
    const wa = String(r.whatsapp || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    const fee = Number(r.shippingFee);
    if (wa && (wa.length < 10 || wa.length > 15)) throw E_('whatsapp_invalid');
    if (!(fee >= 0)) throw E_('missing_fields');
    setSetting_('whatsapp', wa);
    setSetting_('shippingFee', String(fee));
    return { whatsapp: wa, shippingFee: fee };
  },

  // Phase 13 (admin). Slider · Ads (+ announcement to all customers) · Inquiries (+ reply that lands as a notification).
  // Announcements are ONE row in Notifications with toUser='*' (everyone); the client tracks "read" for those locally (Phase 15).
  adminSlider(r) {
    auth_(r, 'admin');
    return { items: readAll_('Slider').map(clean_).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)) };
  },
  saveSlider(r) {
    auth_(r, 'admin');
    const img = String(r.imageUrl || '');
    if (!/^https:\/\/drive\.google\.com\//.test(img)) throw E_('missing_fields');
    const item = upsert_('Slider', r.id, { imageUrl: img, link: String(r.link || '').trim().slice(0, 300), order: Number(r.order) || 0, updatedAt: new Date().toISOString() });
    bumpVersion_();
    return { item: clean_(item) };
  },
  deleteSlider(r) { auth_(r, 'admin'); const d = del_('Slider', r.id); bumpVersion_(); return d; },

  adminAds(r) {
    auth_(r, 'admin');
    return { items: readAll_('Ads').map(clean_).map(a => Object.assign(a, { active: !(a.active === false || String(a.active).toUpperCase() === 'FALSE') })).reverse() };
  },
  saveAd(r) {
    auth_(r, 'admin');
    const textAr = String(r.textAr || '').trim().slice(0, 120), textEn = String(r.textEn || '').trim().slice(0, 120);
    if (!textAr && !textEn) throw E_('missing_fields');
    const patch = { textAr: textAr, textEn: textEn, active: r.active !== false };
    if (!r.id) patch.createdAt = new Date().toISOString();
    const item = upsert_('Ads', r.id, patch);
    bumpVersion_();
    return { item: clean_(item) };
  },
  deleteAd(r) { auth_(r, 'admin'); const d = del_('Ads', r.id); bumpVersion_(); return d; },
  sendAnnouncement(r) {
    auth_(r, 'admin');
    const title = String(r.title || '').trim().slice(0, 60), body = String(r.body || '').trim().slice(0, 300);
    if (!title || !body) throw E_('missing_fields');
    addRow_('Notifications', { id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), toUser: '*', title: title, body: body, read: false, createdAt: new Date().toISOString() });
    return { sent: true };
  },

  adminInquiries(r) {
    auth_(r, 'admin');
    const names = {}; readAll_('Users').forEach(u => names[String(u.id)] = String(u.name));
    return { items: readAll_('Inquiries').map(clean_).map(q => Object.assign(q, { userId: String(q.userId), name: names[String(q.userId)] || String(q.userId) }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) };
  },
  // Saves the reply and drops a private notification for that customer (shown in her bell, Phase 15).
  replyInquiry(r) {
    auth_(r, 'admin');
    const reply = String(r.reply || '').trim().slice(0, 1000);
    if (!reply) throw E_('missing_fields');
    const q = readAll_('Inquiries').find(x => String(x.id) === String(r.id));
    if (!q) throw E_('not_found');
    updateRow_('Inquiries', q._row, { reply: reply });
    addRow_('Notifications', { id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), toUser: String(q.userId), title: 'رد على استفسارك · Reply to your inquiry', body: reply, read: false, createdAt: new Date().toISOString() });
    return { item: clean_(Object.assign({}, q, { reply: reply })) };
  },

  // Public: customer enters the code from the admin + a new password. Logs them in on success.
  resetPassword(r) {
    const phone = normPhone_(r.phone);
    const code = String(r.code || '').replace(/\D/g, '');
    const pw = normPw_(r.newPassword);
    if (!phoneOk_(phone)) throw E_('phone_invalid');
    if (pw.length < CFG.PW_MIN) throw E_('password_short');
    const cache = CacheService.getScriptCache(), key = 'rs_' + phone;
    const tries = Number(cache.get(key) || 0);
    if (tries >= 5) throw E_('too_many_attempts');
    const u = findUser_(phone);
    const h = sha256_(phone + ':' + code);
    const now = Date.now();
    const rec = readAll_('ResetCodes').reverse().find(c => String(c.phone) === phone && c.code === h &&
      !(c.used === true || c.used === 'TRUE') && now - new Date(c.createdAt).getTime() < 864e5);
    if (!u || !rec) { cache.put(key, String(tries + 1), 3600); throw E_('bad_code'); }
    updateRow_('ResetCodes', rec._row, { used: true });
    updateRow_('Users', u._row, { passHash: hashPw_(pw), mustChange: false });
    cache.remove(key);
    return { token: makeToken_(u), user: publicUser_(Object.assign({}, u, { mustChange: false })) };
  },

  register(r) {
    const name = String(r.name || '').trim();
    const phone = normPhone_(r.phone);
    const pw = normPw_(r.password);
    if (name.length < 2) throw E_('name_invalid');
    if (!nameOk_(name)) throw E_('name_two');
    if (!phoneOk_(phone)) throw E_('phone_invalid');
    if (pw.length < CFG.PW_MIN) throw E_('password_short');
    if (findUser_(phone)) throw E_('phone_taken');
    if (findUserByName_(name)) throw E_('name_taken');
    const u = {
      id: phone, name: name, passHash: hashPw_(pw), role: 'customer', avatarUrl: '',
      address: String(r.address || ''), lat: r.lat || '', lng: r.lng || '', mustChange: false,
      createdAt: new Date().toISOString()
    };
    addRow_('Users', u);
    return { token: makeToken_(u), user: publicUser_(u) };
  },

  login(r) {
    const id = String(r.id || '').trim();       // name OR phone
    const pw = normPw_(r.password);
    if (!id || !pw) throw E_('missing_fields');
    const u = findUser_(normPhone_(id)) || findUserByName_(id);
    if (!u || !verifyPw_(pw, u.passHash)) throw E_('bad_credentials');
    return { token: makeToken_(u), user: publicUser_(u) };
  },

  me(r) { return { user: publicUser_(auth_(r)) }; },

  // Phase 6. Any logged-in user may upload an avatar (and it is saved on their row); every other kind is admin only.
  // req: { token, kind, mime:'image/jpeg'|'image/png'|'image/webp', data:<base64 without prefix> } -> { id, url }
  uploadImage(r) {
    const kind = String(r.kind || '');
    if (CFG.IMG_KINDS.indexOf(kind) < 0) throw E_('image_invalid');
    const u = kind === 'avatar' ? auth_(r) : auth_(r, 'admin');
    const mime = String(r.mime || 'image/jpeg');
    if (!/^image\/(jpeg|png|webp)$/.test(mime) || !r.data) throw E_('image_invalid');
    let bytes;
    try { bytes = Utilities.base64Decode(String(r.data)); } catch (e) { throw E_('image_invalid'); }
    if (bytes.length > CFG.IMG_MAX_BYTES) throw E_('image_too_big');
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const name = kind + '_' + u.id + '_' + Date.now() + '.' + ext;
    const file = DriveApp.getFolderById(CFG.IMG_FOLDER_ID).createFile(Utilities.newBlob(bytes, mime, name));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const id = file.getId();
    const url = 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000';
    if (kind === 'avatar') updateRow_('Users', u._row, { avatarUrl: url });
    return { id: id, url: url };
  },

  // Phase 10. Customer or guest places an order. Prices/shipping are computed HERE from the sheet (never trusted from the client).
  // Guest (no token): also registers the account from name/phone/password (same unique rules as `register`).
  // req: { token?, items:[{id,color,qty}], name?, phone?, password?, address, lat?, lng? } -> { order, whatsapp, token?, user? }
  createOrder(r) {
    const items = Array.isArray(r.items) ? r.items : [];
    if (!items.length || items.length > 60) throw E_('cart_empty');
    const on = x => !(x === false || String(x).toUpperCase() === 'FALSE');
    const prods = {};
    readAll_('Products').forEach(p => { if (on(p.active)) prods[String(p.id)] = p; });
    const TM = {}, AM = {};
    readAll_('Materials_Threads').forEach(x => TM[String(x.id)] = x); readAll_('Materials_Accessories').forEach(x => AM[String(x.id)] = x);
    let sub = 0, cost = 0;
    const lines = items.map(i => {
      const p = prods[String(i.id)], qty = Math.max(1, Math.min(99, Math.floor(Number(i.qty) || 0)));
      if (!p || !qty) throw E_('product_missing');
      const price = Number(p.price) || 0;
      sub += price * qty; cost += costOf_(p, TM, AM) * qty;
      return { id: String(p.id), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''), color: String(i.color || '').slice(0, 40), qty: qty, price: price };
    });
    const address = String(r.address || '').trim().slice(0, 300);
    if (address.length < 4) throw E_('missing_fields');
    let out = {}, u;
    if (r.token) { u = auth_(r); }
    else {
      const d = ACTIONS.register({ name: r.name, phone: r.phone, password: r.password, address: address, lat: r.lat, lng: r.lng });
      u = findUser_(normPhone_(r.phone));
      out.token = d.token; out.user = d.user;
    }
    const lat = isFinite(Number(r.lat)) && r.lat !== null && r.lat !== '' ? Number(r.lat) : '', lng = isFinite(Number(r.lng)) && r.lng !== null && r.lng !== '' ? Number(r.lng) : '';
    updateRow_('Users', u._row, { address: address, lat: lat, lng: lng });
    const ship = Number(getSetting_('shippingFee')) || 0;
    const id = 'M' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyMMdd') + '-' + Math.floor(1000 + Math.random() * 9000);
    cost = Math.round(cost * 100) / 100;   // material cost at order time (frozen, so later price changes do not rewrite history)
    addRow_('Orders', { id: id, userId: u.id, items: JSON.stringify(lines), subtotal: sub, shipping: ship, total: sub + ship,
      cost: cost, profit: Math.round((sub - cost) * 100) / 100, status: 'new', createdAt: new Date().toISOString() });
    out.order = { id: id, items: lines, subtotal: sub, shipping: ship, total: sub + ship };
    out.whatsapp = String(getSetting_('whatsapp') || '');
    return out;
  },

  // Phase 11a (admin only). Materials + categories. Content changes bump the catalog version so client caches refresh.
  adminMaterials(r) {
    auth_(r, 'admin');
    return { threads: readAll_('Materials_Threads').map(clean_), accessories: readAll_('Materials_Accessories').map(clean_) };
  },
  saveThread(r) {
    auth_(r, 'admin');
    const type = String(r.type || '').trim(), sp = Number(r.spoolPrice), w = Number(r.weight);
    if (!type || !(sp >= 0) || !(w > 0)) throw E_('missing_fields');
    return { item: clean_(upsert_('Materials_Threads', r.id, { type: type, spoolPrice: sp, color: String(r.color || '').trim(), weight: w })) };
  },
  deleteThread(r) { auth_(r, 'admin'); return del_('Materials_Threads', r.id); },
  saveAccessory(r) {
    auth_(r, 'admin');
    const name = String(r.name || '').trim(), price = Number(r.price);
    if (!name || !(price >= 0)) throw E_('missing_fields');
    return { item: clean_(upsert_('Materials_Accessories', r.id, { name: name, price: price })) };
  },
  deleteAccessory(r) { auth_(r, 'admin'); return del_('Materials_Accessories', r.id); },
  saveCategory(r) {
    auth_(r, 'admin');
    const nameAr = String(r.nameAr || '').trim(), nameEn = String(r.nameEn || '').trim();
    if (!nameAr && !nameEn) throw E_('missing_fields');
    const covers = (Array.isArray(r.covers) ? r.covers : []).map(String).filter(u => /^https:\/\/drive\.google\.com\//.test(u)).slice(0, 4);
    const item = upsert_('Categories', r.id, { nameAr: nameAr, nameEn: nameEn, covers: JSON.stringify(covers), order: Number(r.order) || 0, updatedAt: new Date().toISOString() });
    bumpVersion_();
    return { item: clean_(item) };
  },
  deleteCategory(r) {
    auth_(r, 'admin');
    if (readAll_('Products').some(p => String(p.catId) === String(r.id))) throw E_('cat_not_empty');
    const d = del_('Categories', r.id); bumpVersion_(); return d;
  },

  // Phase 11b (admin). Full product list of one category (incl. cancelled ones) + create/update.
  adminProducts(r) {
    auth_(r, 'admin');
    const yes = x => x === true || String(x).toUpperCase() === 'TRUE';
    const items = readAll_('Products').filter(p => String(p.catId) === String(r.catId)).map(p => ({
      id: String(p.id), catId: String(p.catId), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''), descAr: String(p.descAr || ''), descEn: String(p.descEn || ''),
      dims: String(p.dims || ''), weight: p.weight === '' ? '' : Number(p.weight) || String(p.weight), price: Number(p.price) || 0,
      colors: list_(p.colors), images: list_(p.images), threads: list_(p.threads), accessories: list_(p.accessories).map(String),
      bestSeller: yes(p.bestSeller), active: !(p.active === false || String(p.active).toUpperCase() === 'FALSE') }));
    return { items: items };
  },
  saveProduct(r) {
    auth_(r, 'admin');
    const nameAr = String(r.nameAr || '').trim(), price = Number(r.price);
    if (!nameAr || !(price >= 0)) throw E_('missing_fields');
    if (!readAll_('Categories').some(c => String(c.id) === String(r.catId))) throw E_('not_found');
    const str = (v, n) => String(v === undefined || v === null ? '' : v).trim().slice(0, n);
    const images = (Array.isArray(r.images) ? r.images : []).map(String).filter(u => /^https:\/\/drive\.google\.com\//.test(u)).slice(0, 4);
    const colors = (Array.isArray(r.colors) ? r.colors : []).map(c => str(c, 40)).filter(Boolean).slice(0, 20);
    const T = {}, A = {};
    readAll_('Materials_Threads').forEach(x => T[String(x.id)] = 1); readAll_('Materials_Accessories').forEach(x => A[String(x.id)] = 1);
    const threads = (Array.isArray(r.threads) ? r.threads : []).filter(x => x && T[String(x.id)] && Number(x.g) > 0).map(x => ({ id: String(x.id), g: Number(x.g) }));
    const accessories = (Array.isArray(r.accessories) ? r.accessories : []).map(String).filter(id => A[id]);
    const item = upsert_('Products', r.id, { catId: String(r.catId), nameAr: nameAr, nameEn: str(r.nameEn, 80), descAr: str(r.descAr, 600), descEn: str(r.descEn, 600),
      dims: str(r.dims, 80), weight: r.weight === '' || r.weight === null || r.weight === undefined ? '' : Number(r.weight) || 0, price: price,
      colors: JSON.stringify(colors), images: JSON.stringify(images), threads: JSON.stringify(threads), accessories: JSON.stringify(accessories),
      bestSeller: r.bestSeller === true, active: r.active !== false, updatedAt: new Date().toISOString() });
    bumpVersion_();
    return { id: item.id };
  },

  // Phase 14 (admin). Compact order list for the accounts screen; the client sums per month / week.
  // Orders created before material costs existed (cost = 0) get an ESTIMATED cost from the current materials (est = 1).
  adminAccounts(r) {
    auth_(r, 'admin');
    const prods = {}, TM = {}, AM = {};
    readAll_('Products').forEach(p => prods[String(p.id)] = p);
    readAll_('Materials_Threads').forEach(x => TM[String(x.id)] = x); readAll_('Materials_Accessories').forEach(x => AM[String(x.id)] = x);
    const orders = readAll_('Orders').map(o => {
      const sub = Number(o.subtotal) || 0, ship = Number(o.shipping) || 0;
      let cost = Number(o.cost) || 0, est = 0;
      if (!cost) {
        try {
          let c = 0;
          JSON.parse(String(o.items || '[]')).forEach(i => { const p = prods[String(i.id)]; if (p) c += costOf_(p, TM, AM) * (Number(i.qty) || 0); });
          if (c > 0) { cost = Math.round(c * 100) / 100; est = 1; }
        } catch (e) { /* bad items JSON: keep cost 0 */ }
      }
      const t = o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '');
      return { id: String(o.id), t: t, sub: sub, ship: ship, cost: cost, profit: Math.round((sub - cost) * 100) / 100, st: String(o.status || 'new'), est: est };
    }).filter(o => o.t);
    return { orders: orders };
  },

  // Orders screen (admin). Full order list with the customer's contact data; the client filters by status.
  adminOrders(r) {
    auth_(r, 'admin');
    const U = {}; readAll_('Users').forEach(u => U[String(u.id)] = u);
    const items = readAll_('Orders').map(o => {
      let its = []; try { its = JSON.parse(String(o.items || '[]')); } catch (e) { /* keep [] */ }
      const u = U[String(o.userId)] || {};
      return { id: String(o.id), userId: String(o.userId), name: String(u.name || o.userId), address: String(u.address || ''), lat: u.lat === '' || u.lat === undefined ? '' : Number(u.lat) || '', lng: u.lng === '' || u.lng === undefined ? '' : Number(u.lng) || '',
        items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, cost: Number(o.cost) || 0, profit: Number(o.profit) || 0,
        status: String(o.status || 'new'), createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '') };
    }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 300);
    return { items: items };
  },
  // Changes the status and drops a private notification for the customer (shown in her bell).
  setOrderStatus(r) {
    auth_(r, 'admin');
    const st = String(r.status || '');
    if (ORDER_STATUSES.indexOf(st) < 0) throw E_('missing_fields');
    const o = readAll_('Orders').find(x => String(x.id) === String(r.id));
    if (!o) throw E_('not_found');
    if (String(o.status || 'new') !== st) {
      updateRow_('Orders', o._row, { status: st });
      const L = STATUS_TXT[st];
      addRow_('Notifications', { id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), toUser: String(o.userId), title: 'تحديث طلبك · Order update',
        body: L[0] + ' · ' + L[1] + '\n#' + o.id, read: false, createdAt: new Date().toISOString() });
    }
    return { id: String(o.id), status: st };
  },

  // Phase 15 (signed-in customer / admin). Own profile, own orders, notifications, inquiries; public privacy text.
  updateProfile(r) {
    const u = auth_(r);
    const name = String(r.name || '').trim();
    if (name.length < 2) throw E_('name_invalid');
    if (name !== String(u.name) && !nameOk_(name)) throw E_('name_two');     // old single-word names may stay as they are
    const byName = findUserByName_(name);
    if (byName && String(byName.id) !== String(u.id)) throw E_('name_taken');
    const address = String(r.address || '').trim().slice(0, 300);
    updateRow_('Users', u._row, { name: name, address: address });
    return { user: publicUser_(Object.assign({}, u, { name: name, address: address })) };
  },
  // Customers only. Orders stay (store history); the person's reset codes, notifications and inquiries are removed.
  deleteMyAccount(r) {
    const u = auth_(r);
    if (u.role === 'admin') throw E_('forbidden');
    if (!verifyPw_(normPw_(r.password), u.passHash)) throw E_('bad_credentials');
    deleteRows_('ResetCodes', 'phone', u.id); deleteRows_('Notifications', 'toUser', u.id); deleteRows_('Inquiries', 'userId', u.id);
    sheet_('Users').deleteRow(u._row);
    return { deleted: true };
  },
  privacy() {
    const sh = SpreadsheetApp.openById(CFG.PRIVACY_SHEET_ID).getSheets()[0];
    return { ar: String(sh.getRange('A1').getValue() || ''), en: String(sh.getRange('B1').getValue() || '') };
  },
  sendInquiry(r) {
    const u = auth_(r);
    const msg = String(r.msg || '').trim().slice(0, 1000);
    if (msg.length < 3) throw E_('missing_fields');
    const since = Date.now() - 864e5;
    if (readAll_('Inquiries').filter(q => String(q.userId) === String(u.id) && new Date(q.createdAt).getTime() > since).length >= 10) throw E_('too_many_attempts');
    addRow_('Inquiries', { id: 'q' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), userId: u.id, msg: msg, reply: '', createdAt: new Date().toISOString() });
    return { sent: true };
  },
  myNotifications(r) {
    const u = auth_(r);
    const items = readAll_('Notifications').filter(n => String(n.toUser) === '*' || String(n.toUser) === String(u.id)).map(n => ({
      id: String(n.id), toUser: String(n.toUser), title: String(n.title || ''), body: String(n.body || ''),
      read: n.read === true || String(n.read).toUpperCase() === 'TRUE', createdAt: n.createdAt instanceof Date ? n.createdAt.toISOString() : String(n.createdAt || '') }));
    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { items: items.slice(0, 50) };
  },
  readNotifications(r) {
    const u = auth_(r);
    const ids = {}; (Array.isArray(r.ids) ? r.ids : []).slice(0, 100).forEach(i => ids[String(i)] = 1);
    readAll_('Notifications').forEach(n => { if (ids[String(n.id)] && String(n.toUser) === String(u.id)) updateRow_('Notifications', n._row, { read: true }); });
    return { ok: true };
  },
  myOrders(r) {
    const u = auth_(r);
    const items = readAll_('Orders').filter(o => String(o.userId) === String(u.id)).map(o => {
      let its = []; try { its = JSON.parse(String(o.items || '[]')); } catch (e) { /* keep [] */ }
      return { id: String(o.id), items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, status: String(o.status || 'new'),
        createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '') };
    });
    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { items: items.slice(0, 50) };
  },

  changePassword(r) {
    const u = auth_(r);
    const oldPw = normPw_(r.oldPassword), newPw = normPw_(r.newPassword);
    if (!verifyPw_(oldPw, u.passHash)) throw E_('bad_credentials');
    if (newPw.length < CFG.PW_MIN) throw E_('password_short');
    updateRow_('Users', u._row, { passHash: hashPw_(newPw), mustChange: false });
    return { changed: true };
  }
};

/* ---------- Auth helpers ---------- */
// Passwords are case-insensitive (client also lower-cases; we enforce it here too).
function normPw_(p) { return String(p || '').toLowerCase(); }

function normPhone_(p) {
  let s = String(p || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  if (s && s[0] !== '0') s = '0' + s;
  return s.slice(0, CFG.PHONE_LEN);
}
function phoneOk_(p) { return p.length === CFG.PHONE_LEN && p[0] === '0'; }

function hashPw_(pw, salt) {
  salt = salt || Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return salt + ':' + sha256_(salt + pw);
}
function verifyPw_(pw, stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  return hashPw_(pw, parts[0]) === stored;
}
function sha256_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

// Token = base64url(payload) . base64url(HMAC)
function makeToken_(u) {
  const payload = JSON.stringify({ id: u.id, exp: Date.now() + CFG.TOKEN_DAYS * 864e5 });
  const p = Utilities.base64EncodeWebSafe(payload, Utilities.Charset.UTF_8);
  return p + '.' + sign_(p);
}
function sign_(p) {
  const secret = PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p, secret));
}
// Verifies token, re-reads user from sheet (role is always taken from the server, never the client).
function auth_(r, needRole) {
  const tk = String(r.token || '');
  const [p, sig] = tk.split('.');
  if (!p || !sig || sign_(p) !== sig) throw E_('unauthorized');
  let pl;
  try { pl = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString()); }
  catch (e) { throw E_('unauthorized'); }
  if (!pl.exp || pl.exp < Date.now()) throw E_('token_expired');
  const u = findUser_(pl.id);
  if (!u) throw E_('unauthorized');
  if (needRole && u.role !== needRole) throw E_('forbidden');
  return u;
}
function publicUser_(u) {
  return { id: u.id, name: u.name, role: u.role, avatarUrl: u.avatarUrl, address: u.address,
           lat: u.lat, lng: u.lng, mustChange: u.mustChange === true || u.mustChange === 'TRUE' };
}

/* ---------- Sheet helpers ---------- */
function sheet_(name) { return SpreadsheetApp.openById(CFG.SHEET_ID).getSheetByName(name); }

function readAll_(name) {
  const sh = sheet_(name), cols = SCHEMA[name];
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map((row, i) => {
    const o = { _row: i + 2 };
    cols.forEach((c, j) => o[c] = row[j]);
    return o;
  });
}
function addRow_(name, obj) {
  const sh = sheet_(name), cols = SCHEMA[name];
  const row = sh.getLastRow() + 1;
  if (name === 'Users') sh.getRange(row, 1).setNumberFormat('@');
  sh.getRange(row, 1, 1, cols.length).setValues([cols.map(c => obj[c] === undefined ? '' : obj[c])]);
  return row;
}
function updateRow_(name, row, patch) {
  const sh = sheet_(name), cols = SCHEMA[name];
  Object.keys(patch).forEach(k => {
    const idx = cols.indexOf(k);
    if (idx >= 0) sh.getRange(row, idx + 1).setValue(patch[k]);
  });
}
function findUser_(phone) {
  phone = String(phone);
  return readAll_('Users').find(u => String(u.id) === phone) || null;
}
function findUserByName_(name) {
  const n = String(name).trim().toLowerCase();
  return readAll_('Users').find(u => String(u.name).trim().toLowerCase() === n) || null;
}


/* ---------- Phase 11 helpers ---------- */
function clean_(o) { const c = {}; Object.keys(o).forEach(k => { if (k !== '_row') c[k] = o[k] instanceof Date ? o[k].toISOString() : o[k]; }); c.id = String(c.id); return c; }
// update the row with this id, or append a new one (id = random). Returns the saved object.
function upsert_(tab, id, patch) {
  id = String(id || '');
  const cur = id ? readAll_(tab).find(x => String(x.id) === id) : null;
  if (id && !cur) throw E_('not_found');
  if (cur) { updateRow_(tab, cur._row, patch); return Object.assign({}, cur, patch); }
  const o = Object.assign({ id: 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 10) }, patch);
  addRow_(tab, o); return o;
}
function del_(tab, id) {
  const cur = readAll_(tab).find(x => String(x.id) === String(id));
  if (!cur) throw E_('not_found');
  sheet_(tab).deleteRow(cur._row); return { deleted: true };
}

// Material cost of ONE unit: Σ spoolPrice·grams/spoolWeight + Σ accessory prices. T/A = maps id -> row.
function deleteRows_(tab, col, val) {
  readAll_(tab).filter(x => String(x[col]) === String(val)).map(x => x._row).sort((a, b) => b - a).forEach(row => sheet_(tab).deleteRow(row));
}
function costOf_(p, T, A) {
  let c = 0;
  list_(p.threads).forEach(x => { const th = T[String(x.id)], g = Number(x.g) || 0; if (th && Number(th.weight) > 0) c += Number(th.spoolPrice) * g / Number(th.weight); });
  list_(p.accessories).forEach(id => { const a = A[String(id)]; if (a) c += Number(a.price) || 0; });
  return c;
}

/* ---------- Phase 7 helpers ---------- */
// Sheet cell -> array. Accepts JSON ('["a","b"]') or a plain list separated by comma / | / new line.
function list_(v) {
  if (Array.isArray(v)) return v;
  const s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return [];
  if (s[0] === '[') { try { const a = JSON.parse(s); if (Array.isArray(a)) return a; } catch (e) {} }
  return s.split(/[,|\n]/).map(x => x.trim()).filter(Boolean);
}
// values are stored as TEXT so a WhatsApp number keeps its leading 0
function setSetting_(key, value) {
  const r = readAll_('Settings').find(x => String(x.key) === key);
  const row = r ? r._row : sheet_('Settings').getLastRow() + 1;
  sheet_('Settings').getRange(row, 2).setNumberFormat('@');
  if (r) updateRow_('Settings', r._row, { value: String(value) }); else addRow_('Settings', { key: key, value: String(value) });
}
function getSetting_(key) {
  const r = readAll_('Settings').find(x => String(x.key) === key);
  return r ? r.value : '';
}
// Any change to public content (ads / slider / categories / products) must call this so clients refresh their cache.
function bumpVersion_() {
  const nv = String(Date.now());
  const r = readAll_('Settings').find(x => String(x.key) === 'version');
  if (r) updateRow_('Settings', r._row, { value: nv }); else addRow_('Settings', { key: 'version', value: nv });
  return nv;
}
/** RUN from the editor after you edit Ads / Slider / Categories / Products BY HAND in the sheet, so apps refresh their cache. */
function bumpVersion() { Logger.log('version = ' + bumpVersion_()); }

/** OPTIONAL: run once to see the Home screen with sample content (2 ads + 4 categories). Only runs if both tabs are empty. Delete the rows later. */
function seedDemoHome() {
  if (readAll_('Ads').length || readAll_('Categories').length) { Logger.log('Tabs are not empty — nothing added.'); return; }
  const now = new Date().toISOString();
  addRow_('Ads', { id: 'ad1', textAr: 'شحن مجاني على أول أوردر', textEn: 'Free shipping on your first order', active: true, createdAt: now });
  addRow_('Ads', { id: 'ad2', textAr: 'منتجات جديدة كل أسبوع', textEn: 'New handmade pieces every week', active: true, createdAt: now });
  [['c1', 'شنط', 'Bags'], ['c2', 'عرايس', 'Amigurumi'], ['c3', 'إكسسوارات', 'Accessories'], ['c4', 'ملابس', 'Clothes']]
    .forEach((c, i) => addRow_('Categories', { id: c[0], nameAr: c[1], nameEn: c[2], covers: '', order: i + 1, updatedAt: now }));
  bumpVersion_();
  Logger.log('Demo content added.');
}

/* ---------- misc ---------- */
function E_(code) { const e = new Error(code); e.code = code; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// two words at least (first + last name), each 2+ characters
function nameOk_(n) { var w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length >= 2 && w.every(function (x) { return x.length >= 2; }); }
