// main.js – Remove.bg API integration
import JSZip from 'jszip';

/* ============================================================
   LATAR MERAH – Main Application Logic
   Uses remove.bg API for high-quality background removal
   ============================================================ */

const REMOVEBG_API = 'https://api.remove.bg/v1.0/removebg';
const STORAGE_KEY = 'latarmerah_apikey';

// ── State ────────────────────────────────────────────────────
const state = {
    files: [],
    bgColor: '#cc0000',
    apiKey: '',
    modalFileId: null,
};

let idCounter = 0;
const nextId = () => ++idCounter;

// ── DOM refs ─────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const dropZone = $('dropZone');
const fileInput = $('fileInput');
const btnUpload = $('btnUpload');
const btnAddMore = $('btnAddMore');
const btnDownloadAll = $('btnDownloadAll');
const photoGrid = $('photoGrid');
const queueSection = $('queueSection');
const colorSection = $('colorSection');
const overallProgress = $('overallProgress');
const progressFill = $('progressFill');
const progressText = $('progressText');
const progressPercent = $('progressPercent');
const queueCount = $('queueCount');
const modalOverlay = $('modalOverlay');
const modalClose = $('modalClose');
const modalOriginal = $('modalOriginal');
const modalResult = $('modalResult');
const modalDownload = $('modalDownload');
const customColorPicker = $('customColorPicker');
const apiKeyInput = $('apiKeyInput');
const apiKeySave = $('apiKeySave');
const apiKeyToggle = $('apiKeyToggle');
const apikeyStatus = $('apikeyStatus');

// ── API Key management ────────────────────────────────────────
function loadSavedKey() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
        state.apiKey = saved;
        apiKeyInput.value = saved;
        showStatus('ok', `✓ API Key tersimpan (${maskKey(saved)})`);
    }
}

function maskKey(key) {
    return key.slice(0, 4) + '••••••••' + key.slice(-4);
}

function showStatus(type, msg) {
    apikeyStatus.className = `apikey-status ${type}`;
    apikeyStatus.textContent = msg;
    apikeyStatus.style.display = 'block';
}

apiKeySave.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    if (!key) {
        showStatus('err', '✗ API Key tidak boleh kosong');
        return;
    }
    state.apiKey = key;
    localStorage.setItem(STORAGE_KEY, key);
    showStatus('ok', `✓ API Key disimpan (${maskKey(key)})`);
    apiKeyInput.blur();
});

apiKeyInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') apiKeySave.click();
});

// Show/hide toggle
apiKeyToggle.addEventListener('click', () => {
    const isPass = apiKeyInput.type === 'password';
    apiKeyInput.type = isPass ? 'text' : 'password';
    apiKeyToggle.innerHTML = isPass
        ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
        : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
});

// ── Remove.bg API call ────────────────────────────────────────
async function removeBackground(file) {
    if (!state.apiKey) throw new Error('NO_API_KEY');

    const formData = new FormData();
    formData.append('image_file', file);
    formData.append('size', 'auto');  // full resolution

    const response = await fetch(REMOVEBG_API, {
        method: 'POST',
        headers: { 'X-Api-Key': state.apiKey },
        body: formData,
    });

    // Handle rate limit / auth errors
    if (response.status === 402) throw new Error('QUOTA_EXCEEDED');
    if (response.status === 403 || response.status === 401) throw new Error('INVALID_KEY');
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.errors?.[0]?.title || `HTTP ${response.status}`);
    }

    // Returns PNG blob with transparent background
    return response.blob();
}

// ── Composite transparent PNG on solid color ──────────────────
function compositeOnColor(transparentBlob, hexColor) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const objURL = URL.createObjectURL(transparentBlob);
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');

            // Fill background color
            ctx.fillStyle = hexColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Draw person on top
            ctx.drawImage(img, 0, 0);
            URL.revokeObjectURL(objURL);

            canvas.toBlob(b => {
                if (b) resolve(b);
                else reject(new Error('toBlob failed'));
            }, 'image/jpeg', 0.95);
        };
        img.onerror = () => { URL.revokeObjectURL(objURL); reject(new Error('Image load failed')); };
        img.src = objURL;
    });
}

// ── Upload / Drop ─────────────────────────────────────────────
btnUpload.addEventListener('click', () => fileInput.click());
btnAddMore.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('click', e => {
    if (e.target === dropZone || e.target.closest('.upload-icon, .upload-title, .upload-desc')) {
        fileInput.click();
    }
});

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', e => { if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('drag-over'); });
dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));
});

fileInput.addEventListener('change', () => { handleFiles([...fileInput.files]); fileInput.value = ''; });

// ── Color Selection ───────────────────────────────────────────
document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const color = btn.dataset.color;
        if (color === 'custom') { customColorPicker.click(); return; }
        setColor(color, btn);
    });
});

customColorPicker.addEventListener('input', () => {
    const colorCustomBtn = $('colorCustom');
    colorCustomBtn.querySelector('.custom-swatch').style.background = customColorPicker.value;
    setColor(customColorPicker.value, colorCustomBtn);
});

function setColor(hexColor, activeBtn) {
    state.bgColor = hexColor;
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
    activeBtn.classList.add('active');
}

// ── Handle new files ──────────────────────────────────────────
function handleFiles(files) {
    if (!files.length) return;

    // Require API key before processing
    if (!state.apiKey) {
        showStatus('warn', '⚠ Masukkan API Key remove.bg terlebih dahulu, lalu klik Simpan');
        apiKeyInput.focus();
        return;
    }

    colorSection.style.display = 'block';
    queueSection.style.display = 'block';

    const newEntries = files.map(file => ({
        id: nextId(),
        file,
        originalURL: URL.createObjectURL(file),
        resultURL: null,
        resultBlob: null,
        status: 'queued',
    }));

    state.files.push(...newEntries);
    updateQueueCount();
    newEntries.forEach(renderCard);
    processQueue();
}

// ── Render photo card ─────────────────────────────────────────
function renderCard(entry) {
    const card = document.createElement('div');
    card.className = 'photo-card';
    card.dataset.id = entry.id;

    const shortName = entry.file.name.length > 20
        ? entry.file.name.slice(0, 17) + '…'
        : entry.file.name;

    card.innerHTML = `
    <div class="photo-preview" title="Klik untuk lihat perbandingan">
      <img class="img-before" src="${entry.originalURL}" alt="Foto asli" loading="lazy" />
      <img class="img-after" src="" alt="Foto hasil" style="display:none" />
      <div class="status-badge"></div>
      <div class="processing-overlay">
        <div class="spinner"></div>
        <span class="processing-text">Menunggu…</span>
      </div>
    </div>
    <div class="photo-info">
      <span class="photo-name" title="${entry.file.name}">${shortName}</span>
      <button class="btn-download-card" disabled title="Unduh foto">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
      </button>
    </div>
  `;

    card.querySelector('.photo-preview').addEventListener('click', () => {
        if (entry.status === 'done') openModal(entry);
    });

    card.querySelector('.btn-download-card').addEventListener('click', e => {
        e.stopPropagation();
        if (entry.resultBlob) downloadBlob(entry.resultBlob, resultFileName(entry.file.name));
    });

    photoGrid.appendChild(card);
}

// ── Processing queue (up to 3 concurrent API calls) ──────────
let activeJobs = 0;
const MAX_JOBS = 3;
let queueRunning = false;

async function processQueue() {
    if (queueRunning) return;
    queueRunning = true;
    overallProgress.style.display = 'block';
    updateProgress();

    const pending = () => state.files.filter(e => e.status === 'queued');

    while (pending().length > 0 || activeJobs > 0) {
        while (activeJobs < MAX_JOBS && pending().length > 0) {
            const entry = pending()[0];
            entry.status = 'processing';
            activeJobs++;
            processEntry(entry).finally(() => {
                activeJobs--;
                updateProgress();
                enableDownloadAll();
            });
        }
        await new Promise(r => setTimeout(r, 100));
    }

    queueRunning = false;
    updateProgress();
    enableDownloadAll();
}

async function processEntry(entry) {
    updateCardState(entry, 'processing', 'Menghapus latar…');
    try {
        // Step 1: remove background via API
        const transparentBlob = await removeBackground(entry.file);
        // Step 2: composite on chosen color
        updateCardState(entry, 'processing', 'Mengganti warna…');
        const resultBlob = await compositeOnColor(transparentBlob, state.bgColor);
        entry.resultBlob = resultBlob;
        entry.resultURL = URL.createObjectURL(resultBlob);
        entry.status = 'done';
        updateCardState(entry, 'done', '✓ Selesai');
    } catch (err) {
        console.error('Error processing', entry.file.name, err);
        entry.status = 'error';

        if (err.message === 'NO_API_KEY') {
            updateCardState(entry, 'error', '✗ Belum ada API Key');
        } else if (err.message === 'INVALID_KEY') {
            updateCardState(entry, 'error', '✗ API Key tidak valid');
            showStatus('err', '✗ API Key salah atau tidak valid. Periksa kembali.');
        } else if (err.message === 'QUOTA_EXCEEDED') {
            updateCardState(entry, 'error', '✗ Kuota habis');
            showStatus('warn', '⚠ Kuota remove.bg bulan ini sudah habis (50 foto/bulan gratis).');
        } else {
            updateCardState(entry, 'error', '✗ Gagal: ' + err.message.slice(0, 30));
        }
    }
}

// ── Update card UI ─────────────────────────────────────────────
function updateCardState(entry, status, text) {
    const card = photoGrid.querySelector(`[data-id="${entry.id}"]`);
    if (!card) return;

    card.className = `photo-card ${status}`;
    card.querySelector('.processing-text').textContent = text;

    const badge = card.querySelector('.status-badge');
    if (status === 'done') badge.textContent = '✓ Selesai';
    if (status === 'error') badge.textContent = '✗ Gagal';

    if (status === 'done' && entry.resultURL) {
        const imgAfter = card.querySelector('.img-after');
        imgAfter.src = entry.resultURL;
        imgAfter.style.display = '';
        card.querySelector('.btn-download-card').disabled = false;
    }
}

// ── Progress bar ──────────────────────────────────────────────
function updateProgress(overrideText) {
    const total = state.files.length;
    const done = state.files.filter(e => e.status === 'done' || e.status === 'error').length;
    const success = state.files.filter(e => e.status === 'done').length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    progressFill.style.width = pct + '%';
    progressPercent.textContent = pct + '%';

    if (overrideText) {
        progressText.textContent = overrideText;
    } else if (done < total) {
        const inProgress = state.files.filter(e => e.status === 'processing').length;
        progressText.textContent = `Memproses ${inProgress} foto secara bersamaan…`;
    } else {
        progressText.textContent = `Selesai! ${success} dari ${total} foto berhasil`;
    }

    updateQueueCount();
}

function updateQueueCount() {
    queueCount.textContent = state.files.length;
}

function enableDownloadAll() {
    btnDownloadAll.disabled = !state.files.some(e => e.status === 'done');
}

// ── Download All as ZIP ───────────────────────────────────────
btnDownloadAll.addEventListener('click', async () => {
    const done = state.files.filter(e => e.status === 'done' && e.resultBlob);
    if (!done.length) return;

    btnDownloadAll.disabled = true;
    btnDownloadAll.innerHTML = `<div class="spinner" style="width:16px;height:16px;border-width:2px;"></div> Membuat ZIP…`;

    try {
        const zip = new JSZip();
        done.forEach(entry => zip.file(resultFileName(entry.file.name), entry.resultBlob));
        const content = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        downloadBlob(content, `latar-merah-${Date.now()}.zip`);
    } catch (err) {
        console.error('ZIP error', err);
        alert('Gagal membuat ZIP. Coba unduh satu per satu.');
    } finally {
        btnDownloadAll.disabled = false;
        btnDownloadAll.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg> Unduh Semua (ZIP)`;
        enableDownloadAll();
    }
});

// ── Modal ─────────────────────────────────────────────────────
function openModal(entry) {
    state.modalFileId = entry.id;
    modalOriginal.src = entry.originalURL;
    modalResult.src = entry.resultURL;
    modalOverlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function closeModal() {
    modalOverlay.style.display = 'none';
    document.body.style.overflow = '';
}

modalDownload.addEventListener('click', () => {
    const entry = state.files.find(e => e.id === state.modalFileId);
    if (entry?.resultBlob) downloadBlob(entry.resultBlob, resultFileName(entry.file.name));
});

// ── Helpers ───────────────────────────────────────────────────
function resultFileName(originalName) {
    const dot = originalName.lastIndexOf('.');
    const base = dot !== -1 ? originalName.slice(0, dot) : originalName;
    return `${base}_latar-merah.jpg`;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ── Init ─────────────────────────────────────────────────────
loadSavedKey();
