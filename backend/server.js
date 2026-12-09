const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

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

const TOKEN_ADMIN = 'sawang-hr-admin-2026';
const TOKEN_VIEWER = 'sawang-hr-viewer-2026';

// สร้างตารางและอัปเกรดคอลัมน์อัตโนมัติ
function initDatabase() {
    const createStaff = `
        CREATE TABLE IF NOT EXISTS college_staff (
            id INT AUTO_INCREMENT PRIMARY KEY,
            pos_number VARCHAR(100) DEFAULT '-',
            name VARCHAR(255) NOT NULL,
            position VARCHAR(255) NOT NULL,
            division VARCHAR(255) DEFAULT '-',
            department VARCHAR(255) NOT NULL,
            education VARCHAR(255) DEFAULT '-',
            birth_date VARCHAR(50) DEFAULT '',
            status VARCHAR(100) DEFAULT 'ปฏิบัติงานปกติ',
            phone VARCHAR(50) DEFAULT '-',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
    `;
    db.query(createStaff, (err) => {
        if (err) console.error('Init table error:', err);
        else {
            const alterQueries = [
                "ALTER TABLE college_staff ADD COLUMN pos_number VARCHAR(100) DEFAULT '-' AFTER id",
                "ALTER TABLE college_staff ADD COLUMN division VARCHAR(255) DEFAULT '-' AFTER position",
                "ALTER TABLE college_staff ADD COLUMN education VARCHAR(255) DEFAULT '-' AFTER department",
                "ALTER TABLE college_staff ADD COLUMN birth_date VARCHAR(50) DEFAULT '' AFTER education",
                "ALTER TABLE college_staff ADD COLUMN status VARCHAR(100) DEFAULT 'ปฏิบัติงานปกติ' AFTER birth_date",
                "ALTER TABLE college_staff ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
            ];
            alterQueries.forEach(q => db.query(q, () => {}));
        }
    });

    // ตารางเก็บตั้งค่ารหัสผ่าน
    db.query(`CREATE TABLE IF NOT EXISTS system_settings (setting_key VARCHAR(100) PRIMARY KEY, setting_value VARCHAR(255))`, () => {
        db.query(`INSERT IGNORE INTO system_settings (setting_key, setting_value) VALUES ('admin_pass', 'college2026'), ('viewer_pass', 'view2026')`);
    });

    // ตารางเก็บประวัติการแก้ไข (Activity Log)
    db.query(`
        CREATE TABLE IF NOT EXISTS activity_logs (
            id INT AUTO_INCREMENT PRIMARY KEY,
            action_type VARCHAR(50),
            detail TEXT,
            actor VARCHAR(50),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
}
initDatabase();

function logActivity(actionType, detail, actor) {
    db.query('INSERT INTO activity_logs (action_type, detail, actor) VALUES (?, ?, ?)', [actionType, detail, actor], () => {});
}

// 1. เข้าสู่ระบบ (รองรับ Admin และ Viewer)
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.query('SELECT * FROM system_settings', (err, rows) => {
        let adminPass = 'college2026';
        let viewerPass = 'view2026';
        if (!err && rows) {
            rows.forEach(r => {
                if (r.setting_key === 'admin_pass') adminPass = r.setting_value;
                if (r.setting_key === 'viewer_pass') viewerPass = r.setting_value;
            });
        }

        if (username === 'admin' && password === adminPass) {
            return res.json({ success: true, token: TOKEN_ADMIN, role: 'admin', username: 'admin' });
        } else if (username === 'director' && password === viewerPass) {
            return res.json({ success: true, token: TOKEN_VIEWER, role: 'viewer', username: 'director' });
        } else {
            return res.status(401).json({ success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
        }
    });
});

// ตรวจสอบสิทธิ์อ่านข้อมูล (Admin & Viewer)
function checkReadAuth(req, res, next) {
    const token = req.headers['authorization'];
    if (token === TOKEN_ADMIN) {
        req.userRole = 'admin';
        next();
    } else if (token === TOKEN_VIEWER) {
        req.userRole = 'viewer';
        next();
    } else {
        res.status(403).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
    }
}

// ตรวจสอบสิทธิ์แก้ไขข้อมูล (Admin เท่านั้น)
function checkAdminAuth(req, res, next) {
    const token = req.headers['authorization'];
    if (token === TOKEN_ADMIN) {
        next();
    } else {
        res.status(403).json({ error: 'บัญชีผู้บริหาร (Viewer) ไม่ได้รับสิทธิ์แก้ไขข้อมูล' });
    }
}

// 2. เปลี่ยนรหัสผ่าน (รองรับทั้ง admin และ director)
app.post('/api/change-password', checkAdminAuth, (req, res) => {
    const { targetRole, newPassword } = req.body;
    if (!newPassword || newPassword.length < 4) {
        return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร' });
    }
    const settingKey = (targetRole === 'director') ? 'viewer_pass' : 'admin_pass';
    const roleName = (targetRole === 'director') ? 'ผู้บริหาร (director)' : 'ผู้ดูแลระบบ (admin)';

    db.query("UPDATE system_settings SET setting_value = ? WHERE setting_key = ?", [newPassword, settingKey], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        logActivity('ตั้งค่าระบบ', `เปลี่ยนรหัสผ่านบัญชี ${roleName}`, 'admin');
        res.json({ success: true, message: `เปลี่ยนรหัสผ่านบัญชี ${roleName} สำเร็จ` });
    });
});

// 3. ดึงรายชื่อบุคลากรทั้งหมด
app.get('/api/employees', checkReadAuth, (req, res) => {
    db.query('SELECT * FROM college_staff ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 4. ดึงประวัติการแก้ไข (Activity Logs)
app.get('/api/logs', checkReadAuth, (req, res) => {
    db.query('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 50', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 5. เพิ่มบุคลากรใหม่
app.post('/api/employees', checkAdminAuth, (req, res) => {
    const { pos_number, name, position, division, department, education, birth_date, status, phone } = req.body;
    const sql = `INSERT INTO college_staff (pos_number, name, position, division, department, education, birth_date, status, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    db.query(sql, [pos_number || '-', name, position, division || '-', department, education || '-', birth_date || '', status || 'ปฏิบัติงานปกติ', phone || '-'], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        logActivity('เพิ่มข้อมูล', `เพิ่มรายชื่อ: ${name} (${department})`, 'admin');
        res.json({ id: result.insertId });
    });
});

// 6. นำเข้าข้อมูลหลายคนจาก Excel (Bulk Import)
app.post('/api/employees/bulk', checkAdminAuth, (req, res) => {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ error: 'ไม่พบข้อมูลสำหรับนำเข้า' });
    }
    const values = records.map(r => [
        r.pos_number || '-',
        r.name || 'ไม่ระบุชื่อ',
        r.position || 'ครู (คศ.1)',
        r.division || 'ฝ่ายวิชาการ',
        r.department || 'แผนกสามัญสัมพันธ์',
        r.education || '-',
        r.birth_date || '',
        r.status || 'ปฏิบัติงานปกติ',
        r.phone || '-'
    ]);
    const sql = `INSERT INTO college_staff (pos_number, name, position, division, department, education, birth_date, status, phone) VALUES ?`;
    db.query(sql, [values], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        logActivity('นำเข้า Excel', `นำเข้าข้อมูลบุคลากรจำนวน ${result.affectedRows} รายการ`, 'admin');
        res.json({ success: true, count: result.affectedRows });
    });
});

// 7. แก้ไขข้อมูลบุคลากร
app.put('/api/employees/:id', checkAdminAuth, (req, res) => {
    const { id } = req.params;
    const { pos_number, name, position, division, department, education, birth_date, status, phone } = req.body;
    const sql = `UPDATE college_staff SET pos_number=?, name=?, position=?, division=?, department=?, education=?, birth_date=?, status=?, phone=? WHERE id=?`;
    db.query(sql, [pos_number || '-', name, position, division || '-', department, education || '-', birth_date || '', status || 'ปฏิบัติงานปกติ', phone || '-', id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        logActivity('แก้ไขข้อมูล', `แก้ไขข้อมูลของ: ${name}`, 'admin');
        res.json({ message: 'แก้ไขข้อมูลสำเร็จ' });
    });
});

// 8. ลบข้อมูลบุคลากร
app.delete('/api/employees/:id', checkAdminAuth, (req, res) => {
    const { id } = req.params;
    db.query('SELECT name FROM college_staff WHERE id = ?', [id], (err, rows) => {
        const targetName = (rows && rows[0]) ? rows[0].name : `ID ${id}`;
        db.query('DELETE FROM college_staff WHERE id = ?', [id], (delErr) => {
            if (delErr) return res.status(500).json({ error: delErr.message });
            logActivity('ลบข้อมูล', `ลบรายชื่อ: ${targetName}`, 'admin');
            res.json({ message: 'ลบข้อมูลสำเร็จ' });
        });
    });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));