// ============================================================
// GYMLOG - app.js
// ============================================================

const SUPABASE_URL = 'https://xdpxxozzbycrlxmjzcxw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkcHh4b3p6Ynljcmx4bWp6Y3h3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwMTM1OTksImV4cCI6MjA4OTU4OTU5OX0.isIBt87QJB-5pfauyUdx1qwxpya76Xafa8ia1QvenaQ';

let sbClient = null, currentUser = null;
let localCache = { exercises: {}, rutinas: [] };
let now = new Date();
let viewYear = now.getFullYear(), viewMonth = now.getMonth();
let selectedDate = null, authMode = 'login';

const MONTHS_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const DAYS_ES = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];

// ========== INIT ==========
function initSupabase() {
    if (typeof supabase === 'undefined') { setTimeout(initSupabase, 300); return; }
    sbClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    checkSession();
}
async function checkSession() {
    const { data: { session } } = await sbClient.auth.getSession();
    if (session) { currentUser = session.user; enterApp(); }
}

// ========== AUTH ==========
function switchTab(t) {
    authMode = t;
    document.getElementById('tab-login').classList.toggle('active', t === 'login');
    document.getElementById('tab-register').classList.toggle('active', t === 'register');
    document.getElementById('auth-btn').textContent = t === 'login' ? 'Entrar' : 'Crear cuenta';
    clearMessages();
}
async function doAuth() {
    const email = document.getElementById('auth-email').value.trim();
    const pass = document.getElementById('auth-pass').value;
    if (!email || !pass) { showError('Introduce email y contraseña'); return; }
    const btn = document.getElementById('auth-btn');
    btn.disabled = true; btn.textContent = 'Cargando...';
    try {
        let res;
        if (authMode === 'login') res = await sbClient.auth.signInWithPassword({ email, password: pass });
        else res = await sbClient.auth.signUp({ email, password: pass });
        if (res.error) throw res.error;
        if (authMode === 'register' && !res.data.session) {
            showSuccess('✓ Cuenta creada. Ahora inicia sesión.');
            btn.disabled = false; btn.textContent = 'Crear cuenta';
            switchTab('login'); return;
        }
        currentUser = res.data.user; enterApp();
    } catch (e) {
        showError(e.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : e.message);
        btn.disabled = false; btn.textContent = authMode === 'login' ? 'Entrar' : 'Crear cuenta';
    }
}
function showError(msg) { const el = document.getElementById('auth-error'); el.textContent = msg; el.style.display = 'block'; document.getElementById('auth-success').style.display = 'none'; }
function showSuccess(msg) { const el = document.getElementById('auth-success'); el.textContent = msg; el.style.display = 'block'; document.getElementById('auth-error').style.display = 'none'; }
function clearMessages() { document.getElementById('auth-error').style.display = 'none'; document.getElementById('auth-success').style.display = 'none'; }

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
    currentUser = null; localCache = { exercises: {}, rutinas: [] };
    document.getElementById('main-app').style.display = 'none';
    document.getElementById('auth-screen').style.display = 'flex';
    closeModal('modal-user');
}

// ========== SYNC ==========
function setSyncStatus(s) {
    [document.getElementById('sync-dot'), document.getElementById('modal-sync-dot')].forEach(dot => {
        if (!dot) return;
        dot.className = 'sync-dot';
        if (s === 'syncing') dot.classList.add('syncing');
        else if (s === 'offline') dot.classList.add('offline');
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

// ========== NAVEGACIÓN ==========
function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('screen-' + name).classList.add('active');
    const navId = name === 'day' ? 'cal' : name;
    const navBtn = document.getElementById('nav-' + navId);
    if (navBtn) navBtn.classList.add('active');
    if (name === 'stats') renderStats();
    if (name === 'rutinas') renderRutinas();
    if (name === 'cal') renderCalendar();
}
function goBackToCalendar() { showScreen('cal'); }
function changeMonth(dir) {
    viewMonth += dir;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    else if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    renderCalendar();
}

// ========== CALENDARIO ==========
function renderCalendar() {
    const label = document.getElementById('cal-month-label');
    if (label) label.textContent = `${MONTHS_ES[viewMonth]} ${viewYear}`;
    const grid = document.getElementById('cal-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const first = new Date(viewYear, viewMonth, 1);
    let sd = first.getDay(); sd = sd === 0 ? 6 : sd - 1;
    const dim = new Date(viewYear, viewMonth + 1, 0).getDate();
    for (let i = 0; i < sd; i++) { const c = document.createElement('div'); c.className = 'cal-cell empty'; grid.appendChild(c); }
    for (let d = 1; d <= dim; d++) {
        const key = `${viewYear}-${String(viewMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const cell = document.createElement('div'); cell.className = 'cal-cell';
        if (viewYear===now.getFullYear()&&viewMonth===now.getMonth()&&d===now.getDate()) cell.classList.add('today');
        const exs = (localCache.exercises||{})[key]||[];
        if (exs.length > 0) cell.classList.add('has-workout');
        if (selectedDate === key) cell.classList.add('selected');
        const num = document.createElement('span'); num.className = 'cal-num'; num.textContent = d; cell.appendChild(num);
        if (exs.length > 0) { const dot = document.createElement('div'); dot.className = 'cal-dot'; cell.appendChild(dot); }
        cell.onclick = () => selectDay(key, d);
        grid.appendChild(cell);
    }
    renderStreak();
}

function selectDay(key, d) {
    selectedDate = key; renderCalendar();
    const exs = (localCache.exercises||{})[key]||[];
    const [y,m,day] = key.split('-').map(Number);
    const dayName = DAYS_ES[new Date(y,m-1,day).getDay()];
    const preview = document.getElementById('cal-day-preview');
    preview.innerHTML = `<div class="preview-header">${dayName} ${d} — ${exs.length} ejercicio${exs.length!==1?'s':''}</div>`;
    exs.slice(0,3).forEach(e => {
        const row = document.createElement('div'); row.className = 'preview-row';
        row.innerHTML = `<span style="color:${e.done?'#34A853':'#AEAEB2'}">${e.done?'✓':'○'}</span><span style="flex:1;font-weight:500">${e.name}</span><span style="color:#636366;font-size:12px">${e.sets||''}×${e.reps||''}</span>`;
        preview.appendChild(row);
    });
    if (exs.length > 3) { const m2 = document.createElement('div'); m2.style.cssText='font-size:12px;color:#AEAEB2;text-align:center;padding:4px 0;'; m2.textContent=`+${exs.length-3} más`; preview.appendChild(m2); }
    const btn = document.createElement('button'); btn.className = 'btn-primary'; btn.textContent = 'Ver día completo';
    btn.style.marginTop = '10px'; btn.onclick = () => openDay(key); preview.appendChild(btn);
}

function openDay(key) {
    selectedDate = key;
    const [y,m,d] = key.split('-').map(Number);
    const date = new Date(y,m-1,d);
    document.getElementById('day-title').textContent = `${DAYS_ES[date.getDay()]} ${d} de ${MONTHS_ES[m-1]}`;
    document.getElementById('day-sub').textContent = String(y);
    renderExerciseList(); showScreen('day');
}

// ========== EJERCICIOS ==========
function renderExerciseList() {
    const exs = (localCache.exercises||{})[selectedDate]||[];
    const container = document.getElementById('exercise-list');
    container.innerHTML = '';
    if (!exs.length) {
        container.innerHTML = '<div class="empty"><div class="empty-icon">🏋️</div><div class="empty-text">Sin ejercicios.<br>Añade uno abajo.</div></div>';
        return;
    }
    exs.forEach((ex, i) => {
        if (!ex.series_data || !Array.isArray(ex.series_data)) {
            const count = parseInt(ex.sets) || 3;
            ex.series_data = Array.from({ length: count }, () => ({ weight: ex.weight || '', done: false }));
        }
        const allDone = ex.series_data.every(s => s.done);
        const doneSets = ex.series_data.filter(s => s.done).length;

        const card = document.createElement('div');
        card.className = 'exercise-card' + (allDone ? ' ex-all-done' : '');

        // Header
        const header = document.createElement('div'); header.className = 'ex-header';
        const info = document.createElement('div'); info.className = 'ex-info';
        info.innerHTML = `
            <div class="ex-name${allDone?' done-name':''}">${ex.name}</div>
            <div class="ex-meta">${ex.reps?ex.reps+' reps · ':''}${doneSets}/${ex.series_data.length} series${ex.muscle?' · <span style="color:var(--accent)">'+ex.muscle+'</span>':''}</div>
            ${ex.notes?`<div class="ex-notes">${ex.notes}</div>`:''}
        `;
        const delBtn = document.createElement('button'); delBtn.className = 'ex-delete';
        delBtn.textContent = '✕'; delBtn.onclick = () => deleteExercise(i);
        header.appendChild(info); header.appendChild(delBtn);
        card.appendChild(header);

        // Series table
        const table = document.createElement('div'); table.className = 'series-table';
        const head = document.createElement('div'); head.className = 'series-head';
        head.innerHTML = `<div class="series-head-cell">#</div><div class="series-head-cell">Peso (kg)</div><div class="series-head-cell center">Reps</div><div></div>`;
        table.appendChild(head);

        ex.series_data.forEach((serie, si) => {
            const row = document.createElement('div');
            row.className = 'series-row' + (serie.done ? ' done-row' : '');
            row.innerHTML = `
                <div class="series-num" style="color:${serie.done?'var(--green)':'var(--text3)'}">${si+1}</div>
                <div>
                    <input class="series-weight-input" type="number" inputmode="decimal"
                        placeholder="—" value="${serie.weight||''}"
                        ${serie.done?'disabled':''}
                        onchange="updateSeriesWeight(${i},${si},this.value)" />
                </div>
                <div class="series-reps" style="color:${serie.done?'var(--green)':'var(--text2)'}">${ex.reps||'—'}</div>
                <div style="display:flex;justify-content:center">
                    <button class="series-check-btn${serie.done?' checked':''}" onclick="toggleSeriesDone(${i},${si})">
                        ${serie.done?'✓':''}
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
    renderExerciseList(); renderCalendar();
}

async function saveExercise() {
    const name = document.getElementById('inp-name').value.trim();
    if (!name) return alert('Introduce el nombre del ejercicio');
    const setsCount = parseInt(document.getElementById('inp-sets').value) || 3;
    const ex = {
        name, sets: setsCount,
        reps: document.getElementById('inp-reps').value || '',
        muscle: document.getElementById('inp-muscle').value,
        notes: document.getElementById('inp-notes').value.trim(),
        done: false,
        series_data: Array.from({ length: setsCount }, () => ({ weight: '', done: false }))
    };
    if (!localCache.exercises[selectedDate]) localCache.exercises[selectedDate] = [];
    if (sbClient && currentUser) {
        setSyncStatus('syncing');
        const { data } = await sbClient.from('exercises').insert({
            name: ex.name, sets: ex.sets, reps: ex.reps, muscle: ex.muscle,
            notes: ex.notes, done: false,
            series_data: JSON.stringify(ex.series_data),
            user_id: currentUser.id, date_key: selectedDate
        }).select().single();
        if (data) ex.id = data.id;
        setSyncStatus('ok');
    }
    localCache.exercises[selectedDate].push(ex);
    ['inp-name','inp-sets','inp-reps','inp-notes'].forEach(id => document.getElementById(id).value = '');
    closeModal('modal-add'); renderExerciseList(); renderCalendar();
}

async function updateSeriesWeight(exIndex, setIndex, value) {
    const ex = localCache.exercises[selectedDate][exIndex];
    if (!ex.series_data) return;
    ex.series_data[setIndex].weight = value;
    await syncExercise(ex);
}

async function toggleSeriesDone(exIndex, setIndex) {
    const ex = localCache.exercises[selectedDate][exIndex];
    if (!ex.series_data) return;
    ex.series_data[setIndex].done = !ex.series_data[setIndex].done;
    ex.done = ex.series_data.every(s => s.done);
    await syncExercise(ex);
    renderExerciseList(); renderCalendar();
}

async function syncExercise(ex) {
    if (sbClient && currentUser && ex.id) {
        setSyncStatus('syncing');
        await sbClient.from('exercises').update({ done: ex.done, series_data: JSON.stringify(ex.series_data) }).eq('id', ex.id);
        setSyncStatus('ok');
    }
}

// ========== RUTINAS ==========
function openRutinaModal() { document.getElementById('modal-rutina').classList.add('open'); }

function renderRutinas() {
    const list = document.getElementById('rutinas-list'); list.innerHTML = '';
    const rutinas = localCache.rutinas || [];
    if (!rutinas.length) { list.innerHTML = '<div class="empty"><div class="empty-icon">📋</div><div class="empty-text">Crea tu primera rutina</div></div>'; return; }
    rutinas.forEach((r, i) => {
        const card = document.createElement('div'); card.className = 'rutina-card';
        const lines = (r.exercises||'').split('\n').filter(Boolean);
        card.innerHTML = `
            <div class="rutina-header">
                <div class="rutina-title">${r.name}</div>
                <div class="rutina-day">${r.day}</div>
            </div>
            <div>${lines.slice(0,5).map(e=>`<span class="chip">${e}</span>`).join('')}${lines.length>5?`<span class="chip">+${lines.length-5}</span>`:''}</div>
            <div class="rutina-actions">
                <button class="btn-usar" onclick="applyRutina(${i})">Usar hoy</button>
                <button class="btn-borrar" onclick="confirmDeleteRutina(${i},'${r.name.replace(/'/g,"\\'")}')">🗑 Borrar</button>
            </div>`;
        list.appendChild(card);
    });
}

function confirmDeleteRutina(index, name) {
    if (confirm(`¿Eliminar la rutina "${name}"?`)) deleteRutina(index);
}

async function saveRutina() {
    const name = document.getElementById('rut-name').value.trim(); if (!name) return;
    const rut = { name, day: document.getElementById('rut-day').value, exercises: document.getElementById('rut-exercises').value.trim() };
    if (sbClient && currentUser) {
        const { data } = await sbClient.from('rutinas').insert({ ...rut, user_id: currentUser.id }).select().single();
        if (data) rut.id = data.id;
    }
    localCache.rutinas.push(rut);
    document.getElementById('rut-name').value = ''; document.getElementById('rut-exercises').value = '';
    closeModal('modal-rutina'); renderRutinas();
}

async function deleteRutina(i) {
    const r = localCache.rutinas[i];
    if (sbClient && currentUser && r.id) await sbClient.from('rutinas').delete().eq('id', r.id);
    localCache.rutinas.splice(i, 1); renderRutinas();
}

async function applyRutina(i) {
    const r = localCache.rutinas[i];
    const key = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    if (!localCache.exercises[key]) localCache.exercises[key] = [];
    const lines = (r.exercises||'').split('\n').filter(Boolean);
    for (const line of lines) {
        const parts = line.match(/^(.+?)\s+(\d+)x(\d+)/);
        const ex = parts
            ? { name: parts[1].trim(), sets: parseInt(parts[2]), reps: parts[3], weight: '', muscle: '', notes: '', done: false, series_data: Array.from({length:parseInt(parts[2])}, ()=>({weight:'',done:false})) }
            : { name: line.trim(), sets: 3, reps: '', weight: '', muscle: '', notes: '', done: false, series_data: [{weight:'',done:false},{weight:'',done:false},{weight:'',done:false}] };
        if (sbClient && currentUser) {
            const { data } = await sbClient.from('exercises').insert({ ...ex, series_data: JSON.stringify(ex.series_data), user_id: currentUser.id, date_key: key }).select().single();
            if (data) ex.id = data.id;
        }
        localCache.exercises[key].push(ex);
    }
    selectedDate = key; openDay(key);
}

// ========== STATS ==========
function renderStats() {
    const exs = localCache.exercises||{}, keys = Object.keys(exs);
    const total = keys.filter(k=>exs[k].length>0).length;
    const ws = new Date(now); ws.setDate(now.getDate()-((now.getDay()||7)-1));
    const weekKeys = keys.filter(k=>{const d=new Date(k);return d>=ws&&d<=now&&exs[k].length>0;});
    document.getElementById('s-total').textContent = total;
    document.getElementById('s-week').textContent = weekKeys.length;
    document.getElementById('s-streak').textContent = calcStreak();
    document.getElementById('s-exercises').textContent = keys.reduce((a,k)=>a+(exs[k]||[]).length,0);
    const muscles = {};
    const mp = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    keys.filter(k=>k.startsWith(mp)).forEach(k=>(exs[k]||[]).forEach(e=>{if(e.muscle)muscles[e.muscle]=(muscles[e.muscle]||0)+1;}));
    const sorted = Object.entries(muscles).sort((a,b)=>b[1]-a[1]).slice(0,6);
    const max = sorted[0]?.[1]||1;
    const chart = document.getElementById('muscle-chart'); chart.innerHTML='';
    if (!sorted.length){chart.innerHTML='<div style="font-size:14px;color:var(--text2);text-align:center;padding:24px 0;">Sin datos este mes</div>';return;}
    sorted.forEach(([name,val])=>{
        const row=document.createElement('div');row.className='bar-row';
        row.innerHTML=`<div class="bar-label">${name}</div><div class="bar-track"><div class="bar-fill" style="width:${Math.round(val/max*100)}%"></div></div><div class="bar-val">${val}</div>`;
        chart.appendChild(row);
    });
}

function calcStreak() {
    const exs=localCache.exercises||{};let streak=0,d=new Date(now);
    while(true){
        const k=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        if(exs[k]&&exs[k].length>0){streak++;d.setDate(d.getDate()-1);}else break;
    }
    return streak;
}
function renderStreak(){const b=document.getElementById('streak-badge');if(b)b.textContent=`🔥 ${calcStreak()}`;}

// ========== MODALS ==========
function openAddModal(){document.getElementById('modal-add').classList.add('open');}
function closeModal(id){document.getElementById(id).classList.remove('open');}
window.onclick=e=>{document.querySelectorAll('.modal-wrap').forEach(m=>{if(e.target===m)m.classList.remove('open');});};

initSupabase();
