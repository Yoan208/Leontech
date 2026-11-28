const express = require('express');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'lentech-secret-key-change-me-2024';
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function defaultDB() {
  const hash = (p) => bcrypt.hashSync(p, 10);
  return {
    users: [
      { id: 1, nombre: 'Bryan', usuario: 'bryan', password: hash('lentech'), rol: 'Administrador', createdAt: new Date().toISOString() }
    ],
    products: [],
    sales: [],
    counters: { product: 1, sale: 1, user: 2 }
  };
}

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const db = defaultDB();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return db;
  }
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    const db = defaultDB();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return db;
  }
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function auth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No autorizado' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.rol !== 'Administrador') return res.status(403).json({ error: 'Solo administradores' });
  next();
}

// ====== AUTH ======
app.post('/api/login', (req, res) => {
  const { usuario, password } = req.body;
  const db = loadDB();
  const user = db.users.find(u => u.usuario === usuario);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  const token = jwt.sign({ id: user.id, usuario: user.usuario, rol: user.rol, nombre: user.nombre }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, user: { id: user.id, nombre: user.nombre, usuario: user.usuario, rol: user.rol } });
});

app.get('/api/me', auth, (req, res) => res.json(req.user));

// ====== USUARIOS ======
app.get('/api/users', auth, adminOnly, (req, res) => {
  const db = loadDB();
  res.json(db.users.map(({ password, ...u }) => u));
});

app.post('/api/users', auth, adminOnly, (req, res) => {
  const { nombre, usuario, password, rol } = req.body;
  if (!nombre || !usuario || !password || !rol) return res.status(400).json({ error: 'Datos incompletos' });
  const db = loadDB();
  if (db.users.some(u => u.usuario === usuario)) return res.status(400).json({ error: 'Ese usuario ya existe' });
  const user = { id: db.counters.user++, nombre, usuario, password: bcrypt.hashSync(password, 10), rol, createdAt: new Date().toISOString() };
  db.users.push(user);
  saveDB(db);
  const { password: _, ...safe } = user;
  res.json(safe);
});

app.put('/api/users/:id', auth, adminOnly, (req, res) => {
  const db = loadDB();
  const user = db.users.find(u => u.id === +req.params.id);
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
  const { nombre, usuario, password, rol } = req.body;
  if (nombre) user.nombre = nombre;
  if (usuario) user.usuario = usuario;
  if (rol) user.rol = rol;
  if (password) user.password = bcrypt.hashSync(password, 10);
  saveDB(db);
  const { password: _, ...safe } = user;
  res.json(safe);
});

app.delete('/api/users/:id', auth, adminOnly, (req, res) => {
  const db = loadDB();
  const id = +req.params.id;
  if (db.users.find(u => u.id === id)?.usuario === 'bryan') {
    return res.status(400).json({ error: 'No puedes eliminar el usuario principal' });
  }
  db.users = db.users.filter(u => u.id !== id);
  saveDB(db);
  res.json({ ok: true });
});

// ====== PRODUCTOS ======
app.get('/api/products', auth, (req, res) => {
  const db = loadDB();
  res.json(db.products);
});

app.post('/api/products', auth, adminOnly, (req, res) => {
  const { sku, nombre, categoria, costo, precio, stock, stockMin } = req.body;
  if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
  const db = loadDB();
  if (db.products.some(p => p.sku === sku)) return res.status(400).json({ error: 'SKU ya existe' });
  const product = {
    id: db.counters.product++, sku, nombre, categoria,
    costo: +costo || 0, precio: +precio || 0,
    stock: +stock || 0, stockMin: +stockMin || 0
  };
  db.products.push(product);
  saveDB(db);
  res.json(product);
});

app.post('/api/products/upsert', auth, adminOnly, (req, res) => {
  const { sku, nombre, categoria, costo, precio, stock, stockMin } = req.body;
  if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
  const db = loadDB();
  const existing = db.products.find(p => p.sku === sku);
  if (existing) {
    existing.stock += (+stock || 0);
    if (costo !== undefined && +costo > 0) existing.costo = +costo;
    if (precio !== undefined && +precio > 0) existing.precio = +precio;
    saveDB(db);
    return res.json({ merged: true, product: existing });
  }
  const product = {
    id: db.counters.product++, sku, nombre, categoria,
    costo: +costo || 0, precio: +precio || 0,
    stock: +stock || 0, stockMin: +stockMin || 2
  };
  db.products.push(product);
  saveDB(db);
  res.json({ merged: false, product });
});

// Upsert múltiple: recibe un array de variantes para un mismo modelo
app.post('/api/products/upsert-batch', auth, adminOnly, (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Sin items' });
  const db = loadDB();
  const results = [];
  for (const it of items) {
    const { sku, nombre, categoria, costo, precio, stock, stockMin } = it;
    if (!sku || !nombre || !categoria) continue;
    const existing = db.products.find(p => p.sku === sku);
    if (existing) {
      existing.stock += (+stock || 0);
      if (costo !== undefined && +costo > 0) existing.costo = +costo;
      if (precio !== undefined && +precio > 0) existing.precio = +precio;
      results.push({ merged: true, product: existing });
    } else {
      const product = {
        id: db.counters.product++, sku, nombre, categoria,
        costo: +costo || 0, precio: +precio || 0,
        stock: +stock || 0, stockMin: +stockMin || 2
      };
      db.products.push(product);
      results.push({ merged: false, product });
    }
  }
  saveDB(db);
  res.json({ ok: true, results });
});

// Modelos existentes por categoría (para autocompletado)
app.get('/api/models', auth, (req, res) => {
  const { categoria } = req.query;
  const db = loadDB();
  let list = db.products;
  if (categoria) list = list.filter(p => p.categoria === categoria);
  const modelos = [...new Set(list.map(p => p.nombre))].sort();
  res.json(modelos);
});

app.put('/api/products/:id', auth, adminOnly, (req, res) => {
  const db = loadDB();
  const p = db.products.find(x => x.id === +req.params.id);
  if (!p) return res.status(404).json({ error: 'Producto no encontrado' });
  Object.assign(p, {
    sku: req.body.sku ?? p.sku,
    nombre: req.body.nombre ?? p.nombre,
    categoria: req.body.categoria ?? p.categoria,
    costo: req.body.costo !== undefined ? +req.body.costo : p.costo,
    precio: req.body.precio !== undefined ? +req.body.precio : p.precio,
    stock: req.body.stock !== undefined ? +req.body.stock : p.stock,
    stockMin: req.body.stockMin !== undefined ? +req.body.stockMin : p.stockMin
  });
  saveDB(db);
  res.json(p);
});

app.delete('/api/products/:id', auth, adminOnly, (req, res) => {
  const db = loadDB();
  db.products = db.products.filter(p => p.id !== +req.params.id);
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/products/clear', auth, adminOnly, (req, res) => {
  const db = loadDB();
  db.products = [];
  db.counters.product = 1;
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/products/import', auth, adminOnly, (req, res) => {
  const { items, mode } = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ error: 'Formato inválido' });
  const db = loadDB();
  const validCats = ['Cover', 'Pantallas', 'Micas', 'Accesorios'];
  let added = 0, updated = 0;

  if (mode === 'replace') {
    db.products = [];
    db.counters.product = 1;
  }

  for (const it of items) {
    const cat = validCats.find(c => c.toLowerCase() === String(it.categoria || '').toLowerCase()) || 'Accesorios';
    const sku = String(it.sku || '').trim();
    if (!sku || !it.nombre) continue;
    const existing = db.products.find(p => p.sku === sku);
    if (existing) {
      existing.nombre = it.nombre || existing.nombre;
      existing.categoria = cat;
      existing.costo = +it.costo || existing.costo;
      existing.precio = +it.precio || existing.precio;
      existing.stock = (+it.stock || 0) + (mode === 'merge' ? existing.stock : 0);
      existing.stockMin = +it.stockMin || existing.stockMin;
      updated++;
    } else {
      db.products.push({
        id: db.counters.product++,
        sku, nombre: it.nombre, categoria: cat,
        costo: +it.costo || 0, precio: +it.precio || 0,
        stock: +it.stock || 0, stockMin: +it.stockMin || 0
      });
      added++;
    }
  }
  saveDB(db);
  res.json({ ok: true, added, updated });
});

// ====== VENTAS ======
app.get('/api/sales', auth, (req, res) => {
  const db = loadDB();
  res.json(db.sales);
});

app.post('/api/sales', auth, (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Carrito vacío' });
  const db = loadDB();
  const saleItems = [];
  let total = 0, costoTotal = 0;

  for (const it of items) {
    const p = db.products.find(x => x.id === it.productId);
    if (!p) return res.status(400).json({ error: 'Producto no encontrado' });
    if (p.stock < it.qty) return res.status(400).json({ error: `Stock insuficiente para ${p.nombre}` });
    p.stock -= it.qty;
    const subtotal = p.precio * it.qty;
    const costo = p.costo * it.qty;
    total += subtotal;
    costoTotal += costo;
    saleItems.push({
      productId: p.id, sku: p.sku, nombre: p.nombre, categoria: p.categoria,
      precio: p.precio, costo: p.costo, qty: it.qty, subtotal, ganancia: subtotal - costo
    });
  }

  const sale = {
    id: db.counters.sale++,
    fecha: new Date().toISOString(),
    vendedor: req.user.nombre,
    vendedorId: req.user.id,
    items: saleItems,
    total,
    costoTotal,
    ganancia: total - costoTotal
  };
  db.sales.push(sale);
  saveDB(db);
  res.json(sale);
});

app.post('/api/sales/clear', auth, adminOnly, (req, res) => {
  const db = loadDB();
  db.sales = [];
  db.counters.sale = 1;
  saveDB(db);
  res.json({ ok: true });
});

app.delete('/api/sales/:id', auth, adminOnly, (req, res) => {
  const { restore } = req.query;
  const db = loadDB();
  const sale = db.sales.find(s => s.id === +req.params.id);
  if (!sale) return res.status(404).json({ error: 'Venta no encontrada' });
  if (restore === 'true') {
    for (const it of sale.items) {
      const p = db.products.find(x => x.id === it.productId);
      if (p) p.stock += it.qty;
    }
  }
  db.sales = db.sales.filter(s => s.id !== sale.id);
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/reset', auth, adminOnly, (req, res) => {
  const db = loadDB();
  const keepUsers = db.users;
  const newDB = defaultDB();
  newDB.users = keepUsers;
  newDB.counters.user = Math.max(...keepUsers.map(u => u.id)) + 1;
  saveDB(newDB);
  res.json({ ok: true });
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

loadDB();
app.listen(PORT, '0.0.0.0', () => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  console.log('\n==============================================');
  console.log('  LENTECH - Sistema de Taller');
  console.log('==============================================');
  console.log(`  Local:   http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Red:     http://${ip}:${PORT}`));
  console.log('==============================================');
  console.log('  Usuario admin: bryan / lentech');
  console.log('==============================================\n');
});