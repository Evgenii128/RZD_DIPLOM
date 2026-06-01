document.addEventListener("DOMContentLoaded", async function () {
  try {
    const response = await fetch("/api/admin/check-auth");
    const data = await response.json();
    if (!data.authenticated) {
      window.location.href = "/?login=required";
      return;
    }

    console.log("⚙️ Панель управления запущена");
    initTheme();
    initNavigation();
    checkDatabaseConnection();
    updateServerTime();
    setInterval(updateServerTime, 1000);
    loadInitialData();
    initModals();

    const confirmBtn = document.getElementById("confirmDeleteBtn");
    if (confirmBtn) {
      confirmBtn.addEventListener("click", () => {
        if (currentDeleteAction) currentDeleteAction();
        closeModal("deleteModal");
      });
    }

    const dateRangeBtns = document.querySelectorAll(".date-range-btn");
    dateRangeBtns.forEach((btn) => {
      btn.addEventListener("click", function () {
        dateRangeBtns.forEach((b) => b.classList.remove("active"));
        this.classList.add("active");
        currentDateRange = this.dataset.range;
        loadDashboardData();
      });
    });

    const today = new Date().toISOString().split("T")[0];
    document.querySelectorAll('input[type="date"]').forEach((input) => {
      if (!input.value) input.value = today;
    });
    
    restoreSectionFromURL();
  } catch (error) {
    window.location.href = "/?login=required";
  }
});

function initTheme() {
  const savedTheme = localStorage.getItem("theme") || "light";
  document.documentElement.setAttribute("data-theme", savedTheme);
}

function toggleTheme() {
  const btn = document.querySelector('.theme-toggle');
  if (!btn) return;
  
  const icon = btn.querySelector('i');
  
  // Добавляем анимацию иконке
  if (icon) {
    icon.style.transform = 'rotate(360deg) scale(1.2)';
    setTimeout(() => {
      icon.style.transform = '';
    }, 400);
  }
  
  // Смена темы
  const current = document.documentElement.getAttribute('data-theme');
  const newTheme = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  
  // Меняем иконку с анимацией
  setTimeout(() => {
    if (icon) {
      if (newTheme === 'dark') {
        icon.className = 'fas fa-sun';
      } else {
        icon.className = 'fas fa-moon';
      }
    }
  }, 150);
}

async function logout() {
  const btn = document.querySelector('.btn-logout');
  if (!btn) return;
  
  const icon = btn.querySelector('i');
  
  // Анимация перед выходом
  btn.classList.add('confirming');
  if (icon) {
    icon.style.transform = 'translateX(5px) rotate(-10deg)';
  }
  
  // Небольшая задержка для анимации
  await new Promise(resolve => setTimeout(resolve, 200));
  
  if (confirm('Вы уверены, что хотите выйти?')) {
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      if (response.ok) {
        // Финальная анимация перед редиректом
        if (icon) {
          icon.style.transform = 'translateX(-20px) rotate(-20deg)';
          icon.style.opacity = '0';
        }
        
        setTimeout(() => {
          window.location.href = "/";
        }, 300);
      } else {
        window.location.href = "/";
      }
    } catch (error) {
      window.location.href = "/";
    }
  } else {
    // Отмена - возвращаем кнопку в исходное состояние
    btn.classList.remove('confirming');
    if (icon) {
      icon.style.transform = '';
      setTimeout(() => {
        icon.style.transform = '';
      }, 200);
    }
  }
}

async function checkDatabaseConnection() {
  try {
    const res = await fetch(`${API_BASE_URL}/health`);
    const data = await res.json();
    const indicator = document.getElementById("dbStatusIndicator");
    const text = document.getElementById("dbStatusText");
    if (data.status === "OK") {
      if (indicator) indicator.className = "";
      if (text) text.textContent = "";
    } else {
      if (indicator) indicator.className = "status-indicator error";
      if (text) text.textContent = "Ошибка БД";
    }
  } catch {
    const indicator = document.getElementById("dbStatusIndicator");
    const text = document.getElementById("dbStatusText");
    if (indicator) indicator.className = "status-indicator error";
    if (text) text.textContent = "Ошибка БД";
  }
}

function updateServerTime() {
  const el = document.querySelector("#serverTime span");
  if (el) el.textContent = new Date().toLocaleTimeString("ru-RU");
}

function initNavigation() {
  const navItems = document.querySelectorAll(".nav-item");
  
  navItems.forEach((item) => {
    const oldClick = item.onclick;
    item.onclick = null;
    
    item.addEventListener("click", function(e) {
      const sectionId = this.dataset.section;
      if (!sectionId) return;
      
      document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
      document.querySelectorAll(".content-section").forEach((s) => s.classList.remove("active"));
      this.classList.add("active");
      document.getElementById(sectionId).classList.add("active");
      
      const newUrl = `${window.location.pathname}?section=${sectionId}`;
      window.history.pushState({ section: sectionId }, "", newUrl);
      
      loadSectionData(sectionId);
    });
  });
  
  window.addEventListener("popstate", function(event) {
    const state = event.state;
    let targetSection = null;
    
    if (state && state.section) {
      targetSection = state.section;
    } else {
      const urlParams = new URLSearchParams(window.location.search);
      targetSection = urlParams.get("section");
    }
    
    if (targetSection) {
      const navItem = document.querySelector(`.nav-item[data-section="${targetSection}"]`);
      if (navItem && !navItem.classList.contains("active")) {
        document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
        document.querySelectorAll(".content-section").forEach((s) => s.classList.remove("active"));
        navItem.classList.add("active");
        const targetElement = document.getElementById(targetSection);
        if (targetElement) targetElement.classList.add("active");
        loadSectionData(targetSection);
      }
    } else {
      const dashboardNav = document.querySelector('.nav-item[data-section="dashboard"]');
      if (dashboardNav && !dashboardNav.classList.contains("active")) {
        document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
        document.querySelectorAll(".content-section").forEach((s) => s.classList.remove("active"));
        dashboardNav.classList.add("active");
        const dashboardSection = document.getElementById("dashboard");
        if (dashboardSection) dashboardSection.classList.add("active");
        loadSectionData("dashboard");
      }
    }
  });
}

function restoreSectionFromURL() {
  const urlParams = new URLSearchParams(window.location.search);
  const sectionFromUrl = urlParams.get("section");
  
  if (sectionFromUrl) {
    const navItem = document.querySelector(`.nav-item[data-section="${sectionFromUrl}"]`);
    if (navItem) {
      setTimeout(() => {
        navItem.click();
      }, 100);
    }
  }
}

function loadInitialData() {
  loadDashboardData();
  loadRequests();
  loadServices();
  loadClients();
  loadPriceLists();
  loadContracts();
  loadInvoices();
  loadUsers();
}

function loadSectionData(id) {
  const loaders = {
    dashboard: loadDashboardData,
    requests: loadRequests,
    services: loadServices,
    clients: loadClients,
    "price-lists": loadPriceLists,
    contracts: loadContracts,
    invoices: loadInvoices,
    users: loadUsers,
  };
  if (loaders[id]) loaders[id]();
}

function navigateToRequests(status) {
  const requestsNav = document.querySelector('.nav-item[data-section="requests"]');
  if (requestsNav) {
    requestsNav.click();
    
    const filter = document.getElementById("requestStatusFilter");
    if (filter) {
      filter.value = status;
      loadRequests();
    }
  } else {
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    document.querySelectorAll(".content-section").forEach((s) => s.classList.remove("active"));
    
    const nav = document.querySelector('[data-section="requests"]');
    if (nav) nav.classList.add("active");
    
    const section = document.getElementById("requests");
    if (section) section.classList.add("active");
    
    const filter = document.getElementById("requestStatusFilter");
    if (filter) {
      filter.value = status;
      loadRequests();
    }
  }
}