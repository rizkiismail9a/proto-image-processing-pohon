import type {
  BoundingBox,
  MarkerColor,
  ReferenceCalibration,
  TreeMeasurement,
} from "~/types/measurement";

declare global {
  interface Window {
    cv?: any;
  }
}

const OPENCV_CDN_URL = "https://docs.opencv.org/4.10.0/opencv.js";

let loadPromise: Promise<void> | null = null;

export function useOpenCv() {
  const status = useState<"idle" | "loading" | "ready" | "error">(
    "opencv-status",
    () => "idle",
  );
  const errorMessage = useState<string>("opencv-error", () => "");

  function loadOpenCv(): Promise<void> {
    if (!import.meta.client) {
      return Promise.reject(new Error("OpenCV.js hanya berjalan di browser."));
    }

    if (window.cv && typeof window.cv.Mat === "function") {
      status.value = "ready";
      return Promise.resolve();
    }

    if (loadPromise) {
      return loadPromise;
    }

    status.value = "loading";
    errorMessage.value = "";

    loadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${OPENCV_CDN_URL}"]`,
      );

      const waitForRuntime = () => {
        let attempts = 0;
        const maxAttempts = 300; // 30 detik timeout

        const finishReady = (cvInstance: any) => {
          window.cv = cvInstance;
          status.value = "ready";
          // Jangan resolve(cvInstance) karena objek cv memiliki .then()
          // yang dapat memicu infinite microtask loop pada Promise.
          resolve();
        };

        const failTimeout = () => {
          status.value = "error";
          errorMessage.value =
            "Timeout saat inisialisasi OpenCV.js. Coba muat ulang halaman atau gunakan mode manual.";
          loadPromise = null;
          reject(new Error(errorMessage.value));
        };

        const check = () => {
          attempts += 1;
          const cv = window.cv;

          if (cv && typeof cv.Mat === "function") {
            finishReady(cv);
            return;
          }

          // OpenCV.js 4.x (Emscripten) memiliki method .then(), namun bukan native Promise
          // sehingga tidak memiliki .catch()
          if (cv && typeof cv.then === "function") {
            let settled = false;
            const timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                failTimeout();
              }
            }, 30000);

            cv.then((resolvedCv: any) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              const target = resolvedCv ?? window.cv;
              if (target && typeof target.Mat === "function") {
                finishReady(target);
              } else {
                failTimeout();
              }
            });
            return;
          }

          if (cv && "onRuntimeInitialized" in cv) {
            const prev = cv.onRuntimeInitialized;
            cv.onRuntimeInitialized = () => {
              if (typeof prev === "function") prev();
              if (window.cv && typeof window.cv.Mat === "function") {
                finishReady(window.cv);
              }
            };
          }

          if (attempts >= maxAttempts) {
            failTimeout();
            return;
          }

          setTimeout(check, 100);
        };
        check();
      };

      if (existing) {
        waitForRuntime();
        return;
      }

      const script = document.createElement("script");
      script.src = OPENCV_CDN_URL;
      script.async = true;
      script.onload = () => waitForRuntime();
      script.onerror = () => {
        status.value = "error";
        errorMessage.value =
          "Gagal memuat OpenCV.js dari CDN. Periksa koneksi internet, atau gunakan mode kalibrasi/ukur manual.";
        loadPromise = null;
        reject(new Error(errorMessage.value));
      };
      document.head.appendChild(script);
    });

    return loadPromise;
  }

  function findLargestBox(
    cv: any,
    mask: any,
    minArea: number,
    minHeight: number,
  ): BoundingBox | null {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    let best: BoundingBox | null = null;
    let bestArea = 0;

    try {
      cv.findContours(
        mask,
        contours,
        hierarchy,
        cv.RETR_EXTERNAL,
        cv.CHAIN_APPROX_SIMPLE,
      );
      for (let i = 0; i < contours.size(); i++) {
        const contour = contours.get(i);
        const area = cv.contourArea(contour);
        const rect = cv.boundingRect(contour);
        contour.delete();

        if (area >= minArea && rect.height >= minHeight && area > bestArea) {
          bestArea = area;
          best = {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
        }
      }
    } finally {
      contours.delete();
      hierarchy.delete();
    }

    return best;
  }

  function boxIoU(a: BoundingBox, b: BoundingBox): number {
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.width, b.x + b.width);
    const y2 = Math.min(a.y + a.height, b.y + b.height);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const union = a.width * a.height + b.width * b.height - intersection;
    return union > 0 ? intersection / union : 0;
  }

  function overlapsMarker(
    box: BoundingBox,
    marker: BoundingBox | null,
  ): boolean {
    if (!marker) return false;
    return boxIoU(box, marker) > 0.2;
  }

  function createMarkerMask(cv: any, hsv: any, color: MarkerColor) {
    const mask = new cv.Mat();

    if (color === "red") {
      const lower1 = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [0, 110, 70, 0],
      );
      const upper1 = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [12, 255, 255, 255],
      );
      const lower2 = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [168, 110, 70, 0],
      );
      const upper2 = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [180, 255, 255, 255],
      );
      const mask1 = new cv.Mat();
      const mask2 = new cv.Mat();

      cv.inRange(hsv, lower1, upper1, mask1);
      cv.inRange(hsv, lower2, upper2, mask2);
      cv.bitwise_or(mask1, mask2, mask);

      lower1.delete();
      upper1.delete();
      lower2.delete();
      upper2.delete();
      mask1.delete();
      mask2.delete();
    } else if (color === "blue") {
      const lower = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [95, 110, 60, 0],
      );
      const upper = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [130, 255, 255, 255],
      );
      cv.inRange(hsv, lower, upper, mask);
      lower.delete();
      upper.delete();
    } else {
      // yellow
      const lower = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [20, 110, 80, 0],
      );
      const upper = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [35, 255, 255, 255],
      );
      cv.inRange(hsv, lower, upper, mask);
      lower.delete();
      upper.delete();
    }

    return mask;
  }

  function analyzeImage(
    sourceCanvas: HTMLCanvasElement,
    options: {
      markerColor: MarkerColor;
      referenceHeightCm: number;
      existingCalibration: ReferenceCalibration | null;
    },
  ): {
    calibration: ReferenceCalibration | null;
    measurements: TreeMeasurement[];
    message: string;
  } {
    const cv = window.cv;
    if (!cv || typeof cv.Mat !== "function") {
      throw new Error("OpenCV.js belum siap.");
    }

    const src = cv.imread(sourceCanvas);
    const rgb = new cv.Mat();
    const hsv = new cv.Mat();
    const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
    const greenKernel = cv.getStructuringElement(
      cv.MORPH_RECT,
      new cv.Size(7, 11),
    );

    try {
      cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
      cv.cvtColor(rgb, hsv, cv.COLOR_RGB2HSV);

      const imageArea = sourceCanvas.width * sourceCanvas.height;
      let calibration = options.existingCalibration;

      // 1. Detect reference marker stick if no manual calibration exists
      let markerBox: BoundingBox | null = calibration?.box ?? null;
      if (!calibration || calibration.source === "auto") {
        const markerMask = createMarkerMask(cv, hsv, options.markerColor);
        cv.morphologyEx(markerMask, markerMask, cv.MORPH_OPEN, kernel);
        cv.morphologyEx(markerMask, markerMask, cv.MORPH_CLOSE, kernel);

        const detectedMarker = findLargestBox(
          cv,
          markerMask,
          Math.max(400, imageArea * 0.0012),
          Math.max(30, sourceCanvas.height * 0.06),
        );
        markerMask.delete();

        if (detectedMarker) {
          markerBox = detectedMarker;
          calibration = {
            heightCm: options.referenceHeightCm,
            pixelHeight: detectedMarker.height,
            pxPerCm: detectedMarker.height / options.referenceHeightCm,
            source: "auto",
            box: detectedMarker,
          };
        }
      }

      if (!calibration) {
        return {
          calibration: null,
          measurements: [],
          message:
            'Patokan berwarna belum terdeteksi. Coba ganti warna patokan, pastikan pencahayaan cukup, atau klik "Kalibrasi Manual" lalu tarik garis pada patokan.',
        };
      }

      // 2. Detect green foliage (young teak seedlings)
      const lowerGreen = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [32, 45, 35, 0],
      );
      const upperGreen = new cv.Mat(
        hsv.rows,
        hsv.cols,
        hsv.type(),
        [90, 255, 255, 255],
      );
      const greenMask = new cv.Mat();
      cv.inRange(hsv, lowerGreen, upperGreen, greenMask);
      lowerGreen.delete();
      upperGreen.delete();

      cv.morphologyEx(greenMask, greenMask, cv.MORPH_OPEN, kernel);
      cv.morphologyEx(greenMask, greenMask, cv.MORPH_CLOSE, greenKernel);

      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      const candidates: BoundingBox[] = [];

      try {
        cv.findContours(
          greenMask,
          contours,
          hierarchy,
          cv.RETR_EXTERNAL,
          cv.CHAIN_APPROX_SIMPLE,
        );
        const minTreeArea = Math.max(700, imageArea * 0.0025);
        const minTreeHeight = Math.max(25, sourceCanvas.height * 0.05);

        for (let i = 0; i < contours.size(); i++) {
          const contour = contours.get(i);
          const area = cv.contourArea(contour);
          const rect = cv.boundingRect(contour);
          contour.delete();

          if (area < minTreeArea || rect.height < minTreeHeight) continue;
          const box: BoundingBox = {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
          if (overlapsMarker(box, markerBox)) continue;
          candidates.push(box);
        }
      } finally {
        contours.delete();
        hierarchy.delete();
        greenMask.delete();
      }

      // Sort left-to-right so seedlings are numbered naturally
      candidates.sort((a, b) => a.x - b.x);

      const measurements: TreeMeasurement[] = candidates
        .slice(0, 12)
        .map((box, index) => ({
          id: Date.now() + index,
          label: `Bibit #${index + 1}`,
          pixelHeight: box.height,
          heightCm: Number((box.height / calibration!.pxPerCm).toFixed(1)),
          source: "auto",
          box,
        }));

      const message =
        measurements.length > 0
          ? `Terdeteksi ${measurements.length} bibit menggunakan kalibrasi ${calibration.source === "auto" ? "otomatis" : "manual"}.`
          : 'Patokan terkalibrasi, tetapi bibit belum terdeteksi otomatis. Anda dapat menggunakan mode "Ukur Manual" untuk menarik garis dari pangkal ke pucuk bibit.';

      return {
        calibration,
        measurements,
        message,
      };
    } finally {
      src.delete();
      rgb.delete();
      hsv.delete();
      kernel.delete();
      greenKernel.delete();
    }
  }

  return {
    status,
    errorMessage,
    loadOpenCv,
    analyzeImage,
  };
}
