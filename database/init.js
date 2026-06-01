const pool = require("../config/database");
const bcrypt = require("bcryptjs");

async function initializeDatabase() {
  const connection = await pool.getConnection();
  try {
    console.log("🔄 Инициализация базы данных...");

    await connection.execute("SET FOREIGN_KEY_CHECKS = 0");

    // ============ СУЩЕСТВУЮЩИЕ ТАБЛИЦЫ ============
    
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS services (
        id INT AUTO_INCREMENT PRIMARY KEY,
        service_code VARCHAR(20) UNIQUE NOT NULL,
        service_name VARCHAR(200) NOT NULL,
        description TEXT,
        unit VARCHAR(20) NOT NULL,
        base_price DECIMAL(10,2) NOT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS clients (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT DEFAULT NULL,
        company_name VARCHAR(100) DEFAULT NULL,
        contact_person VARCHAR(100),
        tax_number VARCHAR(20),
        phone VARCHAR(20),
        email VARCHAR(100),
        legal_address TEXT,
        bank_details TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS price_lists (
        id INT AUTO_INCREMENT PRIMARY KEY,
        price_list_name VARCHAR(100) NOT NULL,
        description TEXT,
        valid_from DATE NOT NULL,
        valid_to DATE DEFAULT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS price_list_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        price_list_id INT,
        service_id INT,
        price DECIMAL(10,2),
        FOREIGN KEY (price_list_id) REFERENCES price_lists(id) ON DELETE CASCADE,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS contracts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        contract_number VARCHAR(50) NOT NULL UNIQUE,
        client_id INT,
        price_list_id INT,
        contract_date DATE NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE,
        status VARCHAR(20) DEFAULT 'active',
        total_amount DECIMAL(15,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
        FOREIGN KEY (price_list_id) REFERENCES price_lists(id) ON DELETE SET NULL
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS invoices (
        id INT AUTO_INCREMENT PRIMARY KEY,
        invoice_number VARCHAR(50) NOT NULL UNIQUE,
        contract_id INT,
        invoice_date DATE NOT NULL,
        due_date DATE NOT NULL,
        amount DECIMAL(15,2) NOT NULL,
        tax_amount DECIMAL(15,2),
        total_amount DECIMAL(15,2) NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        payment_date DATE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        notes TEXT,
        FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE SET NULL
      )
    `);

    // 🆕 ОБНОВЛЁННАЯ ТАБЛИЦА USERS
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        email VARCHAR(100) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'client',
        first_name VARCHAR(50) DEFAULT NULL,
        last_name VARCHAR(50) DEFAULT NULL,
        phone VARCHAR(20) DEFAULT NULL,
        company VARCHAR(200) DEFAULT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP NULL DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // 🆕 ОБНОВЛЁННАЯ ТАБЛИЦА REQUESTS
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_number VARCHAR(20) UNIQUE NOT NULL,
        user_id INT DEFAULT NULL,
        full_name VARCHAR(100) NOT NULL,
        company_name VARCHAR(100),
        phone VARCHAR(20) NOT NULL,
        email VARCHAR(100) NOT NULL,
        service_id INT DEFAULT NULL,
        service_description TEXT,
        selected_services JSON,
        total_amount DECIMAL(15,2) DEFAULT 0,
        preferred_date DATE,
        status ENUM('new', 'in_progress', 'completed', 'cancelled') DEFAULT 'new',
        admin_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await connection.execute(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100),
        action VARCHAR(50),
        table_name VARCHAR(100),
        details TEXT,
        changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // ============ 🆕 НОВЫЕ ТАБЛИЦЫ ============

    // 🔔 Уведомления
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(255) NOT NULL,
        message TEXT,
        type ENUM('status', 'invoice', 'payment', 'system') DEFAULT 'system',
        is_read BOOLEAN DEFAULT FALSE,
        related_id INT DEFAULT NULL,
        related_type VARCHAR(50) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 📎 Файлы заявок
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS request_files (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        file_path VARCHAR(500) NOT NULL,
        file_size INT DEFAULT 0,
        file_type VARCHAR(50),
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
      )
    `);

    // 📋 История статусов заявок
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS request_status_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        old_status VARCHAR(20),
        new_status VARCHAR(20) NOT NULL,
        changed_by INT,
        comment TEXT,
        changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
      )
    `);

    // 🔑 Токены сброса пароля
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        token VARCHAR(255) NOT NULL UNIQUE,
        expires_at TIMESTAMP NOT NULL,
        used BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 🖥️ Сессии пользователей
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        session_token VARCHAR(255) NOT NULL UNIQUE,
        ip_address VARCHAR(45),
        user_agent TEXT,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 📊 Логи входов
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS login_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        ip_address VARCHAR(45),
        success BOOLEAN DEFAULT FALSE,
        attempt_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    // ⭐ Избранные услуги клиента
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS favorite_services (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        service_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_favorite (user_id, service_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
      )
    `);

    // 💬 Сообщения/чат
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT,
        user_id INT,
        sender_type ENUM('client', 'admin') NOT NULL,
        message TEXT NOT NULL,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await connection.execute("SET FOREIGN_KEY_CHECKS = 1");

    // ============ СИДЫ (НАЧАЛЬНЫЕ ДАННЫЕ) ============

    // Демо-услуги
    const [servicesCount] = await connection.execute(
      "SELECT COUNT(*) as count FROM services"
    );
    if (servicesCount[0].count === 0) {
      await connection.execute(`
        INSERT INTO services (service_code, service_name, description, unit, base_price) VALUES 
        ('SERV-001', 'Техническое обслуживание оборудования', 'Плановое ТО железнодорожного оборудования', 'час', 1500.00),
        ('SERV-002', 'Ремонт путей', 'Восстановление железнодорожного полотна', 'м', 2500.00),
        ('SERV-003', 'Электромонтажные работы', 'Монтаж и обслуживание электрооборудования', 'услуга', 5000.00),
        ('SERV-004', 'Диагностика подвижного состава', 'Комплексная диагностика локомотивов и вагонов', 'единица', 8000.00),
        ('SERV-005', 'Проектирование железнодорожных путей', 'Разработка проектной документации', 'проект', 50000.00)
      `);
      console.log("✅ Демо-услуги добавлены");
    }

    // Администратор
    const [usersCount] = await connection.execute(
      "SELECT COUNT(*) as count FROM users WHERE username = ?",
      ["admin"]
    );
    if (usersCount[0].count === 0) {
      const hashedPassword = await bcrypt.hash(
        process.env.ADMIN_PASSWORD || "admin123",
        10
      );
      await connection.execute(
        `INSERT INTO users (username, email, password_hash, role, first_name, last_name, is_active) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          "admin",
          "admin@rzd-tehservice.ru",
          hashedPassword,
          "admin",
          "Администратор",
          "Системы",
          true,
        ]
      );
      console.log("✅ Администратор создан (admin / admin123)");
    }

    // 🆕 Демо-клиент
    const [clientCount] = await connection.execute(
      "SELECT COUNT(*) as count FROM users WHERE username = ?",
      ["client"]
    );
    if (clientCount[0].count === 0) {
      const hashedPassword = await bcrypt.hash("client123", 10);
      await connection.execute(
        `INSERT INTO users (username, email, password_hash, role, first_name, last_name, phone) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          "client",
          "client@example.com",
          hashedPassword,
          "client",
          "Иван",
          "Петров",
          "+7 (999) 123-45-67",
        ]
      );
      console.log("✅ Демо-клиент создан (client / client123)");
    }

    // 🆕 Демо-уведомления для клиента
    const [notifCount] = await connection.execute(
      "SELECT COUNT(*) as count FROM notifications"
    );
    if (notifCount[0].count === 0) {
      const [clientUser] = await connection.execute(
        "SELECT id FROM users WHERE username = ?",
        ["client"]
      );
      if (clientUser.length > 0) {
        await connection.execute(`
          INSERT INTO notifications (user_id, title, message, type, is_read) VALUES 
          (?, 'Добро пожаловать!', 'Спасибо за регистрацию в системе РЖД-ТехСервис', 'system', FALSE),
          (?, 'Новая услуга доступна', 'Добавлена услуга диагностики подвижного состава', 'system', FALSE),
          (?, 'Ваша заявка в работе', 'Заявка №REQ-001 принята в обработку', 'status', TRUE)
        `, [clientUser[0].id, clientUser[0].id, clientUser[0].id]);
        console.log("✅ Демо-уведомления добавлены");
      }
    }

    console.log("✅ Инициализация БД завершена");
    console.log("📋 Созданы таблицы:");
    console.log("  - services, clients, price_lists, price_list_items");
    console.log("  - contracts, invoices, users, requests");
    console.log("  - audit_logs, notifications, request_files");
    console.log("  - request_status_history, password_reset_tokens");
    console.log("  - user_sessions, login_logs, favorite_services, messages");
  } catch (error) {
    console.error("❌ Ошибка инициализации БД:", error.message);
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = initializeDatabase;
