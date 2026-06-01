// ============ ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ ============
let allRequests = [];
let filteredRequests = [];
let currentPage = 1;
const ITEMS_PER_PAGE = 10;
let originalProfileData = {};

// ============ ИНИЦИАЛИЗАЦИЯ ============
document.addEventListener("DOMContentLoaded", async function () {
  await loadUserInfo();
  await loadMyRequests();
  await loadNotifications();
});

// ============ АВТОРИЗАЦИЯ И ВЫХОД ============
async function checkAuth() {
  try {
    const res = await fetch("/api/client/check-auth");
    const data = await res.json();
    if (!data.authenticated) {
      window.location.href = "/login";
    }
  } catch {
    window.location.href = "/login";
  }
}

async function logout() {
  await fetch("/api/client/logout", { method: "POST" });
  window.location.href = "/";
}

// ============ ЗАГРУЗКА ДАННЫХ ============
async function loadUserInfo() {
  try {
    const res = await fetch("/api/client/current-user");
    const data = await res.json();
    if (data.success && data.user) {
      const displayName = data.user.name || 
                         `${data.user.first_name || ""} ${data.user.last_name || ""}`.trim() || 
                         data.user.username || 
                         "Пользователь";
      document.getElementById("userNameDisplay").textContent = "👤 " + displayName;
    }
  } catch (e) {
    console.error("Ошибка загрузки пользователя:", e);
  }
}

async function loadMyRequests() {
  const container = document.getElementById("myRequestsList");

  try {
    const res = await fetch("/api/profile/my-requests");

    if (res.status === 401) {
      window.location.href = "/login";
      return;
    }

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }

    const data = await res.json();

    // 🔥 ВАЖНО: Проверяем, что data — это массив
    if (!Array.isArray(data)) {
      console.error("❌ Сервер вернул не массив:", data);
      throw new Error("Некорректный формат данных");
    }

    allRequests = data;
    updateStats(allRequests);
    filterRequests();
    
  } catch (e) {
    console.error("❌ Ошибка загрузки заявок:", e);
    container.innerHTML = `
      <div style="text-align:center;padding:40px;color:#c0392b;">
        <i class="fas fa-exclamation-triangle" style="font-size:3rem;display:block;margin-bottom:15px;"></i>
        <p style="margin-bottom:15px;">Ошибка загрузки данных</p>
        <p style="font-size:0.85rem;color:#7f8c8d;margin-bottom:20px;">${e.message}</p>
        <button onclick="loadMyRequests()" class="btn-save">
          <i class="fas fa-redo"></i> Повторить
        </button>
      </div>`;
  }
}

// ============ СТАТИСТИКА ============
function updateStats(requests) {
  // 🔥 Защита от не-массива
  if (!Array.isArray(requests)) {
    console.error("❌ updateStats: requests не массив:", requests);
    return;
  }

  let total = requests.length;
  let n = 0, p = 0, c = 0;
  
  requests.forEach((r) => {
    if (r.status === "new") n++;
    else if (r.status === "in_progress") p++;
    else if (r.status === "completed") c++;
  });

  animateCounter("totalRequests", total);
  animateCounter("newRequests", n);
  animateCounter("progressRequests", p);
  animateCounter("completedRequests", c);
}

function animateCounter(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  
  const start = parseInt(el.textContent) || 0;
  const duration = 600;
  const startTime = performance.now();

  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start + (target - start) * ease);
    el.textContent = current;

    if (progress < 1) {
      requestAnimationFrame(update);
    }
  }

  requestAnimationFrame(update);
}

// ============ ФИЛЬТРАЦИЯ И СОРТИРОВКА ============
function filterRequests() {
  const searchInput = document.getElementById("searchRequests");
  const statusFilter = document.getElementById("statusFilter");
  const sortBy = document.getElementById("sortBy");
  
  if (!searchInput || !statusFilter || !sortBy) {
    console.warn("⚠️ Элементы фильтров не найдены");
    return;
  }
  
  const searchTerm = searchInput.value.toLowerCase();
  const statusValue = statusFilter.value;
  const sortValue = sortBy.value;

  filteredRequests = allRequests.filter((req) => {
    const matchesSearch =
      !searchTerm ||
      (req.request_number && req.request_number.toLowerCase().includes(searchTerm)) ||
      (req.service_description && req.service_description.toLowerCase().includes(searchTerm)) ||
      (req.service_name && req.service_name.toLowerCase().includes(searchTerm));

    const matchesStatus = statusValue === "all" || req.status === statusValue;

    return matchesSearch && matchesStatus;
  });

  // Сортировка
  filteredRequests.sort((a, b) => {
    switch (sortValue) {
      case "date_asc":
        return new Date(a.created_at) - new Date(b.created_at);
      case "date_desc":
        return new Date(b.created_at) - new Date(a.created_at);
      case "amount_asc":
        return (parseFloat(a.total_amount) || 0) - (parseFloat(b.total_amount) || 0);
      case "amount_desc":
        return (parseFloat(b.total_amount) || 0) - (parseFloat(a.total_amount) || 0);
      default:
        return new Date(b.created_at) - new Date(a.created_at);
    }
  });

  currentPage = 1;
  renderRequests();
}

function changePage(delta) {
  const totalPages = Math.ceil(filteredRequests.length / ITEMS_PER_PAGE);
  const newPage = currentPage + delta;

  if (newPage >= 1 && newPage <= totalPages) {
    currentPage = newPage;
    renderRequests();
    document.getElementById("myRequestsList").scrollIntoView({ behavior: "smooth" });
  }
}

// ============ ОТОБРАЖЕНИЕ ЗАЯВОК ============
function renderRequests() {
  const container = document.getElementById("myRequestsList");
  const pagination = document.getElementById("requestsPagination");

  if (!container) return;

  if (filteredRequests.length === 0) {
    container.innerHTML = `
      <div class="empty-requests">
        <div class="empty-icon">📭</div>
        <p>${allRequests.length === 0 ? 'У вас пока нет заявок' : 'Заявок не найдено'}</p>
        ${allRequests.length === 0
          ? '<a href="/request">Создать первую заявку</a>'
          : '<button onclick="resetFilters()" class="btn-save" style="margin-top:10px;">Сбросить фильтры</button>'
        }
      </div>`;
    if (pagination) pagination.style.display = "none";
    return;
  }

  const totalPages = Math.ceil(filteredRequests.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, filteredRequests.length);
  const pageRequests = filteredRequests.slice(startIndex, endIndex);

  const statusMap = {
    new: { name: "Новая", class: "status-new" },
    in_progress: { name: "В работе", class: "status-in_progress" },
    completed: { name: "Завершена", class: "status-completed" },
    cancelled: { name: "Отклонена", class: "status-cancelled" },
  };

  container.innerHTML = pageRequests
    .map((req) => {
      const s = statusMap[req.status] || { name: req.status || "Неизвестно", class: "status-new" };
      const date = req.created_at
        ? new Date(req.created_at).toLocaleDateString("ru-RU", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "—";
      const amount = parseFloat(req.total_amount) || 0;
      const description = req.service_description || req.service_name || "Услуги не указаны";

      let commentHtml = "";
      if (req.admin_notes && req.admin_notes.trim()) {
        commentHtml = `
        <div class="request-comment">
          <i class="fas fa-comment-dots"></i>
          <span class="comment-text">${escapeHtml(req.admin_notes)}</span>
        </div>`;
      }

      return `
      <div class="request-item ${s.class}">
        <div class="request-body">
          <h4>${escapeHtml(req.request_number || "Без номера")}</h4>
          <div class="request-date">📅 ${date}</div>
          <div class="request-services">${escapeHtml(description)}</div>
          ${commentHtml}
        </div>
        <div class="request-meta">
          <span class="request-status-badge ${s.class}">${s.name}</span>
          <span class="request-price">${amount.toLocaleString("ru-RU")} ₽</span>
          <button class="btn-details" onclick="showRequestDetail(${req.id})">
            <i class="fas fa-eye"></i> Подробнее
          </button>
        </div>
      </div>`;
    })
    .join("");

  // Пагинация
  if (pagination) {
    if (totalPages > 1) {
      pagination.style.display = "flex";
      document.getElementById("prevPage").disabled = currentPage === 1;
      document.getElementById("nextPage").disabled = currentPage === totalPages;
      document.getElementById("pageInfo").textContent = 
        `Страница ${currentPage} из ${totalPages}`;
    } else {
      pagination.style.display = "none";
    }
  }
}

function resetFilters() {
  const searchInput = document.getElementById("searchRequests");
  const statusFilter = document.getElementById("statusFilter");
  const sortBy = document.getElementById("sortBy");
  
  if (searchInput) searchInput.value = "";
  if (statusFilter) statusFilter.value = "all";
  if (sortBy) sortBy.value = "date_desc";
  filterRequests();
}

// ============ ДЕТАЛИ ЗАЯВКИ ============
async function showRequestDetail(requestId) {
  try {
    const res = await fetch(`/api/profile/request/${requestId}`);
    
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    
    const data = await res.json();

    if (!data.success) {
      alert(data.error || "Ошибка загрузки деталей заявки");
      return;
    }

    const req = data.request;
    
    const statusMap = {
      new: "Новая",
      in_progress: "В работе",
      completed: "Завершена",
      cancelled: "Отклонена",
    };

    // Функция для форматирования списка услуг
    function formatServices(servicesData) {
      if (servicesData) {
        try {
          const services = JSON.parse(servicesData);
          
          if (Array.isArray(services) && services.length > 0) {
            return services
              .map(s => {
                if (typeof s === 'object') {
                  const name = s.name || s.service_name || s.title || 'Без названия';
                  const qty = s.quantity || s.qty || 1;
                  const price = s.price || s.base_price || 0;
                  const total = price * qty;
                  return `
                    <div class="service-detail-item">
                      <span class="service-detail-name">📦 ${escapeHtml(name)}</span>
                      <span class="service-detail-qty">×${qty}</span>
                      <span class="service-detail-price">${total.toLocaleString("ru-RU")} ₽</span>
                    </div>`;
                }
                return `<div class="service-detail-item">📦 ${escapeHtml(String(s))}</div>`;
              })
              .join('');
          }
        } catch (e) {
          // Не JSON
        }
      }
      
      if (req.service_description) {
        const items = req.service_description
          .replace(/; /g, ';')
          .split(';')
          .filter(Boolean);
        
        if (items.length > 0) {
          return items
            .map(item => `<div class="service-detail-item">📦 ${escapeHtml(item.trim())}</div>`)
            .join('');
        }
      }
      
      return '<div class="service-detail-item">📦 Не указаны</div>';
    }

    const createdDate = req.created_at 
      ? new Date(req.created_at).toLocaleString("ru-RU", {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";

    const totalAmount = parseFloat(req.total_amount) || 0;

    // Устанавливаем заголовок модального окна
    const modalTitle = document.getElementById("modalRequestNumber");
    if (modalTitle) {
      modalTitle.textContent = `Заявка №${req.request_number || "—"}`;
    }

    // Заполняем содержимое
    const modalContent = document.getElementById("requestDetailContent");
    if (modalContent) {
      modalContent.innerHTML = `
        <div class="detail-grid">
          <div class="detail-item">
            <label>📋 Статус</label>
            <span class="request-status-badge status-${req.status || 'new'}">
              ${statusMap[req.status] || req.status || 'Новая'}
            </span>
          </div>

          <div class="detail-item">
            <label>📅 Дата создания</label>
            <span>${createdDate}</span>
          </div>

          <div class="detail-item">
            <label>💰 Общая сумма</label>
            <span class="request-price">${totalAmount.toLocaleString("ru-RU")} ₽</span>
          </div>

          <div class="detail-item detail-item-full">
            <label>🛠️ Услуги</label>
            <div class="services-detail-list">
              ${formatServices(req.selected_services)}
            </div>
          </div>

          <div class="detail-item">
            <label>👤 ФИО</label>
            <span>${escapeHtml(req.full_name || "—")}</span>
          </div>

          <div class="detail-item">
            <label>📧 Email</label>
            <span>${escapeHtml(req.email || "—")}</span>
          </div>

          <div class="detail-item">
            <label>📱 Телефон</label>
            <span>${escapeHtml(req.phone || "—")}</span>
          </div>

          <div class="detail-item detail-item-full">
            <label>💬 Комментарий администратора</label>
            <div class="admin-comment-box">
              ${req.admin_notes 
                ? escapeHtml(req.admin_notes) 
                : '<span style="color:#95a5a6;font-style:italic;">Нет комментариев</span>'}
            </div>
          </div>
        </div>
      `;
    }

    // Показываем модальное окно
    const modal = document.getElementById("requestDetailModal");
    if (modal) {
      modal.style.display = "flex";
    }
    
  } catch (e) {
    console.error("Ошибка загрузки деталей:", e);
    alert("Не удалось загрузить детали заявки");
  }
}

// 🔥 ФУНКЦИЯ ЗАКРЫТИЯ МОДАЛЬНОГО ОКНА
function closeDetailModal() {
  const modal = document.getElementById("requestDetailModal");
  if (modal) {
    modal.style.display = "none";
  }
}

// 🔥 Закрытие по клику НА КНОПКУ "×" (вызывается из HTML)
// Убедитесь, что в profile.html у кнопки есть onclick="closeDetailModal()"

// 🔥 Закрытие по клику НА ФОН (тёмную область)
document.addEventListener("click", function (event) {
  const modal = document.getElementById("requestDetailModal");
  
  // Проверяем: клик был именно по фону, а не по содержимому модалки
  if (modal && event.target === modal) {
    closeDetailModal();
  }
});

// 🔥 Закрытие по нажатию клавиши ESC
document.addEventListener("keydown", function (event) {
  if (event.key === "Escape") {
    const modal = document.getElementById("requestDetailModal");
    if (modal && modal.style.display === "flex") {
      closeDetailModal();
    }
  }
});

// 🔥 Закрытие по клику на крестик (дополнительный способ через делегирование)
document.addEventListener("click", function (event) {
  // Если кликнули по элементу с классом modal-close
  if (event.target.closest(".modal-close")) {
    closeDetailModal();
  }
});

// ============ ВКЛАДКИ ============
function switchTab(tabName) {
  // Обновление кнопок вкладок
  document.querySelectorAll(".profile-tab").forEach((tab) => tab.classList.remove("active"));
  
  const activeTab = document.querySelector(`.profile-tab[onclick*="${tabName}"]`);
  if (activeTab) activeTab.classList.add("active");

  // Обновление контента
  document.querySelectorAll(".tab-pane").forEach((pane) => (pane.style.display = "none"));
  
  const tabPane = document.getElementById(`tab-${tabName}`);
  if (tabPane) tabPane.style.display = "block";

  // Загрузка данных для вкладки
  switch (tabName) {
    case "invoices":
      loadInvoices();
      break;
    case "contracts":
      loadContracts();
      break;
    case "profile":
      loadProfileForm();
      break;
  }
}

// ============ СЧЕТА ============
async function loadInvoices() {
  const container = document.getElementById("invoicesList");
  if (!container) return;
  
  try {
    const res = await fetch("/api/profile/my-invoices");
    
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    
    const invoices = await res.json();

    if (!Array.isArray(invoices) || invoices.length === 0) {
      container.innerHTML = `
        <div class="empty-requests">
          <div class="empty-icon">📄</div>
          <p>У вас пока нет счетов</p>
        </div>`;
      return;
    }

    container.innerHTML = invoices
      .map((inv) => {
        const date = inv.created_at
          ? new Date(inv.created_at).toLocaleDateString("ru-RU")
          : "—";
        const amount = parseFloat(inv.total_amount || inv.amount) || 0;
        const statusClass = inv.status === "paid" || inv.status === "оплачен" ? "paid" : "unpaid";
        const statusText = inv.status === "paid" || inv.status === "оплачен" ? "Оплачен" : "Не оплачен";

        return `
        <div class="invoice-item">
          <div class="invoice-info">
            <h4>Счёт №${escapeHtml(inv.invoice_number || "—")}</h4>
            <div class="invoice-date">📅 ${date}</div>
          </div>
          <span class="invoice-amount">${amount.toLocaleString("ru-RU")} ₽</span>
          <span class="invoice-status ${statusClass}">${statusText}</span>
        </div>`;
      })
      .join("");
  } catch (e) {
    console.error("Ошибка загрузки счетов:", e);
    container.innerHTML = `<p style="text-align:center;color:#c0392b;">❌ Ошибка загрузки счетов</p>`;
  }
}

// ============ ДОГОВОРЫ ============
async function loadContracts() {
  const container = document.getElementById("contractsList");
  if (!container) return;
  
  try {
    const res = await fetch("/api/profile/my-contracts");
    
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    
    const contracts = await res.json();

    if (!Array.isArray(contracts) || contracts.length === 0) {
      container.innerHTML = `
        <div class="empty-requests">
          <div class="empty-icon">📝</div>
          <p>У вас пока нет договоров</p>
        </div>`;
      return;
    }

    container.innerHTML = contracts
      .map((c) => {
        const date = c.created_at
          ? new Date(c.created_at).toLocaleDateString("ru-RU")
          : "—";
        const statusClass = c.status === "active" || c.status === "активен" ? "active" : "expired";
        const statusText = c.status === "active" || c.status === "активен" ? "Действует" : "Истёк";

        return `
        <div class="contract-item">
          <div class="contract-info">
            <h4>Договор №${escapeHtml(c.contract_number || "—")}</h4>
            <div class="contract-date">📅 ${date}</div>
          </div>
          <span class="contract-status ${statusClass}">${statusText}</span>
        </div>`;
      })
      .join("");
  } catch (e) {
    console.error("Ошибка загрузки договоров:", e);
    container.innerHTML = `<p style="text-align:center;color:#c0392b;">❌ Ошибка загрузки договоров</p>`;
  }
}

// ============ ПРОФИЛЬ ============
async function loadProfileForm() {
  try {
    const res = await fetch("/api/profile/info");
    const data = await res.json();

    if (data.success && data.user) {
      const user = data.user;
      
      const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.value = value || "";
      };
      
      setValue("editFirstName", user.first_name);
      setValue("editLastName", user.last_name);
      setValue("editEmail", user.email);
      setValue("editPhone", user.phone);
      setValue("editCompany", user.company);

      originalProfileData = {
        firstName: user.first_name || "",
        lastName: user.last_name || "",
        email: user.email || "",
        phone: user.phone || "",
        company: user.company || "",
      };

      // Очистка полей пароля
      setValue("editCurrentPassword", "");
      setValue("editNewPassword", "");
      setValue("editConfirmPassword", "");
    }
  } catch (e) {
    console.error("Ошибка загрузки профиля:", e);
  }
}

async function saveProfile(event) {
  event.preventDefault();

  const saveBtn = document.getElementById("saveProfileBtn");
  const originalText = saveBtn ? saveBtn.innerHTML : "Сохранить";
  if (saveBtn) {
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Сохранение...';
    saveBtn.disabled = true;
  }

  const getValue = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : "";
  };

  const newPassword = getValue("editNewPassword");
  const confirmPassword = getValue("editConfirmPassword");

  // Проверка паролей
  if (newPassword || confirmPassword) {
    if (newPassword !== confirmPassword) {
      showProfileMessage("Пароли не совпадают", "error");
      resetSaveButton(saveBtn, originalText);
      return;
    }

    if (newPassword.length < 8) {
      showProfileMessage("Пароль должен быть не менее 8 символов", "error");
      resetSaveButton(saveBtn, originalText);
      return;
    }
  }

  const profileData = {
    first_name: getValue("editFirstName"),
    last_name: getValue("editLastName"),
    email: getValue("editEmail"),
    phone: getValue("editPhone"),
    company: getValue("editCompany"),
    current_password: getValue("editCurrentPassword"),
    new_password: newPassword,
  };

  try {
    const res = await fetch("/api/profile/update", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profileData),
    });

    const data = await res.json();

    if (data.success) {
      showProfileMessage("✅ Изменения успешно сохранены!", "success");
      
      // Обновление имени в шапке
      const fullName = `${profileData.first_name} ${profileData.last_name}`.trim();
      if (fullName) {
        document.getElementById("userNameDisplay").textContent = "👤 " + fullName;
      }
      
      // Очистка полей пароля
      const p1 = document.getElementById("editCurrentPassword");
      const p2 = document.getElementById("editNewPassword");
      const p3 = document.getElementById("editConfirmPassword");
      if (p1) p1.value = "";
      if (p2) p2.value = "";
      if (p3) p3.value = "";
      
    } else {
      showProfileMessage(data.error || "Ошибка сохранения", "error");
    }
  } catch (e) {
    console.error("Ошибка сохранения профиля:", e);
    showProfileMessage("❌ Ошибка сервера. Попробуйте позже.", "error");
  }

  resetSaveButton(saveBtn, originalText);
}

function showProfileMessage(message, type) {
  const msgEl = document.getElementById("profileSuccessMsg");
  const textEl = document.getElementById("profileSuccessText");
  
  if (!msgEl || !textEl) return;
  
  textEl.textContent = message;
  msgEl.className = "profile-success-message show";
  
  if (type === "error") {
    msgEl.style.background = "#fdecea";
    msgEl.style.borderColor = "#e74c3c";
    msgEl.style.color = "#8b1a1a";
  } else {
    msgEl.style.background = "#eafaf1";
    msgEl.style.borderColor = "#27ae60";
    msgEl.style.color = "#1a6b3a";
  }

  setTimeout(() => {
    msgEl.classList.remove("show");
  }, 5000);
}

function resetSaveButton(btn, originalText) {
  if (btn) {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

function resetProfileForm() {
  const setValue = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  };
  
  setValue("editFirstName", originalProfileData.firstName || "");
  setValue("editLastName", originalProfileData.lastName || "");
  setValue("editEmail", originalProfileData.email || "");
  setValue("editPhone", originalProfileData.phone || "");
  setValue("editCompany", originalProfileData.company || "");
  setValue("editCurrentPassword", "");
  setValue("editNewPassword", "");
  setValue("editConfirmPassword", "");
}

// ============ УВЕДОМЛЕНИЯ ============
async function loadNotifications() {
  try {
    const res = await fetch("/api/profile/notifications");
    
    if (!res.ok) {
      console.warn("⚠️ Ошибка загрузки уведомлений:", res.status);
      return;
    }
    
    const notifications = await res.json();

    if (!Array.isArray(notifications)) {
      console.warn("⚠️ Уведомления не массив:", notifications);
      return;
    }

    const unreadCount = notifications.filter((n) => !n.is_read).length;
    const badge = document.getElementById("notificationBadge");

    if (badge) {
      if (unreadCount > 0) {
        badge.textContent = unreadCount > 99 ? "99+" : unreadCount;
        badge.style.display = "flex";
      } else {
        badge.style.display = "none";
      }
    }

    const content = document.getElementById("notificationsContent");
    if (!content) return;

    if (notifications.length === 0) {
      content.innerHTML = '<p class="empty-text">Нет уведомлений</p>';
      return;
    }

    content.innerHTML = notifications
      .map((n) => {
        const time = n.created_at
          ? new Date(n.created_at).toLocaleString("ru-RU")
          : "";
        const iconClass = n.type === "status" ? "status-change" 
          : n.type === "invoice" ? "invoice" 
          : "message";
        const icon = n.type === "status" ? "fa-info-circle" 
          : n.type === "invoice" ? "fa-file-invoice" 
          : "fa-envelope";

        return `
        <div class="notification-item ${n.is_read ? "" : "unread"}" 
             onclick="markAsRead(${n.id})">
          <div class="notif-icon ${iconClass}">
            <i class="fas ${icon}"></i>
          </div>
          <div class="notif-body">
            <p class="notif-title">${escapeHtml(n.title || "Уведомление")}</p>
            <p class="notif-text">${escapeHtml(n.message || "")}</p>
            <p class="notif-time">${time}</p>
          </div>
        </div>`;
      })
      .join("");
  } catch (e) {
    console.error("Ошибка загрузки уведомлений:", e);
  }
}

function toggleNotifications() {
  const list = document.getElementById("notificationsList");
  if (list) {
    list.style.display = list.style.display === "none" ? "block" : "none";
  }
}

async function markAsRead(notificationId) {
  try {
    await fetch(`/api/profile/notifications/${notificationId}/read`, {
      method: "PUT",
    });
    loadNotifications();
  } catch (e) {
    console.error("Ошибка:", e);
  }
}

async function markAllRead() {
  try {
    await fetch("/api/profile/notifications/read-all", { method: "PUT" });
    loadNotifications();
  } catch (e) {
    console.error("Ошибка:", e);
  }
}

// Закрытие уведомлений по клику вне
document.addEventListener("click", function (e) {
  const dropdown = document.getElementById("notificationsDropdown");
  const list = document.getElementById("notificationsList");
  if (dropdown && list && !dropdown.contains(e.target) && list.style.display === "block") {
    list.style.display = "none";
  }
});

// ============ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ============
function escapeHtml(str) {
  if (!str) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ============ ЗАКРЫТИЕ МОДАЛКИ ПО ESC ============
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") {
    closeDetailModal();
    const list = document.getElementById("notificationsList");
    if (list) list.style.display = "none";
  }
});
