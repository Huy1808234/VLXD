const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runMigration() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || connectionString.includes('[YOUR-PASSWORD]')) {
    console.error('❌ Vui lòng thay thế [YOUR-PASSWORD] trong file .env.local bằng mật khẩu thực sự của bạn!');
    process.exit(1);
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false } // Supabase requires SSL
  });

  try {
    await client.connect();
    console.log('✅ Đã kết nối tới Database thành công!');
    
    const sqlPath = path.join(__dirname, 'supabase', 'migrations', '20260814000000_module1_schema.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    
    console.log('⏳ Đang chạy lệnh tạo bảng...');
    await client.query(sql);
    
    console.log('🎉 TẠO BẢNG THÀNH CÔNG! Dữ liệu mẫu đã được thêm vào.');
  } catch (err) {
    console.error('❌ Lỗi khi chạy migration:', err);
  } finally {
    await client.end();
  }
}

runMigration();
