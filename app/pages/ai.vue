<script setup lang="ts">
import type {
  AiDetection,
  AiTreeMeasurement,
  ClassOrder,
  ModelVersion,
} from "~/composables/useOnnxDetector";
import type {
  InteractionMode,
  Point2D,
  ReferenceCalibration,
} from "~/types/measurement";

const {
  activeVersion: activeModelVersion,
  status: onnxStatus,
  errorMessage: onnxError,
  activeBackend,
  changeModelVersion,
  resetSession: resetOnnxSession,
  loadModel,
  detectImage,
} = useOnnxDetector();

const fileInputRef = ref<HTMLInputElement | null>(null);
const videoRef = ref<HTMLVideoElement | null>(null);
const displayCanvasRef = ref<HTMLCanvasElement | null>(null);

let sourceCanvas: HTMLCanvasElement | null = null;
let activeStream: MediaStream | null = null;

const isCameraOpen = ref(false);
const hasImage = ref(false);
const isAnalyzing = ref(false);
const feedback = ref("");
const feedbackType = ref<"info" | "warning">("info");

const referenceHeightCm = ref(100);
const confidenceThreshold = ref(0.3);
const classOrder = ref<ClassOrder>("bibit-ajir");
const mode = ref<InteractionMode>("calibrate");

const manualCalibration = ref<ReferenceCalibration | null>(null);
const ajirDetections = ref<AiDetection[]>([]);
const measurements = ref<AiTreeMeasurement[]>([]);

// Manual drag state
const isDragging = ref(false);
const dragStart = ref<Point2D | null>(null);
const dragCurrent = ref<Point2D | null>(null);

const averageHeightCm = computed(() => {
  if (measurements.value.length === 0) return null;
  const sum = measurements.value.reduce((acc, item) => acc + item.heightCm, 0);
  return (sum / measurements.value.length).toFixed(1);
});

const onnxBadgeText = computed(() => {
  if (onnxStatus.value === "ready") {
    return activeBackend.value
      ? `ONNX Siap (${activeBackend.value})`
      : "ONNX Siap";
  }
  if (onnxStatus.value === "loading") return "Memuat Model ONNX...";
  if (onnxStatus.value === "error") return "Model ONNX Belum Siap";
  return "ONNX Belum Dimuat";
});

function setFeedback(text: string, type: "info" | "warning" = "info") {
  feedback.value = text;
  feedbackType.value = type;
}

onMounted(() => {
  loadModel().catch((err: any) => {
    setFeedback(
      err?.message ||
        "Model /models/seedling-detector.onnx belum ditemukan. Anda tetap dapat memakai mode manual.",
      "warning",
    );
  });
});

const updateModel = async (version: ModelVersion) => {
  try {
    setFeedback(`Memuat model ${version.toUpperCase()}...`);
    await changeModelVersion(version);
    ajirDetections.value = [];
    measurements.value = measurements.value.filter((item) => item.source === "manual");
    renderCanvas();
    setFeedback(`Model ${version.toUpperCase()} siap digunakan.`);
  } catch (err: any) {
    setFeedback(
      err?.message ||
        `Gagal memuat model ${version.toUpperCase()}. Anda tetap dapat memakai mode manual.`,
      "warning",
    );
  }
};

const handleResetOnnxSession = async () => {
  await resetOnnxSession();
  ajirDetections.value = [];
  measurements.value = measurements.value.filter((item) => item.source === "manual");
  renderCanvas();
  setFeedback("Session model ONNX di-reset. Memuat ulang model...");
  try {
    await loadModel();
    setFeedback(`Model ${activeModelVersion.value.toUpperCase()} siap digunakan.`);
  } catch (err: any) {
    setFeedback(err?.message || "Gagal memuat ulang model ONNX.", "warning");
  }
};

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
    setFeedback('Arahkan kamera ke bibit & ajir, lalu tekan "Ambil Foto".');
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
    'Foto berhasil diambil. Klik "Deteksi AI (ONNX)" untuk menganalisis.',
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
      'Foto dimuat. Klik "Deteksi AI (ONNX)" untuk mendeteksi bibit dan ajir.',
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
  manualCalibration.value = null;
  ajirDetections.value = [];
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
  ctx.font = "bold 15px system-ui, -apple-system, sans-serif";
  const paddingX = 8;
  const textWidth = ctx.measureText(text).width;
  const boxWidth = textWidth + paddingX * 2;
  const boxHeight = 24;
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

  // Draw detected ajir boxes (amber dashed)
  for (const ajir of ajirDetections.value) {
    ctx.save();
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(ajir.box.x, ajir.box.y, ajir.box.width, ajir.box.height);
    ctx.restore();
    drawLabel(
      ctx,
      `Ajir ${Math.round(ajir.confidence * 100)}%`,
      ajir.box.x,
      ajir.box.y,
      "#c96a0b",
    );
  }

  // Draw manual calibration line if present
  if (manualCalibration.value?.start && manualCalibration.value?.end) {
    drawMeasureLine(
      ctx,
      manualCalibration.value.start,
      manualCalibration.value.end,
      "#d97706",
      `Patokan Manual ${manualCalibration.value.heightCm} cm`,
    );
  }

  // Draw seedlings + subtle connector to their matched ajir
  for (const item of measurements.value) {
    if (item.box) {
      if (item.matchedAjirBox) {
        ctx.save();
        ctx.strokeStyle = "rgba(217, 119, 6, 0.7)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(
          item.box.x + item.box.width / 2,
          item.box.y + item.box.height / 2,
        );
        ctx.lineTo(
          item.matchedAjirBox.x + item.matchedAjirBox.width / 2,
          item.matchedAjirBox.y + item.matchedAjirBox.height / 2,
        );
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = "#1f8a4c";
      ctx.lineWidth = 4;
      ctx.strokeRect(item.box.x, item.box.y, item.box.width, item.box.height);
      ctx.restore();

      const confSuffix = item.confidence
        ? ` (${Math.round(item.confidence * 100)}%)`
        : "";
      drawLabel(
        ctx,
        `${item.label}: ${item.heightCm} cm${confSuffix}`,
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

  // Active manual drag preview
  if (isDragging.value && dragStart.value && dragCurrent.value) {
    const color = mode.value === "calibrate" ? "#d97706" : "#1f8a4c";
    const label = mode.value === "calibrate" ? "Garis Patokan" : "Ukur Bibit";
    drawMeasureLine(ctx, dragStart.value, dragCurrent.value, color, label);
  }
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

  if (mode.value === "measure" && !manualCalibration.value) {
    setFeedback(
      "Buat kalibrasi patokan manual terlebih dahulu sebelum mengukur manual.",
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
    manualCalibration.value = {
      heightCm,
      pixelHeight,
      pxPerCm: pixelHeight / heightCm,
      source: "manual",
      start,
      end,
    };
    measurements.value = measurements.value.map((item) =>
      item.source === "manual"
        ? {
            ...item,
            localPxPerCm: manualCalibration.value!.pxPerCm,
            heightCm: Number(
              (item.pixelHeight / manualCalibration.value!.pxPerCm).toFixed(1),
            ),
          }
        : item,
    );
    mode.value = "measure";
    setFeedback(
      `Kalibrasi manual selesai (${manualCalibration.value.pxPerCm.toFixed(2)} px/cm). Tarik garis pada bibit atau jalankan Deteksi AI.`,
    );
  } else if (manualCalibration.value) {
    const nextNum = measurements.value.length + 1;
    measurements.value.push({
      id: Date.now() + nextNum,
      label: `Bibit #${nextNum}`,
      pixelHeight,
      heightCm: Number(
        (pixelHeight / manualCalibration.value.pxPerCm).toFixed(1),
      ),
      localPxPerCm: manualCalibration.value.pxPerCm,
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

async function runAiDetection() {
  if (!sourceCanvas) return;
  isAnalyzing.value = true;

  try {
    const refCm = Math.max(1, Number(referenceHeightCm.value) || 100);
    const result = await detectImage(sourceCanvas, {
      referenceHeightCm: refCm,
      confidenceThreshold: confidenceThreshold.value,
      classOrder: classOrder.value,
      manualPxPerCm: manualCalibration.value?.pxPerCm ?? null,
    });

    ajirDetections.value = result.ajirDetections;
    measurements.value = result.measurements;
    setFeedback(
      result.message,
      result.measurements.length > 0 ? "info" : "warning",
    );
    renderCanvas();
  } catch (err: any) {
    setFeedback(err?.message || "Deteksi AI ONNX gagal.", "warning");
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
  manualCalibration.value = null;
  ajirDetections.value = [];
  measurements.value = [];
  mode.value = "calibrate";
  setFeedback("");
}
</script>

<template>
  <main class="app-shell">
    <header class="app-header">
      <div>
        <h1 class="app-title">Monitor Tinggi Bibit (AI)</h1>
        <p class="app-subtitle">
          Deteksi objek bibit &amp; ajir otomatis menggunakan ONNX Runtime Web
        </p>

        <div class="stage-toolbar" style="margin-top: 10px; margin-bottom: 0">
          <button
            type="button"
            :disabled="onnxStatus === 'loading'"
            :class="['btn btn-sm', { 'btn-primary': activeModelVersion === 'v1' }]"
            @click="updateModel('v1')"
          >
            Model V1
          </button>
          <button
            type="button"
            :disabled="onnxStatus === 'loading'"
            :class="['btn btn-sm', { 'btn-primary': activeModelVersion === 'v2' }]"
            @click="updateModel('v2')"
          >
            Model V2
          </button>
          <button
            type="button"
            :disabled="onnxStatus === 'loading'"
            :class="['btn btn-sm', { 'btn-primary': activeModelVersion === 'v3' }]"
            @click="updateModel('v3')"
          >
            Model V3
          </button>
          <button
            type="button"
            :disabled="onnxStatus === 'loading'"
            class="btn btn-sm"
            @click="handleResetOnnxSession"
          >
            Reset Session Model
          </button>
        </div>
      </div>
      <div
        class="status-badge"
        :class="{
          'status-badge--ready': onnxStatus === 'ready',
          'status-badge--loading': onnxStatus === 'loading',
          'status-badge--error': onnxStatus === 'error',
        }"
      >
        {{ onnxBadgeText }}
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
            Ambil atau pilih foto lapangan. Model ONNX akan mendeteksi bibit dan
            mencocokkannya dengan ajir terdekat.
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
        <p
          v-else-if="onnxError"
          class="feedback-banner feedback-banner--warning"
        >
          {{ onnxError }}
        </p>

        <p class="helper-text">
          Setiap bibit yang terdeteksi otomatis dihitung memakai skala ajir
          terdekat (garis putus-putus), sehingga tetap akurat untuk bibit depan
          maupun belakang.
        </p>
      </div>

      <!-- Right: AI Controls & Results -->
      <aside class="sidebar-stack">
        <div class="card">
          <h2 class="card-title">Pengaturan Model &amp; Ajir</h2>

          <div class="field-row">
            <div class="field-group">
              <label for="ai-ref-height">Tinggi Ajir (cm)</label>
              <input
                id="ai-ref-height"
                v-model.number="referenceHeightCm"
                type="number"
                min="10"
                max="500"
                step="1"
                class="input"
              />
            </div>
            <div class="field-group">
              <label for="class-order">Urutan Class Model</label>
              <select id="class-order" v-model="classOrder" class="input">
                <option value="bibit-ajir">0: Bibit, 1: Ajir</option>
                <option value="ajir-bibit">0: Ajir, 1: Bibit</option>
              </select>
            </div>
          </div>

          <div class="field-group">
            <label for="conf-threshold">
              Confidence Threshold: {{ Math.round(confidenceThreshold * 100) }}%
            </label>
            <input
              id="conf-threshold"
              v-model.number="confidenceThreshold"
              type="range"
              min="0.1"
              max="0.9"
              step="0.05"
              class="range-input"
            />
          </div>

          <button
            type="button"
            class="btn btn-primary btn-full"
            :disabled="!hasImage || isAnalyzing"
            @click="runAiDetection"
          >
            {{ isAnalyzing ? "Mendeteksi..." : "Deteksi AI (ONNX)" }}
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
          <h2 class="card-title">Hasil Deteksi AI (Session)</h2>

          <div class="summary-grid">
            <div class="summary-tile">
              <div class="summary-label">Rata-rata Tinggi</div>
              <div class="summary-value">
                {{ averageHeightCm !== null ? `${averageHeightCm} cm` : "-" }}
              </div>
            </div>
            <div class="summary-tile">
              <div class="summary-label">Bibit / Ajir</div>
              <div class="summary-value">
                {{ measurements.length }} / {{ ajirDetections.length }}
              </div>
            </div>
          </div>

          <div v-if="manualCalibration" class="calibration-info">
            Kalibrasi manual aktif:
            <strong>{{ manualCalibration.pxPerCm.toFixed(2) }} px/cm</strong>
            (patokan {{ manualCalibration.heightCm }} cm)
          </div>

          <ul v-if="measurements.length > 0" class="result-list">
            <li v-for="item in measurements" :key="item.id" class="result-item">
              <div>
                <div class="result-item-name">{{ item.label }}</div>
                <div class="result-item-meta">
                  <template v-if="item.source === 'ai'">
                    AI
                    {{
                      item.confidence
                        ? `${Math.round(item.confidence * 100)}%`
                        : ""
                    }}
                    &bull; {{ item.localPxPerCm.toFixed(2) }} px/cm
                  </template>
                  <template v-else> Ukur manual </template>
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
            Belum ada bibit terukur. Letakkan
            <code>seedling-detector.onnx</code> di <code>public/models/</code>,
            muat foto, lalu klik Deteksi AI.
          </p>
        </div>
      </aside>
    </section>
  </main>
</template>
