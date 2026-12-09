const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// ตั้งค่าบัญชีผู้ดูแลระบบ (สามารถเปลี่ยนรหัสผ่านตรงนี้ได้)
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'hr1234';
const SECRET_TOKEN = 'hr-secret-token-2026';

// เชื่อมต่อฐานข้อมูล TiDB Cloud
const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT || 4000,
    ssl: { rejectUnauthorized: true },
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// 1. API สำหรับเข้าสู่ระบบ (Login)
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (username === ADMIN_USER && password === ADMIN_PASS) {
        res.json({ success: true, token: SECRET_TOKEN });
    } else {
        res.status(401).json({ success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    }
});

// ตัวตรวจสอบสิทธิ์ (Middleware) ป้องกันคนนอกยิง API โดยไม่ล็อกอิน
function checkAuth(req, res, next) {
    const token = req.headers['authorization'];
    if (token === SECRET_TOKEN) {
        next(); // อนุญาตให้ผ่านได้
    } else {
        res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึง กรุณาเข้าสู่ระบบก่อน' });
    }
}

// 2. ดึงรายชื่อพนักงาน (ต้องมี Token ถึงจะดูได้)
app.get('/api/employees', checkAuth, (req, res) => {
    db.query('SELECT * FROM employees ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 3. เพิ่มพนักงานใหม่ (ต้องมี Token ถึงจะเพิ่มได้)
app.post('/api/employees', checkAuth, (req, res) => {
    const { name, position, department, salary } = req.body;
    const sql = 'INSERT INTO employees (name, position, department, salary) VALUES (?, ?, ?, ?)';
    db.query(sql, [name, position, department, salary], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: result.insertId, name, position, department, salary });
    });
});

// 4. ลบพนักงาน (ต้องมี Token ถึงจะลบได้)
app.delete('/api/employees/:id', checkAuth, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM employees WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'ลบข้อมูลสำเร็จ' });
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));