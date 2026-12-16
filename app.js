const DB_NAME = "BucketStorageDB_v1";
const STORE_NAME = "files";
const META_KEY = "bucket_storage_meta_v1";
const ALLOWED_EXT = ["pdf", "docx", "xlsx", "jpg", "jpeg"];

const DEFAULT_BUCKETS = [
  {
    name: "bucket-akademik",
    folders: ["Data_Mahasiswa", "Data Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"]
  },
  {
    name: "bucket-dosen",
    folders: ["Data_Dosen", "RPS", "Materi_Pengajaran"]
  },
  {
    name: "bucket-materi",
    folders: ["Semester_Ganjil", "Semester_Genap", "Modul_Praktikum"]
  },
  {
    name: "bucket-administrasi",
    folders: ["Surat_Keputusan", "Keuangan", "Kepegawaian"]
  },
  {
    name: "bucket-arsip",
    folders: ["Akreditasi", "Laporan_Tahunan", "Dokumen_Lama"]
  }
];

let state = {
  buckets: [],
  activeBucket: "bucket-akademik",
  currentFolder: "", // "" berarti root bucket
  searchQuery: ""
};

let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}

function getAllFilesFromDB() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function saveFileToDB(fileRecord) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(fileRecord);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function deleteFileFromDB(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function saveMeta() {
  localStorage.setItem(
    META_KEY,
    JSON.stringify({
      buckets: state.buckets,
      activeBucket: state.activeBucket
    })
  );
}

function loadMeta() {
  const raw = localStorage.getItem(META_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    state.buckets = parsed.buckets || [];
    state.activeBucket = parsed.activeBucket || (state.buckets[0]?.name ?? "");
  } else {
    state.buckets = JSON.parse(JSON.stringify(DEFAULT_BUCKETS));
    state.activeBucket = state.buckets[0].name;
    saveMeta();
  }
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function getExtension(filename) {
  const parts = filename.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

async function render() {
  const allFiles = await getAllFilesFromDB();
  const bucketListEl = document.getElementById("bucketList");
  bucketListEl.innerHTML = "";

  let totalBytes = 0;
  allFiles.forEach((f) => {
    totalBytes += f.size || 0;
  });

  state.buckets.forEach((b) => {
    const count = allFiles.filter((f) => f.bucket === b.name).length;
    const li = document.createElement("li");
    li.className = `bucket-item ${b.name === state.activeBucket ? "active" : ""}`;
    li.innerHTML = `<span>${b.name}</span><span class="bucket-count">${count}</span>`;
    li.onclick = () => {
      state.activeBucket = b.name;
      state.currentFolder = "";
      saveMeta();
      render();
    };
    bucketListEl.appendChild(li);
  });

  document.getElementById("totalUsageText").textContent =
    `Total terpakai ${formatBytes(totalBytes)} di ${state.buckets.length} bucket`;

  const currentBucketObj = state.buckets.find((b) => b.name === state.activeBucket);
  const titleEl = document.getElementById("currentBucketTitle");
  const breadcrumbEl = document.getElementById("folderBreadcrumb");
  const dropTextEl = document.getElementById("dropZoneText");

  if (!currentBucketObj) {
    titleEl.textContent = "Tidak ada bucket";
    breadcrumbEl.innerHTML = "";
    document.getElementById("itemsContainer").innerHTML = "";
    document.getElementById("emptyState").textContent = "Silakan buat bucket baru.";
    document.getElementById("emptyState").style.display = "block";
    return;
  }

  titleEl.textContent = currentBucketObj.name;
  const pathLabel = state.currentFolder
    ? `${currentBucketObj.name}/${state.currentFolder}/`
    : `${currentBucketObj.name}/`;
  dropTextEl.textContent = `Seret file ke sini untuk mengunggah ke ${pathLabel}`;

  breadcrumbEl.innerHTML = "";
  const rootSpan = document.createElement("span");
  rootSpan.textContent = currentBucketObj.name;
  rootSpan.onclick = () => {
    state.currentFolder = "";
    render();
  };
  breadcrumbEl.appendChild(rootSpan);

  if (state.currentFolder) {
    const sep = document.createElement("span");
    sep.textContent = "/";
    sep.style.textDecoration = "none";
    sep.style.cursor = "default";
    const folderSpan = document.createElement("span");
    folderSpan.textContent = state.currentFolder;
    breadcrumbEl.appendChild(sep);
    breadcrumbEl.appendChild(folderSpan);
  }

  const query = state.searchQuery.trim().toLowerCase();
  const searchBanner = document.getElementById("searchBanner");
  const searchBannerText = document.getElementById("searchBannerText");
  const itemsContainer = document.getElementById("itemsContainer");
  const emptyState = document.getElementById("emptyState");
  itemsContainer.innerHTML = "";

  if (query) {
    searchBanner.classList.remove("hidden");
    // Mencari seluruh file yang cocok di semua bucket atau bucket aktif
    const matches = allFiles.filter((f) => f.name.toLowerCase().includes(query));
    searchBannerText.textContent = `Hasil pencarian "${state.searchQuery}" (${matches.length} file ditemukan)`;

    if (matches.length === 0) {
      emptyState.textContent = "Tidak ada file yang cocok dengan kata kunci.";
      emptyState.style.display = "block";
      return;
    }

    emptyState.style.display = "none";
    matches.forEach((file) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `
        <div>
          <div class="card-title">${file.name}</div>
          <div class="card-meta">Bucket: ${file.bucket} | Folder: ${file.folder || "(root)"}</div>
          <div class="card-meta">Ukuran: ${formatBytes(file.size)}</div>
        </div>
        <div class="card-actions">
          <button class="btn btn-outline" onclick="downloadFile('${file.id}')">Unduh</button>
          <button class="btn btn-danger-outline" onclick="removeFile('${file.id}')">Hapus</button>
        </div>
      `;
      itemsContainer.appendChild(card);
    });
    return;
  }

  searchBanner.classList.add("hidden");

  let renderedCount = 0;

  // Tampilkan folder jika berada di root bucket
  if (!state.currentFolder) {
    currentBucketObj.folders.forEach((folderName) => {
      renderedCount++;
      const folderFilesCount = allFiles.filter(
        (f) => f.bucket === currentBucketObj.name && f.folder === folderName
      ).length;

      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `
        <div>
          <div class="card-title">📁 ${folderName}</div>
          <div class="card-meta">${folderFilesCount} file</div>
        </div>
        <div class="card-actions">
          <button class="btn btn-outline" onclick="openFolder('${folderName.replace(/'/g, "\\'")}')">Buka folder</button>
        </div>
      `;
      itemsContainer.appendChild(card);
    });
  }

  // Tampilkan file pada lokasi saat ini
  const currentFiles = allFiles.filter(
    (f) => f.bucket === currentBucketObj.name && (f.folder || "") === (state.currentFolder || "")
  );

  currentFiles.forEach((file) => {
    renderedCount++;
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div>
        <div class="card-title">📄 ${file.name}</div>
        <div class="card-meta">${formatBytes(file.size)} • ${getExtension(file.name).toUpperCase()}</div>
      </div>
      <div class="card-actions">
        <button class="btn btn-outline" onclick="downloadFile('${file.id}')">Unduh</button>
        <button class="btn btn-danger-outline" onclick="removeFile('${file.id}')">Hapus</button>
      </div>
    `;
    itemsContainer.appendChild(card);
  });

  if (renderedCount === 0) {
    emptyState.textContent = "Folder ini kosong. Unggah file atau buat folder baru.";
    emptyState.style.display = "block";
  } else {
    emptyState.style.display = "none";
  }
}

window.openFolder = function (folderName) {
  state.currentFolder = folderName;
  render();
};

window.downloadFile = async function (id) {
  const allFiles = await getAllFilesFromDB();
  const target = allFiles.find((f) => f.id === id);
  if (!target) return;
  const url = URL.createObjectURL(target.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = target.name;
  a.click();
  URL.revokeObjectURL(url);
};

window.removeFile = async function (id) {
  await deleteFileFromDB(id);
  render();
};

async function handleFilesUpload(fileList) {
  const currentBucketObj = state.buckets.find((b) => b.name === state.activeBucket);
  if (!currentBucketObj) {
    alert("Pilih atau buat bucket terlebih dahulu.");
    return;
  }

  const files = Array.from(fileList);
  for (const file of files) {
    const ext = getExtension(file.name);
    if (!ALLOWED_EXT.includes(ext)) {
      alert(`File "${file.name}" ditolak. Gunakan format PDF, DOCX, XLSX, atau JPG.`);
      continue;
    }

    await saveFileToDB({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      type: file.type,
      bucket: currentBucketObj.name,
      folder: state.currentFolder || "",
      blob: file,
      uploadedAt: new Date().toISOString()
    });
  }

  render();
}

function initEvents() {
  document.getElementById("btnCreateBucket").onclick = () => {
    const name = prompt("Masukkan nama bucket baru (contoh: bucket-tambahan):");
    if (!name) return;
    const clean = name.trim();
    if (!clean) return;
    if (state.buckets.some((b) => b.name === clean)) {
      alert("Nama bucket sudah ada.");
      return;
    }
    state.buckets.push({ name: clean, folders: [] });
    state.activeBucket = clean;
    state.currentFolder = "";
    saveMeta();
    render();
  };

  document.getElementById("btnNewFolder").onclick = () => {
    const currentBucketObj = state.buckets.find((b) => b.name === state.activeBucket);
    if (!currentBucketObj) return;
    const folderName = prompt("Masukkan nama folder baru:");
    if (!folderName) return;
    const cleanFolder = folderName.trim();
    if (!cleanFolder) return;
    if (currentBucketObj.folders.includes(cleanFolder)) {
      alert("Folder sudah ada di bucket ini.");
      return;
    }
    currentBucketObj.folders.push(cleanFolder);
    saveMeta();
    render();
  };

  document.getElementById("btnDeleteBucket").onclick = async () => {
    const idx = state.buckets.findIndex((b) => b.name === state.activeBucket);
    if (idx === -1) return;
    const targetName = state.buckets[idx].name;
    const yakin = confirm(`Hapus bucket "${targetName}" beserta seluruh isinya?`);
    if (!yakin) return;

    const allFiles = await getAllFilesFromDB();
    for (const f of allFiles) {
      if (f.bucket === targetName) {
        await deleteFileFromDB(f.id);
      }
    }

    state.buckets.splice(idx, 1);
    state.activeBucket = state.buckets[0]?.name || "";
    state.currentFolder = "";
    saveMeta();
    render();
  };

  const fileInput = document.getElementById("fileInput");
  document.getElementById("btnUploadFile").onclick = () => fileInput.click();
  fileInput.onchange = (e) => {
    handleFilesUpload(e.target.files);
    fileInput.value = "";
  };

  const dropZone = document.getElementById("dropZone");
  dropZone.ondragover = (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  };
  dropZone.ondragleave = () => dropZone.classList.remove("dragover");
  dropZone.ondrop = (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer?.files?.length) {
      handleFilesUpload(e.dataTransfer.files);
    }
  };

  document.getElementById("searchInput").oninput = (e) => {
    state.searchQuery = e.target.value;
    render();
  };

  document.getElementById("btnClearSearch").onclick = () => {
    state.searchQuery = "";
    document.getElementById("searchInput").value = "";
    render();
  };
}

(async function start() {
  db = await openDB();
  loadMeta();
  initEvents();
  await render();
})();