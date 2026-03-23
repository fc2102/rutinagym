// ============================================================
// GYMLOG - CONFIGURACIÓN Y LÓGICA PRINCIPAL
// ============================================================

// ========== CREDENCIALES DE SUPABASE ==========
const SUPABASE_URL = 'https://xdpxxozzbycrlxmjzcxw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkcHh4b3p6Ynljcmx4bWp6Y3h3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwMTM1OTksImV4cCI6MjA4OTU4OTU5OX0.isIBt87QJB-5pfauyUdx1qwxpya76Xafa8ia1QvenaQ';

let sbClient = null;
let currentUser = null;
let localCache = { exercises: {}, rutinas: [] };
let now = new Date();
let viewYear = now.getFullYear();
let viewMonth = now.getMonth();
let selectedDate = null;
let authMode = 'login';

const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// ========== INICIALIZACIÓN ==========
function initSupabase() {
    if (typeof supabase === 'undefined') {
        setTimeout(initSupabase, 500);
        return;
    }
    sbClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    checkSession();
}

async function checkSession() {
    if (!sbClient) return;
    const { data: { session } } = await sbClient.auth.getSession();
    if (session) {
        currentUser = session.user;
        enterApp();
    }
}

// ========== AUTENTICACIÓN ==========
async function doAuth() {
    if (!sbClient) { alert('Error de conexión'); return; }
    const email = document.getElementById('auth-email').value.trim();
    const pass = document.getElementById('auth-pass').value;
    if (!email || !pass) { showError('Introduce email y contraseña'); return; }
    
    const btn = document.getElementById('auth-btn');
    btn.disabled = true;
    btn.textContent = 'Cargando...';
    
    try {
        let res;
        if (authMode === 'login') {
            res = await sbClient.auth.signInWithPassword({ email, password: pass });
        } else {
            res = await sbClient.auth.signUp({ email, password: pass });
        }
        if (res.error) throw res.error;
        
        if (authMode === 'register' && !res.data.session) {
            showSuccess('✓ Cuenta creada. Ahora inicia sesión');
            btn.disabled = false;
            btn.textContent = 'Crear cuenta';
            switchTab('login');
            return;
        }
        currentUser = res.data.user;
        enterApp();
    } catch (e) {
        showError(e.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : e.message);
        btn.disabled = false;
        btn.textContent = authMode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
    }
}

function switchTab(t) {
    authMode = t;
    document.getElementById('tab-login').classList.toggle('active', t === 'login');
    document.getElementById('tab-register').classList.toggle('active', t === 'register');
    document.getElementById('auth-btn').textContent = t === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
    clearMessages();
}

function showError(msg) {
    const el = document.getElementById('auth-error');
    el.textContent = msg;
    el.style.display = 'block';
    document.getElementById('auth-success').style.display = 'none';
}

function showSuccess(msg) {
    const el = document.getElementById('auth-success');
    el.textContent = msg;
    el.style.display = 'block';
    document.getElementById('auth-error').style.display = 'none';
}

function clearMessages() {
    document.getElementById('auth-error').style.display = 'none';
    document.getElementById('auth-success').style.display = 'none';
}

function enterApp() {
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('main-app').style.display = 'flex';
    document.getElementById('user-email-short').textContent = currentUser.email.split('@')[0].substring(0, 8);
    document.getElementById('modal-user-email').textContent = currentUser.email;
    
    const d = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    document.getElementById('today-label').textContent = d.charAt(0).toUpperCase() + d.slice(1);
    loadFromSupabase();
}

async function doLogout() {
    if (sbClient) await sbClient.auth.signOut();
    currentUser = null;
    localCache = { exercises: {}, rutinas: [] };
    document.getElementById('main-app').style.display = 'none';
    document.getElementById('auth-screen').style.display = 'flex';
    closeModal('modal-user');
}

// ========== SINCRONIZACIÓN ==========
function setSyncStatus(s) {
    [document.getElementById('sync-dot'), document.getElementById('modal-sync-dot')].forEach(d => {
        if (!d) return;
        d.className = 'sync-dot';
        if (s === 'syncing') d.classList.add('syncing');
        else if (s === 'offline') d.classList.add('offline');
    });
    const lbl = document.getElementById('modal-sync-label');
    if (lbl) lbl.textContent = s === 'syncing' ? 'Sincronizando...' : s === 'offline' ? 'Sin conexión' : 'Sincronizado';
}

async function loadFromSupabase() {
    if (!sbClient || !currentUser) { renderCalendar(); return; }
    setSyncStatus('syncing');
    try {
        const uid = currentUser.id;
        const [exRes, rutRes] = await Promise.all([
            sbClient.from('exercises').select('*').eq('user_id', uid),
            sbClient.from('rutinas').select('*').eq('user_id', uid)
        ]);
        
        if (exRes.data) {
            localCache.exercises = {};
            exRes.data.forEach(r => {
                if (!localCache.exercises[r.date_key]) localCache.exercises[r.date_key] = [];
                let series_data = [];
                try { series_data = r.series_data ? JSON.parse(r.series_data) : []; } catch(e) {}
                localCache.exercises[r.date_key].push({
                    id: r.id, name: r.name, sets: r.sets, reps: r.reps,
                    weight: r.weight, muscle: r.muscle, notes: r.notes, done: r.done,
                    series_data
                });
            });
        }
        if (rutRes.data) localCache.rutinas = rutRes.data.map(r => ({ id: r.id, name: r.name, day: r.day, exercises: r.exercises }));
        setSyncStatus('ok');
    } catch (e) { setSyncStatus('offline'); }
    renderCalendar();
}

async function syncNow() { setSyncStatus('syncing'); await loadFromSupabase(); }

// ========== CALENDARIO ==========
function renderCalendar() {
    document.getElementById('cal-month-label').textContent = `${MONTHS_ES[viewMonth]} ${viewYear}`;
    const grid = document.getElementById('cal-grid');
    grid.innerHTML = '';
    
    const first = new Date(viewYear, viewMonth, 1);
    let sd = first.getDay();
    sd = sd === 0 ? 6 : sd - 1;
    const dim = new Date(viewYear, viewMonth + 1, 0).getDate();
    
    for (let i = 0; i < sd; i++) {
        const c = document.createElement('div');
        c.className = 'cal-cell empty';
        grid.appendChild(c);
    }
    
    for (let d = 1; d <= dim; d++) {
        const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const cell = document.createElement('div');
        cell.className = 'cal-cell';
        
        if (viewYear === now.getFullYear() && viewMonth === now.getMonth() && d === now.getDate()) cell.classList.add('today');
        
        const exs = (localCache.exercises || {})[key] || [];
        if (exs.length > 0) cell.classList.add('has-workout');
        if (selectedDate === key) cell.classList.add('selected');
        
        const num = document.createElement('span');
        num.className = 'cal-num';
        num.textContent = d;
        cell.appendChild(num);
        
        if (exs.length > 0) {
            const dot = document.createElement('div');
            dot.className = 'cal-dot';
            cell.appendChild(dot);
        }
        
        cell.onclick = () => selectDay(key, d);
        grid.appendChild(cell);
    }
    renderStreak();
}

function selectDay(key, d) {
    selectedDate = key;
    renderCalendar();
    
    const exs = (localCache.exercises || {})[key] || [];
    const [y, m, day] = key.split('-').map(Number);
    const dayName = DAYS_ES[new Date(y, m - 1, day).getDay()];
    const preview = document.getElementById('cal-day-preview');
    
    preview.innerHTML = `<div style="font-size:13px;font-weight:500;margin-bottom:8px;">${dayName} ${d} — ${exs.length} ejercicio${exs.length !== 1 ? 's' : ''}</div>`;
    
    exs.slice(0, 3).forEach(e => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:7px 12px;background:#ffffff;border-radius:8px;margin-bottom:6px;border:0.5px solid #e8e8e8;font-size:13px;';
        row.innerHTML = `<span style="color:${e.done ? '#639922' : '#e0e0e0'}">${e.done ? '✓' : '○'}</span><span style="flex:1">${e.name}</span><span style="color:#666666;font-size:11px">${e.sets || ''}x${e.reps || ''} ${e.weight ? e.weight + 'kg' : ''}</span>`;
        preview.appendChild(row);
    });
    
    if (exs.length > 3) {
        const m2 = document.createElement('div');
        m2.style.cssText = 'font-size:12px;color:#666666;text-align:center;padding:4px 0;';
        m2.textContent = `+${exs.length - 3} más`;
        preview.appendChild(m2);
    }
    
    const btn = document.createElement('button');
    btn.className = 'btn-primary';
    btn.textContent = 'Ver día completo';
    btn.onclick = () => openDay(key);
    preview.appendChild(btn);
}

function openDay(key) {
    selectedDate = key;
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    document.getElementById('day-title').textContent = `${DAYS_ES[date.getDay()]} ${d} de ${MONTHS_ES[m - 1]}`;
    document.getElementById('day-sub').textContent = y;
    renderExerciseList();
    showScreen('day');
}

function goBackToCalendar() {
    showScreen('cal');
    renderCalendar();
}

function changeMonth(dir) {
    viewMonth += dir;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    else if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderCalendar();
}

// ========== EJERCICIOS ==========
function renderExerciseList() {
    const exs = (localCache.exercises || {})[selectedDate] || [];
    const container = document.getElementById('exercise-list');
    container.innerHTML = '';

    if (!exs.length) {
        container.innerHTML = '<div class="empty"><div class="empty-icon">🏋️</div><div>No hay ejercicios este día</div></div>';
        return;
    }

    exs.forEach((ex, i) => {
        // Compatibilidad con ejercicios antiguos sin series_data
        if (!ex.series_data || !Array.isArray(ex.series_data)) {
            const count = parseInt(ex.sets) || 3;
            ex.series_data = Array.from({ length: count }, () => ({ weight: ex.weight || '', done: false }));
        }

        const allDone = ex.series_data.every(s => s.done);
        const doneSets = ex.series_data.filter(s => s.done).length;

        const card = document.createElement('div');
        card.className = 'exercise-card' + (allDone ? ' ex-all-done' : '');
        card.style.cssText = 'flex-direction:column;align-items:stretch;gap:8px;';

        // Cabecera
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;gap:10px;';
        header.innerHTML = `
            <div style="flex:1">
                <div style="font-size:14px;font-weight:500;${allDone ? 'text-decoration:line-through;color:#999;' : ''}">${ex.name}</div>
                <div style="font-size:11px;color:#666666;margin-top:2px;">
                    ${ex.reps ? ex.reps + ' reps · ' : ''}${doneSets}/${ex.series_data.length} series
                    ${ex.muscle ? `· <span style="color:#A32D2D;">${ex.muscle}</span>` : ''}
                </div>
                ${ex.notes ? `<div style="font-size:11px;color:#999;margin-top:2px;">${ex.notes}</div>` : ''}
            </div>
            <button onclick="deleteExercise(${i})" style="background:none;border:none;color:#ccc;font-size:16px;cursor:pointer;padding:0 2px;flex-shrink:0;">✕</button>
        `;
        card.appendChild(header);

        // Tabla de series
        const table = document.createElement('div');
        table.style.cssText = 'background:#f8f8f8;border-radius:8px;overflow:hidden;';

        // Cabecera tabla
        const tableHead = document.createElement('div');
        tableHead.style.cssText = 'display:grid;grid-template-columns:32px 1fr 80px 36px;gap:0;padding:5px 8px;border-bottom:0.5px solid #e8e8e8;';
        tableHead.innerHTML = `
            <div style="font-size:10px;color:#999;font-weight:500;">SERIE</div>
            <div style="font-size:10px;color:#999;font-weight:500;">PESO (kg)</div>
            <div style="font-size:10px;color:#999;font-weight:500;text-align:center;">REPS</div>
            <div></div>
        `;
        table.appendChild(tableHead);

        ex.series_data.forEach((serie, si) => {
            const row = document.createElement('div');
            row.style.cssText = `display:grid;grid-template-columns:32px 1fr 80px 36px;align-items:center;gap:0;padding:6px 8px;${si < ex.series_data.length - 1 ? 'border-bottom:0.5px solid #f0f0f0;' : ''}${serie.done ? 'background:#eaf3de;' : ''}`;

            row.innerHTML = `
                <div style="font-size:12px;font-weight:600;color:${serie.done ? '#639922' : '#bbb'};">S${si + 1}</div>
                <div>
                    <input
                        type="number"
                        inputmode="decimal"
                        placeholder="—"
                        value="${serie.weight || ''}"
                        ${serie.done ? 'disabled' : ''}
                        onchange="updateSeriesWeight(${i}, ${si}, this.value)"
                        style="width:90px;border:0.5px solid ${serie.done ? 'transparent' : '#e0e0e0'};border-radius:6px;padding:4px 8px;font-size:13px;background:${serie.done ? 'transparent' : '#fff'};color:${serie.done ? '#639922' : '#1a1a1a'};font-weight:${serie.done ? '500' : '400'};"
                    />
                </div>
                <div style="text-align:center;font-size:13px;color:${serie.done ? '#639922' : '#666'};font-weight:${serie.done ? '500' : '400'};">${ex.reps || '—'}</div>
                <div style="text-align:center;">
                    <button onclick="toggleSeriesDone(${i}, ${si})"
                        style="width:26px;height:26px;border-radius:6px;border:1.5px solid ${serie.done ? '#639922' : '#ddd'};background:${serie.done ? '#639922' : 'none'};cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:12px;color:white;">
                        ${serie.done ? '✓' : ''}
                    </button>
                </div>
            `;
            table.appendChild(row);
        });

        card.appendChild(table);
        container.appendChild(card);
    });
}

async function deleteExercise(i) {
    const ex = localCache.exercises[selectedDate][i];
    if (sbClient && currentUser && ex.id) await sbClient.from('exercises').delete().eq('id', ex.id);
    localCache.exercises[selectedDate].splice(i, 1);
    renderExerciseList();
    renderCalendar();
}

async function saveExercise() {
    const name = document.getElementById('inp-name').value.trim();
    if (!name) return alert('Introduce el nombre');
    const setsCount = parseInt(document.getElementById('inp-sets').value) || 3;

    const ex = {
        name,
        sets: setsCount,
        reps: document.getElementById('inp-reps').value || '',
        muscle: document.getElementById('inp-muscle').value,
        notes: document.getElementById('inp-notes').value.trim(),
        done: false,
        // series_data: array de {weight, done} por serie, se inicializa vacío
        series_data: Array.from({ length: setsCount }, () => ({ weight: '', done: false }))
    };

    if (!localCache.exercises[selectedDate]) localCache.exercises[selectedDate] = [];

    if (sbClient && currentUser) {
        setSyncStatus('syncing');
        const { data } = await sbClient.from('exercises').insert({
            name: ex.name, sets: ex.sets, reps: ex.reps, muscle: ex.muscle,
            notes: ex.notes, done: ex.done,
            series_data: JSON.stringify(ex.series_data),
            user_id: currentUser.id, date_key: selectedDate
        }).select().single();
        if (data) ex.id = data.id;
        setSyncStatus('ok');
    }

    localCache.exercises[selectedDate].push(ex);
    ['inp-name', 'inp-sets', 'inp-reps', 'inp-notes'].forEach(id => document.getElementById(id).value = '');
    closeModal('modal-add');
    renderExerciseList();
    renderCalendar();
}

// Actualiza el peso de una serie concreta y sincroniza
async function updateSeriesWeight(exIndex, setIndex, value) {
    const ex = localCache.exercises[selectedDate][exIndex];
    if (!ex.series_data) return;
    ex.series_data[setIndex].weight = value;
    await syncExercise(ex);
}

// Marca/desmarca una serie concreta como hecha
async function toggleSeriesDone(exIndex, setIndex) {
    const ex = localCache.exercises[selectedDate][exIndex];
    if (!ex.series_data) return;
    ex.series_data[setIndex].done = !ex.series_data[setIndex].done;
    // El ejercicio se marca "done" si todas las series están hechas
    ex.done = ex.series_data.every(s => s.done);
    await syncExercise(ex);
    renderExerciseList();
    renderCalendar();
}

async function syncExercise(ex) {
    if (sbClient && currentUser && ex.id) {
        setSyncStatus('syncing');
        await sbClient.from('exercises').update({
            done: ex.done,
            series_data: JSON.stringify(ex.series_data)
        }).eq('id', ex.id);
        setSyncStatus('ok');
    }
}

// ========== RUTINAS ==========
function renderRutinas() {
    const list = document.getElementById('rutinas-list');
    list.innerHTML = '';
    const rutinas = localCache.rutinas || [];
    
    if (!rutinas.length) {
        list.innerHTML = '<div class="empty"><div class="empty-icon">📋</div><div>Crea tu primera rutina</div></div>';
        return;
    }
    
    rutinas.forEach((r, i) => {
        const card = document.createElement('div');
        card.className = 'rutina-card';
        const lines = (r.exercises || '').split('\n').filter(Boolean);
        card.innerHTML = `
            <div class="rutina-header">
                <div class="rutina-title">${r.name}</div>
                <div class="rutina-day">${r.day}</div>
            </div>
            <div>${lines.slice(0, 5).map(e => `<span class="chip">${e}</span>`).join('')}${lines.length > 5 ? `<span class="chip">+${lines.length - 5}</span>` : ''}</div>
            <div style="display:flex;gap:8px;margin-top:10px;">
                <button onclick="applyRutina(${i})" style="flex:1;background:#f8f8f8;border:0.5px solid #e0e0e0;border-radius:8px;padding:7px;font-size:12px;cursor:pointer;">Usar hoy</button>
                <button onclick="confirmDeleteRutina(${i}, '${r.name.replace(/'/g, "\\'")}')" style="background:none;border:none;color:#666666;font-size:13px;cursor:pointer;padding:0 8px;">🗑 Borrar</button>
            </div>
        `;
        list.appendChild(card);
    });
}

// Pide confirmación antes de borrar una rutina
function confirmDeleteRutina(index, rutinaName) {
    const confirmMsg = confirm(`¿Eliminar la rutina "${rutinaName}"?\n\nEsta acción no se puede deshacer.`);
    if (confirmMsg) {
        deleteRutina(index);
    }
}

async function saveRutina() {
    const name = document.getElementById('rut-name').value.trim();
    if (!name) return;
    
    const rut = { name, day: document.getElementById('rut-day').value, exercises: document.getElementById('rut-exercises').value.trim() };
    
    if (sbClient && currentUser) {
        const { data } = await sbClient.from('rutinas').insert({ ...rut, user_id: currentUser.id }).select().single();
        if (data) rut.id = data.id;
    }
    
    localCache.rutinas.push(rut);
    document.getElementById('rut-name').value = '';
    document.getElementById('rut-exercises').value = '';
    closeModal('modal-rutina');
    renderRutinas();
}

async function deleteRutina(i) {
    const r = localCache.rutinas[i];
    if (sbClient && currentUser && r.id) await sbClient.from('rutinas').delete().eq('id', r.id);
    localCache.rutinas.splice(i, 1);
    renderRutinas();
}

async function applyRutina(i) {
    const r = localCache.rutinas[i];
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    
    if (!localCache.exercises[key]) localCache.exercises[key] = [];
    
    const lines = (r.exercises || '').split('\n').filter(Boolean);
    for (const line of lines) {
        const parts = line.match(/^(.+?)\s+(\d+)x(\d+)/);
        const ex = parts ? { name: parts[1].trim(), sets: parts[2], reps: parts[3], weight: '', muscle: '', notes: '', done: false } : { name: line.trim(), sets: '', reps: '', weight: '', muscle: '', notes: '', done: false };
        
        if (sbClient && currentUser) {
            const { data } = await sbClient.from('exercises').insert({ ...ex, user_id: currentUser.id, date_key: key }).select().single();
            if (data) ex.id = data.id;
        }
        localCache.exercises[key].push(ex);
    }
    selectedDate = key;
    openDay(key);
}

// ========== ESTADÍSTICAS ==========
function renderStats() {
    const exs = localCache.exercises || {};
    const keys = Object.keys(exs);
    const total = keys.filter(k => exs[k].length > 0).length;
    
    const ws = new Date(now);
    ws.setDate(now.getDate() - ((now.getDay() || 7) - 1));
    const weekKeys = keys.filter(k => { const d = new Date(k); return d >= ws && d <= now && exs[k].length > 0; });
    
    document.getElementById('s-total').textContent = total;
    document.getElementById('s-week').textContent = weekKeys.length;
    document.getElementById('s-streak').textContent = calcStreak();
    document.getElementById('s-exercises').textContent = keys.reduce((a, k) => a + (exs[k] || []).length, 0);
    
    const muscles = {};
    const mp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    keys.filter(k => k.startsWith(mp)).forEach(k => (exs[k] || []).forEach(e => { if (e.muscle) muscles[e.muscle] = (muscles[e.muscle] || 0) + 1; }));
    
    const sorted = Object.entries(muscles).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const max = sorted[0]?.[1] || 1;
    const chart = document.getElementById('muscle-chart');
    chart.innerHTML = '';
    
    if (!sorted.length) {
        chart.innerHTML = '<div style="font-size:13px;color:#666666;text-align:center;padding:20px 0;">Sin datos este mes</div>';
        return;
    }
    
    sorted.forEach(([name, val]) => {
        const row = document.createElement('div');
        row.className = 'bar-row';
        row.innerHTML = `<div class="bar-label">${name}</div><div class="bar-track"><div class="bar-fill" style="width:${Math.round(val / max * 100)}%"></div></div><div class="bar-val">${val}</div>`;
        chart.appendChild(row);
    });
}

function calcStreak() {
    const exs = localCache.exercises || {};
    let streak = 0;
    let d = new Date(now);
    while (true) {
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (exs[k] && exs[k].length > 0) { streak++; d.setDate(d.getDate() - 1); }
        else break;
    }
    return streak;
}

function renderStreak() { document.getElementById('streak-badge').textContent = `🔥 ${calcStreak()} días`; }

// ========== NAVEGACIÓN ==========
function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('screen-' + name).classList.add('active');
    
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    if (name === 'cal') document.getElementById('nav-cal').classList.add('active');
    if (name === 'rutinas') document.getElementById('nav-rutinas').classList.add('active');
    if (name === 'stats') document.getElementById('nav-stats').classList.add('active');
    if (name === 'day') document.getElementById('nav-cal').classList.add('active');
    
    if (name === 'stats') renderStats();
    if (name === 'rutinas') renderRutinas();
    if (name === 'cal') renderCalendar();
}

function openAddModal() { document.getElementById('modal-add').classList.add('open'); }
function openRutinaModal() { document.getElementById('modal-rutina').classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

window.onclick = e => {
    document.querySelectorAll('.modal-wrap').forEach(m => {
        if (e.target === m) m.classList.remove('open');
    });
};

// ========== INICIO ==========
initSupabase();
