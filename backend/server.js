const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const ADMIN_USER = 'admin';
const ADMIN_PASS = 'college2026';
const SECRET_TOKEN = 'college-hr-token-2026';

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

// สร้างตารางบุคลากรวิทยาลัยอัตโนมัติ
const initTableSql = `
    CREATE TABLE IF NOT EXISTS college_staff (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        position VARCHAR(255) NOT NULL,
        department VARCHAR(255) NOT NULL,
        phone VARCHAR(50)
    )
`;
db.query(initTableSql, (err) => {
    if (err) console.error('สร้างตารางไม่สำเร็จ:', err);
    else console.log('ตาราง college_staff พร้อมใช้งาน');
});

// 1. เข้าสู่ระบบ
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (username === ADMIN_USER && password === ADMIN_PASS) {
        res.json({ success: true, token: SECRET_TOKEN });
    } else {
        res.status(401).json({ success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    }
});

// ตรวจสอบสิทธิ์
function checkAuth(req, res, next) {
    const token = req.headers['authorization'];
    if (token === SECRET_TOKEN) {
        next();
    } else {
        res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึง กรุณาเข้าสู่ระบบก่อน' });
    }
}

// 2. ดึงรายชื่อบุคลากรทั้งหมด
app.get('/api/employees', checkAuth, (req, res) => {
    db.query('SELECT * FROM college_staff ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 3. เพิ่มบุคลากรใหม่
app.post('/api/employees', checkAuth, (req, res) => {
    const { name, position, department, phone } = req.body;
    const sql = 'INSERT INTO college_staff (name, position, department, phone) VALUES (?, ?, ?, ?)';
    db.query(sql, [name, position, department, phone || '-'], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: result.insertId, name, position, department, phone });
    });
});

// 4. แก้ไขข้อมูลบุคลากร (ฟีเจอร์ใหม่)
app.put('/api/employees/:id', checkAuth, (req, res) => {
    const { id } = req.params;
    const { name, position, department, phone } = req.body;
    const sql = 'UPDATE college_staff SET name = ?, position = ?, department = ?, phone = ? WHERE id = ?';
    db.query(sql, [name, position, department, phone || '-', id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'แก้ไขข้อมูลสำเร็จ' });
    });
});

// 5. ลบข้อมูลบุคลากร
app.delete('/api/employees/:id', checkAuth, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM college_staff WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'ลบข้อมูลสำเร็จ' });
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));