require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('os');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'lentech-secret-key-change-me-2024';
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('Falta MONGODB_URI en .env');
  process.exit(1);
}

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ====== CONEXIÓN A MONGODB ======
let db;

async function connectDB() {
  if (db) return db;
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  db = client.db('lentech');
  console.log('✅ Conectado a MongoDB Atlas');
  await seedInitialData();
  return db;
}

async function seedInitialData() {
  const users = db.collection('users');
  const count = await users.countDocuments();
  if (count === 0) {
    const hash = bcrypt.hashSync('lentech', 10);
    await users.insertOne({
      nombre: 'Bryan',
      usuario: 'bryan',
      password: hash,
      rol: 'Administrador',
      createdAt: new Date().toISOString()
    });
    console.log('👤 Usuario admin creado: bryan / lentech');
  }
  const counters = db.collection('counters');
  const c = await counters.findOne({ _id: 'main' });
  if (!c) {
    await counters.insertOne({ _id: 'main', product: 1, sale: 1, purchase: 1 });
  } else if (c.purchase === undefined) {
    await counters.updateOne({ _id: 'main' }, { $set: { purchase: 1 } });
  }
}

async function nextId(name) {
  const counters = db.collection('counters');
  const res = await counters.findOneAndUpdate(
    { _id: 'main' },
    { $inc: { [name]: 1 } },
    { returnDocument: 'after' }
  );
  return res.value ? res.value[name] : 1;
}

function clean(doc) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return rest;
}

// ====== AUTH MIDDLEWARE ======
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
app.post('/api/login', async (req, res) => {
  try {
    const database = await connectDB();
    const { usuario, password } = req.body;
    const user = await database.collection('users').findOne({ usuario });
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    const token = jwt.sign(
      { id: user._id.toString(), usuario: user.usuario, rol: user.rol, nombre: user.nombre },
      JWT_SECRET,
      { expiresIn: '12h' }
    );
    res.json({ token, user: { id: user._id.toString(), nombre: user.nombre, usuario: user.usuario, rol: user.rol } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/me', auth, (req, res) => res.json(req.user));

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
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/users/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const user = await database.collection('users').findOne({ _id: new ObjectId(req.params.id) });
    if (user?.usuario === 'bryan') return res.status(400).json({ error: 'No puedes eliminar el usuario principal' });
    await database.collection('users').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== PRODUCTOS ======
app.get('/api/products', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const products = await database.collection('products').find({}).sort({ id: 1 }).toArray();
    res.json(products.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, ubicacion } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const exists = await database.collection('products').findOne({ sku });
    if (exists) return res.status(400).json({ error: 'SKU ya existe' });
    const id = await nextId('product');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '',
      ubicacion: ubicacion || 'Taller'
    };
    await database.collection('products').insertOne(doc);
    res.json(doc);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/upsert', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, ubicacion } = req.body;
    if (!sku || !nombre || !categoria) return res.status(400).json({ error: 'Datos incompletos' });
    const existing = await database.collection('products').findOne({ sku });
    if (existing) {
      const setFields = {};
      if (costo > 0) setFields.costo = +costo;
      if (precio > 0) setFields.precio = +precio;
      if (caja !== undefined) setFields.caja = caja;
      if (ubicacion !== undefined) setFields.ubicacion = ubicacion;
      await database.collection('products').updateOne(
        { _id: existing._id },
        { $inc: { stock: +stock || 0 }, $set: setFields }
      );
      const updated = await database.collection('products').findOne({ _id: existing._id });
      return res.json({ merged: true, product: clean(updated) });
    }
    const id = await nextId('product');
    const doc = {
      id, sku, nombre, categoria,
      costo: +costo || 0, precio: +precio || 0,
      stock: +stock || 0, stockMin: +stockMin || 2,
      caja: caja || '',
      ubicacion: ubicacion || 'Taller'
    };
    await database.collection('products').insertOne(doc);
    res.json({ merged: false, product: doc });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/upsert-batch', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Sin items' });
    const results = [];
    for (const it of items) {
      const { sku, nombre, categoria, costo, precio, stock, stockMin, caja, ubicacion } = it;
      if (!sku || !nombre || !categoria) continue;
      const existing = await database.collection('products').findOne({ sku });
      if (existing) {
        const setFields = {};
        if (costo > 0) setFields.costo = +costo;
        if (precio > 0) setFields.precio = +precio;
        if (caja !== undefined) setFields.caja = caja;
        if (ubicacion !== undefined) setFields.ubicacion = ubicacion;
        await database.collection('products').updateOne(
          { _id: existing._id },
          { $inc: { stock: +stock || 0 }, $set: setFields }
        );
        const updated = await database.collection('products').findOne({ _id: existing._id });
        results.push({ merged: true, product: clean(updated) });
      } else {
        const id = await nextId('product');
        const doc = {
          id, sku, nombre, categoria,
          costo: +costo || 0, precio: +precio || 0,
          stock: +stock || 0, stockMin: +stockMin || 2,
          caja: caja || '',
          ubicacion: ubicacion || 'Taller'
        };
        await database.collection('products').insertOne(doc);
        results.push({ merged: false, product: doc });
      }
    }
    res.json({ ok: true, results });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const numericId = +req.params.id;
    const update = {};
    ['sku','nombre','categoria','costo','precio','stock','stockMin','caja','ubicacion'].forEach(k => {
      if (req.body[k] !== undefined) update[k] = isNaN(+req.body[k]) ? req.body[k] : +req.body[k];
    });
    await database.collection('products').updateOne({ id: numericId }, { $set: update });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/products/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    const numericId = +req.params.id;
    await database.collection('products').deleteOne({ id: numericId });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/products/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('products').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { product: 1 } });
    res.json({ ok: true });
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
              nombre: it.nombre || existing.nombre,
              categoria: cat,
              costo: +it.costo || existing.costo,
              precio: +it.precio || existing.precio,
              stock: mode === 'merge' ? existing.stock + (+it.stock || 0) : (+it.stock || 0),
              stockMin: +it.stockMin || existing.stockMin,
              caja: it.caja !== undefined ? it.caja : existing.caja,
              ubicacion: it.ubicacion !== undefined ? it.ubicacion : existing.ubicacion
          } }
        );
        updated++;
      } else {
        const id = await nextId('product');
        await database.collection('products').insertOne({
          id, sku, nombre: it.nombre, categoria: cat,
          costo: +it.costo || 0, precio: +it.precio || 0,
          stock: +it.stock || 0, stockMin: +it.stockMin || 0,
          caja: it.caja || '',
          ubicacion: it.ubicacion || 'Taller'
        });
        added++;
      }
    }
    res.json({ ok: true, added, updated });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== VENTAS ======
app.get('/api/sales', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const sales = await database.collection('sales').find({}).sort({ id: -1 }).toArray();
    res.json(sales.map(clean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/sales', auth, async (req, res) => {
  try {
    const database = await connectDB();
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Carrito vacío' });
    const saleItems = [];
    let total = 0, costoTotal = 0;

    for (const it of items) {
      const p = await database.collection('products').findOne({ id: +it.productId });
      if (!p) return res.status(400).json({ error: 'Producto no encontrado' });
      if (p.stock < it.qty) return res.status(400).json({ error: `Stock insuficiente para ${p.nombre}` });
      await database.collection('products').updateOne({ id: +it.productId }, { $inc: { stock: -it.qty } });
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
      id: await nextId('sale'),
      fecha: new Date().toISOString(),
      vendedor: req.user.nombre,
      vendedorId: req.user.id,
      items: saleItems,
      total,
      costoTotal,
      ganancia: total - costoTotal
    };
    await database.collection('sales').insertOne(sale);
    res.json(clean(sale));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/sales/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('sales').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { sale: 1 } });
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
        await database.collection('products').updateOne({ id: it.productId }, { $inc: { stock: it.qty } });
      }
    }
    await database.collection('sales').deleteOne({ id: numericId });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== COMPRAS POR PIEZA ======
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
      id,
      modelo,
      costo: +costo || 0,
      fechaCompra: fechaCompra || new Date().toISOString().slice(0, 10),
      fechaVenta: fechaVenta || ''
    };
    await database.collection('purchases').insertOne(doc);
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
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/purchases/:id', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('purchases').deleteOne({ id: +req.params.id });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/purchases/clear', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('purchases').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { purchase: 1 } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== RESET TOTAL ======
app.post('/api/reset', auth, adminOnly, async (req, res) => {
  try {
    const database = await connectDB();
    await database.collection('products').deleteMany({});
    await database.collection('sales').deleteMany({});
    await database.collection('purchases').deleteMany({});
    await database.collection('counters').updateOne({ _id: 'main' }, { $set: { product: 1, sale: 1, purchase: 1 } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ====== INFO DE RED ======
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
    console.log('  LENTECH - Sistema de Taller');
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