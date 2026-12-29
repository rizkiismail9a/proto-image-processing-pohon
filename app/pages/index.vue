<script setup lang="ts">
import type {
  InteractionMode,
  MarkerColor,
  Point2D,
  ReferenceCalibration,
  TreeMeasurement,
} from "~/types/measurement";

const {
  status: cvStatus,
  errorMessage: cvError,
  loadOpenCv,
  analyzeImage,
} = useOpenCv();

const fileInputRef = ref<HTMLInputElement | null>(null);
const videoRef = ref<HTMLVideoElement | null>(null);
const displayCanvasRef = ref<HTMLCanvasElement | null>(null);

// Offscreen canvas holding the unmodified photo for OpenCV processing & clean redraws
let sourceCanvas: HTMLCanvasElement | null = null;
let activeStream: MediaStream | null = null;

const isCameraOpen = ref(false);
const hasImage = ref(false);
const isAnalyzing = ref(false);
const feedback = ref("");
const feedbackType = ref<"info" | "warning">("info");

const referenceHeightCm = ref(100);
const markerColor = ref<MarkerColor>("red");
const mode = ref<InteractionMode>("calibrate");

const calibration = ref<ReferenceCalibration | null>(null);
const measurements = ref<TreeMeasurement[]>([]);

// Manual drag state
const isDragging = ref(false);
const dragStart = ref<Point2D | null>(null);
const dragCurrent = ref<Point2D | null>(null);

const averageHeightCm = computed(() => {
  if (measurements.value.length === 0) return null;
  const sum = measurements.value.reduce((acc, item) => acc + item.heightCm, 0);
  return (sum / measurements.value.length).toFixed(1);
});

const cvBadgeText = computed(() => {
  if (cvStatus.value === "ready") return "OpenCV.js Siap";
  if (cvStatus.value === "loading") return "Memuat OpenCV.js...";
  if (cvStatus.value === "error") return "OpenCV.js Gagal Dimuat";
  return "OpenCV.js Belum Dimuat";
});

function setFeedback(text: string, type: "info" | "warning" = "info") {
  feedback.value = text;
  feedbackType.value = type;
}

onMounted(() => {
  loadOpenCv().catch(() => {
    setFeedback(
      "OpenCV.js tidak dapat dimuat. Anda tetap bisa memakai mode Kalibrasi & Ukur Manual.",
      "warning",
    );
  });
});

onBeforeUnmount(() => {
  stopCamera();
});

function stopCamera() {
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
    activeStream = null;
  }
  isCameraOpen.value = false;
}

async function openCamera() {
  stopCamera();
  if (!navigator.mediaDevices?.getUserMedia) {
    setFeedback(
      'Browser tidak mendukung akses kamera langsung. Gunakan tombol "Pilih Foto".',
      "warning",
    );
    return;
  }

  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    isCameraOpen.value = true;
    await nextTick();
    if (videoRef.value) {
      videoRef.value.srcObject = activeStream;
      await videoRef.value.play();
    }
    setFeedback(
      'Arahkan kamera ke patokan dan bibit jati, lalu tekan "Ambil Foto".',
    );
  } catch {
    isCameraOpen.value = false;
    setFeedback(
      'Izin kamera ditolak atau tidak tersedia. Gunakan tombol "Pilih Foto".',
      "warning",
    );
  }
}

function captureFromCamera() {
  const video = videoRef.value;
  if (!video || !video.videoWidth || !video.videoHeight) return;

  loadImageOntoCanvas(video, video.videoWidth, video.videoHeight);
  stopCamera();
  setFeedback(
    'Foto berhasil diambil. Klik "Analisis Otomatis" atau tarik garis kalibrasi manual.',
  );
}

function triggerFilePicker() {
  fileInputRef.value?.click();
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  stopCamera();
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    loadImageOntoCanvas(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(objectUrl);
    setFeedback(
      'Foto dimuat. Klik "Analisis Otomatis" atau tarik garis pada patokan untuk kalibrasi.',
    );
  };
  img.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    setFeedback("File gambar tidak dapat dibaca.", "warning");
  };
  img.src = objectUrl;
  input.value = "";
}

function loadImageOntoCanvas(
  source: HTMLImageElement | HTMLVideoElement,
  naturalWidth: number,
  naturalHeight: number,
) {
  const maxWidth = 1280;
  const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const width = Math.round(naturalWidth * scale);
  const height = Math.round(naturalHeight * scale);

  sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sctx = sourceCanvas.getContext("2d");
  if (sctx) {
    sctx.drawImage(source, 0, 0, width, height);
  }

  hasImage.value = true;
  calibration.value = null;
  measurements.value = [];
  mode.value = "calibrate";

  nextTick(() => {
    renderCanvas();
  });
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bgColor: string,
) {
  ctx.save();
  ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
  const paddingX = 8;
  const textWidth = ctx.measureText(text).width;
  const boxWidth = textWidth + paddingX * 2;
  const boxHeight = 26;
  const drawX = Math.max(4, Math.min(x, ctx.canvas.width - boxWidth - 4));
  const drawY = Math.max(4, y - boxHeight - 4);

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(drawX, drawY, boxWidth, boxHeight, 6);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, drawX + paddingX, drawY + boxHeight / 2);
  ctx.restore();
}

function renderCanvas() {
  const canvas = displayCanvasRef.value;
  if (!canvas || !sourceCanvas) return;

  if (
    canvas.width !== sourceCanvas.width ||
    canvas.height !== sourceCanvas.height
  ) {
    canvas.width = sourceCanvas.width;
    canvas.height = sourceCanvas.height;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sourceCanvas, 0, 0);

  // Draw reference calibration
  if (calibration.value) {
    const cal = calibration.value;
    if (cal.box) {
      ctx.save();
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(cal.box.x, cal.box.y, cal.box.width, cal.box.height);
      ctx.restore();
      drawLabel(
        ctx,
        `Patokan ${cal.heightCm} cm`,
        cal.box.x,
        cal.box.y,
        "#c96a0b",
      );
    } else if (cal.start && cal.end) {
      drawMeasureLine(
        ctx,
        cal.start,
        cal.end,
        "#d97706",
        `Patokan ${cal.heightCm} cm`,
      );
    }
  }

  // Draw tree measurements
  for (const item of measurements.value) {
    if (item.box) {
      ctx.save();
      ctx.strokeStyle = "#1f8a4c";
      ctx.lineWidth = 4;
      ctx.strokeRect(item.box.x, item.box.y, item.box.width, item.box.height);
      ctx.restore();
      drawLabel(
        ctx,
        `${item.label}: ${item.heightCm} cm`,
        item.box.x,
        item.box.y,
        "#1f5c3a",
      );
    } else if (item.start && item.end) {
      drawMeasureLine(
        ctx,
        item.start,
        item.end,
        "#1f8a4c",
        `${item.label}: ${item.heightCm} cm`,
      );
    }
  }

  // Draw active drag preview
  if (isDragging.value && dragStart.value && dragCurrent.value) {
    const color = mode.value === "calibrate" ? "#d97706" : "#1f8a4c";
    const label = mode.value === "calibrate" ? "Garis Patokan" : "Ukur Bibit";
    drawMeasureLine(ctx, dragStart.value, dragCurrent.value, color, label);
  }
}

function drawMeasureLine(
  ctx: CanvasRenderingContext2D,
  start: Point2D,
  end: Point2D,
  color: string,
  label: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();

  ctx.fillStyle = color;
  for (const pt of [start, end]) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  drawLabel(
    ctx,
    label,
    Math.min(start.x, end.x),
    Math.min(start.y, end.y),
    color,
  );
}

function getCanvasPoint(event: PointerEvent): Point2D | null {
  const canvas = displayCanvasRef.value;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function onPointerDown(event: PointerEvent) {
  if (!hasImage.value) return;
  const pt = getCanvasPoint(event);
  if (!pt) return;

  if (mode.value === "measure" && !calibration.value) {
    setFeedback(
      "Kalibrasi patokan terlebih dahulu sebelum mengukur bibit.",
      "warning",
    );
    mode.value = "calibrate";
    return;
  }

  isDragging.value = true;
  dragStart.value = pt;
  dragCurrent.value = pt;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent) {
  if (!isDragging.value) return;
  const pt = getCanvasPoint(event);
  if (!pt) return;
  dragCurrent.value = pt;
  renderCanvas();
}

function onPointerUp(event: PointerEvent) {
  if (!isDragging.value || !dragStart.value || !dragCurrent.value) return;
  const end = getCanvasPoint(event) ?? dragCurrent.value;
  const start = dragStart.value;
  isDragging.value = false;
  dragStart.value = null;
  dragCurrent.value = null;

  const pixelHeight = Math.hypot(end.x - start.x, end.y - start.y);
  if (pixelHeight < 12) {
    renderCanvas();
    return;
  }

  if (mode.value === "calibrate") {
    const heightCm = Math.max(1, Number(referenceHeightCm.value) || 100);
    calibration.value = {
      heightCm,
      pixelHeight,
      pxPerCm: pixelHeight / heightCm,
      source: "manual",
      start,
      end,
    };
    // Recalculate any existing manual measurements with new calibration
    measurements.value = measurements.value.map((item) => ({
      ...item,
      heightCm: Number((item.pixelHeight / calibration!.pxPerCm).toFixed(1)),
    }));
    mode.value = "measure";
    setFeedback(
      `Kalibrasi manual selesai (${calibration.value.pxPerCm.toFixed(2)} px/cm). Sekarang tarik garis pada bibit untuk mengukur tinggi.`,
    );
  } else if (calibration.value) {
    const nextNum = measurements.value.length + 1;
    measurements.value.push({
      id: Date.now() + nextNum,
      label: `Bibit #${nextNum}`,
      pixelHeight,
      heightCm: Number((pixelHeight / calibration.value.pxPerCm).toFixed(1)),
      source: "manual",
      start,
      end,
    });
    setFeedback(
      `Bibit #${nextNum} ditambahkan (${measurements.value.at(-1)?.heightCm} cm).`,
    );
  }

  renderCanvas();
}

async function runAutoAnalysis() {
  if (!sourceCanvas) return;
  isAnalyzing.value = true;

  try {
    await loadOpenCv();
    const refCm = Math.max(1, Number(referenceHeightCm.value) || 100);
    const result = analyzeImage(sourceCanvas, {
      markerColor: markerColor.value,
      referenceHeightCm: refCm,
      existingCalibration:
        calibration.value?.source === "manual" ? calibration.value : null,
    });

    if (result.calibration) {
      calibration.value = result.calibration;
    }
    if (result.measurements.length > 0) {
      measurements.value = result.measurements;
    }
    setFeedback(
      result.message,
      result.calibration && result.measurements.length > 0 ? "info" : "warning",
    );
    renderCanvas();
  } catch (err: any) {
    setFeedback(err?.message || "Analisis OpenCV.js gagal.", "warning");
  } finally {
    isAnalyzing.value = false;
  }
}

function removeMeasurement(id: number) {
  measurements.value = measurements.value.filter((item) => item.id !== id);
  renderCanvas();
}

function resetSession() {
  stopCamera();
  sourceCanvas = null;
  hasImage.value = false;
  calibration.value = null;
  measurements.value = [];
  mode.value = "calibrate";
  setFeedback("");
}
</script>

<template>
  <main class="app-shell">
    <header class="app-header">
      <div>
        <h1 class="app-title">Monitor Tinggi Bibit Jati</h1>
        <p class="app-subtitle">
          MVP pengukuran tinggi berbasis foto, patokan referensi &amp; OpenCV.js
        </p>
      </div>
      <div
        class="status-badge"
        :class="{
          'status-badge--ready': cvStatus === 'ready',
          'status-badge--loading': cvStatus === 'loading',
          'status-badge--error': cvStatus === 'error',
        }"
      >
        {{ cvBadgeText }}
      </div>
    </header>

    <section class="workspace-grid">
      <!-- Left: Camera / Photo Canvas -->
      <div class="card">
        <div class="stage-toolbar">
          <button type="button" class="btn btn-primary" @click="openCamera">
            Buka Kamera
          </button>
          <button type="button" class="btn" @click="triggerFilePicker">
            Pilih Foto / Galeri
          </button>
          <input
            ref="fileInputRef"
            type="file"
            accept="image/*"
            class="file-input-hidden"
            @change="onFileSelected"
          />
          <button
            v-if="hasImage || isCameraOpen"
            type="button"
            class="btn btn-danger"
            @click="resetSession"
          >
            Reset
          </button>
        </div>

        <div
          class="canvas-stage"
          :class="{ 'canvas-stage--has-media': hasImage || isCameraOpen }"
        >
          <video
            v-if="isCameraOpen"
            ref="videoRef"
            class="stage-video"
            playsinline
            muted
            autoplay
          />
          <canvas
            v-else-if="hasImage"
            ref="displayCanvasRef"
            class="stage-canvas"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
          />
          <div v-else class="stage-placeholder">
            <strong>Belum ada foto</strong>
            Ambil foto barisan bibit jati beserta 1 patokan tinggi yang
            diketahui, atau pilih foto dari galeri.
          </div>
        </div>

        <div v-if="isCameraOpen" class="camera-bar">
          <button
            type="button"
            class="btn btn-accent"
            @click="captureFromCamera"
          >
            Ambil Foto
          </button>
          <button type="button" class="btn" @click="stopCamera">Batal</button>
        </div>

        <div
          v-if="feedback"
          class="feedback-banner"
          :class="{ 'feedback-banner--warning': feedbackType === 'warning' }"
        >
          {{ feedback }}
        </div>
        <p v-else-if="cvError" class="feedback-banner feedback-banner--warning">
          {{ cvError }}
        </p>

        <p class="helper-text">
          Tips: letakkan patokan berwarna mencolok sejajar dengan barisan bibit,
          lalu foto dari arah tegak lurus.
        </p>
      </div>

      <!-- Right: Calibration & Results -->
      <aside class="sidebar-stack">
        <div class="card">
          <h2 class="card-title">Pengaturan Patokan &amp; Analisis</h2>
          <div class="field-row">
            <div class="field-group">
              <label for="ref-height">Tinggi Patokan (cm)</label>
              <input
                id="ref-height"
                v-model.number="referenceHeightCm"
                type="number"
                min="10"
                max="500"
                step="1"
                class="input"
              />
            </div>
            <div class="field-group">
              <label for="marker-color">Warna Patokan</label>
              <select id="marker-color" v-model="markerColor" class="input">
                <option value="red">Merah / Oranye</option>
                <option value="blue">Biru</option>
                <option value="yellow">Kuning</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            class="btn btn-primary btn-full"
            :disabled="!hasImage || isAnalyzing"
            @click="runAutoAnalysis"
          >
            {{
              isAnalyzing ? "Menganalisis..." : "Analisis Otomatis (OpenCV.js)"
            }}
          </button>

          <p class="helper-text" style="margin-top: 12px">
            Mode gambar manual di atas foto (untuk koreksi atau fallback):
          </p>
          <div class="mode-toggle">
            <button
              type="button"
              class="mode-btn"
              :class="{ 'mode-btn--calibrate': mode === 'calibrate' }"
              :disabled="!hasImage"
              @click="mode = 'calibrate'"
            >
              Kalibrasi Patokan
            </button>
            <button
              type="button"
              class="mode-btn"
              :class="{ 'mode-btn--measure': mode === 'measure' }"
              :disabled="!hasImage"
              @click="mode = 'measure'"
            >
              Ukur Bibit
            </button>
          </div>
        </div>

        <div class="card">
          <h2 class="card-title">Hasil Pengukuran (Session)</h2>

          <div class="summary-grid">
            <div class="summary-tile">
              <div class="summary-label">Rata-rata Tinggi</div>
              <div class="summary-value">
                {{ averageHeightCm !== null ? `${averageHeightCm} cm` : "-" }}
              </div>
            </div>
            <div class="summary-tile">
              <div class="summary-label">Jumlah Bibit</div>
              <div class="summary-value">{{ measurements.length }}</div>
            </div>
          </div>

          <div v-if="calibration" class="calibration-info">
            Skala aktif:
            <strong>{{ calibration.pxPerCm.toFixed(2) }} px/cm</strong> ({{
              calibration.source === "auto" ? "otomatis" : "manual"
            }}
            &bull; patokan {{ calibration.heightCm }} cm)
          </div>

          <ul v-if="measurements.length > 0" class="result-list">
            <li v-for="item in measurements" :key="item.id" class="result-item">
              <div>
                <div class="result-item-name">{{ item.label }}</div>
                <div class="result-item-meta">
                  {{
                    item.source === "auto" ? "Deteksi otomatis" : "Ukur manual"
                  }}
                </div>
              </div>
              <div class="result-item-right">
                <span class="result-height">{{ item.heightCm }} cm</span>
                <button
                  type="button"
                  class="btn btn-sm btn-danger"
                  aria-label="Hapus pengukuran"
                  @click="removeMeasurement(item.id)"
                >
                  Hapus
                </button>
              </div>
            </li>
          </ul>
          <p v-else class="empty-results">
            Belum ada bibit yang diukur. Ambil foto lalu jalankan analisis
            otomatis atau tarik garis manual pada bibit.
          </p>
        </div>
      </aside>
    </section>
  </main>
</template>
