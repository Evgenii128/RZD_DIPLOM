const express = require("express");
const router = express.Router();
const pool = require("../config/database");
const bcrypt = require("bcryptjs");

// ============ MIDDLEWARE ПРОВЕРКИ АВТОРИЗАЦИИ ============
function requireClientAuth(req, res, next) {
  try {
    const userInfo = req.cookies?.client_info;

    if (!userInfo) {
      console.log("⛔ Нет куки client_info");
      return res.status(401).json({ success: false, error: "Не авторизован" });
    }

    req.user = JSON.parse(userInfo);

    if (!req.user.id) {
      console.log("⛔ В куках нет id пользователя");
      return res.status(401).json({ success: false, error: "Некорректные данные пользователя" });
    }

    console.log(`✅ Авторизован userId=${req.user.id}, email=${req.user.email || 'нет'}, phone=${req.user.phone || 'нет'}`);
    next();
  } catch (error) {
    console.error("❌ Ошибка парсинга userInfo:", error.message);
    return res.status(401).json({ success: false, error: "Ошибка данных пользователя" });
  }
}

// ============ ВСПОМОГАТЕЛЬНАЯ ФУНКЦИЯ ДЛЯ УВЕДОМЛЕНИЙ ============
async function createNotification(userId, title, message, type = 'message') {
  try {
    // Проверяем существование таблицы notifications
    const [tables] = await pool.execute(
      "SHOW TABLES LIKE 'notifications'"
    );
    
    if (tables.length === 0) {
      console.log("ℹ️ Таблица notifications не существует, пропускаем создание уведомления");
      return false;
    }
    
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type, is_read, created_at) 
       VALUES (?, ?, ?, ?, false, NOW())`,
      [userId, title, message, type]
    );
    console.log(`✅ Уведомление создано для user_id=${userId}: ${title}`);
    return true;
  } catch (error) {
    console.error("❌ Ошибка создания уведомления:", error.message);
    return false;
  }
}

// ============ МОИ ЗАЯВКИ ============
router.get("/my-requests", requireClientAuth, async (req, res) => {
  try {
    const [users] = await pool.execute(
      "SELECT id, username, email, phone, first_name, last_name FROM users WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ success: false, error: "Пользователь не найден" });
    }

    const dbUser = users[0];
    
    const searchConditions = [];
    const searchParams = [];

    if (dbUser.email) {
      searchConditions.push("r.email = ?");
      searchParams.push(dbUser.email);
    }

    if (dbUser.phone) {
      searchConditions.push("r.phone = ?");
      searchParams.push(dbUser.phone);
    }

    if (dbUser.first_name || dbUser.last_name) {
      const fullName = `${dbUser.first_name || ''} ${dbUser.last_name || ''}`.trim();
      if (fullName) {
        searchConditions.push("r.full_name LIKE ?");
        searchParams.push(`%${fullName}%`);
      }
    }

    if (req.user.email && req.user.email !== dbUser.email) {
      searchConditions.push("r.email = ?");
      searchParams.push(req.user.email);
    }

    if (req.user.phone && req.user.phone !== dbUser.phone) {
      searchConditions.push("r.phone = ?");
      searchParams.push(req.user.phone);
    }

    if (searchConditions.length === 0) {
      console.log("⚠️ Нет данных для поиска заявок");
      return res.json([]);
    }

    const whereClause = searchConditions.join(" OR ");
    const query = `
      SELECT * FROM requests r 
      WHERE ${whereClause}
      ORDER BY r.created_at DESC
    `;

    const [rows] = await pool.execute(query, searchParams);

    const enrichedRows = rows.map(row => {
      if (!row.service_description && row.selected_services) {
        try {
          const services = JSON.parse(row.selected_services);
          if (Array.isArray(services)) {
            row.service_description = services
              .map(s => typeof s === 'object' ? (s.name || s.service_name || s.title || '') : String(s))
              .filter(Boolean)
              .join(', ');
          } else if (typeof services === 'object') {
            row.service_description = services.name || services.service_name || 'Услуги указаны';
          }
        } catch (e) {
          row.service_description = String(row.selected_services);
        }
      }
      
      if (!row.service_description) {
        row.service_description = 'Услуги не указаны';
      }

      return row;
    });

    res.json(enrichedRows);
    
  } catch (error) {
    console.error("❌ Ошибка в my-requests:", error.message);
    res.status(500).json({ 
      success: false, 
      error: "Ошибка сервера при загрузке заявок"
    });
  }
});

// ============ ДЕТАЛИ ЗАЯВКИ ============
router.get("/request/:id", requireClientAuth, async (req, res) => {
  try {
    const requestId = parseInt(req.params.id);
    
    if (isNaN(requestId)) {
      return res.status(400).json({ success: false, error: "Некорректный ID заявки" });
    }

    const [users] = await pool.execute(
      "SELECT email, phone, first_name, last_name FROM users WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ success: false, error: "Пользователь не найден" });
    }

    const dbUser = users[0];
    
    const searchConditions = [];
    const searchParams = [requestId];

    if (dbUser.email) {
      searchConditions.push("r.email = ?");
      searchParams.push(dbUser.email);
    }
    if (dbUser.phone) {
      searchConditions.push("r.phone = ?");
      searchParams.push(dbUser.phone);
    }
    if (dbUser.first_name || dbUser.last_name) {
      const fullName = `${dbUser.first_name || ''} ${dbUser.last_name || ''}`.trim();
      if (fullName) {
        searchConditions.push("r.full_name LIKE ?");
        searchParams.push(`%${fullName}%`);
      }
    }
    if (req.user.email && req.user.email !== dbUser.email) {
      searchConditions.push("r.email = ?");
      searchParams.push(req.user.email);
    }
    if (req.user.phone && req.user.phone !== dbUser.phone) {
      searchConditions.push("r.phone = ?");
      searchParams.push(req.user.phone);
    }

    if (searchConditions.length === 0) {
      return res.status(404).json({ success: false, error: "Заявка не найдена" });
    }

    const whereClause = `(${searchConditions.join(" OR ")})`;
    const query = `
      SELECT * FROM requests r 
      WHERE r.id = ? AND ${whereClause}
    `;

    const [requests] = await pool.execute(query, searchParams);

    if (requests.length === 0) {
      return res.status(404).json({ success: false, error: "Заявка не найдена или нет доступа" });
    }

    const request = requests[0];

    if (!request.service_description && request.selected_services) {
      try {
        const services = JSON.parse(request.selected_services);
        if (Array.isArray(services)) {
          request.service_description = services
            .map(s => typeof s === 'object' ? (s.name || s.service_name || '') : String(s))
            .filter(Boolean)
            .join(', ');
        }
      } catch (e) {
        request.service_description = String(request.selected_services);
      }
    }

    res.json({ success: true, request: request });
    
  } catch (error) {
    console.error("❌ Ошибка в request detail:", error.message);
    res.status(500).json({ 
      success: false, 
      error: "Ошибка сервера при загрузке деталей заявки"
    });
  }
});

// ============ МОИ СЧЕТА ============
router.get("/my-invoices", requireClientAuth, async (req, res) => {
  try {
    const [users] = await pool.execute(
      "SELECT id, email, phone FROM users WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      return res.json([]);
    }

    const user = users[0];
    let invoices = [];
    
    try {
      const query = `
        SELECT DISTINCT i.* 
        FROM invoices i
        LEFT JOIN contracts c ON i.contract_id = c.id
        LEFT JOIN clients cl ON c.client_id = cl.id
        WHERE cl.email = ? 
           OR cl.phone = ?
           OR cl.user_id = ?
        ORDER BY i.created_at DESC
      `;
      
      const [rows] = await pool.execute(query, [user.email, user.phone, req.user.id]);
      invoices = rows;
      
    } catch (e) {
      console.error("❌ Ошибка загрузки счетов:", e.message);
    }

    res.json(invoices);
    
  } catch (error) {
    console.error("❌ Ошибка в my-invoices:", error.message);
    res.json([]);
  }
});

// ============ МОИ ДОГОВОРЫ ============
router.get("/my-contracts", requireClientAuth, async (req, res) => {
  try {
    const [users] = await pool.execute(
      "SELECT id, email, phone FROM users WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      return res.json([]);
    }

    const user = users[0];
    let contracts = [];
    
    try {
      const query = `
        SELECT DISTINCT c.* 
        FROM contracts c
        LEFT JOIN clients cl ON c.client_id = cl.id
        WHERE cl.email = ? 
           OR cl.phone = ?
           OR cl.user_id = ?
        ORDER BY c.created_at DESC
      `;
      
      const [rows] = await pool.execute(query, [user.email, user.phone, req.user.id]);
      contracts = rows;
      
    } catch (e) {
      console.error("❌ Ошибка загрузки договоров:", e.message);
    }

    res.json(contracts);
    
  } catch (error) {
    console.error("❌ Ошибка в my-contracts:", error.message);
    res.json([]);
  }
});

// ============ ИНФОРМАЦИЯ ПРОФИЛЯ ============
router.get("/info", requireClientAuth, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, username, email, first_name, last_name, phone, 
              role, is_active, created_at, last_login
       FROM users WHERE id = ?`,
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: "Пользователь не найден" });
    }

    const user = rows[0];
    delete user.password_hash;

    res.json({ success: true, user });
    
  } catch (error) {
    console.error("❌ Ошибка в info:", error.message);
    res.status(500).json({ 
      success: false, 
      error: "Ошибка сервера при загрузке профиля"
    });
  }
});

// ============ ОБНОВЛЕНИЕ ПРОФИЛЯ ============
router.put("/update", requireClientAuth, async (req, res) => {
  try {
    const { first_name, last_name, email, phone, company, current_password, new_password } = req.body;

    if (email) {
      const [existing] = await pool.execute(
        "SELECT id FROM users WHERE email = ? AND id != ?",
        [email, req.user.id]
      );
      if (existing.length > 0) {
        return res.status(400).json({ success: false, error: "Этот email уже используется" });
      }
    }

    if (new_password && new_password.trim()) {
      if (!current_password) {
        return res.status(400).json({ 
          success: false, 
          error: "Введите текущий пароль для смены" 
        });
      }

      const [users] = await pool.execute(
        "SELECT password_hash FROM users WHERE id = ?",
        [req.user.id]
      );

      if (users.length === 0) {
        return res.status(404).json({ success: false, error: "Пользователь не найден" });
      }

      const isValidPassword = await bcrypt.compare(current_password, users[0].password_hash);
      if (!isValidPassword) {
        return res.status(400).json({ success: false, error: "Неверный текущий пароль" });
      }

      if (new_password.length < 8) {
        return res.status(400).json({ 
          success: false, 
          error: "Пароль должен быть не менее 8 символов" 
        });
      }

      const hashedPassword = await bcrypt.hash(new_password, 10);
      await pool.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?",
        [hashedPassword, req.user.id]
      );
      
      // Уведомление о смене пароля
      await createNotification(
        req.user.id,
        "Пароль изменён",
        "Ваш пароль был успешно изменён. Если это были не вы, немедленно свяжитесь с поддержкой.",
        "message"
      );
    }

    const updateFields = [];
    const updateParams = [];

    if (first_name !== undefined) {
      updateFields.push("first_name = ?");
      updateParams.push(first_name || null);
    }
    if (last_name !== undefined) {
      updateFields.push("last_name = ?");
      updateParams.push(last_name || null);
    }
    if (email !== undefined) {
      updateFields.push("email = ?");
      updateParams.push(email || null);
    }
    if (phone !== undefined) {
      updateFields.push("phone = ?");
      updateParams.push(phone || null);
    }

    if (updateFields.length > 0) {
      updateParams.push(req.user.id);
      await pool.execute(
        `UPDATE users SET ${updateFields.join(", ")} WHERE id = ?`,
        updateParams
      );
      
      // Уведомление об обновлении профиля
      await createNotification(
        req.user.id,
        "Профиль обновлён",
        "Ваши личные данные были успешно обновлены.",
        "message"
      );
    }

    const updatedUser = {
      ...req.user,
      first_name: first_name !== undefined ? first_name : req.user.first_name,
      last_name: last_name !== undefined ? last_name : req.user.last_name,
      email: email !== undefined ? email : req.user.email,
      phone: phone !== undefined ? phone : req.user.phone,
    };
    
    res.cookie("client_info", JSON.stringify(updatedUser), {
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: "lax",
    });

    res.json({ success: true, message: "Профиль успешно обновлён" });
    
  } catch (error) {
    console.error("❌ Ошибка в update:", error.message);
    res.status(500).json({ 
      success: false, 
      error: "Ошибка сервера при обновлении профиля"
    });
  }
});

// ============ УВЕДОМЛЕНИЯ ============

// Получить все уведомления пользователя
router.get("/notifications", requireClientAuth, async (req, res) => {
  try {
    let notifications = [];
    
    try {
      const [rows] = await pool.execute(
        "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
        [req.user.id]
      );
      notifications = rows;
    } catch (e) {
      console.log("ℹ️ Таблица notifications не существует");
      // Создаем таблицу, если её нет
      await pool.execute(`
        CREATE TABLE IF NOT EXISTS notifications (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          title VARCHAR(255) NOT NULL,
          message TEXT NOT NULL,
          type ENUM('status', 'invoice', 'message') DEFAULT 'message',
          is_read BOOLEAN DEFAULT FALSE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          INDEX idx_user_read (user_id, is_read),
          INDEX idx_created (created_at)
        )
      `);
      console.log("✅ Таблица notifications создана");
    }

    res.json(notifications);
    
  } catch (error) {
    console.error("❌ Ошибка в notifications:", error.message);
    res.json([]);
  }
});

// Отметить одно уведомление как прочитанное
router.put("/notifications/:id/read", requireClientAuth, async (req, res) => {
  try {
    await pool.execute(
      "UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Отметить все уведомления как прочитанные
router.put("/notifications/read-all", requireClientAuth, async (req, res) => {
  try {
    await pool.execute(
      "UPDATE notifications SET is_read = TRUE WHERE user_id = ?",
      [req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Удалить уведомление
router.delete("/notifications/:id", requireClientAuth, async (req, res) => {
  try {
    await pool.execute(
      "DELETE FROM notifications WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ API ДЛЯ СОЗДАНИЯ УВЕДОМЛЕНИЙ (ИЗ АДМИНКИ) ============

// Создать уведомление для пользователя (для админ-панели)
router.post("/notifications/create", requireClientAuth, async (req, res) => {
  try {
    // Проверяем, что пользователь - админ
    const [users] = await pool.execute(
      "SELECT role FROM users WHERE id = ?",
      [req.user.id]
    );
    
    if (users[0]?.role !== 'admin') {
      return res.status(403).json({ success: false, error: "Доступ запрещён" });
    }
    
    const { user_id, title, message, type } = req.body;
    
    if (!user_id || !title || !message) {
      return res.status(400).json({ success: false, error: "Не все поля заполнены" });
    }
    
    await createNotification(user_id, title, message, type || 'message');
    
    res.json({ success: true, message: "Уведомление отправлено" });
  } catch (error) {
    console.error("❌ Ошибка создания уведомления:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Создать уведомление об изменении статуса заявки
router.post("/notifications/status-change", requireClientAuth, async (req, res) => {
  try {
    const [users] = await pool.execute(
      "SELECT role FROM users WHERE id = ?",
      [req.user.id]
    );
    
    if (users[0]?.role !== 'admin') {
      return res.status(403).json({ success: false, error: "Доступ запрещён" });
    }
    
    const { request_id, new_status, admin_notes } = req.body;
    
    // Получаем информацию о заявке и пользователе
    const [requests] = await pool.execute(`
      SELECT r.*, u.id as user_id 
      FROM requests r
      LEFT JOIN users u ON r.email = u.email OR r.phone = u.phone
      WHERE r.id = ?
    `, [request_id]);
    
    if (requests.length === 0) {
      return res.status(404).json({ success: false, error: "Заявка не найдена" });
    }
    
    const request = requests[0];
    
    if (!request.user_id) {
      return res.status(404).json({ success: false, error: "Пользователь не найден" });
    }
    
    const statusNames = {
      'new': 'Новая',
      'in_progress': 'В работе',
      'completed': 'Завершена',
      'cancelled': 'Отклонена'
    };
    
    const title = `Статус заявки №${request.request_number} изменён`;
    const message = `Статус вашей заявки изменён на "${statusNames[new_status] || new_status}".\n${admin_notes ? `Комментарий: ${admin_notes}` : ''}`;
    
    await createNotification(request.user_id, title, message, 'status');
    
    res.json({ success: true, message: "Уведомление отправлено" });
  } catch (error) {
    console.error("❌ Ошибка:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ ТЕСТОВЫЙ ЭНДПОИНТ ДЛЯ ПРОВЕРКИ УВЕДОМЛЕНИЙ ============
router.post("/notifications/test", requireClientAuth, async (req, res) => {
  try {
    await createNotification(
      req.user.id,
      "Тестовое уведомление",
      "Это тест системы уведомлений. Если вы видите это сообщение - всё работает правильно!",
      "message"
    );
    res.json({ success: true, message: "Тестовое уведомление отправлено" });
  } catch (error) {
    console.error("❌ Ошибка:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
