require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('os');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'leotech-secret-key-change-me-2024';
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('Falta MONGODB_URI en .env');
  process.exit(1);
}

app.use('/api/products/bulk-photo', express.json({ limit: '15mb' }));
app.use('/api/products/import', express.json({ limit: '15mb' }));
app.use('/api/private/products/bulk-photo', express.json({ limit: '15mb' }));
app.use('/api/private/backup/import', express.json({ limit: '50mb' }));
app.use('/api/backup/import', express.json({ limit: '50mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ===== CACHÉ =====
const cache = new Map();
function cacheGet(key) {
  const e = cache.get(key);
  if (!e) return null;
  if (Date.now() > e.exp) { cache.delete(key); return null; }
  return e.val;
}
function cacheSet(key, val, ttlMs) { cache.set(key, { val, exp: Date.now() + ttlMs }); }
function cacheInvalidate(prefix) {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
}

let db;

async function connectDB() {
  if (db) return db;
  const client = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10, minPoolSize: 2,
    maxIdleTimeMS: 30000, serverSelectionTimeoutMS: 5000
  });
  await client.connect();
  db = client.db('leotech');
  console.log('✅ Conectado a MongoDB Atlas (LeonTech)');
  await ensureIndexes();
  await seedInitialData();
  return db;
}

async function ensureIndexes() {
  try {
    const products = db.collection('products');
    await products.createIndex({ sku: 1 }, { unique: true, sparse: true });
    await products.createIndex({ categoria: 1 });
    await products.createIndex({ id: 1 }, { sparse: true });
    const priv = db.collection('private_products');
    await priv.createIndex({ sku: 1 }, { unique: true, sparse: true });
    await priv.createIndex({ categoria: 1 });
    await priv.createIndex({ id: 1 }, { sparse: true });
    await db.collection('private_backups').createIndex({ createdAt: -1 });
    await db.collection('sales').createIndex({ id: -1 });
    await db.collection('finance').createIndex({ date: 1 });
    await db.collection('users').createIndex({ usuario: 1 }, { unique: true, sparse: true });
    await db.collection('audit').createIndex({ createdAt: -1 });
    await db.collection('newsletter').createIndex({ email: 1 }, { unique: true, sparse: true });
    await db.collection('visits').createIndex({ createdAt: -1 });
    await db.collection('visits').createIndex({ visitorId: 1 });
    await db.collection('activity').createIndex({ createdAt: -1 });
    await db.collection('reviews').createIndex({ createdAt: -1 });
    await db.collection('reviews').createIndex({ approved: 1 });
    await db.collection('orders').createIndex({ code: 1 }, { unique: true, sparse: true });
    await db.collection('orders').createIndex({ createdAt: -1 });
    console.log('📇 Índices asegurados');
  } catch (e) { console.warn('⚠️ Índices:', e.message); }
}

async function seedInitialData() {
  const users = db.collection('users');
  const count = await users.countDocuments();
  if (count === 0) {
    const hash = bcrypt.hashSync('lentech', 10);
    await users.insertOne({
      nombre: 'Bryan', usuario: 'bryan', password: hash,
      rol: 'Administrador', createdAt: new Date().toISOString()
    });
    console.log('👤 Usuario admin creado: bryan / lentech');
  }
  const counters = db.collection('counters');
  const c = await counters.findOne({ _id: 'main' });
  if (!c) {
    await counters.insertOne({ _id: 'main', product: 1, sale: 1, purchase: 1, order: 1, privateProduct: 1 });
  } else {
    const updates = {};
    if (c.purchase === undefined) updates.purchase = 1;
    if (c.order === undefined) updates.order = 1;
    if (c.privateProduct === undefined) updates.privateProduct = 1;
    if (Object.keys(updates).length) {
      await counters.updateOne({ _id: 'main' }, { $set: updates });
    }
  }
}

async function nextId(name) {
  const counters = db.collection('counters');
  const res = await counters.findOneAndUpdate(
    { _id: 'main' }, { $inc: { [name]: 1 } }, { returnDocument: 'after' }
  );
  if (!res) return 1;
  if (typeof res[name] === 'number') return res[name];
  if (res.value && typeof res.value[name] === 'number') return res.value[name];
  return 1;
}

function normalizeProduct(doc) {
  if (!doc) return doc;
  return {
    id: doc._id ? doc._id.toString() : (doc.id || null),
    _mongoId: doc._id ? doc._id.toString() : null,
    numericId: doc.id || null,
    sku: doc.sku, nombre: doc.nombre, categoria: doc.categoria,
    costo: doc.costo || 0, precio: doc.precio || 0,
    stock: doc.stock || 0, stockMin: doc.stockMin || 0,
    caja: doc.caja || '', ubicacion: 'Taller', foto: doc.foto || ''
  };
}

function clean(doc) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return rest;
}

function auth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No autorizado' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Sesión inválida' }); }
}

function adminOnly(req, res, next) {
  if (req.user.rol !== 'Administrador') return res.status(403).json({ error: 'Solo administradores' });
  next();
}

// ====== RATE LIMIT LOGIN ======
const loginAttempts = new Map();
function loginRateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const WINDOW = 60_000, MAX = 8;
  const entry = loginAttempts.get(ip) || { count: 0, first: now };
  if (now - entry.first > WINDOW) { entry.count = 0; entry.first = now; }
  entry.count++;
  loginAttempts.set(ip, entry);
  if (entry.count > MAX) return res.status(429).json({ error: 'Demasiados intentos. Espera 1 minuto.' });
  next();
}

// ====== AUDITORÍA ======
async function audit(action, user, extra = {}) {
  try {
    const database = await connectDB();
    await database.collection('audit').insertOne({
      action,
      user: user ? { id: user.id, nombre: user.nombre, rol: user.rol } : null,
      extra, createdAt: new Date().toISOString()
    });
  } catch {}
}

// ====== BÚSQUEDA FLEXIBLE ======
function normalizeText(s) {
  return (s || '').toString().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function scoreProduct(p, tokens) {
  const nombre = normalizeText(p.nombre), sku = normalizeText(p.sku);
  const cat = normalizeText(p.categoria), caja = normalizeText(p.caja);
  let score = 0;
  for (const t of tokens) {
    if (!t) continue;
    if (nombre === t) score += 100;
    else if (nombre.startsWith(t)) score += 60;
    else if (nombre.includes(t)) score += 30;
    if (sku === t) score += 100;
    else if (sku.includes(t)) score += 40;
    if (cat.includes(t)) score += 15;
    if (caja.includes(t)) score += 10;
  }
  return score;
}

// ====== TRACKING ======
app.post('/api/track/visit', async (req, res) => {
  try {
    const database = await connectDB();
    const { visitorId, path: p, referrer, userAgent, guestName } = req.body || {};
    const ip = req.ip || req.socket.remoteAddress || '';
    await database.collection('visits').insertOne({
      visitorId: visitorId || 'anon', path: p || '/',
      referrer: referrer || '', userAgent: userAgent || req.headers['user-agent'] || '',
      guestName: guestName || '', ip, createdAt: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/track/activity', async (req, res) => {
  try {
    const database = await connectDB();
    const { visitorId, action, detail, guestName } = req.body || {};
    await database.collection('activity').insertOne({
      visitorId: visitorId || 'anon', action: action || 'unknown',
      detail: detail || '', guestName: guestName || '',
      createdAt: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== RESEÑAS ======
app.get('/api/reviews', async (req, res) => {
  try {
    const database = await connectDB();
    const onlyApproved = req.query.all !== '1';
    const filter = onlyApproved ? { approved: true } : {};
    const list = await database.collection('reviews').find(filter).sort({ createdAt: -1 }).limit(200).toArray();
    res.json(list.map(r => ({
      id: r._id.toString(), nombre: r.nombre || 'Cliente',
      rating: r.rating || 5, comentario: r.comentario || '',
      approved: !!r.approved, createdAt: r.createdAt
    })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/reviews', async (req, res) => {
  try {
    const database = await connectDB();
    const { nombre, rating, comentario, visitorId } = req.body || {};
    if (!comentario || comentario.trim().length < 3) return res.status(400).json({ error: 'Escribe un comentario válido' });
    const r = Math.max(1, Math.min(5, +rating || 5));
    const doc = {
      nombre: (nombre || 'Cliente').toString().slice(0, 60),
      rating: r, comentario: comentario.toString().slice(0, 500),
      visitorId: visitorId || 'anon', approved: false,
      createdAt: new Date().toISOString()
    };
    const result = await database.collection('reviews').insertOne(doc);
    res.json({ ok: true, id: result.insertedId.toString(), pending: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/reviews/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const update = {};
    if (req.body.approved !== undefined) update.approved = !!req.body.approved;
    if (req.body.comentario !== undefined) update.comentario = req.body.comentario;
    if (req.body.rating !== undefined) update.rating = Math.max(1, Math.min(5, +req.body.rating));
    await database.collection('reviews').updateOne({ _id: new ObjectId(req.params.id) }, { $set: update });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/reviews/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('reviews').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== ÓRDENES ======
app.get('/api/orders', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const list = await database.collection('orders').find({}).sort({ id: -1 }).limit(500).toArray();
    res.json(list.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/orders', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { cliente, telefono, modelo, falla, costo, estimado, estado } = req.body || {};
    if (!cliente || !modelo) return res.status(400).json({ error: 'Faltan cliente y modelo' });
    const id = await nextId('order');
    const year = new Date().getFullYear();
    const code = `LT-${year}-${String(id).padStart(4, '0')}`;
    const doc = {
      id, code, cliente, telefono: telefono || '', modelo,
      falla: falla || '', costo: +costo || 0, estimado: estimado || '',
      estado: estado || 'Recibido',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    await database.collection('orders').insertOne(doc);
    await audit('order.create', req.user, { code });
    res.json(doc);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/orders/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const update = { updatedAt: new Date().toISOString() };
    ['cliente','telefono','modelo','falla','estado','estimado'].forEach(k => {
      if (req.body[k] !== undefined) update[k] = req.body[k];
    });
    if (req.body.costo !== undefined) update.costo = +req.body.costo || 0;
    await database.collection('orders').updateOne({ id: +req.params.id }, { $set: update });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/orders/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('orders').deleteOne({ id: +req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/orders/status/:code', async (req, res) => {
  try {
    const database = await connectDB();
    const o = await database.collection('orders').findOne({ code: String(req.params.code).toUpperCase() });
    if (!o) return res.status(404).json({ error: 'No encontramos esa orden' });
    res.json({
      code: o.code, cliente: o.cliente, modelo: o.modelo, falla: o.falla,
      estado: o.estado, costo: o.costo, estimado: o.estimado,
      createdAt: o.createdAt, updatedAt: o.updatedAt
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== STATS ======
app.get('/api/stats/overview', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const weekStart = new Date(Date.now() - 7 * 86400000).toISOString();

    const totalVisits = await database.collection('visits').countDocuments();
    const visitsToday = await database.collection('visits').countDocuments({ createdAt: { $gte: todayStart } });
    const visitsWeek = await database.collection('visits').countDocuments({ createdAt: { $gte: weekStart } });
    const uniqueVisitors = (await database.collection('visits').distinct('visitorId')).filter(x => x !== 'anon').length;
    const totalReviews = await database.collection('reviews').countDocuments();
    const avgAgg = await database.collection('reviews').aggregate([
      { $group: { _id: null, avg: { $avg: '$rating' } } }
    ]).toArray();
    const avgRating = avgAgg[0]?.avg || 0;
    const pendingReviews = await database.collection('reviews').countDocuments({ approved: false });
    const ordersOpen = await database.collection('orders').countDocuments({ estado: { $nin: ['Entregado', 'Cancelado'] } });

    const perDay = [];
    for (let i = 6; i >= 0; i--) {
      const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const d1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i + 1);
      const c = await database.collection('visits').countDocuments({
        createdAt: { $gte: d0.toISOString(), $lt: d1.toISOString() }
      });
      perDay.push({ date: d0.toISOString().slice(0, 10), count: c });
    }

    res.json({
      totalVisits, visitsToday, visitsWeek, uniqueVisitors,
      totalReviews, avgRating: +avgRating.toFixed(2), pendingReviews,
      ordersOpen, perDay
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== VISITAS ======
app.get('/api/visits', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const limit = Math.min(+req.query.limit || 100, 500);
    const list = await database.collection('visits').find({}).sort({ createdAt: -1 }).limit(limit).toArray();
    res.json(list.map(v => ({
      id: v._id.toString(), visitorId: v.visitorId, path: v.path,
      referrer: v.referrer, userAgent: v.userAgent,
      guestName: v.guestName, ip: v.ip, createdAt: v.createdAt
    })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== AUTH ======
app.post('/api/login', loginRateLimit, async (req, res) => {
  try {
    const database = await connectDB();
    const { usuario, password } = req.body;
    const user = await database.collection('users').findOne({ usuario });
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    const token = jwt.sign(
      { id: user._id.toString(), usuario: user.usuario, rol: user.rol, nombre: user.nombre },
      JWT_SECRET, { expiresIn: '12h' }
    );
    await audit('login', { id: user._id.toString(), nombre: user.nombre, rol: user.rol });
    res.json({ token, user: { id: user._id.toString(), nombre: user.nombre, usuario: user.usuario, rol: user.rol } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/me', auth, (req, res) => res.json(req.user));

// ====== CATÁLOGO PÚBLICO ======
app.get('/api/catalog', async (req, res) => {
  try {
    const cached = cacheGet('catalog');
    if (cached) { res.set('Cache-Control', 'public, max-age=60'); return res.json(cached); }
    const database = await connectDB();
    const products = await database.collection('products')
      .find({ stock: { $gt: 0 } }, { projection: { nombre: 1, categoria: 1, precio: 1, sku: 1, stock: 1, caja: 1, foto: 1 } })
      .sort({ categoria: 1, nombre: 1 }).toArray();
    const out = products.map(p => ({ ...normalizeProduct(p), tieneFoto: !!p.foto, foto: '' }));
    cacheSet('catalog', out, 60_000);
    res.set('Cache-Control', 'public, max-age=60');
    res.json(out);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/catalog/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const database = await connectDB();
    const products = await database.collection('products')
      .find({ stock: { $gt: 0 } }, { projection: { nombre: 1, categoria: 1, precio: 1, sku: 1, stock: 1, caja: 1, foto: 1 } })
      .toArray();
    const list = products.map(p => ({ ...normalizeProduct(p), tieneFoto: !!p.foto, foto: '' }));
    if (!q) return res.json(list);
    const tokens = normalizeText(q).split(' ').filter(Boolean);
    const scored = list.map(p => ({ p, score: scoreProduct(p, tokens) }))
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).map(x => x.p);
    res.json(scored);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/product/:id/photo', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    const p = await database.collection('products').findOne(filter, { projection: { foto: 1 } });
    if (!p || !p.foto) return res.status(404).json({ error: 'Sin foto' });
    res.set('Cache-Control', 'public, max-age=86400');
    res.json({ foto: p.foto });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== USUARIOS ======
app.get('/api/users', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const users = await database.collection('users').find({}, { projection: { password: 0 } }).toArray();
    res.json(users.map(u => ({ ...u, id: u._id.toString(), _id: undefined })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/users', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { nombre, usuario, password, rol } = req.body;
    if (!nombre || !usuario || !password || !rol) return res.status(400).json({ error: 'Datos incompletos' });
    const exists = await database.collection('users').findOne({ usuario });
    if (exists) return res.status(400).json({ error: 'Ese usuario ya existe' });
    const result = await database.collection('users').insertOne({
      nombre, usuario, password: bcrypt.hashSync(password, 10), rol, createdAt: new Date().toISOString()
    });
    await audit('user.create', req.user, { usuario });
    res.json({ id: result.insertedId.toString(), nombre, usuario, rol });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/users/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { nombre, usuario, password, rol } = req.body;
    const update = {};
    if (nombre) update.nombre = nombre;
    if (usuario) update.usuario = usuario;
    if (rol) update.rol = rol;
    if (password) update.password = bcrypt.hashSync(password, 10);
    await database.collection('users').updateOne({ _id: new ObjectId(req.params.id) }, { $set: update });
    await audit('user.update', req.user, { id: req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/users/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const user = await database.collection('users').findOne({ _id: new ObjectId(req.params.id) });
    if (user?.usuario === 'bryan') return res.status(400).json({ error: 'No puedes eliminar el usuario principal' });
    await database.collection('users').deleteOne({ _id: new ObjectId(req.params.id) });
    await audit('user.delete', req.user, { id: req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== PRODUCTOS ======
app.get('/api/products', auth, async (req, res) => {
  try {
    const cached = cacheGet('products');
    if (cached) return res.json(cached);
    const database = await connectDB();
    const products = await database.collection('products')
      .find({}, { projection: { foto: 0 } }).sort({ categoria: 1, nombre: 1 }).toArray();
    const out = products.map(p => ({ ...normalizeProduct(p), tieneFoto: !!p.foto, foto: '' }));
    const conFoto = await database.collection('products')
      .find({ foto: { $exists: true, $ne: '' } }, { projection: { _id: 1 } }).toArray();
    const setConFoto = new Set(conFoto.map(x => x._id.toString()));
    const final = out.map(p => ({ ...p, tieneFoto: setConFoto.has(p._mongoId) }));
    cacheSet('products', final, 30_000);
    res.json(final);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const exists = await database.collection('products').findOne({ sku });
    if (exists) return res.status(400).json({ error: 'SKU ya existe' });
    const id = await nextId('product');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '', ubicacion: 'Taller', foto: foto || ''
    };
    const result = await database.collection('products').insertOne(doc);
    await audit('product.create', req.user, { sku });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ...normalizeProduct({ ...doc, _id: result.insertedId }), tieneFoto: !!foto, foto: '' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/upsert', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const existing = await database.collection('products').findOne({ sku });
    if (existing) {
      const setFields = { ubicacion: 'Taller' };
      if (costo > 0) setFields.costo = +costo;
      if (precio > 0) setFields.precio = +precio;
      if (caja !== undefined) setFields.caja = caja;
      if (foto !== undefined) setFields.foto = foto;
      await database.collection('products').updateOne(
        { _id: existing._id }, { $inc: { stock: +stock || 0 }, $set: setFields }
      );
      const updated = await database.collection('products').findOne({ _id: existing._id });
      await audit('product.upsert.merge', req.user, { sku, stock });
      cacheInvalidate('products'); cacheInvalidate('catalog');
      return res.json({ merged: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!updated.foto } });
    }
    const id = await nextId('product');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '', ubicacion: 'Taller', foto: foto || ''
    };
    const result = await database.collection('products').insertOne(doc);
    await audit('product.upsert.create', req.user, { sku });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ merged: false, product: { ...normalizeProduct({ ...doc, _id: result.insertedId }), foto: '', tieneFoto: !!foto } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/upsert-batch', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Sin items' });
    const results = [];
    for (const it of items) {
      const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = it;
      if (!sku || !nombre || !categoria) continue;
      const existing = await database.collection('products').findOne({ sku });
      if (existing) {
        const setFields = { ubicacion: 'Taller' };
        if (costo > 0) setFields.costo = +costo;
        if (precio > 0) setFields.precio = +precio;
        if (caja !== undefined) setFields.caja = caja;
        if (foto !== undefined) setFields.foto = foto;
        await database.collection('products').updateOne(
          { _id: existing._id }, { $inc: { stock: +stock || 0 }, $set: setFields }
        );
        const updated = await database.collection('products').findOne({ _id: existing._id });
        results.push({ merged: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!updated.foto } });
      } else {
        const id = await nextId('product');
        const doc = {
          id, sku, nombre, categoria,
          costo: +costo || 0, precio: +precio || 0,
          stock: +stock || 0, stockMin: +stockMin || 2,
          caja: caja || '', ubicacion: 'Taller', foto: foto || ''
        };
        const result = await database.collection('products').insertOne(doc);
        results.push({ merged: false, product: { ...normalizeProduct({ ...doc, _id: result.insertedId }), foto: '', tieneFoto: !!foto } });
      }
    }
    await audit('product.upsert.batch', req.user, { count: results.length });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true, results });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    const update = { ubicacion: 'Taller' };
    ['sku','nombre','categoria','costo','precio','stock','stockMin','caja','foto'].forEach(k => {
      if (req.body[k] !== undefined) update[k] = (k === 'costo' || k === 'precio' || k === 'stock' || k === 'stockMin')
        ? (+req.body[k] || 0) : req.body[k];
    });
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    const result = await database.collection('products').updateOne(filter, { $set: update });
    if (result.matchedCount === 0) return res.status(404).json({ error: 'Producto no encontrado' });
    const updated = await database.collection('products').findOne(filter, { projection: { foto: 0 } });
    await audit('product.update', req.user, { id: idParam });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!update.foto } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    await database.collection('products').deleteOne(filter);
    await audit('product.delete', req.user, { id: idParam });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('products').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { product: 1 } });
    await audit('products.clear', req.user);
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/bulk-photo', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { ids, foto, categoria } = req.body;
    if (foto === undefined) return res.status(400).json({ error: 'Falta la foto' });
    let filter;
    if (Array.isArray(ids) && ids.length) {
      const objectIds = ids.filter(x => /^[0-9a-fA-F]{24}$/.test(x)).map(x => new ObjectId(x));
      const numericIds = ids.filter(x => !/^[0-9a-fA-F]{24}$/.test(x) && !isNaN(+x)).map(x => +x);
      filter = { $or: [
        ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
        ...(numericIds.length ? [{ id: { $in: numericIds } }] : [])
      ]};
      if (!filter.$or.length) return res.status(400).json({ error: 'IDs inválidos' });
    } else if (categoria) {
      filter = { categoria };
    } else {
      return res.status(400).json({ error: 'Indica ids o categoría' });
    }
    const result = await database.collection('products').updateMany(filter, { $set: { foto } });
    await audit('product.bulk-photo', req.user, { modified: result.modifiedCount });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true, modified: result.modifiedCount });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/import', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { items, mode } = req.body;
    if (!Array.isArray(items)) return res.status(400).json({ error: 'Formato inválido' });
    const validCats = ['Cover', 'Pantallas', 'Micas', 'Accesorios', 'Baterias'];
    let added = 0, updated = 0;
    if (mode === 'replace') {
      await database.collection('products').deleteMany({});
      await database.collection('counters').updateOne({ _id: 'main' }, { $set: { product: 1 } });
    }
    for (const it of items) {
      const cat = validCats.find(c => c.toLowerCase() === String(it.categoria || '').toLowerCase()) || 'Accesorios';
      const sku = String(it.sku || '').trim();
      if (!sku || !it.nombre) continue;
      const existing = await database.collection('products').findOne({ sku });
      if (existing) {
        await database.collection('products').updateOne(
          { _id: existing._id },
          { $set: {
              nombre: it.nombre || existing.nombre, categoria: cat,
              costo: +it.costo || existing.costo, precio: +it.precio || existing.precio,
              stock: mode === 'merge' ? existing.stock + (+it.stock || 0) : (+it.stock || 0),
              stockMin: +it.stockMin || existing.stockMin,
              caja: it.caja !== undefined ? it.caja : existing.caja,
              ubicacion: 'Taller',
              foto: it.foto !== undefined ? it.foto : existing.foto
          } }
        );
        updated++;
      } else {
        const id = await nextId('product');
        await database.collection('products').insertOne({
          id, sku, nombre: it.nombre, categoria: cat,
          costo: +it.costo || 0, precio: +it.precio || 0,
          stock: +it.stock || 0, stockMin: +it.stockMin || 0,
          caja: it.caja || '', ubicacion: 'Taller', foto: it.foto || ''
        });
        added++;
      }
    }
    await audit('products.import', req.user, { added, updated, mode });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true, added, updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== PANEL PRIVADO: PRODUCTOS ======
app.get('/api/private/products', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const cached = cacheGet('private_products');
    if (cached) return res.json(cached);
    const products = await database.collection('private_products')
      .find({}, { projection: { foto: 0 } }).sort({ categoria: 1, nombre: 1 }).toArray();
    const out = products.map(p => ({ ...normalizeProduct(p), tieneFoto: !!p.foto, foto: '' }));
    const conFoto = await database.collection('private_products')
      .find({ foto: { $exists: true, $ne: '' } }, { projection: { _id: 1 } }).toArray();
    const setConFoto = new Set(conFoto.map(x => x._id.toString()));
    const final = out.map(p => ({ ...p, tieneFoto: setConFoto.has(p._mongoId) }));
    cacheSet('private_products', final, 30_000);
    res.json(final);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/private/products', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const exists = await database.collection('private_products').findOne({ sku });
    if (exists) return res.status(400).json({ error: 'SKU ya existe' });
    const id = await nextId('privateProduct');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '', ubicacion: 'Taller', foto: foto || ''
    };
    const result = await database.collection('private_products').insertOne(doc);
    cacheInvalidate('private_products');
    res.json({ ...normalizeProduct({ ...doc, _id: result.insertedId }), tieneFoto: !!foto, foto: '' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/private/products/upsert', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const existing = await database.collection('private_products').findOne({ sku });
    if (existing) {
      const setFields = { ubicacion: 'Taller' };
      if (costo > 0) setFields.costo = +costo;
      if (precio > 0) setFields.precio = +precio;
      if (caja !== undefined) setFields.caja = caja;
      if (foto !== undefined) setFields.foto = foto;
      await database.collection('private_products').updateOne(
        { _id: existing._id }, { $inc: { stock: +stock || 0 }, $set: setFields }
      );
      const updated = await database.collection('private_products').findOne({ _id: existing._id });
      cacheInvalidate('private_products');
      return res.json({ merged: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!updated.foto } });
    }
    const id = await nextId('privateProduct');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '', ubicacion: 'Taller', foto: foto || ''
    };
    const result = await database.collection('private_products').insertOne(doc);
    cacheInvalidate('private_products');
    res.json({ merged: false, product: { ...normalizeProduct({ ...doc, _id: result.insertedId }), foto: '', tieneFoto: !!foto } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/private/products/upsert-batch', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Sin items' });
    const results = [];
    for (const it of items) {
      const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, foto } = it;
      if (!sku || !nombre || !categoria) continue;
      const existing = await database.collection('private_products').findOne({ sku });
      if (existing) {
        const setFields = { ubicacion: 'Taller' };
        if (costo > 0) setFields.costo = +costo;
        if (precio > 0) setFields.precio = +precio;
        if (caja !== undefined) setFields.caja = caja;
        if (foto !== undefined) setFields.foto = foto;
        await database.collection('private_products').updateOne(
          { _id: existing._id }, { $inc: { stock: +stock || 0 }, $set: setFields }
        );
        const updated = await database.collection('private_products').findOne({ _id: existing._id });
        results.push({ merged: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!updated.foto } });
      } else {
        const id = await nextId('privateProduct');
        const doc = {
          id, sku, nombre, categoria,
          costo: +costo || 0, precio: +precio || 0,
          stock: +stock || 0, stockMin: +stockMin || 2,
          caja: caja || '', ubicacion: 'Taller', foto: foto || ''
        };
        const result = await database.collection('private_products').insertOne(doc);
        results.push({ merged: false, product: { ...normalizeProduct({ ...doc, _id: result.insertedId }), foto: '', tieneFoto: !!foto } });
      }
    }
    cacheInvalidate('private_products');
    res.json({ ok: true, results });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/private/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    const update = { ubicacion: 'Taller' };
    ['sku','nombre','categoria','costo','precio','stock','stockMin','caja','foto'].forEach(k => {
      if (req.body[k] !== undefined) update[k] = (k === 'costo' || k === 'precio' || k === 'stock' || k === 'stockMin')
        ? (+req.body[k] || 0) : req.body[k];
    });
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    const result = await database.collection('private_products').updateOne(filter, { $set: update });
    if (result.matchedCount === 0) return res.status(404).json({ error: 'Producto no encontrado' });
    const updated = await database.collection('private_products').findOne(filter, { projection: { foto: 0 } });
    cacheInvalidate('private_products');
    res.json({ ok: true, product: { ...normalizeProduct(updated), foto: '', tieneFoto: !!update.foto } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/private/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    await database.collection('private_products').deleteOne(filter);
    cacheInvalidate('private_products');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/private/products/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('private_products').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { privateProduct: 1 } });
    cacheInvalidate('private_products');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/private/products/bulk-photo', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { ids, foto, categoria } = req.body;
    if (foto === undefined) return res.status(400).json({ error: 'Falta la foto' });
    let filter;
    if (Array.isArray(ids) && ids.length) {
      const objectIds = ids.filter(x => /^[0-9a-fA-F]{24}$/.test(x)).map(x => new ObjectId(x));
      const numericIds = ids.filter(x => !/^[0-9a-fA-F]{24}$/.test(x) && !isNaN(+x)).map(x => +x);
      filter = { $or: [
        ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
        ...(numericIds.length ? [{ id: { $in: numericIds } }] : [])
      ]};
      if (!filter.$or.length) return res.status(400).json({ error: 'IDs inválidos' });
    } else if (categoria) {
      filter = { categoria };
    } else {
      return res.status(400).json({ error: 'Indica ids o categoría' });
    }
    const result = await database.collection('private_products').updateMany(filter, { $set: { foto } });
    cacheInvalidate('private_products');
    res.json({ ok: true, modified: result.modifiedCount });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/private/product/:id/photo', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const idParam = req.params.id;
    let filter = null;
    if (/^[0-9a-fA-F]{24}$/.test(idParam)) filter = { _id: new ObjectId(idParam) };
    else if (!isNaN(+idParam)) filter = { id: +idParam };
    if (!filter) return res.status(400).json({ error: 'ID inválido' });
    const p = await database.collection('private_products').findOne(filter, { projection: { foto: 1 } });
    if (!p || !p.foto) return res.status(404).json({ error: 'Sin foto' });
    res.set('Cache-Control', 'public, max-age=86400');
    res.json({ foto: p.foto });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== PANEL PRIVADO: BACKUP ======
async function exportPrivate() {
  const database = await connectDB();
  const out = {};
  out.private_products = await database.collection('private_products').find({}).toArray();
  out.counters = await database.collection('counters').find({ _id: 'main' }).toArray();
  return out;
}

app.get('/api/private/backup/export', auth, adminOnly, async (req, res) => {
  try {
    const data = await exportPrivate();
    res.json(data);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/private/backup/save', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const data = await exportPrivate();
    const name = 'privado-' + new Date().toISOString().replace(/[:.]/g, '-');
    await database.collection('private_backups').insertOne({
      name, createdAt: new Date().toISOString(), data
    });
    res.json({ ok: true, name });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/private/backup/list', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const list = await database.collection('private_backups')
      .find({}, { projection: { data: 0 } }).sort({ createdAt: -1 }).toArray();
    res.json(list.map(b => ({ _id: b._id.toString(), name: b.name, createdAt: b.createdAt })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

async function restorePrivate(data) {
  const database = await connectDB();
  await database.collection('private_products').deleteMany({});
  if (Array.isArray(data.private_products) && data.private_products.length) {
    await database.collection('private_products').insertMany(data.private_products);
  }
  await database.collection('counters').updateOne(
    { _id: 'main' },
    { $set: { privateProduct: 1 } }
  );
  cacheInvalidate('private_products');
}

app.post('/api/private/backup/restore/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const b = await database.collection('private_backups').findOne({ _id: new ObjectId(req.params.id) });
    if (!b) return res.status(404).json({ error: 'Copia no encontrada' });
    await restorePrivate(b.data);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/private/backup/import', auth, adminOnly, async (req, res) => {
  try {
    const data = req.body;
    if (!data || !Array.isArray(data.private_products)) {
      return res.status(400).json({ error: 'Formato inválido' });
    }
    await restorePrivate(data);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/private/backup/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('private_backups').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== VENTAS ======
app.get('/api/sales', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const limit = Math.min(+req.query.limit || 500, 2000);
    const skip = +req.query.skip || 0;
    const sales = await database.collection('sales').find({}).sort({ id: -1 }).skip(skip).limit(limit).toArray();
    res.json(sales.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/sales', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const { items, coupon } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Carrito vacío' });
    const saleItems = [];
    let total = 0, costoTotal = 0;
    for (const it of items) {
      const p = await database.collection('products').findOne({ _id: new ObjectId(it.productId) });
      if (!p) return res.status(400).json({ error: 'Producto no encontrado' });
      if (p.stock < it.qty) return res.status(400).json({ error: `Stock insuficiente para ${p.nombre}` });
      await database.collection('products').updateOne({ _id: p._id }, { $inc: { stock: -it.qty } });
      const subtotal = p.precio * it.qty;
      const costo = p.costo * it.qty;
      total += subtotal;
      costoTotal += costo;
      saleItems.push({
        productId: p._id.toString(), sku: p.sku, nombre: p.nombre, categoria: p.categoria,
        precio: p.precio, costo: p.costo, qty: it.qty, subtotal, ganancia: subtotal - costo
      });
    }
    let descuento = 0, couponData = null;
    if (coupon) {
      const c = await database.collection('coupons').findOne({ code: String(coupon).toUpperCase(), active: true });
      if (c && (!c.expires || new Date(c.expires) > new Date()) && (c.uses || 0) < (c.maxUses || 999999)) {
        descuento = c.type === 'percent' ? total * (c.value / 100) : Math.min(c.value, total);
        couponData = { code: c.code, type: c.type, value: c.value, descuento };
        await database.collection('coupons').updateOne({ _id: c._id }, { $inc: { uses: 1 } });
      }
    }
    const sale = {
      id: await nextId('sale'),
      fecha: new Date().toISOString(),
      vendedor: req.user.nombre, vendedorId: req.user.id,
      items: saleItems,
      total: total - descuento, costoTotal,
      ganancia: (total - descuento) - costoTotal,
      descuento, coupon: couponData
    };
    await database.collection('sales').insertOne(sale);
    await audit('sale.create', req.user, { saleId: sale.id, total: sale.total });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json(clean(sale));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/sales/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('sales').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { sale: 1 } });
    await audit('sales.clear', req.user);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/sales/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { restore } = req.query;
    const numericId = +req.params.id;
    const sale = await database.collection('sales').findOne({ id: numericId });
    if (!sale) return res.status(404).json({ error: 'Venta no encontrada' });
    if (restore === 'true') {
      for (const it of sale.items) {
        if (it.productId) {
          await database.collection('products').updateOne({ _id: new ObjectId(it.productId) }, { $inc: { stock: it.qty } });
        }
      }
    }
    await database.collection('sales').deleteOne({ id: numericId });
    await audit('sale.delete', req.user, { saleId: numericId, restore });
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== COMPRAS ======
app.get('/api/purchases', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const list = await database.collection('purchases').find({}).sort({ id: -1 }).toArray();
    res.json(list.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/purchases', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { modelo, costo, fechaCompra, fechaVenta } = req.body;
    if (!modelo) return res.status(400).json({ error: 'Falta el modelo' });
    const id = await nextId('purchase');
    const doc = {
      id, modelo, costo: +costo || 0,
      fechaCompra: fechaCompra || new Date().toISOString().slice(0, 10),
      fechaVenta: fechaVenta || ''
    };
    await database.collection('purchases').insertOne(doc);
    await audit('purchase.create', req.user, { id });
    res.json(doc);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/purchases/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const update = {};
    if (req.body.modelo !== undefined) update.modelo = req.body.modelo;
    if (req.body.costo !== undefined) update.costo = +req.body.costo;
    if (req.body.fechaCompra !== undefined) update.fechaCompra = req.body.fechaCompra;
    if (req.body.fechaVenta !== undefined) update.fechaVenta = req.body.fechaVenta;
    await database.collection('purchases').updateOne({ id: +req.params.id }, { $set: update });
    await audit('purchase.update', req.user, { id: +req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/purchases/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('purchases').deleteOne({ id: +req.params.id });
    await audit('purchase.delete', req.user, { id: +req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/purchases/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('purchases').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { purchase: 1 } });
    await audit('purchases.clear', req.user);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== RESET ======
app.post('/api/reset', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('products').deleteMany({});
    await database.collection('sales').deleteMany({});
    await database.collection('purchases').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { product: 1, sale: 1, purchase: 1 } });
    await audit('reset.total', req.user);
    cacheInvalidate('products'); cacheInvalidate('catalog');
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/network', (req, res) => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  res.json({ ips, port: PORT });
});

// ====== FINANZAS ======
app.get('/api/finance/month', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const year = +req.query.year, month = +req.query.month;
    const prefix = `${year}-${String(month).padStart(2,'0')}`;
    const days = await database.collection('finance').find({ date: { $regex: '^' + prefix } }).toArray();
    const map = {};
    days.forEach(d => { map[d.date] = d; });
    res.json(map);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/finance/day', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { date } = req.body;
    if (!date) return res.status(400).json({ error: 'Falta fecha' });
    const existing = await database.collection('finance').findOne({ date });
    const doc = { ...req.body, updatedAt: new Date().toISOString() };
    if (existing) {
      await database.collection('finance').updateOne({ _id: existing._id }, { $set: doc });
    } else {
      doc.createdAt = new Date().toISOString();
      await database.collection('finance').insertOne(doc);
    }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/finance/close-month', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { year, month } = req.body;
    const prefix = `${year}-${String(month).padStart(2,'0')}`;
    const days = await database.collection('finance').find({ date: { $regex: '^' + prefix } }).toArray();
    const cash = days.reduce((s, d) => s + (+d.cash || 0), 0);
    const transfer = days.reduce((s, d) => s + (+d.transfer || 0), 0);
    await database.collection('finance_closures').insertOne({
      year, month, cash, transfer, total: cash + transfer,
      createdAt: new Date().toISOString()
    });
    res.json({ ok: true, cash, transfer, total: cash + transfer });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== BACKUP GENERAL ======
async function exportAll() {
  const database = await connectDB();
  const collections = ['users','products','sales','purchases','finance','counters','coupons','newsletter','audit','visits','activity','reviews','orders','private_products','private_backups'];
  const out = {};
  for (const c of collections) out[c] = await database.collection(c).find({}).toArray();
  return out;
}

app.get('/api/backup/export', auth, adminOnly, async (req, res) => {
  try { res.json(await exportAll()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/backup/save-db', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const data = await exportAll();
    const name = 'backup-' + new Date().toISOString().replace(/[:.]/g, '-');
    await database.collection('backups').insertOne({ name, createdAt: new Date().toISOString(), data });
    res.json({ ok: true, name });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/backup/list', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const list = await database.collection('backups').find({}, { projection: { data: 0 } }).sort({ createdAt: -1 }).toArray();
    res.json(list.map(b => ({ _id: b._id.toString(), name: b.name, createdAt: b.createdAt })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

async function restoreAll(data) {
  const database = await connectDB();
  const collections = ['users','products','sales','purchases','finance','counters','coupons','newsletter','audit','visits','activity','reviews','orders','private_products','private_backups'];
  for (const c of collections) {
    await database.collection(c).deleteMany({});
    if (Array.isArray(data[c]) && data[c].length) {
      await database.collection(c).insertMany(data[c]);
    }
  }
}

app.post('/api/backup/import', auth, adminOnly, async (req, res) => {
  try {
    await restoreAll(req.body);
    cacheInvalidate('products'); cacheInvalidate('catalog'); cacheInvalidate('private_products');
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/backup/restore-db/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const b = await database.collection('backups').findOne({ _id: new ObjectId(req.params.id) });
    if (!b) return res.status(404).json({ error: 'Copia no encontrada' });
    await restoreAll(b.data);
    cacheInvalidate('products'); cacheInvalidate('catalog'); cacheInvalidate('private_products');
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== COMPARTIR ======
app.get('/api/share/:sku', async (req, res) => {
  try {
    const database = await connectDB();
    const p = await database.collection('products').findOne({ sku: req.params.sku });
    if (!p) return res.status(404).json({ error: 'Producto no encontrado' });
    const base = `${req.protocol}://${req.get('host')}`;
    res.json({
      ok: true,
      url: `${base}/?sku=${encodeURIComponent(p.sku)}`,
      product: { ...normalizeProduct(p), foto: '', tieneFoto: !!p.foto }
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== NEWSLETTER ======
app.post('/api/newsletter', async (req, res) => {
  try {
    const database = await connectDB();
    const { email, nombre } = req.body;
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return res.status(400).json({ error: 'Email inválido' });
    }
    await database.collection('newsletter').updateOne(
      { email: email.toLowerCase() },
      { $set: { email: email.toLowerCase(), nombre: nombre || '', updatedAt: new Date().toISOString() }, $setOnInsert: { createdAt: new Date().toISOString() } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== CUPONES ======
app.get('/api/coupons', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const list = await database.collection('coupons').find({}).toArray();
    res.json(list.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/coupons', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { code, type, value, maxUses, expires } = req.body;
    if (!code || !type || value === undefined) return res.status(400).json({ error: 'Datos incompletos' });
    await database.collection('coupons').insertOne({
      code: String(code).toUpperCase(),
      type: type === 'percent' ? 'percent' : 'fixed',
      value: +value || 0,
      maxUses: +maxUses || 999999, uses: 0,
      expires: expires || null, active: true,
      createdAt: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/coupons/validate', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const { code } = req.body;
    const c = await database.collection('coupons').findOne({ code: String(code || '').toUpperCase(), active: true });
    if (!c) return res.status(404).json({ error: 'Cupón no encontrado' });
    if (c.expires && new Date(c.expires) < new Date()) return res.status(400).json({ error: 'Cupón expirado' });
    if ((c.uses || 0) >= (c.maxUses || 999999)) return res.status(400).json({ error: 'Cupón agotado' });
    res.json({ ok: true, coupon: { code: c.code, type: c.type, value: c.value } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== AUDITORÍA ======
app.get('/api/audit', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const limit = Math.min(+req.query.limit || 100, 500);
    const list = await database.collection('audit').find({}).sort({ createdAt: -1 }).limit(limit).toArray();
    res.json(list.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Backup automático diario
let lastBackupDate = null;
setInterval(async () => {
  try {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (now.getHours() === 3 && lastBackupDate !== today) {
      const database = await connectDB();
      const data = await exportAll();
      const name = 'auto-' + new Date().toISOString().replace(/[:.]/g, '-');
      await database.collection('backups').insertOne({ name, createdAt: new Date().toISOString(), data });
      lastBackupDate = today;
      console.log('🗄️ Backup automático:', name);
    }
  } catch {}
}, 60 * 60 * 1000);

// ====== INICIO ======
connectDB().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    const nets = os.networkInterfaces();
    const ips = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
      }
    }
    console.log('\n==============================================');
    console.log('  LEONTECH - Sistema de Taller');
    console.log('==============================================');
    console.log(`  Local:   http://localhost:${PORT}`);
    ips.forEach(ip => console.log(`  Red:     http://${ip}:${PORT}`));
    console.log('==============================================');
    console.log('  Usuario admin: bryan / lentech');
    console.log('==============================================\n');
  });
}).catch(err => {
  console.error('❌ Error conectando a MongoDB:', err);
  process.exit(1);
});