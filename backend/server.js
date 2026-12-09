const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// ตั้งค่าบัญชีผู้ดูแลระบบงานบุคลากรวิทยาลัย
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'college2026'; // รหัสผ่านใหม่สำหรับวิทยาลัย
const SECRET_TOKEN = 'college-hr-token-2026';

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

// 1. API เข้าสู่ระบบ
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
    db.query('SELECT * FROM employees ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 3. เพิ่มข้อมูลบุคลากรใหม่ (รองรับโครงสร้างคอลัมน์อัตโนมัติ)
app.post('/api/employees', checkAuth, (req, res) => {
    const { name, position, department, phone } = req.body;
    
    // ตรวจสอบชื่อคอลัมน์ในตารางจริงก่อนบันทึก
    db.query('SHOW COLUMNS FROM employees', (err, columns) => {
        if (err) return res.status(500).json({ error: err.message });
        
        const colNames = columns.map(c => c.Field);
        const nameCol = colNames.includes('full_name') ? 'full_name' : 'name';
        const numCol = colNames.includes('base_salary') ? 'base_salary' : 'salary';
        
        // แปลงเบอร์โทรเป็นตัวเลขเพื่อเก็บในคอลัมน์ตัวเลขเดิม (หรือ 0 หากไม่ได้กรอก)
        const cleanNumber = phone ? phone.replace(/\D/g, '') : '0';

        const sql = `INSERT INTO employees (${nameCol}, position, department, ${numCol}) VALUES (?, ?, ?, ?)`;
        db.query(sql, [name, position, department, cleanNumber], (err, result) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: result.insertId, name, position, department, phone: cleanNumber });
        });
    });
});

// 4. ลบข้อมูลบุคลากร
app.delete('/api/employees/:id', checkAuth, (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM employees WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'ลบข้อมูลสำเร็จ' });
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));