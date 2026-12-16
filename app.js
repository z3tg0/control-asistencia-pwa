(() => {
  const STORAGE_KEY = "asistencia_mvp_records_v1";
  const THEME_KEY = "asistencia_mvp_theme_v1";

  // Estado en memoria sincronizado con localStorage
  let records = loadRecords();
  let deferredInstallPrompt = null;

  // Referencias DOM
  const elDate = document.getElementById("current-date");
  const elLiveClock = document.getElementById("live-clock");
  const elStatusBadge = document.getElementById("status-badge");
  const elElapsedTimer = document.getElementById("elapsed-timer");
  const elSessionInfo = document.getElementById("session-info");

  const btnClockIn = document.getElementById("btn-clock-in");
  const btnBreak = document.getElementById("btn-break");
  const btnBreakLabel = document.getElementById("btn-break-label");
  const btnClockOut = document.getElementById("btn-clock-out");

  const elSummaryToday = document.getElementById("summary-today");
  const elSummaryCount = document.getElementById("summary-count");
  const elWorkLocation = document.getElementById("work-location");

  const elHistoryEmpty = document.getElementById("history-empty");
  const elHistoryWrapper = document.getElementById("history-table-wrapper");
  const elHistoryTbody = document.getElementById("history-tbody");
  const elCurrentMonthLabel = document.getElementById("current-month-label");

  const elArchiveEmpty = document.getElementById("archive-empty");
  const elArchiveWrapper = document.getElementById("archive-table-wrapper");
  const elArchiveTbody = document.getElementById("archive-tbody");
  const elArchiveCountBadge = document.getElementById("archive-count-badge");
  const btnClearArchive = document.getElementById("btn-clear-archive");

  const btnExportCsv = document.getElementById("btn-export-csv");
  const btnExportMd = document.getElementById("btn-export-md");
  const btnClearAll = document.getElementById("btn-clear-all");

  const elConfirmModal = document.getElementById("confirm-modal");
  const elConfirmTitle = document.getElementById("confirm-title");
  const elConfirmMessage = document.getElementById("confirm-message");
  const btnConfirmCancel = document.getElementById("confirm-cancel");
  const btnConfirmAccept = document.getElementById("confirm-accept");

  const elEditModal = document.getElementById("edit-modal");
  const elEditDateLabel = document.getElementById("edit-date-label");
  const elEditForm = document.getElementById("edit-form");
  const elEditClockIn = document.getElementById("edit-clock-in");
  const elEditClockOut = document.getElementById("edit-clock-out");
  const elEditLocation = document.getElementById("edit-location");
  const elEditError = document.getElementById("edit-error");
  const btnEditCancel = document.getElementById("edit-cancel");

  let editingRecordId = null;
  const btnThemeToggle = document.getElementById("theme-toggle");
  const elThemeIcon = document.getElementById("theme-icon");
  const elMetaThemeColor = document.querySelector('meta[name="theme-color"]');
  const btnInstall = document.getElementById("install-btn");
  const elOffline = document.getElementById("offline-indicator");
  const elToast = document.getElementById("toast");

  // --- Utilidades de fecha y formato ---
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toLocalDateKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function formatDateDisplay(dateKey) {
    const [y, m, d] = dateKey.split("-");
    return `${d}/${m}/${y}`;
  }

  function formatTime(ts) {
    if (!ts) return "—";
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function toTimeInputValue(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function parseTimeOnDate(dateKey, timeStr) {
    if (!timeStr) return null;
    const [y, m, day] = dateKey.split("-").map(Number);
    const parts = timeStr.split(":").map(Number);
    const hh = parts[0] || 0;
    const mm = parts[1] || 0;
    const ss = parts[2] || 0;
    return new Date(y, m - 1, day, hh, mm, ss, 0).getTime();
  }

  function formatDurationHMS(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function formatDurationShort(ms) {
    const totalMin = Math.max(0, Math.floor(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}h ${pad2(m)}m`;
  }

  function getBreakDurationMs(record, now = Date.now()) {
    if (!record.breakStart) return 0;
    const end = record.breakEnd || now;
    return Math.max(0, end - record.breakStart);
  }

  function getWorkedMs(record, now = Date.now()) {
    const end = record.clockOut || now;
    const gross = Math.max(0, end - record.clockIn);
    const breakMs = getBreakDurationMs(record, now);
    return Math.max(0, gross - breakMs);
  }

  // --- Persistencia ---
  function loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveRecords() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  function getActiveRecord() {
    return records.find((r) => !r.clockOut) || null;
  }

  function getCurrentMonthKey() {
    return toLocalDateKey(Date.now()).slice(0, 7);
  }

  function getMonthRecords() {
    const monthKey = getCurrentMonthKey();
    return records.filter((r) => r.dateKey.startsWith(monthKey) || !r.clockOut);
  }

  function getArchivedRecords() {
    const monthKey = getCurrentMonthKey();
    return records.filter((r) => !r.dateKey.startsWith(monthKey) && Boolean(r.clockOut));
  }

  function formatMonthLabel(monthKey) {
    const [y, m] = monthKey.split("-").map(Number);
    const d = new Date(y, m - 1, 1);
    return d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  }

  // --- Modal de confirmación ---
  function askConfirmation({ title, message, confirmText = "Confirmar" }) {
    return new Promise((resolve) => {
      elConfirmTitle.textContent = title;
      elConfirmMessage.textContent = message;
      btnConfirmAccept.textContent = confirmText;
      elConfirmModal.classList.remove("hidden");
      btnConfirmAccept.focus();

      function cleanup(result) {
        elConfirmModal.classList.add("hidden");
        btnConfirmAccept.removeEventListener("click", onAccept);
        btnConfirmCancel.removeEventListener("click", onCancel);
        elConfirmModal.removeEventListener("click", onBackdrop);
        document.removeEventListener("keydown", onKeyDown);
        resolve(result);
      }

      function onAccept() {
        cleanup(true);
      }
      function onCancel() {
        cleanup(false);
      }
      function onBackdrop(e) {
        if (e.target === elConfirmModal) cleanup(false);
      }
      function onKeyDown(e) {
        if (e.key === "Escape") cleanup(false);
      }

      btnConfirmAccept.addEventListener("click", onAccept);
      btnConfirmCancel.addEventListener("click", onCancel);
      elConfirmModal.addEventListener("click", onBackdrop);
      document.addEventListener("keydown", onKeyDown);
    });
  }

  // --- Notificaciones Toast ---
  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      elToast.classList.add("hidden");
    }, 2600);
  }

  // --- Acciones de asistencia ---
  function handleClockIn() {
    if (getActiveRecord()) return;
    const now = Date.now();
    const record = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      dateKey: toLocalDateKey(now),
      clockIn: now,
      breakStart: null,
      breakEnd: null,
      clockOut: null,
      location: elWorkLocation.value.trim(),
      notes: ""
    };
    records.unshift(record);
    saveRecords();
    render();
    showToast("Entrada registrada");
  }

  function handleBreakToggle() {
    const active = getActiveRecord();
    if (!active) return;
    const now = Date.now();

    if (!active.breakStart) {
      active.breakStart = now;
      showToast("Pausa iniciada");
    } else if (!active.breakEnd) {
      active.breakEnd = now;
      showToast("Pausa finalizada");
    }
    saveRecords();
    render();
  }

  async function handleClockOut() {
    const active = getActiveRecord();
    if (!active) return;

    const confirmed = await askConfirmation({
      title: "Confirmar Salida",
      message: "¿Seguro que deseas finalizar tu jornada y registrar la salida?",
      confirmText: "Registrar Salida"
    });
    if (!confirmed) return;

    const now = Date.now();
    // Si estaba en pausa al marcar salida, cerramos la pausa también
    if (active.breakStart && !active.breakEnd) {
      active.breakEnd = now;
    }
    active.clockOut = now;
    saveRecords();
    render();
    showToast("Salida registrada");
  }

  async function handleDeleteRecord(id) {
    const confirmed = await askConfirmation({
      title: "Eliminar entrada",
      message: "¿Seguro que deseas eliminar este registro? Esta acción no se puede deshacer.",
      confirmText: "Eliminar"
    });
    if (!confirmed) return;

    records = records.filter((r) => r.id !== id);
    saveRecords();
    render();
    showToast("Registro eliminado");
  }

  async function handleClearAll() {
    const monthRecords = getMonthRecords();
    if (monthRecords.length === 0) return;

    const confirmed = await askConfirmation({
      title: "Limpiar historial del mes",
      message: "¿Seguro que deseas borrar todas las entradas del mes actual? Las entradas archivadas se conservarán.",
      confirmText: "Borrar mes"
    });
    if (!confirmed) return;

    const monthIds = new Set(monthRecords.map((r) => r.id));
    records = records.filter((r) => !monthIds.has(r.id));
    saveRecords();
    render();
    showToast("Historial del mes borrado");
  }

  async function handleClearArchive() {
    const archived = getArchivedRecords();
    if (archived.length === 0) return;

    const confirmed = await askConfirmation({
      title: "Eliminar entradas archivadas",
      message: `¿Seguro que deseas eliminar las ${archived.length} entradas archivadas de meses anteriores?`,
      confirmText: "Eliminar archivadas"
    });
    if (!confirmed) return;

    const archivedIds = new Set(archived.map((r) => r.id));
    records = records.filter((r) => !archivedIds.has(r.id));
    saveRecords();
    render();
    showToast("Entradas archivadas eliminadas");
  }

  // --- Modal de edición de horarios ---
  function openEditModal(id) {
    const record = records.find((r) => r.id === id);
    if (!record) return;

    editingRecordId = id;
    elEditDateLabel.textContent = `Fecha: ${formatDateDisplay(record.dateKey)}`;
    elEditClockIn.value = toTimeInputValue(record.clockIn);
    elEditClockOut.value = toTimeInputValue(record.clockOut);
    elEditLocation.value = record.location || "";
    elEditError.textContent = "";
    elEditError.classList.add("hidden");
    elEditModal.classList.remove("hidden");
    elEditClockIn.focus();
  }

  function closeEditModal() {
    editingRecordId = null;
    elEditModal.classList.add("hidden");
  }

  function handleEditSubmit(e) {
    e.preventDefault();
    const record = records.find((r) => r.id === editingRecordId);
    if (!record) {
      closeEditModal();
      return;
    }

    const newClockIn = parseTimeOnDate(record.dateKey, elEditClockIn.value);
    const newClockOut = elEditClockOut.value
      ? parseTimeOnDate(record.dateKey, elEditClockOut.value)
      : null;

    if (!newClockIn) {
      elEditError.textContent = "Debes indicar una hora de entrada válida.";
      elEditError.classList.remove("hidden");
      return;
    }

    if (newClockOut !== null && newClockOut < newClockIn) {
      elEditError.textContent = "La hora de salida no puede ser anterior a la hora de entrada.";
      elEditError.classList.remove("hidden");
      return;
    }

    record.clockIn = newClockIn;
    record.clockOut = newClockOut;
    record.location = elEditLocation.value.trim();

    // Si el turno tenía pausa y se ajustaron las horas, aseguramos que la pausa quede dentro del rango
    if (record.breakStart && record.breakStart < newClockIn) {
      record.breakStart = newClockIn;
    }
    if (record.breakEnd && newClockOut !== null && record.breakEnd > newClockOut) {
      record.breakEnd = newClockOut;
    }

    saveRecords();
    render();
    closeEditModal();
    showToast("Registro actualizado");
  }

  // --- Exportación CSV compatible con Excel (UTF-8 BOM) ---
  function escapeCsvCell(value) {
    const str = String(value ?? "");
    if (/[",;\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function handleExportCsv() {
    const monthRecords = getMonthRecords();
    if (monthRecords.length === 0) {
      showToast("No hay registros en el mes para exportar");
      return;
    }

    const headers = [
      "Fecha",
      "Entrada",
      "Inicio Pausa",
      "Fin Pausa",
      "Duracion Pausa (min)",
      "Salida",
      "Horas Trabajadas",
      "Ubicacion",
      "Estado",
      "Notas"
    ];

    const rows = monthRecords
      .slice()
      .reverse() // orden cronológico ascendente en el Excel
      .map((r) => {
        const breakMin = Math.round(getBreakDurationMs(r) / 60000);
        const worked = r.clockOut ? formatDurationHMS(getWorkedMs(r)) : "En curso";
        const status = r.clockOut ? "Completada" : "Activa";
        return [
          formatDateDisplay(r.dateKey),
          formatTime(r.clockIn),
          formatTime(r.breakStart),
          formatTime(r.breakEnd),
          breakMin,
          formatTime(r.clockOut),
          worked,
          r.location || "",
          status,
          r.notes || ""
        ].map(escapeCsvCell).join(",");
      });

    // \uFEFF (UTF-8 BOM) asegura que Microsoft Excel reconozca tildes y ñ correctamente
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    downloadBlob(blob, `asistencia_${getCurrentMonthKey()}.csv`);

    showToast("Archivo CSV descargado");
  }

  function escapeMarkdownCell(value) {
    return String(value ?? "—")
      .replace(/\|/g, "\\|")
      .replace(/\r?\n/g, " ");
  }

  function handleExportMarkdown() {
    const monthRecords = getMonthRecords();
    if (monthRecords.length === 0) {
      showToast("No hay registros en el mes para exportar");
      return;
    }

    const monthTitle = formatMonthLabel(getCurrentMonthKey());
    const headers = ["Fecha", "Entrada", "Pausa", "Salida", "Total", "Ubicación", "Estado", "Notas"];
    const separator = headers.map(() => "---");

    const rows = monthRecords
      .slice()
      .reverse()
      .map((r) => {
        const breakMin = Math.round(getBreakDurationMs(r) / 60000);
        const breakText = r.breakStart ? `${breakMin} min` : "—";
        const totalText = r.clockOut ? formatDurationShort(getWorkedMs(r)) : "En curso";
        const status = r.clockOut ? "Completada" : "Activa";
        return (
          "| " +
          [
            formatDateDisplay(r.dateKey),
            formatTime(r.clockIn),
            breakText,
            formatTime(r.clockOut),
            totalText,
            r.location || "—",
            status,
            r.notes || "—"
          ]
            .map(escapeMarkdownCell)
            .join(" | ") +
          " |"
        );
      });

    const mdLines = [
      `# Control de Asistencia — ${monthTitle}`,
      "",
      `| ${headers.join(" | ")} |`,
      `| ${separator.join(" | ")} |`,
      ...rows,
      ""
    ];

    const blob = new Blob([mdLines.join("\n")], { type: "text/markdown;charset=utf-8;" });
    downloadBlob(blob, `asistencia_${getCurrentMonthKey()}.md`);
    showToast("Archivo Markdown (.md) descargado");
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // --- Renderizado ---
  function updateClockAndTimer() {
    const now = Date.now();
    const d = new Date(now);
    elLiveClock.textContent = formatTime(now);
    elDate.textContent = d.toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });

    const active = getActiveRecord();
    if (!active) {
      elElapsedTimer.textContent = "00:00:00";
      return;
    }

    elElapsedTimer.textContent = formatDurationHMS(getWorkedMs(active, now));
  }

  function renderStatusAndButtons() {
    const active = getActiveRecord();

    if (!active) {
      elStatusBadge.textContent = "Fuera de turno";
      elStatusBadge.className = "badge badge-idle";
      elSessionInfo.textContent = 'Presiona "Entrada" para iniciar tu jornada.';

      btnClockIn.disabled = false;
      btnBreak.disabled = true;
      btnBreakLabel.textContent = "Pausa";
      btnClockOut.disabled = true;
      return;
    }

    const onBreak = Boolean(active.breakStart && !active.breakEnd);
    const breakUsed = Boolean(active.breakStart && active.breakEnd);

    btnClockIn.disabled = true;
    btnClockOut.disabled = false;

    if (onBreak) {
      elStatusBadge.textContent = "En pausa";
      elStatusBadge.className = "badge badge-break";
      elSessionInfo.textContent = `Entrada: ${formatTime(active.clockIn)} · Pausa desde ${formatTime(active.breakStart)}`;
      btnBreak.disabled = false;
      btnBreakLabel.textContent = "Reanudar";
    } else {
      elStatusBadge.textContent = "En turno";
      elStatusBadge.className = "badge badge-working";
      elSessionInfo.textContent = `Entrada registrada a las ${formatTime(active.clockIn)}`;
      btnBreak.disabled = breakUsed; // MVP: 1 pausa por jornada
      btnBreakLabel.textContent = breakUsed ? "Pausa usada" : "Pausa";
    }
  }

  function renderSummary() {
    const todayKey = toLocalDateKey(Date.now());
    const now = Date.now();
    const todayMs = records
      .filter((r) => r.dateKey === todayKey)
      .reduce((acc, r) => acc + getWorkedMs(r, now), 0);

    elSummaryToday.textContent = formatDurationShort(todayMs);
    elSummaryCount.textContent = String(getMonthRecords().length);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildTableRowHtml(r) {
    const breakMin = Math.round(getBreakDurationMs(r) / 60000);
    const breakText = r.breakStart ? `${breakMin} min` : "—";
    const totalText = r.clockOut ? formatDurationShort(getWorkedMs(r)) : "En curso";
    const locationText = r.location ? escapeHtml(r.location) : "—";
    const notesVal = escapeHtml(r.notes || "");
    const statusHtml = r.clockOut
      ? '<span class="status-pill pill-done">Completada</span>'
      : '<span class="status-pill pill-active">Activa</span>';

    return `
      <tr>
        <td>${formatDateDisplay(r.dateKey)}</td>
        <td>${formatTime(r.clockIn)}</td>
        <td>${breakText}</td>
        <td>${formatTime(r.clockOut)}</td>
        <td><strong>${totalText}</strong></td>
        <td>${locationText}</td>
        <td>${statusHtml}</td>
        <td>
          <input
            type="text"
            class="note-input"
            data-note-id="${r.id}"
            value="${notesVal}"
            placeholder="Añadir nota..."
            aria-label="Notas o comentarios"
          >
        </td>
        <td>
          <div class="row-actions">
            <button class="btn-edit-row" data-edit-id="${r.id}" type="button" title="Editar entrada y salida" aria-label="Editar horario">Editar</button>
            <button class="btn-delete-row" data-id="${r.id}" type="button" title="Eliminar registro" aria-label="Eliminar registro">✕</button>
          </div>
        </td>
      </tr>
    `;
  }

  function renderHistory() {
    elCurrentMonthLabel.textContent = formatMonthLabel(getCurrentMonthKey());

    const monthRecords = getMonthRecords();
    const hasMonthRecords = monthRecords.length > 0;
    elHistoryEmpty.classList.toggle("hidden", hasMonthRecords);
    elHistoryWrapper.classList.toggle("hidden", !hasMonthRecords);
    btnExportCsv.disabled = !hasMonthRecords;
    btnExportMd.disabled = !hasMonthRecords;
    btnClearAll.disabled = !hasMonthRecords;

    elHistoryTbody.innerHTML = hasMonthRecords
      ? monthRecords.map(buildTableRowHtml).join("")
      : "";

    const archivedRecords = getArchivedRecords();
    const hasArchived = archivedRecords.length > 0;
    elArchiveCountBadge.textContent = String(archivedRecords.length);
    elArchiveEmpty.classList.toggle("hidden", hasArchived);
    elArchiveWrapper.classList.toggle("hidden", !hasArchived);
    btnClearArchive.disabled = !hasArchived;

    elArchiveTbody.innerHTML = hasArchived
      ? archivedRecords.map(buildTableRowHtml).join("")
      : "";
  }

  function render() {
    updateClockAndTimer();
    renderStatusAndButtons();
    renderSummary();
    renderHistory();
  }

  // --- Tema oscuro / claro ---
  function getInitialTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
    const isDark = theme === "dark";
    elThemeIcon.textContent = isDark ? "☀️" : "🌙";
    btnThemeToggle.title = isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro";
    btnThemeToggle.setAttribute("aria-label", btnThemeToggle.title);
    if (elMetaThemeColor) {
      elMetaThemeColor.setAttribute("content", isDark ? "#0b1120" : "#0f172a");
    }
  }

  function handleThemeToggle() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  // --- Eventos ---
  btnThemeToggle.addEventListener("click", handleThemeToggle);
  btnClockIn.addEventListener("click", handleClockIn);
  btnBreak.addEventListener("click", handleBreakToggle);
  btnClockOut.addEventListener("click", handleClockOut);
  btnExportCsv.addEventListener("click", handleExportCsv);
  btnExportMd.addEventListener("click", handleExportMarkdown);
  btnClearAll.addEventListener("click", handleClearAll);
  btnClearArchive.addEventListener("click", handleClearArchive);

  function attachTableListeners(tbody) {
    tbody.addEventListener("click", (e) => {
      const editBtn = e.target.closest(".btn-edit-row");
      if (editBtn && editBtn.dataset.editId) {
        openEditModal(editBtn.dataset.editId);
        return;
      }
      const btn = e.target.closest(".btn-delete-row");
      if (btn && btn.dataset.id) {
        handleDeleteRecord(btn.dataset.id);
      }
    });

    tbody.addEventListener("input", (e) => {
      const input = e.target.closest(".note-input");
      if (input && input.dataset.noteId) {
        const target = records.find((r) => r.id === input.dataset.noteId);
        if (target) {
          target.notes = input.value;
          saveRecords();
        }
      }
    });
  }

  attachTableListeners(elHistoryTbody);
  attachTableListeners(elArchiveTbody);

  elEditForm.addEventListener("submit", handleEditSubmit);
  btnEditCancel.addEventListener("click", closeEditModal);
  elEditModal.addEventListener("click", (e) => {
    if (e.target === elEditModal) closeEditModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !elEditModal.classList.contains("hidden")) {
      closeEditModal();
    }
  });

  // --- PWA: Instalación y estado offline ---
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    btnInstall.classList.remove("hidden");
  });

  btnInstall.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    btnInstall.classList.add("hidden");
  });

  window.addEventListener("appinstalled", () => {
    btnInstall.classList.add("hidden");
    showToast("Aplicación instalada");
  });

  function updateOnlineStatus() {
    elOffline.classList.toggle("hidden", navigator.onLine);
  }
  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch((err) => {
        console.warn("No se pudo registrar el Service Worker:", err);
      });
    });
  }

  // Inicialización
  applyTheme(getInitialTheme());
  updateOnlineStatus();
  render();
  setInterval(() => {
    updateClockAndTimer();
    if (getActiveRecord()) {
      renderSummary();
    }
  }, 1000);
})();
