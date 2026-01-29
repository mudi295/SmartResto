const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { 
    cors: { origin: "*" },
    allowEIO3: true 
});

const PORT = 1234;

const dbFolder = path.join(__dirname, 'data');
if (!fs.existsSync(dbFolder)) { fs.mkdirSync(dbFolder); }

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

const dbPath = path.join(dbFolder, 'resto.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) console.error("❌ Database Error: " + err.message);
    else console.log('✅ SQLite Connected.');
});

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS menu (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT,
        harga REAL,
        kategori TEXT,
        gambar TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meja TEXT,
        nama_pelanggan TEXT,
        items TEXT,
        total_harga REAL,
        status TEXT DEFAULT 'Diproses',
        waktu DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

// --- API MENU ---
app.get('/api/menu', (req, res) => {
    db.all("SELECT * FROM menu", [], (err, rows) => res.json(rows || []));
});

app.post('/api/menu', (req, res) => {
    const { nama, harga, kategori, gambar } = req.body;
    db.run(`INSERT INTO menu (nama, harga, kategori, gambar) VALUES (?, ?, ?, ?)`, 
    [nama, harga, kategori, gambar], () => res.json({ success: true }));
});

app.put('/api/menu/:id', (req, res) => {
    const { nama, harga, kategori, gambar } = req.body;
    db.run(`UPDATE menu SET nama=?, harga=?, kategori=?, gambar=? WHERE id=?`, 
    [nama, harga, kategori, gambar, req.params.id], () => res.json({ success: true }));
});

app.delete('/api/menu/:id', (req, res) => {
    db.run(`DELETE FROM menu WHERE id=?`, req.params.id, () => res.json({ success: true }));
});

// --- API TRANSAKSI (FIXED ID RETURN) ---
app.post('/api/checkout', (req, res) => {
    const { items, total_harga, meja, nama_pelanggan } = req.body;
    
    if (!meja || !nama_pelanggan || !items) {
        return res.status(400).json({ success: false, message: "Data tidak lengkap" });
    }

    const itemsString = JSON.stringify(items);
    const sql = `INSERT INTO orders (meja, nama_pelanggan, items, total_harga, status) VALUES (?, ?, ?, ?, 'Diproses')`;
    
    db.run(sql, [meja, nama_pelanggan, itemsString, total_harga], function(err) {
        if (err) {
            console.error("❌ Checkout Error:", err.message);
            return res.status(500).json({ success: false });
        }

        const newOrder = { 
            id: this.lastID, // ID dari Database
            meja, 
            nama_pelanggan, 
            items, 
            total_harga, 
            status: 'Diproses', 
            waktu: new Date() 
        };

        // Kirim ke dapur/kasir
        io.emit('order_masuk', newOrder);
        
        // PENTING: Kirim balik ID ke User supaya bisa disimpan di localStorage
        res.json({ success: true, id: this.lastID }); 
    });
});

app.get('/api/orders/active', (req, res) => {
    db.all("SELECT * FROM orders WHERE status = 'Diproses' ORDER BY id DESC", [], (err, rows) => {
        if (err) return res.status(400).json({ error: err.message });
        const orders = rows.map(row => ({ 
            ...row, 
            items: JSON.parse(row.items || "[]") 
        }));
        res.json(orders);
    });
});

// --- API FINISH (FIXED VARIABLE) ---
app.put('/api/orders/finish/:id', (req, res) => {
    // Gunakan Number() untuk memastikan ID adalah angka, bukan teks
    const targetId = Number(req.params.id); 

    db.run(`UPDATE orders SET status = 'Selesai' WHERE id = ?`, targetId, function(err) {
        if (err) {
            console.error("Gagal update status:", err.message);
            return res.status(500).json({ success: false });
        }
        
        // Pastikan emit dilakukan SETELAH database berhasil update
        // Kita kirim targetId yang sudah dipastikan bertipe angka
        io.emit('pesanan_siap', { id: targetId }); 
        
        console.log(`✅ Pesanan #${targetId} selesai dan notif dikirim.`);
        res.json({ success: true });
    });
});

app.get('/api/orders/history', (req, res) => {
    db.all("SELECT * FROM orders WHERE status = 'Selesai' ORDER BY waktu DESC LIMIT 50", [], (err, rows) => {
        if (err) return res.json([]);
        const orders = (rows || []).map(row => ({ ...row, items: JSON.parse(row.items || "[]") }));
        res.json(orders);
    });
});

app.get('/api/stats/summary', (req, res) => {
    db.get("SELECT COUNT(*) as count, SUM(total_harga) as revenue FROM orders WHERE status = 'Selesai'", [], (err, row) => {
        res.json({
            total_orders: row ? row.count : 0,
            total_revenue: (row && row.revenue) ? row.revenue : 0
        });
    });
});

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '../frontend/admin.html')));
app.get('/kasir', (req, res) => res.sendFile(path.join(__dirname, '../frontend/kasir.html')));

server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server jalan di http://0.0.0.0:${PORT}`);
});