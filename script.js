document.addEventListener('DOMContentLoaded', () => {
  // ==================== SAFE STORAGE WRAPPER ====================
  const memoryFallback = {};
  const SafeStorage = {
    get(type, key) {
      try {
        return window[type].getItem(key);
      } catch (e) {
        return memoryFallback[`${type}_${key}`] || null;
      }
    },
    set(type, key, value) {
      try {
        window[type].setItem(key, value);
      } catch (e) {
        memoryFallback[`${type}_${key}`] = value;
      }
    },
    remove(type, key) {
      try {
        window[type].removeItem(key);
      } catch (e) {
        delete memoryFallback[`${type}_${key}`];
      }
    }
  };

  // ==================== DATA DEFAULT & STATE ====================
  const DEFAULT_USERS = [
    { id: '0312088501', name: 'Dr. Budi Santoso, M.Kom.', role: 'dosen', prodi: 'Informatika', password: '123' },
    { id: '0324059002', name: 'Siti Aminah, M.T.', role: 'dosen', prodi: 'Sistem Informasi', password: '123' },
    { id: '15250101', name: 'Andi Pratama', role: 'mahasiswa', prodi: 'Informatika', password: '123' },
    { id: '15250102', name: 'Rina Wulandari', role: 'mahasiswa', prodi: 'Informatika', password: '123' },
    { id: '15250103', name: 'Dimas Saputra', role: 'mahasiswa', prodi: 'Sistem Informasi', password: '123' }
  ];

  let users = JSON.parse(SafeStorage.get('localStorage', 'kampusUsers')) || [...DEFAULT_USERS];
  let tasks = JSON.parse(SafeStorage.get('localStorage', 'kampusTasksV2')) || [];
  let currentUser = JSON.parse(SafeStorage.get('sessionStorage', 'kampusCurrentUser')) || null;
  let notifiedTaskIds = new Set();
  let pendingDeleteUserId = null;

  function saveUsers() {
    SafeStorage.set('localStorage', 'kampusUsers', JSON.stringify(users));
  }

  function saveTasks() {
    SafeStorage.set('localStorage', 'kampusTasksV2', JSON.stringify(tasks));
  }

  function setCurrentUser(user) {
    currentUser = user;
    if (user) {
      SafeStorage.set('sessionStorage', 'kampusCurrentUser', JSON.stringify(user));
    } else {
      SafeStorage.remove('sessionStorage', 'kampusCurrentUser');
    }
  }

  // ==================== HELPER UTILITIES ====================
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatDayName(dateObj) {
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    return days[dateObj.getDay()];
  }

  function getInitials(name) {
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0].toUpperCase())
      .join('');
  }

  // ==================== WEB AUDIO API & TOAST ====================
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playOverdueSound() {
    try {
      const ctx = getAudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.4);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } catch (e) {
      // Abaikan jika diblokir kebijakan autoplay browser
    }
  }

  function playSuccessSound() {
    try {
      const ctx = getAudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.4);
    } catch (e) {
      // Abaikan jika diblokir kebijakan autoplay browser
    }
  }

  function showToast(message, type = 'overdue') {
    const toastContainer = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast-alert ${type}`;
    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="toast-close">&times;</button>
    `;
    toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
    toastContainer.appendChild(toast);

    if (type === 'success') {
      playSuccessSound();
    } else {
      playOverdueSound();
    }

    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 5000);
  }

  // ==================== DOM ELEMENTS ====================
  const authSection = document.getElementById('auth-section');
  const dashboardSection = document.getElementById('dashboard-section');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const demoChipsContainer = document.getElementById('demo-chips');
  const regRoleSelect = document.getElementById('reg-role');
  const regIdLabel = document.getElementById('reg-id-label');

  // ==================== AUTHENTICATION LOGIC ====================
  function renderDemoChips() {
    demoChipsContainer.innerHTML = '';
    users.forEach(u => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `demo-chip ${u.role}`;
      chip.textContent = `${u.role === 'dosen' ? '👨‍🏫' : '🎓'} ${u.name} (${u.id})`;
      chip.addEventListener('click', () => {
        document.getElementById('login-id').value = u.id;
        document.getElementById('login-password').value = u.password;
      });
      demoChipsContainer.appendChild(chip);
    });
  }

  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.getAttribute('data-auth-tab');
      if (target === 'login') {
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
      } else {
        loginForm.classList.add('hidden');
        registerForm.classList.remove('hidden');
      }
    });
  });

  regRoleSelect.addEventListener('change', () => {
    regIdLabel.textContent = regRoleSelect.value === 'dosen' ? 'NIDN' : 'NIM';
  });

  loginForm.addEventListener('submit', e => {
    e.preventDefault();
    const idVal = document.getElementById('login-id').value.trim();
    const passVal = document.getElementById('login-password').value;

    const found = users.find(u => u.id === idVal && u.password === passVal);
    if (!found) {
      showToast('NIM/NIDN atau password salah!', 'overdue');
      return;
    }

    setCurrentUser(found);
    loginForm.reset();
    showToast(`Selamat datang, ${found.name}!`, 'success');
    updateUI();
  });

  registerForm.addEventListener('submit', e => {
    e.preventDefault();
    const role = regRoleSelect.value;
    const name = document.getElementById('reg-name').value.trim();
    const id = document.getElementById('reg-id').value.trim();
    const prodi = document.getElementById('reg-prodi').value.trim();
    const password = document.getElementById('reg-password').value;

    if (users.some(u => u.id === id)) {
      showToast(`NIM/NIDN ${id} sudah terdaftar!`, 'warning');
      return;
    }

    const newUser = { id, name, role, prodi, password };
    users.push(newUser);
    saveUsers();
    setCurrentUser(newUser);
    registerForm.reset();
    showToast(`Akun ${role} berhasil didaftarkan!`, 'success');
    updateUI();
  });

  document.getElementById('btn-logout').addEventListener('click', () => {
    setCurrentUser(null);
    showToast('Anda telah logout.', 'warning');
    updateUI();
  });

  // ==================== DASHBOARD NAVIGATION ====================
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetTab = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-content').forEach(tab => tab.classList.add('hidden'));
      document.getElementById(targetTab).classList.remove('hidden');
      if (targetTab === 'directory-tab') {
        renderDirectory();
      } else {
        renderTasks();
      }
    });
  });

  // ==================== TASK MANAGEMENT (DOSEN & MAHASISWA) ====================
  const taskForm = document.getElementById('task-form');
  taskForm.addEventListener('submit', e => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'dosen') return;

    const newTask = {
      id: 'task_' + Date.now(),
      title: document.getElementById('task-title').value.trim(),
      desc: document.getElementById('task-desc').value.trim(),
      date: document.getElementById('task-date').value,
      time: document.getElementById('task-time').value,
      createdById: currentUser.id,
      createdByName: currentUser.name,
      submissions: []
    };

    tasks.unshift(newTask);
    saveTasks();
    taskForm.reset();
    showToast('Tugas baru berhasil dipublikasikan!', 'success');
    renderTasks();
  });

  function renderTasks() {
    const taskList = document.getElementById('task-list');
    const taskCountLabel = document.getElementById('task-count-label');
    taskList.innerHTML = '';
    taskCountLabel.textContent = `${tasks.length} Tugas`;

    if (tasks.length === 0) {
      taskList.innerHTML = `<div class="empty-state">Belum ada tugas perkuliahan yang dibuat.</div>`;
      return;
    }

    const now = new Date();
    const isDosen = currentUser.role === 'dosen';

    tasks.forEach((task, taskIdx) => {
      const deadlineDate = new Date(`${task.date}T${task.time}`);
      const isOverdue = now > deadlineDate;
      const formattedDay = formatDayName(deadlineDate);
      const submissions = task.submissions || [];

      const mySubmission = !isDosen
        ? submissions.find(s => s.studentId === currentUser.id)
        : null;

      let statusClass = '';
      let statusText = 'Belum Dikumpulkan';

      if (isDosen) {
        statusClass = submissions.length > 0 ? 'submitted' : isOverdue ? 'overdue' : '';
        statusText = `${submissions.length} Pengumpulan`;
      } else {
        if (mySubmission) {
          statusClass = 'submitted';
          statusText = 'Sudah Dikumpulkan';
        } else if (isOverdue) {
          statusClass = 'overdue';
          statusText = 'Terlewat';
        }
      }

      const li = document.createElement('li');
      li.className = `task-item ${statusClass}`;

      let bottomSectionHtml = '';

      if (isDosen) {
        if (submissions.length === 0) {
          bottomSectionHtml = `<p class="task-meta">Belum ada mahasiswa yang mengumpulkan tugas ini.</p>`;
        } else {
          bottomSectionHtml = submissions
            .map((sub, subIdx) => {
              const subDate = new Date(sub.submittedAt);
              const isLate = subDate > deadlineDate;
              return `
                <div class="submission-card">
                  <div class="submission-top">
                    <div>
                      <strong>${escapeHtml(sub.studentName)}</strong> (${escapeHtml(sub.studentId)})
                      <span class="time-tag ${isLate ? 'late' : 'ontime'}">
                        ${isLate ? 'Terlambat' : 'Tepat Waktu'}
                      </span>
                    </div>
                    <button type="button" class="btn-reset-sub" data-task-idx="${taskIdx}" data-sub-idx="${subIdx}">
                      Reset
                    </button>
                  </div>
                  <div>🔗 <a href="${escapeHtml(sub.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sub.url)}</a></div>
                  ${sub.note ? `<div class="task-meta">📝 Catatan: ${escapeHtml(sub.note)}</div>` : ''}
                  <form class="grade-form" data-task-idx="${taskIdx}" data-sub-idx="${subIdx}">
                    <input type="number" class="grade-score" min="0" max="100" placeholder="Nilai (0-100)" value="${sub.score !== undefined && sub.score !== null ? escapeHtml(sub.score) : ''}" required>
                    <input type="text" class="grade-feedback" placeholder="Feedback untuk mahasiswa..." value="${escapeHtml(sub.feedback || '')}">
                    <button type="submit" class="btn-grade-save">Simpan Nilai</button>
                  </form>
                </div>
              `;
            })
            .join('');
        }
      } else {
        if (mySubmission) {
          const subDate = new Date(mySubmission.submittedAt);
          const isLate = subDate > deadlineDate;
          bottomSectionHtml = `
            <div class="submission-card">
              <div class="submission-top">
                <span>👤 <strong>${escapeHtml(mySubmission.studentName)}</strong> (${escapeHtml(mySubmission.studentId)})</span>
                <span class="time-tag ${isLate ? 'late' : 'ontime'}">${isLate ? 'Terlambat' : 'Tepat Waktu'}</span>
              </div>
              <div>🔗 <strong>Link Tugas:</strong> <a href="${escapeHtml(mySubmission.url)}" target="_blank" rel="noopener noreferrer">Buka File Pengumpulan</a></div>
              ${mySubmission.note ? `<div class="task-meta">📝 Catatan: ${escapeHtml(mySubmission.note)}</div>` : ''}
              <div class="grade-box">
                <strong>📊 Penilaian Dosen:</strong>
                ${mySubmission.score !== undefined && mySubmission.score !== null
                  ? `Nilai <strong>${escapeHtml(mySubmission.score)}/100</strong>${mySubmission.feedback ? ` — <em>"${escapeHtml(mySubmission.feedback)}"</em>` : ''}`
                  : '<em>Menunggu penilaian dosen...</em>'}
              </div>
            </div>
          `;
        } else {
          bottomSectionHtml = `
            <form class="submit-form" data-task-idx="${taskIdx}">
              <div class="submit-inputs">
                <input type="text" value="${escapeHtml(currentUser.name)}" readonly>
                <input type="text" value="${escapeHtml(currentUser.id)}" readonly>
              </div>
              <input type="url" class="submission-url" placeholder="Link Pengumpulan (Google Drive / GitHub)" required>
              <input type="text" class="submission-note" placeholder="Catatan tambahan (opsional)">
              <button type="submit" class="btn-submit-task">Kumpulkan Tugas</button>
            </form>
          `;
        }
      }

      li.innerHTML = `
        <div class="task-header">
          <div class="task-info">
            <h4>${escapeHtml(task.title)}</h4>
            ${task.desc ? `<p class="task-desc">${escapeHtml(task.desc)}</p>` : ''}
            <p class="task-meta">🗓️ ${formattedDay}, ${escapeHtml(task.date)} | ⏰ ${escapeHtml(task.time)} WIB • Dosen: ${escapeHtml(task.createdByName || '-')}</p>
          </div>
          <div class="badge-group">
            <span class="status-badge">${statusText}</span>
            ${isDosen ? `<button type="button" class="btn-delete" data-task-idx="${taskIdx}" title="Hapus Tugas">&times;</button>` : ''}
          </div>
        </div>
        <div class="submit-section">${bottomSectionHtml}</div>
      `;

      taskList.appendChild(li);
    });

    // Event Hapus Tugas (Dosen)
    document.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-task-idx'));
        tasks.splice(idx, 1);
        saveTasks();
        renderTasks();
        showToast('Tugas berhasil dihapus.', 'warning');
      });
    });

    // Event Kumpul Tugas (Mahasiswa)
    document.querySelectorAll('.submit-form').forEach(form => {
      form.addEventListener('submit', e => {
        e.preventDefault();
        const taskIdx = Number(form.getAttribute('data-task-idx'));
        const url = form.querySelector('.submission-url').value.trim();
        const note = form.querySelector('.submission-note').value.trim();

        if (!tasks[taskIdx].submissions) tasks[taskIdx].submissions = [];
        tasks[taskIdx].submissions.push({
          studentId: currentUser.id,
          studentName: currentUser.name,
          url,
          note,
          submittedAt: new Date().toISOString(),
          score: null,
          feedback: ''
        });

        saveTasks();
        renderTasks();
        showToast(`Tugas "${tasks[taskIdx].title}" berhasil dikumpulkan!`, 'success');
      });
    });

    // Event Simpan Nilai (Dosen)
    document.querySelectorAll('.grade-form').forEach(form => {
      form.addEventListener('submit', e => {
        e.preventDefault();
        const taskIdx = Number(form.getAttribute('data-task-idx'));
        const subIdx = Number(form.getAttribute('data-sub-idx'));
        const score = Number(form.querySelector('.grade-score').value);
        const feedback = form.querySelector('.grade-feedback').value.trim();

        tasks[taskIdx].submissions[subIdx].score = score;
        tasks[taskIdx].submissions[subIdx].feedback = feedback;
        saveTasks();
        renderTasks();
        showToast(`Nilai ${score} berhasil disimpan!`, 'success');
      });
    });

    // Event Reset Pengumpulan (Dosen)
    document.querySelectorAll('.btn-reset-sub').forEach(btn => {
      btn.addEventListener('click', () => {
        const taskIdx = Number(btn.getAttribute('data-task-idx'));
        const subIdx = Number(btn.getAttribute('data-sub-idx'));
        const studentName = tasks[taskIdx].submissions[subIdx].studentName;
        tasks[taskIdx].submissions.splice(subIdx, 1);
        saveTasks();
        renderTasks();
        showToast(`Pengumpulan milik ${studentName} direset.`, 'warning');
      });
    });
  }

  // ==================== DIREKTORI DOSEN & MAHASISWA + FITUR HAPUS ====================
  const searchUserInput = document.getElementById('search-user-input');
  const filterRoleSelect = document.getElementById('filter-role-select');
  const quickAddUserForm = document.getElementById('quick-add-user-form');
  const deleteModal = document.getElementById('delete-modal');

  searchUserInput.addEventListener('input', renderDirectory);
  filterRoleSelect.addEventListener('change', renderDirectory);

  quickAddUserForm.addEventListener('submit', e => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'dosen') return;

    const role = document.getElementById('quick-role').value;
    const id = document.getElementById('quick-id').value.trim();
    const name = document.getElementById('quick-name').value.trim();
    const prodi = document.getElementById('quick-prodi').value.trim();
    const password = document.getElementById('quick-password').value;

    if (users.some(u => u.id === id)) {
      showToast(`NIM/NIDN ${id} sudah terdaftar!`, 'warning');
      return;
    }

    users.push({ id, name, role, prodi, password });
    saveUsers();
    quickAddUserForm.reset();
    document.getElementById('quick-password').value = '1234';
    renderDirectory();
    showToast(`${role === 'dosen' ? 'Dosen' : 'Mahasiswa'} ${name} berhasil ditambahkan!`, 'success');
  });

  document.getElementById('btn-reset-users').addEventListener('click', () => {
    const existingIds = new Set(users.map(u => u.id));
    let addedCount = 0;
    DEFAULT_USERS.forEach(def => {
      if (!existingIds.has(def.id)) {
        users.push({ ...def });
        addedCount++;
      }
    });
    saveUsers();
    renderDirectory();
    showToast(
      addedCount > 0 ? `${addedCount} akun default dipulihkan.` : 'Semua akun default sudah ada.',
      'success'
    );
  });

  function renderDirectory() {
    const directoryList = document.getElementById('directory-list');
    const keyword = searchUserInput.value.trim().toLowerCase();
    const roleFilter = filterRoleSelect.value;

    const dosenCount = users.filter(u => u.role === 'dosen').length;
    const mhsCount = users.filter(u => u.role === 'mahasiswa').length;

    document.getElementById('stat-total').textContent = users.length;
    document.getElementById('stat-dosen').textContent = dosenCount;
    document.getElementById('stat-mahasiswa').textContent = mhsCount;

    const filtered = users.filter(u => {
      const matchRole = roleFilter === 'all' || u.role === roleFilter;
      const matchKeyword =
        u.name.toLowerCase().includes(keyword) ||
        u.id.toLowerCase().includes(keyword) ||
        u.prodi.toLowerCase().includes(keyword);
      return matchRole && matchKeyword;
    });

    directoryList.innerHTML = '';

    if (filtered.length === 0) {
      directoryList.innerHTML = `<div class="empty-state">Tidak ada data dosen atau mahasiswa yang cocok.</div>`;
      return;
    }

    const isDosen = currentUser.role === 'dosen';

    filtered.forEach(u => {
      const activityCount =
        u.role === 'dosen'
          ? tasks.filter(t => t.createdById === u.id).length
          : tasks.reduce(
              (acc, t) => acc + ((t.submissions || []).some(s => s.studentId === u.id) ? 1 : 0),
              0
            );

      const activityLabel =
        u.role === 'dosen' ? `${activityCount} Tugas Dibuat` : `${activityCount} Tugas Dikumpulkan`;

      const isSelf = u.id === currentUser.id;
      const li = document.createElement('li');
      li.className = 'directory-item';

      li.innerHTML = `
        <div class="dir-left">
          <div class="avatar ${u.role}">${escapeHtml(getInitials(u.name))}</div>
          <div>
            <div class="user-name-row">
              <strong>${escapeHtml(u.name)}</strong>
              <span class="role-badge ${u.role}">${u.role === 'dosen' ? 'Dosen' : 'Mahasiswa'}</span>
            </div>
            <p class="user-meta">${u.role === 'dosen' ? 'NIDN' : 'NIM'}: ${escapeHtml(u.id)} | Prodi: ${escapeHtml(u.prodi)} • ${activityLabel}</p>
          </div>
        </div>
        <div class="dir-actions">
          ${
            isSelf
              ? `<span class="self-badge">Sedang Login</span>`
              : isDosen
              ? `<button type="button" class="btn-delete-user" data-user-id="${escapeHtml(u.id)}">Hapus</button>`
              : ''
          }
        </div>
      `;

      directoryList.appendChild(li);
    });

    // Event buka modal hapus civitas
    document.querySelectorAll('.btn-delete-user').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-user-id');
        const targetUser = users.find(u => u.id === targetId);
        if (!targetUser) return;

        pendingDeleteUserId = targetId;
        document.getElementById('delete-modal-text').textContent =
          `Apakah Anda yakin ingin menghapus akun ${targetUser.role === 'dosen' ? 'Dosen' : 'Mahasiswa'} "${targetUser.name}" (${targetUser.id})?`;
        deleteModal.classList.remove('hidden');
      });
    });
  }

  document.getElementById('btn-cancel-delete').addEventListener('click', () => {
    pendingDeleteUserId = null;
    deleteModal.classList.add('hidden');
  });

  document.getElementById('btn-confirm-delete').addEventListener('click', () => {
    if (!pendingDeleteUserId) return;
    const targetUser = users.find(u => u.id === pendingDeleteUserId);
    const deleteRelated = document.getElementById('delete-related-data').checked;

    users = users.filter(u => u.id !== pendingDeleteUserId);
    saveUsers();

    if (deleteRelated && targetUser) {
      if (targetUser.role === 'dosen') {
        tasks = tasks.filter(t => t.createdById !== targetUser.id);
      } else {
        tasks.forEach(t => {
          if (t.submissions) {
            t.submissions = t.submissions.filter(s => s.studentId !== targetUser.id);
          }
        });
      }
      saveTasks();
    }

    pendingDeleteUserId = null;
    deleteModal.classList.add('hidden');
    renderDirectory();
    renderTasks();
    showToast(`Akun ${targetUser ? targetUser.name : ''} berhasil dihapus.`, 'warning');
  });

  // ==================== PENGECEKAN DEADLINE OTOMATIS ====================
  function checkDeadlines() {
    if (!currentUser) return;
    const now = new Date();

    tasks.forEach(task => {
      const deadlineDate = new Date(`${task.date}T${task.time}`);
      const diffMs = deadlineDate - now;
      const diffHours = diffMs / (1000 * 60 * 60);

      const alreadySubmitted =
        currentUser.role === 'mahasiswa' &&
        (task.submissions || []).some(s => s.studentId === currentUser.id);

      if (alreadySubmitted) return;

      if (diffMs < 0 && !notifiedTaskIds.has(`overdue_${task.id}`)) {
        notifiedTaskIds.add(`overdue_${task.id}`);
        showToast(`🚨 Deadline tugas "${task.title}" telah terlewat!`, 'overdue');
      } else if (diffHours > 0 && diffHours <= 24 && !notifiedTaskIds.has(`h1_${task.id}`)) {
        notifiedTaskIds.add(`h1_${task.id}`);
        showToast(`⏰ Pengingat H-1: Tugas "${task.title}" berakhir kurang dari 24 jam!`, 'warning');
      }
    });
  }

  // ==================== UPDATE TAMPILAN UTAMA ====================
  function updateUI() {
    if (!currentUser) {
      authSection.classList.remove('hidden');
      dashboardSection.classList.add('hidden');
      renderDemoChips();
      return;
    }

    authSection.classList.add('hidden');
    dashboardSection.classList.remove('hidden');

    const avatarEl = document.getElementById('user-avatar');
    const roleBadgeEl = document.getElementById('user-role-badge');

    avatarEl.textContent = getInitials(currentUser.name);
    avatarEl.className = `avatar ${currentUser.role}`;

    document.getElementById('user-display-name').textContent = currentUser.name;
    roleBadgeEl.textContent = currentUser.role === 'dosen' ? 'Dosen' : 'Mahasiswa';
    roleBadgeEl.className = `role-badge ${currentUser.role}`;

    const idLabel = currentUser.role === 'dosen' ? 'NIDN' : 'NIM';
    document.getElementById('user-display-meta').textContent =
      `${idLabel}: ${currentUser.id} | Prodi: ${currentUser.prodi}`;

    // Tampilkan panel kontrol khusus Dosen
    const dosenTaskBox = document.getElementById('dosen-create-task-box');
    const dosenAddUserBox = document.getElementById('dosen-add-user-box');

    if (currentUser.role === 'dosen') {
      dosenTaskBox.classList.remove('hidden');
      dosenAddUserBox.classList.remove('hidden');
    } else {
      dosenTaskBox.classList.add('hidden');
      dosenAddUserBox.classList.add('hidden');
    }

    renderTasks();
    renderDirectory();
    checkDeadlines();
  }

  setInterval(checkDeadlines, 30000);
  updateUI();
});
