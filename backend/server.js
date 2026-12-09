const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const dbConfig = {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true
  }
};

// 1. ดึงรายชื่อพนักงานทั้งหมด (GET)
app.get('/api/employees', async (req, res) => {
  try {
    const connection = await mysql.createConnection(dbConfig);
    const [rows] = await connection.execute('SELECT * FROM employees ORDER BY id DESC');
    await connection.end();
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'ดึงข้อมูลไม่สำเร็จ' });
  }
});

// 2. เพิ่มพนักงานใหม่ (POST)
app.post('/api/employees', async (req, res) => {
  const { emp_code, full_name, department, position } = req.body;
  try {
    const connection = await mysql.createConnection(dbConfig);
    await connection.execute(
      'INSERT INTO employees (emp_code, full_name, department, position) VALUES (?, ?, ?, ?)',
      [emp_code, full_name, department, position]
    );
    await connection.end();
    res.status(201).json({ message: 'เพิ่มพนักงานสำเร็จ' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'เพิ่มข้อมูลไม่สำเร็จ' });
  }
});

// 3. ลบพนักงาน (DELETE)
app.delete('/api/employees/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const connection = await mysql.createConnection(dbConfig);
    await connection.execute('DELETE FROM employees WHERE id = ?', [id]);
    await connection.end();
    res.json({ message: 'ลบพนักงานสำเร็จ' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'ลบข้อมูลไม่สำเร็จ' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});