/* ============================================================
   LATAR MERAH – Main Application Logic
   ============================================================ */

'use strict';

// ── State ────────────────────────────────────────────────────
const state = {
  files: [],          // { id, file, originalURL, resultURL, status }
  bgColor: '#cc0000',
  processing: false,
  modalFileId: null,
};

let idCounter = 0;
const nextId = () => ++idCounter;

// ── DOM refs ─────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const dropZone       = $('dropZone');
const fileInput      = $('fileInput');
const btnUpload      = $('btnUpload');
const btnAddMore     = $('btnAddMore');
const btnDownloadAll = $('btnDownloadAll');
const photoGrid      = $('photoGrid');
const queueSection   = $('queueSection');
const colorSection   = $('colorSection');
const overallProgress= $('overallProgress');
const progressFill   = $('progressFill');
const progressText   = $('progressText');
const progressPercent= $('progressPercent');
const queueCount     = $('queueCount');
const modalOverlay   = $('modalOverlay');
const modalClose     = $('modalClose');
const modalOriginal  = $('modalOriginal');
const modalResult    = $('modalResult');
const modalDownload  = $('modalDownload');
const customColorPicker = $('customColorPicker');

// ── imgly background removal config ──────────────────────────
const REMOVAL_CONFIG = {
  publicPath: 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.6/dist/browser/',
  progress: () => {},  // suppress progress logs
};

// ── Upload / Drop ─────────────────────────────────────────────
btnUpload.addEventListener('click', () => fileInput.click());
btnAddMore.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('click', e => {
  if (e.target === dropZone || e.target.closest('.upload-icon, .upload-title, .upload-desc')) {
    fileInput.click();
  }
});

dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', e => {
  if (!dropZone.contains(e.relatedTarget)) {
    dropZone.classList.remove('drag-over');
  }
});

dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  handleFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));
});

fileInput.addEventListener('change', () => {
  handleFiles([...fileInput.files]);
  fileInput.value = '';
});

// ── Color Selection ───────────────────────────────────────────
document.querySelectorAll('.color-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const color = btn.dataset.color;
    if (color === 'custom') {
      customColorPicker.click();
      return;
    }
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

  // Show sections
  colorSection.style.display = 'block';
  queueSection.style.display = 'block';

  const newEntries = files.map(file => ({
    id: nextId(),
    file,
    originalURL: URL.createObjectURL(file),
    resultURL: null,
    resultBlob: null,
    status: 'queued', // queued | processing | done | error
  }));

  state.files.push(...newEntries);
  updateQueueCount();

  // Render cards
  newEntries.forEach(entry => renderCard(entry));

  // Start processing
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
        <span class="processing-text">Menghapus latar…</span>
      </div>
    </div>
    <div class="photo-info">
      <span class="photo-name" title="${entry.file.name}">${shortName}</span>
      <button class="btn-download-card" disabled title="Unduh foto">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
      </button>
    </div>
  `;

  // Preview click → modal
  card.querySelector('.photo-preview').addEventListener('click', () => {
    if (entry.status === 'done') openModal(entry);
  });

  // Download button
  card.querySelector('.btn-download-card').addEventListener('click', e => {
    e.stopPropagation();
    if (entry.resultBlob) downloadBlob(entry.resultBlob, resultFileName(entry.file.name));
  });

  photoGrid.appendChild(card);
}

// ── Processing queue (concurrent limit 2) ────────────────────
let activeJobs = 0;
const MAX_JOBS = 2;

async function processQueue() {
  if (state.processing) return;
  state.processing = true;
  overallProgress.style.display = 'block';
  updateProgress();

  const queue = state.files.filter(e => e.status === 'queued');
  const promises = [];

  while (queue.length || activeJobs > 0) {
    while (activeJobs < MAX_JOBS && queue.length) {
      const entry = queue.shift();
      entry.status = 'processing';
      activeJobs++;
      const p = processEntry(entry).finally(() => {
        activeJobs--;
        updateProgress();
      });
      promises.push(p);
    }
    // Wait a tick
    await new Promise(r => setTimeout(r, 100));
  }

  await Promise.allSettled(promises);
  state.processing = false;
  updateProgress();
  enableDownloadAll();
}

async function processEntry(entry) {
  updateCardState(entry, 'processing', 'Menghapus latar…');
  try {
    // Remove background via imgly
    const blob = await ImglyBackgroundRemoval.removeBackground(entry.file, REMOVAL_CONFIG);

    // Composite: draw transparent result on colored canvas
    const resultBlob = await compositeOnColor(blob, state.bgColor);
    entry.resultBlob = resultBlob;
    entry.resultURL = URL.createObjectURL(resultBlob);
    entry.status = 'done';
    updateCardState(entry, 'done', '✓ Selesai');
  } catch (err) {
    console.error('Error processing', entry.file.name, err);
    entry.status = 'error';
    updateCardState(entry, 'error', '✗ Gagal');
  }
}

// ── Composite transparent PNG on solid color background ───────
async function compositeOnColor(transparentBlob, hexColor) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width  = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');

      // Fill background
      ctx.fillStyle = hexColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw the subject
      ctx.drawImage(img, 0, 0);

      canvas.toBlob(b => {
        URL.revokeObjectURL(img.src);
        if (b) resolve(b);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/jpeg', 0.92);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(transparentBlob);
  });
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
    card.querySelector('.photo-preview').style.cursor = 'pointer';
  }
}

// ── Progress bar ──────────────────────────────────────────────
function updateProgress() {
  const total = state.files.length;
  const done  = state.files.filter(e => e.status === 'done' || e.status === 'error').length;
  const pct   = total ? Math.round((done / total) * 100) : 0;

  progressFill.style.width = pct + '%';
  progressPercent.textContent = pct + '%';
  progressText.textContent = done < total
    ? `Memproses foto ${done + 1} dari ${total}…`
    : `Selesai! ${state.files.filter(e => e.status === 'done').length} foto berhasil diproses`;

  updateQueueCount();
}

function updateQueueCount() {
  queueCount.textContent = state.files.length;
}

// ── Enable download all once any file is done ─────────────────
function enableDownloadAll() {
  const hasDone = state.files.some(e => e.status === 'done');
  btnDownloadAll.disabled = !hasDone;
}

// ── Download All as ZIP ───────────────────────────────────────
btnDownloadAll.addEventListener('click', async () => {
  const done = state.files.filter(e => e.status === 'done' && e.resultBlob);
  if (!done.length) return;

  btnDownloadAll.disabled = true;
  btnDownloadAll.innerHTML = `<div class="spinner" style="width:16px;height:16px;border-width:2px;"></div> Membuat ZIP…`;

  try {
    const zip = new JSZip();
    done.forEach(entry => {
      zip.file(resultFileName(entry.file.name), entry.resultBlob);
    });

    const content = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    downloadBlob(content, `latar-merah-${Date.now()}.zip`);
  } catch (err) {
    console.error('ZIP error', err);
    alert('Gagal membuat file ZIP. Silakan unduh satu per satu.');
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
  modalResult.src   = entry.resultURL;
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
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
