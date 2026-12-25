/**
 * MOONZ — Apps Script backend (Phase 4 → 15 + Chat C1)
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
  PRIVACY_URL: 'https://sites.google.com/view/moonz-eg/home',   // privacy policy text is read from this page
  FILE_MAX_BYTES: 10 * 1024 * 1024,   // one file attached in a chat
  AUDIO_MAX_BYTES: 450 * 1024,   // C5: one voice note (<= 60 s of low-bitrate opus / aac is ~250 KB)
  FCM_PROJECT_ID: 'moonz-b57be',   // Firebase project used for push notifications (service-account key lives in Script Properties: FCM_SERVICE_ACCOUNT)
  IMG_KINDS: ['avatar', 'product', 'category', 'slider', 'ad', 'chat', 'review']
};

/* ---------- Sheet structure ---------- */
const SCHEMA = {
  Reviews: ['id', 'productId', 'userId', 'stars', 'text', 'images', 'createdAt', 'updatedAt'],
  Users: ['id', 'name', 'passHash', 'role', 'avatarUrl', 'address', 'lat', 'lng', 'mustChange', 'createdAt', 'status'],   // status = the short line people write about themselves (max 50)
  ResetCodes: ['phone', 'code', 'used', 'createdAt'],
  Categories: ['id', 'nameAr', 'nameEn', 'covers', 'order', 'updatedAt'],
  Products: ['id', 'catId', 'nameAr', 'nameEn', 'descAr', 'descEn', 'dims', 'weight', 'price', 'colors', 'images', 'threads', 'accessories', 'bestSeller', 'active', 'updatedAt', 'tags', 'oldPrice', 'outOfStock'],   // outOfStock = TRUE: shown as unavailable, cannot be ordered · tags = admin's search words, space separated · oldPrice = price before discount (both added later, keep at the end)
  Materials_Threads: ['id', 'type', 'spoolPrice', 'color', 'weight'],
  Materials_Accessories: ['id', 'name', 'price'],
  Orders: ['id', 'userId', 'items', 'subtotal', 'shipping', 'total', 'cost', 'profit', 'status', 'createdAt', 'zone'],   // zone: alex | cairo | upper | canal (shipping region chosen at checkout)
  Slider: ['id', 'imageUrl', 'link', 'order', 'updatedAt', 'fx', 'fy', 'zoom'],   // fx/fy = focus point % (which part of the photo shows), zoom = 1..3 (added later)
  Ads: ['id', 'textAr', 'textEn', 'active', 'createdAt'],
  Notifications: ['id', 'toUser', 'title', 'body', 'read', 'createdAt', 'productId', 'removedAt'],   // removedAt = epoch ms: admin removed this announcement, accounts created after that never see it
  Inquiries: ['id', 'userId', 'msg', 'reply', 'createdAt'],
  // Chat (C1). One chat per order (chat id = order id). `at` / `lastAt` / `createdAt` are epoch milliseconds (numbers).
  // Messages.kind: text | product (stock request, body = JSON) | order (snapshot card, body = JSON) | system (body = status key) | image | audio (C4/C5: mediaUrl, dur = seconds)
  Chats: ['orderId', 'userId', 'lastMsg', 'lastKind', 'lastAt', 'custUnread', 'adminUnread', 'createdAt', 'custClearedAt', 'adminClearedAt', 'custGotAt', 'custReadAt', 'adminGotAt', 'adminReadAt', 'adminId'],   // adminId = the admin who entered the chat last (shown on top for the customer) · adminClearedAt = JSON { adminId: at }, each admin clears only for himself
    // *GotAt / *ReadAt = epoch ms up to which that side received / read (✓✓ and blue ✓✓) · *ClearedAt = epoch ms: that side no longer sees messages up to then (added later)
  Messages: ['id', 'orderId', 'from', 'role', 'kind', 'body', 'mediaUrl', 'dur', 'at', 'cid', 'react'],   // react = JSON { userId: emoji }, one reaction per person · cid = id given by the sender's device (a retry never posts twice)
    // audio: mediaUrl = Media id (C5)
  // Voice notes (C5): base64 in chunks of <= 45k chars (a cell holds 50k). One note = rows with the same id, ordered by seq.
  Media: ['id', 'orderId', 'seq', 'mime', 'data'],
  // Push: one row per device (FCM token). A device always belongs to the LAST account that signed in on it. role is copied from the server at sign-in.
  Tokens: ['token', 'userId', 'role', 'platform', 'createdAt', 'lastSeen'],
  Settings: ['key', 'value']
};
const ORDER_STATUSES = ['new', 'processing', 'shipped', 'delivered', 'cancelled'];
const STATUS_TXT = { new: ['تم استلام طلبك', 'Order received'], processing: ['طلبك قيد التجهيز', 'Your order is being prepared'], shipped: ['طلبك اتشحن', 'Your order has been shipped'],
  delivered: ['تم تسليم طلبك', 'Your order was delivered'], cancelled: ['تم إلغاء طلبك', 'Your order was cancelled'] };
// Shipping regions: price per region lives in Settings as ship_<zone>
const SHIP_ZONES = ['alex', 'cairo', 'upper', 'canal'];
function shipPrices_() { const o = {}; SHIP_ZONES.forEach(z => { o[z] = Number(getSetting_('ship_' + z)) || 0; }); return o; }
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
  ss.getSheetByName('Reviews').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Users').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('ResetCodes').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('Orders').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Notifications').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Tokens').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Inquiries').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Chats').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('Messages').getRange('C:C').setNumberFormat('@');
  ss.getSheetByName('Media').getRange('A:B').setNumberFormat('@'); ss.getSheetByName('Media').getRange('D:E').setNumberFormat('@');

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
 * RUN ONCE after pasting this version: adds ONLY the new header cells (Users: status · Slider: fx fy zoom · Chats: custClearedAt adminClearedAt custGotAt custReadAt adminGotAt adminReadAt adminId · Messages: cid react · Products: oldPrice outOfStock · Notifications: removedAt). Safe to re-run.
 */
function addNewColumns() {
  ['Users', 'Slider', 'Chats', 'Messages', 'Products', 'Notifications'].forEach(name => {
    const cols = SCHEMA[name], sh = sheet_(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  });
  Logger.log('New columns added.');
}

/**
 * RUN ONCE from the editor (Run > authorizeDrive) after pasting Phase 6, so Google asks for the Drive permission.
 */
function authorizeDrive() {
  Logger.log('Drive folder: ' + DriveApp.getFolderById(CFG.IMG_FOLDER_ID).getName());
}

/* ---------- Privacy policy (text of the Google Sites page, cached 10 min) ---------- */
function sitePrivacy_() {
  const cache = CacheService.getScriptCache();
  let text = cache.get('privacy');
  if (text) return text;
  const html = UrlFetchApp.fetch(CFG.PRIVACY_URL).getContentText();
  const main = html.slice(Math.max(html.indexOf('role="main"'), 0))
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const blocks = main.match(/<(p|li|h[1-6])\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
  text = blocks.map(b => {
    const s = b.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
    return s && /^<li/i.test(b) ? '- ' + s : s;
  }).filter(String).join('\n\n');
  if (!text) throw E_('privacy_empty');
  cache.put('privacy', text, 600);
  return text;
}

/* ---------- HTTP entry ---------- */
function doGet() { return json_({ ok: true, app: 'Moonz API', time: new Date().toISOString() }); }

function doPost(e) {
  let req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'bad_json' }); }

  const lock = LockService.getScriptLock();
  let out, locked = false;
  IN_REQ_ = true;
  try {
    const fn = ACTIONS[req.action];
    if (!fn) return json_({ ok: false, error: 'unknown_action' });
    if (!noLock_(req)) { lock.waitLock(20000); locked = true; }     // read-only polling actions skip the global lock so they never queue behind writers
    out = { ok: true, data: fn(req) };
    if (locked) SpreadsheetApp.flush();                             // everything is really saved before the next writer gets the lock
  } catch (err) {
    const code = (err && err.code) || 'server_error';
    if (!err.code) console.error(err && err.stack || err);
    out = { ok: false, error: code };
  } finally {
    if (locked) try { lock.releaseLock(); } catch (x) {}
  }
  runAfter_();      // push / realtime signals go out AFTER the lock is free, so a slow network call never blocks the other users
  return json_(out);
}
// Work queued by an action, done once the lock is released (live signal first, then push notifications).
let IN_REQ_ = false; const AFTER_ = [], RT_PATCH_ = {};
function runAfter_() {
  IN_REQ_ = false;
  if (Object.keys(RT_PATCH_).length) rtSend_(RT_PATCH_);
  AFTER_.forEach(f => { try { f(); } catch (e) { console.error('after', e && e.stack || e); } });
}
function noLock_(r) { return !!NO_LOCK[r.action] || (r.action === 'uploadImage' && r.kind !== 'avatar'); }   // photos only touch Drive (an avatar is also saved in Users)

/* ---------- Actions ---------- */
const NO_LOCK = { chatUnread: 1, chatMessages: 1, chatMedia: 1, privacy: 1, listReviews: 1, syncPage: 1, catPage: 1, rtToken: 1, chatTyping: 1, chatProfile: 1, uploadFile: 1 };   // strictly read-only (no sheet writes)
const ACTIONS = {
  ping: () => ({ pong: true }),

  // Reviews: one per user per product (saving again edits it). { token, productId, stars: 1-5, text? }
  saveReview(r) {
    const u = auth_(r);
    const pid = String(r.productId || ''), stars = Number(r.stars);
    if (!readAll_('Products').some(p => String(p.id) === pid)) throw E_('not_found');
    if ([1, 2, 3, 4, 5].indexOf(stars) < 0) throw E_('review_invalid');
    let text = String(r.text || '').trim().slice(0, 500);
    if (/^[=+\-@']/.test(text)) text = "'" + text;      // never let a comment become a sheet formula
    const now = new Date().toISOString();
    const cur = readAll_('Reviews').find(x => String(x.productId) === pid && String(x.userId) === String(u.id));
    // images: up to 2, only photos this same user uploaded. Not sent (old app) = keep what is saved.
    const old = cur ? list_(cur.images) : [];
    let images = old;
    if (Array.isArray(r.images)) {
      images = r.images.slice(0, 2).map(String);
      if (!images.every(url => old.indexOf(url) >= 0 || ownReviewImg_(url, u.id))) throw E_('image_invalid');
    }
    const row = { stars: stars, text: text, images: JSON.stringify(images), updatedAt: now };
    if (cur) updateRow_('Reviews', cur._row, row);
    else addRow_('Reviews', Object.assign({ id: 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), productId: pid, userId: String(u.id), createdAt: now }, row));
    trashReviewImgs_(old.filter(url => images.indexOf(url) < 0));
    bumpVersion_();
    return { saved: true };
  },

  // Public. Never returns userId / phone. With a token, `mine` marks the caller's own review.
  listReviews(r) {
    let me = '';
    if (r.token) try { me = String(auth_(r).id); } catch (e) {}
    const users = {};
    readAll_('Users').forEach(u => users[String(u.id)] = u);
    const iso = d => d instanceof Date ? d.toISOString() : String(d || '');
    const reviews = readAll_('Reviews').filter(x => String(x.productId) === String(r.productId) && users[String(x.userId)])
      .map(x => { const u = users[String(x.userId)]; return { id: String(x.id), name: String(u.name || ''), avatarUrl: String(u.avatarUrl || ''),
        stars: Number(x.stars) || 0, text: String(x.text || ''), images: list_(x.images), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt), mine: String(x.userId) === me }; })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { reviews: reviews };
  },

  deleteReview(r) {
    auth_(r, 'admin');
    const cur = readAll_('Reviews').find(x => String(x.id) === String(r.id));
    const d = del_('Reviews', r.id);
    if (cur) trashReviewImgs_(list_(cur.images));
    bumpVersion_(); return d;
  },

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
      .map(x => ({ id: String(x.id), imageUrl: String(x.imageUrl), link: String(x.link || ''), order: Number(x.order) || 0, fx: pct_(x.fx, 50, 0, 100), fy: pct_(x.fy, 50, 0, 100), zoom: pct_(x.zoom, 1, 1, 3) }))
      .sort((a, b) => a.order - b.order);
    const pages = PropertiesService.getScriptProperties().getProperties();   // products / categories that already have a share page
    const categories = readAll_('Categories').filter(c => c.nameAr || c.nameEn)
      .map(c => ({ id: String(c.id), nameAr: String(c.nameAr || ''), nameEn: String(c.nameEn || ''), covers: list_(c.covers), order: Number(c.order) || 0, pg: !!pages['sc_' + c.id] }))
      .sort((a, b) => a.order - b.order);
    const rate = {};   // productId -> { n, sum }
    readAll_('Reviews').forEach(x => { const s = Number(x.stars) || 0; if (!s) return; const a = rate[x.productId] || (rate[x.productId] = { n: 0, sum: 0 }); a.n++; a.sum += s; });
    // light product list (names/prices/first image) — used for instant search suggestions; Phase 8/9 extend it
    const products = readAll_('Products').filter(p => on(p.active) && (p.nameAr || p.nameEn))
      .map(p => ({ rCnt: rate[p.id] ? rate[p.id].n : 0, rAvg: rate[p.id] ? Math.round(rate[p.id].sum / rate[p.id].n * 10) / 10 : 0,
        id: String(p.id), catId: String(p.catId), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''),
        price: Number(p.price) || 0, oldPrice: Number(p.oldPrice) || 0, colors: list_(p.colors), image: list_(p.images)[0] || '', images: list_(p.images).slice(0, 4), bestSeller: yes(p.bestSeller), oos: yes(p.outOfStock),
        descAr: String(p.descAr || ''), descEn: String(p.descEn || ''), dims: String(p.dims || ''), weight: String(p.weight === undefined ? '' : p.weight), tags: String(p.tags || ''), pg: !!pages['sp_' + p.id] }));
    return { v: v, ads: ads, slider: slider, categories: categories, products: products };
  },

  // Public: only what the client needs before login (WhatsApp number for the forgot-password message).
  settings() {
    const m = {};
    readAll_('Settings').forEach(r => m[r.key] = String(r.value));
    return { whatsapp: m.whatsapp || '', shippingFee: Number(m.shippingFee || 0), shipZones: shipPrices_() };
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
      [['Orders', 'userId'], ['Notifications', 'toUser'], ['Inquiries', 'userId'], ['ResetCodes', 'phone'], ['Chats', 'userId'], ['Chats', 'adminId'], ['Messages', 'from'], ['Tokens', 'userId']].forEach(x =>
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
    codes.forEach(row => delRow_('ResetCodes', row));
    if (sheet_('Tokens')) deleteRows_('Tokens', 'userId', u.id);
    delRow_('Users', u._row);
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
    if (wa && (wa.length < 10 || wa.length > 15)) throw E_('whatsapp_invalid');
    const z = r.shipZones || {}, prices = {};
    SHIP_ZONES.forEach(k => { const v = Number(z[k]); if (z[k] === '' || z[k] === null || z[k] === undefined || !(v >= 0)) throw E_('missing_fields'); prices[k] = v; });
    setSetting_('whatsapp', wa);
    SHIP_ZONES.forEach(k => setSetting_('ship_' + k, String(prices[k])));
    return { whatsapp: wa, shipZones: prices };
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
    const item = upsert_('Slider', r.id, { imageUrl: img, link: String(r.link || '').trim().slice(0, 300), order: Number(r.order) || 0, updatedAt: new Date().toISOString(),
      fx: pct_(r.fx, 50, 0, 100), fy: pct_(r.fy, 50, 0, 100), zoom: pct_(r.zoom, 1, 1, 3) });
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
    const isNew = !r.id, active = r.active !== false;
    const patch = { textAr: textAr, textEn: textEn, active: active };
    if (isNew) patch.createdAt = new Date().toISOString();
    const item = upsert_('Ads', r.id, patch);
    bumpVersion_();
    // push to every device only for a NEW ad that is visible to customers (editing an old ad stays silent)
    if (isNew && active) pushTo_('customers', 'Moonz 📢', [textAr, textEn].filter(Boolean).join(' · '), { type: 'ad', url: r.productId ? '#/product/' + encodeURIComponent(r.productId) : '#/', tag: 'ad-' + String(item.id) });
    return { item: clean_(item) };
  },
  deleteAd(r) { auth_(r, 'admin'); const d = del_('Ads', r.id); bumpVersion_(); return d; },
  sendAnnouncement(r) {
    auth_(r, 'admin');
    const title = String(r.title || '').trim().slice(0, 60), body = String(r.body || '').trim().slice(0, 300);
    if (!title || !body) throw E_('missing_fields');
    addRow_('Notifications', { id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), toUser: '*', title: title, body: body, read: false, createdAt: new Date().toISOString(), productId: String(r.productId || '') });
    pushTo_('customers', title, body, { type: 'announce', url: r.productId ? '#/product/' + encodeURIComponent(r.productId) : '#/notifications', tag: 'announce' });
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
    pushTo_(String(q.userId), 'رد على استفسارك 💬', reply.slice(0, 140), { type: 'inquiry', url: '#/notifications', tag: 'inquiry' });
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
    welcomeChat_(u);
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

  // PUSH. Registers this device's FCM token for the signed-in user (upsert by token). req: { token, fcm, platform } -> { saved }
  savePushToken(r) {
    const u = auth_(r);
    const fcm = String(r.fcm || '');
    if (fcm.length < 50 || fcm.length > 600 || !/^[A-Za-z0-9_:\-]+$/.test(fcm)) throw E_('missing_fields');
    if (!sheet_('Tokens')) setupPush();
    const now = new Date().toISOString();
    const patch = { userId: String(u.id), role: String(u.role), platform: String(r.platform || '').slice(0, 20), lastSeen: now };
    const row = readAll_('Tokens').find(x => String(x.token) === fcm);
    if (row) updateRow_('Tokens', row._row, patch);
    else addRow_('Tokens', Object.assign({ token: fcm, createdAt: now }, patch));
    return { saved: true };
  },
  // Called on logout so the next person on this device does not get the previous account's notifications. req: { token, fcm }
  removePushToken(r) {
    auth_(r);
    const fcm = String(r.fcm || '');
    if (fcm && sheet_('Tokens')) deleteRows_('Tokens', 'token', fcm);
    return { removed: true };
  },

  // Phase 6. Any logged-in user may upload an avatar (and it is saved on their row); every other kind is admin only.
  // req: { token, kind, mime:'image/jpeg'|'image/png'|'image/webp', data:<base64 without prefix>, orderId (kind 'chat' only) } -> { id, url }
  uploadImage(r) {
    const kind = String(r.kind || '');
    if (CFG.IMG_KINDS.indexOf(kind) < 0) throw E_('image_invalid');
    // avatar: any user · chat (C4): the order's customer or any admin, only into an order they may open · everything else: admin
    let u, ord = null;
    if (kind === 'avatar') u = auth_(r);
    else if (kind === 'chat') {
      u = auth_(r); ord = orderFor_(u, r.orderId);
      const cache = CacheService.getScriptCache(), ck = 'ci_' + u.id, n = Number(cache.get(ck) || 0);
      if (n >= 10) throw E_('too_many_attempts');                    // 10 chat photos / minute / user
      cache.put(ck, String(n + 1), 60);
    } else if (kind === 'review') {
      u = auth_(r);
      const cache = CacheService.getScriptCache(), ck = 'ri_' + u.id, n = Number(cache.get(ck) || 0);
      if (n >= 6) throw E_('too_many_attempts');                     // 6 review photos / hour / user
      cache.put(ck, String(n + 1), 3600);
    } else u = auth_(r, 'admin');
    const mime = String(r.mime || 'image/jpeg');
    if (!/^image\/(jpeg|png|webp)$/.test(mime) || !r.data) throw E_('image_invalid');
    let bytes;
    try { bytes = Utilities.base64Decode(String(r.data)); } catch (e) { throw E_('image_invalid'); }
    if (bytes.length > CFG.IMG_MAX_BYTES) throw E_('image_too_big');
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const name = kind + '_' + (ord ? ord.id : u.id) + '_' + Date.now() + '.' + ext;
    const file = DriveApp.getFolderById(CFG.IMG_FOLDER_ID).createFile(Utilities.newBlob(bytes, mime, name));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const id = file.getId();
    const url = 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000';
    if (kind === 'avatar') updateRow_('Users', u._row, { avatarUrl: url });
    return { id: id, url: url };
  },

  // Phase 10. Customer or guest places an order. Prices/shipping are computed HERE from the sheet (never trusted from the client).
  // Guest (no token): also registers the account from name/phone/password (same unique rules as `register`).
  // req: { token?, items:[{id,color,qty}], name?, phone?, password?, address, lat?, lng? } -> { order, chat:{orderId}, token?, user? }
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
      if (String(p.outOfStock).toUpperCase() === 'TRUE') throw E_('out_of_stock');
      const price = Number(p.price) || 0;
      sub += price * qty; cost += costOf_(p, TM, AM) * qty;
      return { id: String(p.id), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''), color: String(i.color || '').slice(0, 80), qty: qty, price: price };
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
    const zone = String(r.zone || '');
    if (SHIP_ZONES.indexOf(zone) < 0) throw E_('zone_required');   // shipping region is mandatory; the price is always read from Settings
    const ship = shipPrices_()[zone];
    const id = 'M' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyMMdd') + '-' + Math.floor(1000 + Math.random() * 9000);
    cost = Math.round(cost * 100) / 100;   // material cost at order time (frozen, so later price changes do not rewrite history)
    addRow_('Orders', { id: id, userId: u.id, items: JSON.stringify(lines), subtotal: sub, shipping: ship, total: sub + ship,
      cost: cost, profit: Math.round((sub - cost) * 100) / 100, status: 'new', createdAt: new Date().toISOString(), zone: zone });
    out.order = { id: id, items: lines, subtotal: sub, shipping: ship, total: sub + ship, zone: zone };
    // C1: the order lands in a chat with the admin (first message = frozen order + customer snapshot). C2: no WhatsApp for orders any more.
    openOrderChat_({ id: id, userId: u.id, items: JSON.stringify(lines), subtotal: sub, shipping: ship, total: sub + ship, status: 'new', zone: zone }, u,
      { name: String(u.name), phone: String(u.id), address: address, lat: lat, lng: lng });
    out.chat = { orderId: id };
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
  // Deleting a category also deletes every product inside it.
  deleteCategory(r) {
    auth_(r, 'admin');
    if (!readAll_('Categories').some(c => String(c.id) === String(r.id))) throw E_('not_found');
    deleteRows_('Products', 'catId', r.id);
    const d = del_('Categories', r.id); bumpVersion_(); return d;
  },
  // Admin: called after a product is saved / deleted, so a slow GitHub never blocks the save itself.
  syncPage(r) { auth_(r, 'admin'); return { page: syncProductPage_(String(r.id || '')) }; },

  // Admin. Without `data`: returns the cover photos (the browser builds the collage). With `data`: publishes it.
  catPage(r) {
    auth_(r, 'admin');
    const id = String(r.id || '');
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw E_('not_found');
    const props = PropertiesService.getScriptProperties(), key = 'sc_' + id;
    const cat = readAll_('Categories').find(x => String(x.id) === id);
    const ids = cat ? list_(cat.covers).slice(0, 4).map(u => (String(u).match(/[?&]id=([A-Za-z0-9_-]+)/) || [])[1]).filter(Boolean) : [];
    if (!ids.length) {
      ['html', 'jpg'].forEach(ext => ghDelete_('c/' + id + '.' + ext));
      if (props.getProperty(key)) { props.deleteProperty(key); bumpVersion_(); }
      return { images: [] };
    }
    if (!r.data) return { images: ids.map(f => { const b = DriveApp.getFileById(f).getBlob(); return { mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) }; }) };
    const bytes = Utilities.base64Decode(String(r.data));
    if (bytes.length > 600 * 1024) throw E_('image_too_big');
    const ver = ghPut_('c/' + id + '.jpg', bytes).slice(0, 8);
    writeSharePage_('c/' + id, String(cat.nameAr || cat.nameEn), 'كولكشن من Moonz', GH.site + 'c/' + id + '.jpg?v=' + ver, '../#/category/' + id);
    if (!props.getProperty(key)) { props.setProperty(key, '1'); bumpVersion_(); }
    return { images: [] };
  },

  deleteProduct(r) { auth_(r, 'admin'); const d = del_('Products', r.id); bumpVersion_(); return d; },

  // Phase 11b (admin). Full product list of one category (incl. cancelled ones) + create/update.
  adminProducts(r) {
    auth_(r, 'admin');
    const yes = x => x === true || String(x).toUpperCase() === 'TRUE';
    const items = readAll_('Products').filter(p => String(p.catId) === String(r.catId)).map(p => ({
      id: String(p.id), catId: String(p.catId), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''), descAr: String(p.descAr || ''), descEn: String(p.descEn || ''),
      dims: String(p.dims || ''), weight: p.weight === '' ? '' : Number(p.weight) || String(p.weight), price: Number(p.price) || 0, oldPrice: Number(p.oldPrice) || 0,
      colors: list_(p.colors), images: list_(p.images), threads: list_(p.threads), accessories: list_(p.accessories).map(String),
      bestSeller: yes(p.bestSeller), outOfStock: yes(p.outOfStock), tags: String(p.tags || ''), active: !(p.active === false || String(p.active).toUpperCase() === 'FALSE') }));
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
    const patch = { catId: String(r.catId), nameAr: nameAr, nameEn: str(r.nameEn, 80), descAr: str(r.descAr, 600), descEn: str(r.descEn, 600),
      dims: str(r.dims, 80), weight: r.weight === '' || r.weight === null || r.weight === undefined ? '' : Number(r.weight) || 0, price: price,
      oldPrice: Number(r.oldPrice) > price ? Number(r.oldPrice) : '',
      colors: JSON.stringify(colors), images: JSON.stringify(images), threads: JSON.stringify(threads), accessories: JSON.stringify(accessories),
      bestSeller: r.bestSeller === true, active: r.active !== false, updatedAt: new Date().toISOString(),
      tags: str(r.tags, 300).replace(/[,،|]+/g, ' ').replace(/\s+/g, ' ').trim() };
    if (typeof r.outOfStock === 'boolean') patch.outOfStock = r.outOfStock;   // an old app version does not send it: keep what is saved
    const item = upsert_('Products', r.id, patch);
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
        items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, cost: Number(o.cost) || 0, profit: Number(o.profit) || 0, zone: String(o.zone || ''),
        status: String(o.status || 'new'), createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '') };
    }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 300);
    return { items: items };
  },
  // Admin only: removes the order for good, together with its chat, messages and media.
  deleteOrder(r) {
    auth_(r, 'admin');
    const id = String(r.id || '');
    if (!readAll_('Orders').some(x => String(x.id) === id)) throw E_('not_found');
    const oc = findChat_(id); if (oc) rtPatch_({ ['c/' + chatOwner_(oc) + '/' + id]: null });
    ['Messages', 'Media', 'Chats'].forEach(tab => deleteRows_(tab, 'orderId', id));
    deleteRows_('Orders', 'id', id);
    return { id: id, deleted: true };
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
      pushTo_(String(o.userId), 'تحديث طلبك 🧶', L[0] + ' · #' + o.id, { type: 'order', orderId: String(o.id), url: '#/chat/' + encodeURIComponent(o.id), tag: 'order-' + o.id });
      if (findChat_(o.id)) addMessage_(String(o.id), '', 'system', 'system', st, '', 0, true);   // quiet: the bell already notifies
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
  saveStatus(r) {
    const u = auth_(r);
    let st = Array.from(String(r.status || '').replace(/\s+/g, ' ').trim()).slice(0, 50).join('');
    updateRow_('Users', u._row, { status: /^[=+\-@']/.test(st) ? "'" + st : st });       // never let it become a sheet formula
    return { status: st };
  },
  // Profile card opened from an avatar in the chat. A customer may only see an admin (name, photo, status: no phone).
  // An admin also gets the customer's contact data and orders.
  chatProfile(r) {
    const u = auth_(r), admin = u.role === 'admin', p = findUser_(String(r.id || ''));
    if (!admin && (!p || (p.role !== 'admin' && String(p.id) !== String(u.id)))) throw E_('forbidden');
    if (!p) throw E_('user_not_found');
    const out = { name: String(p.name || ''), avatarUrl: String(p.avatarUrl || ''), status: String(p.status || ''), role: String(p.role) };
    if (admin && p.role !== 'admin') {
      const iso = d => d instanceof Date ? d.toISOString() : String(d || '');
      Object.assign(out, { phone: String(p.id), address: String(p.address || ''), lat: p.lat === '' ? '' : Number(p.lat) || '', lng: p.lng === '' ? '' : Number(p.lng) || '', createdAt: iso(p.createdAt) });
      out.orders = readAll_('Orders').filter(o => String(o.userId) === String(p.id)).map(o => ({ id: String(o.id), total: Number(o.total) || 0, status: String(o.status || 'new'), createdAt: iso(o.createdAt) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
    }
    return out;
  },
  // Customers only. Orders stay (store history); the person's reset codes, notifications and inquiries are removed.
  deleteMyAccount(r) {
    const u = auth_(r);
    if (u.role === 'admin') throw E_('forbidden');
    if (!verifyPw_(normPw_(r.password), u.passHash)) throw E_('bad_credentials');
    deleteRows_('ResetCodes', 'phone', u.id); deleteRows_('Notifications', 'toUser', u.id); deleteRows_('Inquiries', 'userId', u.id);
    if (sheet_('Tokens')) deleteRows_('Tokens', 'userId', u.id);
    deleteChatsOf_(u.id);
    deleteRows_('Reviews', 'userId', u.id);
    bumpVersion_();
    delRow_('Users', u._row);
    return { deleted: true };
  },
  privacy() { return { ar: sitePrivacy_(), en: '' }; },   // the page is Arabic only; the app falls back to ar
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
    const born = new Date(u.createdAt).getTime() || 0, admin = u.role === 'admin';
    // an announcement the admin removed stays only with accounts that already existed back then
    const visible = n => String(n.toUser) !== '*' || !Number(n.removedAt) || (!admin && born <= Number(n.removedAt));
    const items = readAll_('Notifications').filter(n => (String(n.toUser) === '*' || String(n.toUser) === String(u.id)) && visible(n)).map(n => ({
      id: String(n.id), toUser: String(n.toUser), productId: String(n.productId || ''), title: String(n.title || ''), body: String(n.body || ''),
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
  // Deletes MY private notifications ({ids:[...]} or {all:true}). Announcements (toUser='*') are one shared row: a customer's device just hides them;
  // when the ADMIN deletes one it is stamped removedAt, so accounts registered from now on never get it.
  deleteNotifications(r) {
    const u = auth_(r), all = r.all === true, ids = {};
    (Array.isArray(r.ids) ? r.ids : []).slice(0, 100).forEach(i => ids[String(i)] = 1);
    const rows = readAll_('Notifications').filter(n => String(n.toUser) === String(u.id) && (all || ids[String(n.id)])).map(n => n._row).sort((a, b) => b - a);
    if (u.role === 'admin') {                                   // stamp first: deleting rows below shifts row numbers
      const now = Date.now();
      readAll_('Notifications').forEach(n => { if (String(n.toUser) === '*' && !Number(n.removedAt) && (all || ids[String(n.id)])) updateRow_('Notifications', n._row, { removedAt: now }); });
    }
    rows.forEach(row => delRow_('Notifications', row));
    return { deleted: rows.length };
  },
  myOrders(r) {
    const u = auth_(r);
    const items = readAll_('Orders').filter(o => String(o.userId) === String(u.id)).map(o => {
      let its = []; try { its = JSON.parse(String(o.items || '[]')); } catch (e) { /* keep [] */ }
      return { id: String(o.id), items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, zone: String(o.zone || ''), status: String(o.status || 'new'),
        createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || '') };
    });
    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { items: items.slice(0, 50) };
  },

  /* ================= Chat (C1) — one chat per order, customer <-> admin(s) =================
     chatOpen   (customer own order / any admin) -> creates the chat if missing (old orders), returns order brief + full history, marks my side read
     chatMessages (read-only, no lock)           -> messages with at > since   (cheap: answered from cache when nothing is new)
     uploadAudio / chatMedia (C5)                 -> voice note stored in tab Media (private) + its message / read it back (read-only, no lock)
     chatRead                                    -> resets MY unread counter
     chatSend                                    -> text or image message {kind:'image', mediaUrl, body=caption} 
     chatList                                    -> my chats (admin: all) for the messages screen
     chatUnread (read-only, no lock)             -> total unread + per chat, for the header badge */
  chatOpen(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId);
    const chat = ensureChat_(o);
    enterAdmin_(chat, u);
    markRead_(chat, u);
    const msgs = withSenders_(msgsOf_(String(o.id), clearedOf_(chat, u)));
    return Object.assign({ me: String(u.id), order: orderBrief_(o, u), chat: chatOut_(chat, u, 0), messages: msgs, peer: peerOf_(o, u, msgs) }, chatLive_(String(o.id), String(o.userId), u, r, chat));
  },
  // Also carries the live state for devices without the realtime channel: w = what the other side got / read, on = online, ty = typing.
  chatMessages(r) {
    const g = chatGate_(r), u = g.u, id = g.id, since = Number(r.since) || 0, cache = CacheService.getScriptCache();
    const hint = cache.get('cm_' + id);
    if (since && hint && Number(hint) <= since) return Object.assign({ items: [], last: since }, chatLive_(id, g.owner, u, r, null));
    const ch = findChat_(id), eff = Math.max(since, ch ? clearedOf_(ch, u) : 0);   // never show what this side cleared
    const items = withSenders_(msgsOf_(id, eff));
    const out = Object.assign({ items: items, last: items.length ? items[items.length - 1].at : eff }, chatLive_(id, g.owner, u, r, ch));
    if (!hint && ch) cache.put('cm_' + id, String(Number(ch.lastAt) || 0), 20);    // short life: a message written at this very moment is only delayed, never missed
    if (items.length && u.role !== 'admin' && items.some(m => m.role === 'admin')) out.peer = peerOf_({ id: id, userId: g.owner }, u, items);   // another admin may have answered
    return out;
  },
  // Realtime channel: a short-lived Firebase sign-in for this user. { off:true } = not set up yet, the app keeps polling.
  rtToken(r) {
    const u = auth_(r), p = PropertiesService.getScriptProperties(), url = rtUrl_();
    if (!url || !p.getProperty('FCM_SERVICE_ACCOUNT')) return { off: true };
    const until = Date.now() + 48 * 3600 * 1000;
    return { url: url, until: until, token: rtMint_(String(u.id), { s: u.role === 'admin' ? 'a' : 'c', until: until }) };
  },
  // "Request this product" (out of stock): posts the product card + the ready message in the customer's inquiry chat.
  stockRequest(r) {
    const u = auth_(r);
    if (u.role === 'admin') throw E_('forbidden');
    const p = readAll_('Products').find(x => String(x.id) === String(r.productId));
    if (!p) throw E_('not_found');
    const msg = String(r.msg || '').trim().slice(0, 300);
    if (!msg) throw E_('missing_fields');
    const o = orderFor_(u, 'IQ-' + u.id), cache = CacheService.getScriptCache(), key = 'rq_' + u.id + '_' + p.id, nk = 'rn_' + u.id, n = Number(cache.get(nk) || 0);
    ensureChat_(o);
    if (cache.get(key)) return { orderId: String(o.id), sent: false };          // pressed again within 10 minutes: just reopen the chat
    if (n >= 10) throw E_('too_many_attempts');
    cache.put(nk, String(n + 1), 600);
    addMessage_(String(o.id), String(u.id), 'customer', 'product', JSON.stringify({ id: String(p.id), nameAr: String(p.nameAr || ''), nameEn: String(p.nameEn || ''),
      price: Number(p.price) || 0, image: String(list_(p.images)[0] || ''), msg: msg }), '', 0, false);
    cache.put(key, '1', 600);
    return { orderId: String(o.id), sent: true };
  },
  // Home screen "custom order" button: opens (or creates) the customer's direct chat with the admin and posts the ready message
  // (only when the chat is new or has been idle for 6 hours, so pressing the button again just reopens the chat).
  customChat(r) {
    const u = auth_(r);
    if (u.role === 'admin') throw E_('forbidden');
    const o = orderFor_(u, (r.kind === 'inquiry' ? 'IQ-' : 'CU-') + u.id), fresh = !findChat_(o.id), c = ensureChat_(o);
    const msg = String(r.msg || '').trim().slice(0, 300);
    let sent = false;
    if (msg && (fresh || Date.now() - (Number(c.lastAt) || 0) > 6 * 3600 * 1000)) {
      addMessage_(String(o.id), String(u.id), 'customer', 'text', msg, '', 0, false); sent = true;
    }
    return { orderId: String(o.id), sent: sent };
  },
  chatRead(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId), chat = findChat_(o.id);
    if (chat) markRead_(chat, u);
    return { ok: true };
  },
  // Emoji on a message, like WhatsApp: one per person, e = '' takes it off. The message is found by id, or by cid while it is still brand new.
  chatReact(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId), id = String(o.id), e = String(r.e || '');
    if (e && !/^[\u200d\ufe0f\u2600-\u27bf\ud83c-\ud83e\udc00-\udfff]{1,10}$/.test(e)) throw E_('missing_fields');
    const cache = CacheService.getScriptCache(), key = 'cr_' + u.id, n = Number(cache.get(key) || 0);
    if (n >= 40) throw E_('too_many_attempts');                       // 40 reactions / minute / user
    cache.put(key, String(n + 1), 60);
    const sh = sheet_('Messages'), last = sh.getLastRow(), cols = SCHEMA.Messages, mid = String(r.id || ''), cid = cid_(r.cid);
    const find = (name, v) => { const c = v && last > 1 ? sh.getRange(2, cols.indexOf(name) + 1, last - 1, 1).createTextFinder(v).matchEntireCell(true).matchCase(true).findNext() : null; return c ? c.getRow() : 0; };
    const row = (/^g[0-9a-f]+$/.test(mid) ? find('id', mid) : 0) || find('cid', cid);
    if (!row) throw E_('not_found');
    const v = sh.getRange(row, 1, 1, cols.length).getValues()[0], m = {}; cols.forEach((c, j) => m[c] = v[j]);
    if (String(m.orderId) !== id || m.kind === 'order' || m.kind === 'system') throw E_('not_found');
    const rx = rxOf_(m.react), me = String(u.id), had = rx[me] || '';
    if (e) rx[me] = e; else delete rx[me];
    if (had !== e) updateRow_('Messages', row, { react: Object.keys(rx).length ? JSON.stringify(rx) : '' });
    // the last changes of this chat: how open chats learn about a reaction on an old message
    const log = JSON.parse(cache.get('rx_' + id) || '[]').filter(x => x.id !== String(m.id));
    log.push({ id: String(m.id), cid: String(m.cid || ''), rx: rx, at: Math.max(Date.now(), log.length ? log[log.length - 1].at + 1 : 0) });
    const list = log.slice(-25); cache.put('rx_' + id, JSON.stringify(list), 21600);
    const c = findChat_(id);
    if (c) {
      const base = 'c/' + chatOwner_(c) + '/' + id + '/', up = {}; up[base + 'rx'] = JSON.stringify(list);
      const live = cid_(r.live); if (live) up[base + 'live/' + live] = null;
      rtPatch_(up);
      const admin = u.role === 'admin';
      if (e && had !== e && (String(m.role) === 'admin') !== admin) pushReact_(c, id, admin, u, e, m);      // only the side that wrote the message is told
    }
    return { rx: rx };
  },
  chatSend(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId);
    const kind = r.kind === 'image' || r.kind === 'file' ? r.kind : 'text';                // Voice = uploadAudio
    let body = String(r.body || '').trim().slice(0, 1000);        // for an image: the optional caption
    let media = '';
    if (kind === 'image') {
      media = String(r.mediaUrl || '');
      if (media.length > 300 || !/^https:\/\/drive\.google\.com\/[A-Za-z0-9_\-\/?=&.%]+$/.test(media)) throw E_('image_invalid');
    } else if (kind === 'file') {
      const x = String(r.ref || '').split('.');
      if (x.length !== 2 || !x[0] || sign_(x[0]) !== x[1]) throw E_('file_invalid');
      const f = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(x[0])).getDataAsString());
      if (!f.f || f.o !== String(o.id)) throw E_('file_invalid');
      media = 'https://drive.google.com/file/d/' + f.f + '/view'; body = JSON.stringify({ name: f.n, size: f.z });
    } else if (!body) throw E_('missing_fields');
    const cid = cid_(r.cid), dup = cidHit_(u, String(o.id), cid, r.retry);
    if (dup) return { message: dup };                                 // the first try did arrive, only its answer was lost
    const cache = CacheService.getScriptCache(), key = 'cs_' + u.id, n = Number(cache.get(key) || 0);
    if (n >= 30) throw E_('too_many_attempts');                       // 30 messages / minute / user
    cache.put(key, String(n + 1), 60);
    ensureChat_(o);
    return { message: addMessage_(String(o.id), String(u.id), u.role === 'admin' ? 'admin' : 'customer', kind, body, media, 0, false, cid) };
  },
  // "typing": sent while the other side is not on the realtime channel (or I am not), so both kinds of device see each other
  chatTyping(r) {
    const g = chatGate_(r), me = g.u.role === 'admin' ? 'a' : 'c';
    const cache = CacheService.getScriptCache(), k = 'ty_' + g.id + '_' + me;
    if (r.stop) cache.remove(k); else cache.put(k, '1', 5);
    rtPatch_({ ['c/' + g.owner + '/' + g.id + '/typ/' + me]: r.stop ? null : Date.now() });
    return { ok: true };
  },
  // Any file: only stores it in Drive (no lock, it can take a while). The message is posted by chatSend { kind:'file', ref }; ref is signed, so nobody can post a file that was not uploaded here.
  uploadFile(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId);
    const cache = CacheService.getScriptCache(), key = 'cf_' + u.id, n = Number(cache.get(key) || 0);
    if (n >= 10) throw E_('too_many_attempts');                       // 10 files / minute / user
    cache.put(key, String(n + 1), 60);
    const data = String(r.data || '');
    if (!data) throw E_('file_invalid');
    if (data.length > Math.ceil(CFG.FILE_MAX_BYTES / 3) * 4) throw E_('file_too_big');
    let bytes; try { bytes = Utilities.base64Decode(data); } catch (e) { throw E_('file_invalid'); }
    const name = String(r.name || '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069\\\/]/g, ' ').trim().slice(-100) || 'file';
    const mime = /^[\w.+-]{1,60}\/[\w.+-]{1,80}$/.test(String(r.mime || '')) ? String(r.mime) : 'application/octet-stream';
    const file = DriveApp.getFolderById(CFG.IMG_FOLDER_ID).createFile(Utilities.newBlob(bytes, mime, name));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const p = Utilities.base64EncodeWebSafe(JSON.stringify({ o: String(o.id), f: file.getId(), n: name, z: bytes.length }), Utilities.Charset.UTF_8);
    return { ref: p + '.' + sign_(p), url: 'https://drive.google.com/file/d/' + file.getId() + '/view', body: JSON.stringify({ name: name, size: bytes.length }) };
  },
  // C5. Voice note: stores the audio (private, inside the sheet) AND posts the message in one call.
  // req: { token, orderId, mime:'audio/webm;codecs=opus'|'audio/mp4'|..., data:<base64>, dur:seconds } -> { message }  (message.mediaUrl = media id)
  uploadAudio(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId);
    const mime = String(r.mime || '');
    if (mime.length > 60 || !/^audio\/(webm|mp4|ogg)(;\s?codecs=[a-z0-9.,]+)?$/i.test(mime)) throw E_('audio_invalid');
    const data = String(r.data || '');
    if (!data || !/^[A-Za-z0-9+\/]+={0,2}$/.test(data)) throw E_('audio_invalid');
    if (data.length > Math.ceil(CFG.AUDIO_MAX_BYTES / 3) * 4) throw E_('audio_too_big');
    const cid = cid_(r.cid), dup = cidHit_(u, String(o.id), cid, r.retry);
    if (dup) return { message: dup };
    const cache = CacheService.getScriptCache(), key = 'ca_' + u.id, n = Number(cache.get(key) || 0);
    if (n >= 10) throw E_('too_many_attempts');                       // 10 voice notes / minute / user
    cache.put(key, String(n + 1), 60);
    const dur = Math.max(1, Math.min(60, Math.round(Number(r.dur) || 0)));
    ensureChat_(o);
    const id = 'a' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    mediaPut_(id, String(o.id), mime, data);
    return { message: addMessage_(String(o.id), String(u.id), u.role === 'admin' ? 'admin' : 'customer', 'audio', '', id, dur, false, cid) };
  },
  // req: { token, orderId, id } -> { mime, data:<base64> }   (read-only, no lock)
  chatMedia(r) {
    const u = auth_(r), o = orderFor_(u, r.orderId);
    const m = mediaGet_(String(r.id || ''), String(o.id));
    if (!m) throw E_('not_found');
    return m;
  },
  chatList(r) {
    const u = auth_(r), admin = u.role === 'admin';
    const U = {}; readAll_('Users').forEach(x => U[String(x.id)] = x);
    const O = {}; readAll_('Orders').forEach(x => O[String(x.id)] = x);
    const items = readAll_('Chats').filter(c => (admin || String(c.userId) === String(u.id)) && !(clearedOf_(c, u) && (Number(c.lastAt) || 0) <= clearedOf_(c, u))).map(c => {
      const o = O[String(c.orderId)] || {}, cu = U[String(c.userId)] || {};
      return Object.assign(chatOut_(c, u, 0), { name: String(cu.name || c.userId), avatarUrl: String(cu.avatarUrl || ''), status: String(o.status || (/^(CU|IQ)-/.test(String(c.orderId)) ? 'custom' : 'new')), total: Number(o.total) || 0 });
    }).sort((a, b) => b.lastAt - a.lastAt).slice(0, 300);
    return { items: items };
  },
  // "Clear chat": hides the messages for ME only (the other side keeps them). { orderId } or { all:true }.
  chatClear(r) {
    const u = auth_(r), admin = u.role === 'admin';
    let list;
    if (r.all === true) list = readAll_('Chats').filter(c => admin || String(c.userId) === String(u.id));
    else { const c = findChat_(orderFor_(u, r.orderId).id); list = c ? [c] : []; }
    const now = Date.now();
    list.forEach(c => {
      const at = Math.max(now, Number(c.lastAt) || 0);
      if (admin) { const m = adminCleared_(c); m[String(u.id)] = at; updateRow_('Chats', c._row, { adminClearedAt: JSON.stringify(m) }); return; }     // the other admins keep the chat and its unread badge
      const patch = { custClearedAt: at, custUnread: 0 };
      if ((Number(c.custUnread) || 0) > 0) patch.custReadAt = Number(c.lastAt) || 0;
      updateRow_('Chats', c._row, patch); wmPublish_(Object.assign(c, patch));
    });
    return { cleared: list.length };
  },
  chatUnread(r) {
    const u = auth_(r), admin = u.role === 'admin', by = {};
    let n = 0, last = 0, g = 0;                                       // g = 1: something reached this device that is not marked delivered yet -> the app calls chatGot
    seen_(u, r);
    readAll_('Chats').forEach(c => {
      if (!admin && String(c.userId) !== String(u.id)) return;
      const k = clearedOf_(c, u) >= (Number(c.lastAt) || 1) ? 0 : Number(admin ? c.adminUnread : c.custUnread) || 0;
      if (k > 0) { by[String(c.orderId)] = k; n += k; if (wmOf_(c, admin ? 'a' : 'c').g < (Number(c.lastAt) || 0)) g = 1; }
      last = Math.max(last, Number(c.lastAt) || 0);
    });
    return { n: n, by: by, last: last, g: g };
  },
  // My app received everything waiting for me (chat not opened yet) -> ✓✓ for the senders.
  chatGot(r) {
    const u = auth_(r), side = u.role === 'admin' ? 'a' : 'c';
    readAll_('Chats').forEach(c => {
      if ((side === 'a' || String(c.userId) === String(u.id)) && (Number(side === 'a' ? c.adminUnread : c.custUnread) || 0) > 0) markGot_(c, side, Number(c.lastAt) || 0);
    });
    return { ok: true };
  },
  // Sent by sw.js when a push arrives while the app is closed. `ack` was signed by us, so no session is needed; it can only mark ONE chat as delivered.
  chatAck(r) {
    const x = String(r.ack || '').split('.');
    if (x.length !== 2 || !x[0] || sign_(x[0]) !== x[1]) throw E_('unauthorized');
    let d; try { d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(x[0])).getDataAsString()); } catch (e) { throw E_('unauthorized'); }
    if (!d || !d.c || (d.s !== 'a' && d.s !== 'c')) throw E_('unauthorized');
    const c = findChat_(d.c);
    if (c) markGot_(c, d.s, Number(d.at) || 0);
    return { ok: true };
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
// Checks the signature + expiry only.
// auth_: verifies token, re-reads user from sheet (role is always taken from the server, never the client).
function tokenId_(r) {
  const tk = String(r.token || '');
  const [p, sig] = tk.split('.');
  if (!p || !sig || sign_(p) !== sig) throw E_('unauthorized');
  let pl;
  try { pl = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString()); }
  catch (e) { throw E_('unauthorized'); }
  if (!pl.exp || pl.exp < Date.now()) throw E_('token_expired');
  if (!pl.id) throw E_('unauthorized');
  return String(pl.id);
}
function auth_(r, needRole) {
  const u = findUser_(tokenId_(r));
  if (!u) throw E_('unauthorized');
  if (needRole && u.role !== needRole) throw E_('forbidden');
  return u;
}
function publicUser_(u) {
  return { id: u.id, name: u.name, role: u.role, avatarUrl: u.avatarUrl, address: u.address,
           lat: u.lat, lng: u.lng, mustChange: u.mustChange === true || u.mustChange === 'TRUE', status: String(u.status || '') };
}

/* ---------- Sheet helpers ---------- */
const TEXT_COLS = { Users: [11], Chats: [2, 15], Messages: [3], Tokens: [2], Reviews: [3] };
let SS_ = null; const MEMO_ = {};      // live for ONE request only: the file is opened once and every tab is read at most once until it changes
function sheet_(name) { return (SS_ || (SS_ = SpreadsheetApp.openById(CFG.SHEET_ID))).getSheetByName(name); }
function delRow_(name, row) { delete MEMO_[name]; sheet_(name).deleteRow(row); }

function readAll_(name) { return (MEMO_[name] || (MEMO_[name] = readSheet_(name))).slice(); }
function readSheet_(name) {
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
  delete MEMO_[name];
  const sh = sheet_(name), cols = SCHEMA[name];
  const row = sh.getLastRow() + 1;
  if (name === 'Users') sh.getRange(row, 1).setNumberFormat('@');
  if (TEXT_COLS[name]) TEXT_COLS[name].forEach(c => sh.getRange(row, c).setNumberFormat('@'));   // phone-like ids keep their leading 0
  sh.getRange(row, 1, 1, cols.length).setValues([cols.map(c => obj[c] === undefined ? '' : obj[c])]);
  return row;
}
function updateRow_(name, row, patch) {
  delete MEMO_[name];
  const sh = sheet_(name), cols = SCHEMA[name];
  Object.keys(patch).forEach(k => {
    const idx = cols.indexOf(k);
    if (idx < 0) return;
    const cell = sh.getRange(row, idx + 1);
    if (TEXT_COLS[name] && TEXT_COLS[name].indexOf(idx + 1) >= 0) cell.setNumberFormat('@');   // keeps the leading 0 of phone-like ids
    cell.setValue(patch[k]);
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
  delRow_(tab, cur._row); return { deleted: true };
}

// Material cost of ONE unit: Σ spoolPrice·grams/spoolWeight + Σ accessory prices. T/A = maps id -> row.
function deleteRows_(tab, col, val) {
  readAll_(tab).filter(x => String(x[col]) === String(val)).map(x => x._row).sort((a, b) => b - a).forEach(row => delRow_(tab, row));
}
function costOf_(p, T, A) {
  let c = 0;
  list_(p.threads).forEach(x => { const th = T[String(x.id)], g = Number(x.g) || 0; if (th && Number(th.weight) > 0) c += Number(th.spoolPrice) * g / Number(th.weight); });
  list_(p.accessories).forEach(id => { const a = A[String(id)]; if (a) c += Number(a.price) || 0; });
  return c;
}

/* ---------- Review photos ---------- */
function driveId_(url) { const m = /^https:\/\/drive\.google\.com\/thumbnail\?id=([\w-]+)&sz=w1000$/.exec(String(url)); return m ? m[1] : ''; }
function ownReviewImg_(url, userId) {
  const id = driveId_(url);
  if (!id) return false;
  try { return DriveApp.getFileById(id).getName().indexOf('review_' + userId + '_') === 0; } catch (e) { return false; }
}
function trashReviewImgs_(urls) {
  urls.forEach(url => { try { DriveApp.getFileById(driveId_(url)).setTrashed(true); } catch (e) {} });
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

/* ---------- Chat helpers (C1) ---------- */
function findChat_(orderId) { return readAll_('Chats').find(c => String(c.orderId) === String(orderId)) || null; }
// First message in every new customer's inbox (her inquiry chat). Never allowed to break sign-up.
const WELCOME_MSG = 'أهلاً نورتينا، تقدري تتواصلي معانا على طول من هنا في أي وقت 💕';
function welcomeChat_(u) {
  try {
    const admin = readAll_('Users').find(x => String(x.role) === 'admin');
    if (!admin) return;
    const id = 'IQ-' + u.id;
    if (findChat_(id)) return;
    ensureChat_({ id: id, userId: String(u.id) });
    const m = addMessage_(id, String(admin.id), 'admin', 'text', WELCOME_MSG, '', 0, true);   // quiet: no push
    // 1 unread for her; hidden from the admin's chat list until she actually writes
    updateRow_('Chats', findChat_(id)._row, { custUnread: 1, adminClearedAt: m.at });
    wmCache_(findChat_(id));
  } catch (e) { console.error('welcomeChat_', e && e.stack || e); }
}
// The order must exist; a customer may only touch their own order, any admin may touch all.
function orderFor_(u, orderId) {
  // Custom-order chat: id 'CU-<customer phone>' — no row in Orders (so accounts/profit are untouched); one such chat per customer.
  const pre = String(orderId).slice(0, 3);   // CU- = custom order, IQ- = inquiry
  if (pre === 'CU-' || pre === 'IQ-') {
    const uid = String(orderId).slice(3);
    if (u.role !== 'admin' && uid !== String(u.id)) throw E_('forbidden');
    if (!findUser_(uid)) throw E_('not_found');
    return { id: pre + uid, userId: uid, items: '[]', subtotal: 0, shipping: 0, total: 0, status: 'custom', zone: '', createdAt: '' };
  }
  const o = readAll_('Orders').find(x => String(x.id) === String(orderId));
  if (!o) throw E_('not_found');
  if (u.role !== 'admin' && String(o.userId) !== String(u.id)) throw E_('forbidden');
  return o;
}
function orderBrief_(o, viewer) {
  let its = []; try { its = JSON.parse(String(o.items || '[]')); } catch (e) { /* keep [] */ }
  const cu = findUser_(String(o.userId)) || {};
  const b = { id: String(o.id), status: String(o.status || 'new'), items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, zone: String(o.zone || ''),
    createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt || ''), userId: String(o.userId), name: String(cu.name || o.userId) };
  if (viewer.role === 'admin') { b.address = String(cu.address || ''); b.lat = cu.lat === '' || cu.lat === undefined ? '' : Number(cu.lat) || ''; b.lng = cu.lng === '' || cu.lng === undefined ? '' : Number(cu.lng) || ''; }
  return b;                                            // cost / profit are never sent to a chat
}
// number in [lo, hi] (blank / junk -> d)
function pct_(v, d, lo, hi) { const n = Number(v); return v === '' || v === null || v === undefined || isNaN(n) ? d : Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)); }
// epoch ms up to which THIS viewer's side cleared the chat (0 = never)
function clearedOf_(c, viewer) {
  if (viewer.role !== 'admin') return Number(c.custClearedAt) || 0;
  const m = adminCleared_(c); return Math.max(Number(m[String(viewer.id)]) || 0, Number(m._) || 0);
}
// { adminId: at, _: at }. "_" = for every admin: only the automatic welcome chat, hidden until the customer writes.
// (Before, one admin's "clear" hid the chat from ALL admins; those old marks are ignored now, so everybody sees everything again.)
function adminCleared_(c) {
  const v = c.adminClearedAt;
  if (String(v)[0] === '{') try { return JSON.parse(v); } catch (e) { return {}; }
  const n = Number(v) || 0;
  return n && n - (Number(c.createdAt) || 0) < 60000 ? { _: n } : {};
}
// The person on the other side, for the chat header. Admin sees the customer; the customer sees the admin who answered last (else the first admin).
function peerOf_(o, viewer, msgs) {
  let u = null;
  if (viewer.role === 'admin') u = findUser_(String(o.userId));
  else {
    const c = findChat_(o.id), last = (msgs || []).filter(m => m.role === 'admin').pop();
    u = c && c.adminId ? findUser_(String(c.adminId)) : null;           // the admin who entered (or wrote) last
    if (!u && last) u = findUser_(String(last.from));
    if (!u) u = readAll_('Users').find(x => String(x.role) === 'admin') || null;
  }
  return u ? { id: String(u.id), name: String(u.name || ''), avatarUrl: String(u.avatarUrl || ''), role: viewer.role === 'admin' ? 'customer' : 'admin' }
           : { id: '', name: '', avatarUrl: '', role: viewer.role === 'admin' ? 'customer' : 'admin' };
}
// An admin opened the chat (or wrote in it): from now on the customer sees THIS admin on top.
function enterAdmin_(c, u) {
  if (!c || u.role !== 'admin') return;
  if (String(c.adminId || '') !== String(u.id)) { updateRow_('Chats', c._row, { adminId: String(u.id) }); c.adminId = String(u.id); }
  const p = { id: String(u.id), name: String(u.name || ''), avatarUrl: String(u.avatarUrl || ''), role: 'admin' };
  CacheService.getScriptCache().put('pa_' + c.orderId, JSON.stringify(p), 21600);
  rtPatch_({ ['c/' + chatOwner_(c) + '/' + c.orderId + '/adm']: p });
}
// adds the sending admin's name + avatar to each admin message
function withSenders_(msgs) {
  const seen = {};
  msgs.forEach(m => {
    if (m.role !== 'admin') return;
    if (!(m.from in seen)) { const u = findUser_(m.from); seen[m.from] = u ? { name: String(u.name || ''), avatarUrl: String(u.avatarUrl || '') } : null; }
    if (seen[m.from]) m.by = seen[m.from];
  });
  return msgs;
}
function chatOut_(c, viewer, _) {
  const admin = viewer.role === 'admin';
  return { orderId: String(c.orderId), userId: String(c.userId), lastMsg: String(c.lastMsg || ''), lastKind: String(c.lastKind || ''), lastAt: Number(c.lastAt) || 0,
    unread: Number(admin ? c.adminUnread : c.custUnread) || 0 };
}
// Creates the chat row (+ the order snapshot message) if it does not exist yet. `snap` is optional: old orders rebuild it from the sheet.
function openOrderChat_(o, u, snap) {
  const now = Date.now();
  addRow_('Chats', { orderId: String(o.id), userId: String(o.userId), lastMsg: '', lastKind: '', lastAt: now, custUnread: 0, adminUnread: 0, createdAt: now });
  if (/^(CU|IQ)-/.test(String(o.id))) return;      // custom-order chat: no order snapshot message
  let its = []; try { its = JSON.parse(String(o.items || '[]')); } catch (e) { /* keep [] */ }
  const cu = snap || { name: String(u.name), phone: String(u.id), address: String(u.address || ''), lat: u.lat, lng: u.lng };
  const card = { items: its, subtotal: Number(o.subtotal) || 0, shipping: Number(o.shipping) || 0, total: Number(o.total) || 0, zone: String(o.zone || ''),
    name: cu.name, phone: cu.phone, address: cu.address, lat: cu.lat === '' || cu.lat === undefined ? '' : cu.lat, lng: cu.lng === '' || cu.lng === undefined ? '' : cu.lng };
  addMessage_(String(o.id), String(o.userId), 'customer', 'order', JSON.stringify(card), '', 0, false);   // counts as 1 unread for the admin
}
function ensureChat_(o) {
  const c = findChat_(o.id); if (c) return c;
  openOrderChat_(o, findUser_(String(o.userId)) || { name: String(o.userId), id: String(o.userId) }, null);
  return findChat_(o.id);
}
// Appends a message, keeps the chat row (preview / unread of the OTHER side) in sync, and refreshes the poll-hint cache. `at` is strictly increasing per chat.
function addMessage_(orderId, from, role, kind, body, mediaUrl, dur, quiet, cid) {
  const c = findChat_(orderId);
  const at = Math.max(Date.now(), (c ? Number(c.lastAt) || 0 : 0) + 1);
  const m = { id: 'g' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), orderId: String(orderId), from: String(from), role: role, kind: kind,
    body: kind === 'order' ? body : String(body), mediaUrl: mediaUrl || '', dur: dur || 0, at: at, cid: cid || '' };
  addRow_('Messages', m);
  if (c) {
    const patch = { lastKind: kind, lastAt: at, lastMsg: kind === 'text' ? String(body).slice(0, 80) : kind === 'product' ? String(JSON.parse(body).nameAr || JSON.parse(body).nameEn).slice(0, 80) : kind === 'file' ? String(JSON.parse(body).name).slice(0, 80) : '' };
    if (!quiet) {
      if (role === 'admin') patch.custUnread = (Number(c.custUnread) || 0) + 1; else patch.adminUnread = (Number(c.adminUnread) || 0) + 1;
      const other = role === 'admin' ? 'c' : 'a';      // they had read everything so far: remember up to where, before this new message
      if (!(Number(other === 'c' ? c.custUnread : c.adminUnread) || 0)) patch[other === 'c' ? 'custReadAt' : 'adminReadAt'] = Number(c.lastAt) || 0;
    }
    updateRow_('Chats', c._row, patch);
    Object.assign(c, patch); wmCache_(c);
    if (role === 'admin' && !quiet) { const au = findUser_(from); if (au) enterAdmin_(c, au); }
  }
  const cache = CacheService.getScriptCache();
  cache.put('cm_' + orderId, String(at), 21600);
  cache.remove('ty_' + orderId + '_' + (role === 'admin' ? 'a' : 'c'));      // sent = not typing any more
  if (cid) cache.put('cid_' + from + '_' + cid, JSON.stringify(m), 21600);
  if (c) {                                             // realtime: tell both open chats (and the other side's app, wherever it is) that something was saved
    const own = chatOwner_(c), base = 'c/' + own + '/' + orderId + '/', up = {};
    up[base + 'last'] = at;
    up[base + 'typ/' + (role === 'admin' ? 'a' : 'c')] = null;
    if (cid) up[base + 'live/' + cid] = null;          // the instant copy is not needed any more
    if (!quiet && kind !== 'system') up[role === 'admin' ? 'in/u/' + own : 'in/a/' + own] = { chat: String(orderId), cid: cid || '', t: at, at: at };
    rtPatch_(up);
  }
  if (!quiet && c && kind !== 'system') pushForMessage_(c, orderId, role, kind, body, at);   // push to the OTHER side
  return m;
}
function markRead_(c, u) {
  const admin = u.role === 'admin';
  if (!((Number(admin ? c.adminUnread : c.custUnread) || 0) > 0)) return;
  const at = Number(c.lastAt) || 0, patch = admin ? { adminUnread: 0, adminReadAt: at } : { custUnread: 0, custReadAt: at };
  updateRow_('Chats', c._row, patch);
  wmPublish_(Object.assign(c, patch), admin ? 'a' : 'c');
}

/* ---------- Chat live state (ticks · online · typing). Sides: a = admin(s), c = customer ---------- */
// Whose chat it is, for the realtime paths (must match who may open it, see orderFor_).
function chatOwner_(c) { const id = String(c.orderId); return /^(CU|IQ)-/.test(id) ? id.slice(3) : String(c.userId); }
// Up to which message (epoch ms) this side RECEIVED (g) and READ (r). Nothing unread = read to the end (also covers chats older than these columns).
function wmOf_(c, side) {
  const a = side === 'a', last = Number(c.lastAt) || 0, un = Number(a ? c.adminUnread : c.custUnread) || 0;
  const r = un ? Number(a ? c.adminReadAt : c.custReadAt) || 0 : last;
  return { g: Math.max(r, Number(a ? c.adminGotAt : c.custGotAt) || 0), r: r };
}
function wmCache_(c, ttl) {
  const w = { a: wmOf_(c, 'a'), c: wmOf_(c, 'c') };
  CacheService.getScriptCache().put('cw_' + c.orderId, JSON.stringify(w), ttl || 21600);
  return w;
}
function wmPublish_(c, readBy) {
  const w = wmCache_(c), base = 'c/' + chatOwner_(c) + '/' + c.orderId + '/', up = {};
  up[base + 'st'] = w;
  if (readBy) up[base + 'ack/' + readBy] = null;       // the per-message receipts are covered by the saved position now
  rtPatch_(up);
}
function markGot_(c, side, at) {
  at = Math.min(at, Number(c.lastAt) || 0);
  if (wmOf_(c, side).g >= at) return;
  const patch = side === 'a' ? { adminGotAt: at } : { custGotAt: at };
  updateRow_('Chats', c._row, patch);
  wmPublish_(Object.assign(c, patch));
}
// "I am in the app right now" (lasts 30 s; the app polls more often than that while it is visible)
function seen_(u, r) {
  if (r.rt) return;            // this device is on the realtime channel, which knows exactly when it leaves
  CacheService.getScriptCache().put(u.role === 'admin' ? 'on_a' : 'on_u_' + u.id, '1', 30); }
// { w: what the OTHER side got / read, on: other side online, ty: other side typing }. r.ty = 1 when the caller is typing now. `c` = chat row if already loaded.
function chatLive_(id, owner, u, r, c) {
  const admin = u.role === 'admin', cache = CacheService.getScriptCache(), me = admin ? 'a' : 'c', pe = admin ? 'c' : 'a';
  seen_(u, r);
  if (r.ty) cache.put('ty_' + id + '_' + me, '1', 5);
  const kw = 'cw_' + id, ko = admin ? 'on_u_' + owner : 'on_a', kt = 'ty_' + id + '_' + pe, kp = 'pa_' + id, kx = 'rx_' + id, got = cache.getAll([kw, ko, kt, kp, kx]);
  let w = null;
  if (got[kw]) w = JSON.parse(got[kw]);
  else { c = c || findChat_(id); if (c) w = wmCache_(c, 20); }
  const out = { w: w ? w[pe] : { g: 0, r: 0 }, on: !!got[ko], ty: !!got[kt] };
  if (!admin && got[kp]) out.peer = JSON.parse(got[kp]);      // the admin who is in the chat now
  if (got[kx]) { const l = JSON.parse(got[kx]).filter(x => x.at > (Number(r.rx) || 0)); if (l.length) out.rx = l; }      // reactions changed since the caller last asked
  return out;
}
// Cheap gate for the polling action: the full permission check runs once, then its result is remembered for 2 minutes.
function chatGate_(r) {
  const uid = tokenId_(r), id = String(r.orderId || '').slice(0, 60), cache = CacheService.getScriptCache(), key = 'cg_' + uid + '_' + id;
  const hit = cache.get(key);
  if (hit) { const h = JSON.parse(hit); return { u: { id: uid, role: h.role }, id: id, owner: h.owner }; }
  const u = auth_(r), o = orderFor_(u, id);
  cache.put(key, JSON.stringify({ role: String(u.role), owner: String(o.userId) }), 120);
  return { u: u, id: String(o.id), owner: String(o.userId) };
}
function cid_(v) { v = String(v || ''); return /^[A-Za-z0-9_-]{6,40}$/.test(v) ? v : ''; }
// The message this device already posted with the same cid (null = never arrived). The sheet is searched only on a retry.
function cidHit_(u, orderId, cid, retry) {
  if (!cid) return null;
  const hit = CacheService.getScriptCache().get('cid_' + u.id + '_' + cid);
  if (hit) { const m = JSON.parse(hit); return m.orderId === orderId ? m : null; }
  return retry ? msgsOf_(orderId, 0).find(m => m.cid === cid && m.from === String(u.id)) || null : null;
}
// Messages of one order with at > since, oldest first. Uses TextFinder on the orderId column, then ONE block read (not one read per message).
function msgsOf_(orderId, since) {
  const sh = sheet_('Messages'), last = sh.getLastRow(), cols = SCHEMA.Messages;
  if (last < 2) return [];
  const hits = sh.getRange(2, 2, last - 1, 1).createTextFinder(orderId).matchEntireCell(true).findAll();
  if (!hits.length) return [];
  const rows = hits.map(h => h.getRow()), lo = Math.min.apply(null, rows), hi = Math.max.apply(null, rows);
  return sh.getRange(lo, 1, hi - lo + 1, cols.length).getValues().map(row => { const o = {}; cols.forEach((c, j) => o[c] = row[j]); return o; })
    .filter(m => String(m.orderId) === String(orderId) && Number(m.at) > since)
    .map(m => ({ id: String(m.id), from: String(m.from), role: String(m.role), kind: String(m.kind), body: String(m.body), mediaUrl: String(m.mediaUrl || ''), dur: Number(m.dur) || 0, at: Number(m.at), cid: String(m.cid || ''), rx: rxOf_(m.react) }))
    .sort((a, b) => a.at - b.at);
}
function rxOf_(v) { if (String(v || '')[0] !== '{') return {}; try { return JSON.parse(v); } catch (e) { return {}; } }
const MEDIA_CHUNK = 45000;
function mediaPut_(id, orderId, mime, data) {
  const sh = sheet_('Media'), rows = [];
  for (let i = 0, k = 0; i < data.length; i += MEDIA_CHUNK, k++) rows.push([id, orderId, k, mime, data.slice(i, i + MEDIA_CHUNK)]);
  const at = sh.getLastRow() + 1;
  sh.getRange(at, 1, rows.length, 5).setNumberFormat('@').setValues(rows);   // text format: base64 must never be re-read as a number / date
  sh.getRange(at, 3, rows.length, 1).setNumberFormat('0');
}
function mediaGet_(id, orderId) {
  const sh = sheet_('Media'), last = sh.getLastRow();
  if (!id || last < 2) return null;
  const hits = sh.getRange(2, 1, last - 1, 1).createTextFinder(id).matchEntireCell(true).findAll();
  if (!hits.length) return null;
  const rows = hits.map(h => h.getRow()), lo = Math.min.apply(null, rows), hi = Math.max.apply(null, rows);
  const mine = sh.getRange(lo, 1, hi - lo + 1, 5).getValues().filter(x => String(x[0]) === id && String(x[1]) === String(orderId)).sort((a, b) => Number(a[2]) - Number(b[2]));
  return mine.length ? { mime: String(mine[0][3]), data: mine.map(x => String(x[4])).join('') } : null;
}
function deleteChatsOf_(userId) {
  const ids = {}; readAll_('Chats').forEach(c => { if (String(c.userId) === String(userId)) ids[String(c.orderId)] = 1; });
  Object.keys(ids).forEach(id => { deleteRows_('Messages', 'orderId', id); deleteRows_('Media', 'orderId', id); });
  deleteRows_('Chats', 'userId', userId);
}
/** RUN ONCE after pasting C1 (and again whenever a Chat phase adds columns): creates the Chats / Messages tabs. Safe to re-run. */
function setupChat() { setup(); Logger.log('Chat tabs ready.'); }

/* ---------- misc ---------- */
function E_(code) { const e = new Error(code); e.code = code; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// two words at least (first + last name), each 2+ characters
function nameOk_(n) { var w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length >= 2 && w.every(function (x) { return x.length >= 2; }); }


/* =====================================================================
   PUSH NOTIFICATIONS — Firebase Cloud Messaging (HTTP v1)
   Needs Script Property FCM_SERVICE_ACCOUNT (the whole service-account JSON). Never put that file in the repo.
   ===================================================================== */

/** RUN ONCE from the editor (Run > setupPush): creates the Tokens tab. Safe to run again. */
function setupPush() {
  const ss = SpreadsheetApp.openById(CFG.SHEET_ID);
  let sh = ss.getSheetByName('Tokens') || ss.insertSheet('Tokens');
  const cols = SCHEMA.Tokens;
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange('B:B').setNumberFormat('@');
  Logger.log('Tokens tab ready.');
}

/** Test 1 (editor): proves the service-account key works. */
function testPushAuth() { Logger.log(fcmAccessToken_() ? 'OK: access token generated' : 'FAILED'); }

/** Test 2 (editor): sends a test notification to every ADMIN device that is registered. */
function testPushSend() { pushTo_('admins', 'Moonz 🔔', 'تجربة إشعار — لو وصلتك يبقى كله تمام ✅', { type: 'test', url: '#/', tag: 'test' }); Logger.log('sent (check the device)'); }

// OAuth access tokens from the service account (cached ~50 min)
function fcmAccessToken_() { return googleToken_('fcm_at', 'https://www.googleapis.com/auth/firebase.messaging'); }
function googleToken_(key, scope) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(key); if (hit) return hit;
  const raw = PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT');
  if (!raw) throw new Error('FCM_SERVICE_ACCOUNT is missing in Script Properties');
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const jwt = jwt_(sa, { iss: sa.client_email, scope: scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }
  });
  const tok = JSON.parse(res.getContentText()).access_token;
  if (!tok) throw new Error('fcm auth failed: ' + res.getContentText().slice(0, 200));
  cache.put(key, tok, 3000);
  return tok;
}
function jwt_(sa, claims) {
  const enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8).replace(/=+$/, '');
  const unsigned = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc(claims);
  return unsigned + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, sa.private_key)).replace(/=+$/, '');
}

// target: '*' = every device | 'customers' = every NON-admin device | 'admins' = every admin device | '<phone>' = that customer's devices.
// Data-only message + HIGH priority (Android) + Urgency:high (web push) so it wakes the device at once; sw.js shows it.
// Never throws: a push problem must not break the action that triggered it.
function pushTo_(target, title, body, data) {
  if (IN_REQ_) AFTER_.push(() => pushNow_(target, title, body, data)); else pushNow_(target, title, body, data);   // inside a request: sent once the lock is free
}
function pushNow_(target, title, body, data) {
  try {
    if (!PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT')) return;   // push not set up yet
    let rows = readAll_('Tokens');
    if (target === 'admins') rows = rows.filter(x => String(x.role) === 'admin');
    else if (target === 'customers') rows = rows.filter(x => String(x.role) !== 'admin');
    else if (target !== '*') rows = rows.filter(x => String(x.userId) === String(target));
    if (!rows.length) return;
    const at = fcmAccessToken_();
    const url = 'https://fcm.googleapis.com/v1/projects/' + CFG.FCM_PROJECT_ID + '/messages:send';
    const d = {};
    Object.keys(data || {}).forEach(k => { d[k] = String(data[k]); });
    d.title = String(title || 'Moonz'); d.body = String(body || '');
    const dead = [];
    for (let i = 0; i < rows.length; i += 40) {
      const chunk = rows.slice(i, i + 40);
      const res = UrlFetchApp.fetchAll(chunk.map(x => ({
        url: url, method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + at },
        payload: JSON.stringify({ message: {
          token: String(x.token), data: d,
          android: { priority: 'HIGH', ttl: '86400s' },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } }
        } })
      })));
      res.forEach((rs, j) => {
        const code = rs.getResponseCode();
        if (code < 300) return;
        const txt = rs.getContentText();
        if (code === 404 || /UNREGISTERED|not a valid FCM registration token/.test(txt)) dead.push(String(chunk[j].token));   // uninstalled / expired device
        else console.error('fcm ' + code, txt.slice(0, 300));
      });
    }
    if (dead.length) dropTokens_(dead);
  } catch (e) { console.error('pushTo_', e && e.stack || e); }
}
function dropTokens_(list) {
  const set = {}; list.forEach(t => { set[t] = 1; });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);     // runs after the request's own lock was released
  try {
  delete MEMO_.Tokens;
  readAll_('Tokens').filter(x => set[String(x.token)]).map(x => x._row).sort((a, b) => b - a).forEach(row => delRow_('Tokens', row));
  SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}
// A chat message goes to the OTHER side: admin -> that customer, customer -> all admins.
function pushReact_(c, orderId, admin, u, e, m) {
  try {
    const txt = 'تفاعل ' + e + ' على ' + (m.kind === 'text' ? '«' + String(m.body).slice(0, 80) + '»' : 'رسالتك');
    pushTo_(admin ? String(c.userId) : 'admins', admin ? 'Moonz 💬' : '💬 ' + String(u.name || ''), txt, { type: 'chat', orderId: String(orderId), url: '#/chat/' + encodeURIComponent(orderId), tag: 'chat-' + orderId });
  } catch (x) { console.error('pushReact_', x && x.stack || x); }
}
function pushForMessage_(c, orderId, role, kind, body, at) {
  try {
    const p = Utilities.base64EncodeWebSafe(JSON.stringify({ c: String(orderId), s: role === 'admin' ? 'c' : 'a', at: at || 0 })), ack = p + '.' + sign_(p);   // see chatAck
    const url = '#/chat/' + encodeURIComponent(orderId), tag = 'chat-' + orderId;
    const txt = kind === 'image' ? '📷 صورة' + (body ? ' · ' + String(body).slice(0, 80) : '') : kind === 'audio' ? '🎤 رسالة صوتية' : kind === 'file' ? '📎 ' + JSON.parse(body).name : kind === 'product' ? '🧶 ' + (JSON.parse(body).nameAr || JSON.parse(body).nameEn) + ' · ' + JSON.parse(body).msg : String(body || '').slice(0, 140);
    if (role === 'admin') { pushTo_(String(c.userId), 'Moonz 💬', txt, { type: 'chat', orderId: String(orderId), url: url, tag: tag, ack: ack }); return; }
    const u = findUser_(String(c.userId)), nm = u ? String(u.name) : 'عميلة';
    if (kind === 'order') pushTo_('admins', '🛍️ طلب جديد', nm + ' · #' + orderId, { type: 'order', orderId: String(orderId), url: url, tag: 'order-' + orderId, ack: ack });
    else pushTo_('admins', '💬 ' + nm, txt, { type: 'chat', orderId: String(orderId), url: url, tag: tag, ack: ack });
  } catch (e) { console.error('pushForMessage_', e && e.stack || e); }
}

/* =====================================================================
   REALTIME CHAT — Firebase Realtime Database (same Firebase project as the push notifications)
   The sheet stays the only saved copy. The database only carries what is happening NOW: the message on its way, typing, online, ticks.
   Set-up (once): Firebase console > create Realtime Database + press "Get started" in Authentication,
   put the database address in Script Property RTDB_URL, then Run > setupRealtime. Without it the chat still works, by polling.
   ===================================================================== */
const RT_WEB_KEY = 'AIzaSyAJNOdOjYhrnyrGNHBk8upP0g_hiaihdsA';     // public web key (the same one as in index.html), used by the set-up test only
function rtUrl_() { return String(PropertiesService.getScriptProperties().getProperty('RTDB_URL') || '').trim().replace(/\/+$/, ''); }
function rtAuth_() { return { Authorization: 'Bearer ' + googleToken_('rtdb_at', 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email') }; }
// Firebase custom sign-in token. uid = phone, s = side, until = after this moment the rules refuse it (the app renews it by itself).
function rtMint_(uid, claims) {
  const sa = JSON.parse(PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT')), now = Math.floor(Date.now() / 1000);
  return jwt_(sa, { iss: sa.client_email, sub: sa.client_email, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 3600, uid: uid, claims: claims });
}
// Queues realtime changes { 'path/to/node': value | null }; one request sends them all after the lock is released. Never breaks the action.
function rtPatch_(up) {
  if (Object.keys(up).some(k => /[.#$\[\]]/.test(k))) return;          // characters the database does not accept in a path
  if (IN_REQ_) Object.assign(RT_PATCH_, up); else rtSend_(up);
}
function rtSend_(up) {
  try {
    const url = rtUrl_(); if (!url) return;
    // a deleted chat and something inside it cannot be in the same update
    const keys = Object.keys(up), body = {};
    keys.forEach(k => { if (!keys.some(p => k.indexOf(p + '/') === 0)) body[k] = up[k]; });
    const res = UrlFetchApp.fetch(url + '/.json?print=silent', { method: 'patch', contentType: 'application/json', headers: rtAuth_(), payload: JSON.stringify(body), muteHttpExceptions: true });
    if (res.getResponseCode() >= 300) console.error('rtdb ' + res.getResponseCode(), res.getContentText().slice(0, 300));
  } catch (e) { console.error('rtSend_', e && e.stack || e); }
}
// c/<customer>/<chat>: live (message on its way) · ack (per-message receipts) · typ (typing) · st (saved got / read positions) · last — in: "something new for you" — on: who is online
function rtRules_() {
  const me = "auth != null && auth.token.until > now", admin = me + " && auth.token.s === 'a'", mine = me + " && (auth.uid === $o || auth.token.s === 'a')";
  return { rules: {
    c: { $o: { '.read': mine, $c: {
      live: { $m: { '.write': mine + " && (newData.exists() ? newData.child('from').val() === auth.uid && newData.child('s').val() === auth.token.s : data.child('from').val() === auth.uid)",
        '.validate': "newData.child('kind').isString() && newData.child('kind').val().length < 10 && newData.child('body').isString() && newData.child('body').val().length <= 1000 && (!newData.child('mediaUrl').exists() || (newData.child('mediaUrl').isString() && newData.child('mediaUrl').val().length <= 300))" } },
      ack: { $s: { '.write': mine + ' && auth.token.s === $s', $m: { '.validate': 'newData.val() === 1 || newData.val() === 2' } } },
      typ: { $s: { '.write': mine + ' && auth.token.s === $s', '.validate': 'newData.isNumber()' } }
    } } },
    in: {
      a: { '.read': admin, '.indexOn': ['t'], $o: { '.write': me + ' && auth.uid === $o', '.validate': "newData.child('chat').isString() && newData.child('chat').val().length < 60 && newData.child('t').isNumber()" } },
      u: { $o: { '.read': me + ' && auth.uid === $o', '.write': admin, '.validate': "newData.child('chat').isString() && newData.child('t').isNumber()" } }
    },
    on: {
      a: { '.read': me, $k: { '.write': admin, '.validate': 'newData.isNumber()' } },
      u: { $o: { '.read': mine, $k: { '.write': me + ' && auth.uid === $o', '.validate': 'newData.isNumber()' } } }
    }
  } };
}
/** RUN from the editor after adding RTDB_URL (and again after pasting a new version of this file): writes the security rules and tests everything. */
function setupRealtime() {
  const url = rtUrl_();
  if (!/^https:\/\/[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/.test(url)) throw new Error('1) Script Property RTDB_URL is missing or wrong. Copy the address shown at the top of Firebase > Realtime Database.');
  const put = (path, body) => UrlFetchApp.fetch(url + path, { method: 'put', contentType: 'application/json', headers: rtAuth_(), payload: JSON.stringify(body), muteHttpExceptions: true });
  let res = put('/.settings/rules.json', rtRules_());
  if (res.getResponseCode() !== 200) throw new Error('2) Could not write the rules (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  Logger.log('OK: security rules saved');
  res = put('/test.json', Date.now());
  if (res.getResponseCode() !== 200) throw new Error('3) Could not write to the database: ' + res.getContentText().slice(0, 300));
  UrlFetchApp.fetch(url + '/test.json', { method: 'delete', headers: rtAuth_(), muteHttpExceptions: true });
  Logger.log('OK: database works');
  res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + RT_WEB_KEY, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: rtMint_('setup-test', { s: 'c', until: Date.now() + 60000 }), returnSecureToken: true }) });
  const txt = res.getContentText();
  if (/CONFIGURATION_NOT_FOUND/.test(txt)) throw new Error('4) Open Firebase > Authentication and press "Get started", then run this again.');
  if (/referer|referrer/i.test(txt)) { Logger.log('Sign-in could not be tested from here (the web key only works from your site). Check it in the app.'); return; }
  if (res.getResponseCode() !== 200) throw new Error('4) Sign-in test failed: ' + txt.slice(0, 300));
  Logger.log('OK: sign-in works. Realtime chat is ON.');
}

/* ---------- Share pages on GitHub Pages: p/<id>.html + p/<id>.jpg, so WhatsApp shows the product photo ---------- */
const GH = { repo: 'appdamdeveloper/moonz.eg', branch: 'main', site: 'https://appdamdeveloper.github.io/moonz.eg/', root: 'web/' };   // pages.yml publishes web/ only

function ghReq_(method, path, payload) {
  const token = PropertiesService.getScriptProperties().getProperty('GH_TOKEN');
  if (!token) throw new Error('GH_TOKEN is missing in Script Properties');
  const opt = { method: method, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token.trim(), Accept: 'application/vnd.github+json' } };
  if (payload) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(payload); }
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + GH.repo + '/contents/' + GH.root + path + (method === 'get' ? '?ref=' + GH.branch : ''), opt);
  return { code: res.getResponseCode(), text: res.getContentText() };
}

// creates the file, or updates it only when its bytes changed. Returns the git hash of the content.
function ghPut_(path, bytes) {
  const head = Utilities.newBlob('blob ' + bytes.length + '\u0000').getBytes();
  const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, head.concat(bytes))
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  const cur = ghReq_('get', path);
  if (cur.code !== 200 && cur.code !== 404) throw new Error('GitHub ' + cur.code + ': ' + cur.text);
  const old = cur.code === 200 ? JSON.parse(cur.text).sha : null;
  if (old === sha) return sha;
  const body = { message: 'share page: ' + path, content: Utilities.base64Encode(bytes), branch: GH.branch };
  if (old) body.sha = old;
  const res = ghReq_('put', path, body);
  if (res.code !== 200 && res.code !== 201) throw new Error('GitHub ' + res.code + ': ' + res.text);
  return sha;
}

function esc_(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function publishProductPage_(p) {
  const id = String(p.id);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('bad product id: ' + id);
  const m = String(list_(p.images)[0] || '').match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error('product has no image: ' + id);
  const blob = DriveApp.getFileById(m[1]).getBlob(), mime = blob.getContentType();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const ver = ghPut_('p/' + id + '.' + ext, blob.getBytes()).slice(0, 8);

  const name = String(p.nameAr || p.nameEn || 'Moonz');
  const desc = [Number(p.price) ? p.price + ' ج.م' : '', String(p.descAr || p.descEn || '')].filter(Boolean).join(' · ').slice(0, 160);
  return writeSharePage_('p/' + id, name, desc, GH.site + 'p/' + id + '.' + ext + '?v=' + ver, '../#/product/' + id);
}

// path without extension, e.g. p/123 or c/45
function writeSharePage_(path, name, desc, img, app) {
  const url = GH.site + path + '.html';
  const html = '<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc_(name) + ' | Moonz</title>\n' +
    '<meta property="og:type" content="website">\n<meta property="og:site_name" content="Moonz">\n' +
    '<meta property="og:title" content="' + esc_(name) + '">\n' +
    '<meta property="og:description" content="' + esc_(desc) + '">\n' +
    '<meta property="og:url" content="' + url + '">\n' +
    '<meta property="og:image" content="' + img + '">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    '<script>location.replace("' + app + '")</script>\n' +
    '</head><body><a href="' + app + '">' + esc_(name) + '</a></body></html>\n';
  ghPut_(path + '.html', Utilities.newBlob(html).getBytes());
  return url;
}

function ghDelete_(path) {
  const cur = ghReq_('get', path);
  if (cur.code === 404) return;
  if (cur.code !== 200) throw new Error('GitHub ' + cur.code + ': ' + cur.text);
  const res = ghReq_('delete', path, { message: 'remove share page: ' + path, sha: JSON.parse(cur.text).sha, branch: GH.branch });
  if (res.code !== 200) throw new Error('GitHub ' + res.code + ': ' + res.text);
}

// publishes the page of an active product, or removes it when the product is gone / hidden / has no photo
function syncProductPage_(id) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return false;
  const props = PropertiesService.getScriptProperties(), key = 'sp_' + id;
  const p = readAll_('Products').find(x => String(x.id) === id);
  if (p && String(p.active).toUpperCase() !== 'FALSE' && /[?&]id=/.test(String(p.images))) {
    publishProductPage_(p);
    if (props.getProperty(key) !== '2') { props.setProperty(key, '2'); bumpVersion_(); }
    return true;
  }
  ['html', 'jpg', 'png', 'webp'].forEach(ext => ghDelete_('p/' + id + '.' + ext));
  if (props.getProperty(key)) { props.deleteProperty(key); bumpVersion_(); }
  return false;
}

// RUN FROM THE EDITOR (again if it says some are left): pages for old products + removes pages of deleted ones.
function publishAllPages() {
  const start = Date.now(), done = PropertiesService.getScriptProperties().getProperties();
  const live = readAll_('Products').filter(p => (p.nameAr || p.nameEn) && String(p.active).toUpperCase() !== 'FALSE' && /[?&]id=/.test(String(p.images))).map(p => String(p.id));
  const todo = live.filter(id => done['sp_' + id] !== '2')
    .concat(Object.keys(done).filter(k => k.indexOf('sp_') === 0).map(k => k.slice(3)).filter(id => live.indexOf(id) < 0));
  let n = 0, failed = 0;
  for (; n < todo.length && Date.now() - start < 270000; n++) {
    try { syncProductPage_(todo[n]); } catch (e) { failed++; Logger.log(todo[n] + ': ' + e.message); }
  }
  Logger.log('processed ' + n + ', failed ' + failed + ', left ' + (todo.length - n));
}

// RUN FROM THE EDITOR: publishes one product as a test and logs its link.
function testSharePage() {
  const p = readAll_('Products').find(x => (x.nameAr || x.nameEn) && String(x.active).toUpperCase() !== 'FALSE' && /[?&]id=/.test(String(x.images)));
  if (!p) throw new Error('no active product with an image');
  Logger.log(publishProductPage_(p));
}

/** RUN from the editor after setup(): adds a 5-star review by the first admin on the first product, lists it, deletes it. */
function testReviews() {
  const admin = readAll_('Users').find(u => u.role === 'admin'), prod = readAll_('Products')[0];
  const token = makeToken_(admin), productId = String(prod.id);
  ACTIONS.saveReview({ token: token, productId: productId, stars: 5, text: '=test' });
  const mine = ACTIONS.listReviews({ token: token, productId: productId }).reviews.find(x => x.mine);
  Logger.log(JSON.stringify(mine));
  ACTIONS.deleteReview({ token: token, id: mine.id });
  Logger.log('OK');
}
