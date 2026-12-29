import type { BoundingBox, Point2D } from '~/types/measurement'

export type ClassOrder = 'bibit-ajir' | 'ajir-bibit'

export interface AiDetection {
  box: BoundingBox
  confidence: number
  classId: number
  role: 'bibit' | 'ajir'
}

export interface AiTreeMeasurement {
  id: number
  label: string
  heightCm: number
  pixelHeight: number
  confidence?: number
  matchedAjirBox?: BoundingBox
  localPxPerCm: number
  source: 'ai' | 'manual'
  box?: BoundingBox
  start?: Point2D
  end?: Point2D
}

interface RawDetection {
  x1: number
  y1: number
  x2: number
  y2: number
  score: number
  classId: number
}

const MODEL_PATH = '/models/seedling-detector.onnx'
const DEFAULT_INPUT_SIZE = 640

let sessionPromise: Promise<any> | null = null
let cachedSession: any = null

export function useOnnxDetector() {
  const status = useState<'idle' | 'loading' | 'ready' | 'error'>('onnx-status', () => 'idle')
  const errorMessage = useState<string>('onnx-error', () => '')
  const activeBackend = useState<string>('onnx-backend', () => '')

  async function loadModel(): Promise<any> {
    if (!import.meta.client) {
      throw new Error('ONNX Runtime Web hanya berjalan di browser.')
    }

    if (cachedSession) {
      status.value = 'ready'
      return cachedSession
    }

    if (sessionPromise) {
      return sessionPromise
    }

    status.value = 'loading'
    errorMessage.value = ''

    sessionPromise = (async () => {
      try {
        const ort = await import('onnxruntime-web')
        const ortVersion = ort.env.versions?.web || '1.31.1'
        ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`

        const headCheck = await fetch(MODEL_PATH, { method: 'HEAD' })
        if (!headCheck.ok) {
          throw new Error(
            `File model belum ditemukan di ${MODEL_PATH}. Letakkan seedling-detector.onnx ke folder public/models/.`,
          )
        }

        let session: any
        try {
          session = await ort.InferenceSession.create(MODEL_PATH, {
            executionProviders: ['webgpu', 'wasm'],
          })
          activeBackend.value = 'WebGPU / WASM'
        } catch {
          session = await ort.InferenceSession.create(MODEL_PATH, {
            executionProviders: ['wasm'],
          })
          activeBackend.value = 'WASM'
        }

        cachedSession = session
        status.value = 'ready'
        return session
      } catch (err: any) {
        status.value = 'error'
        errorMessage.value = err?.message || 'Gagal memuat model ONNX.'
        sessionPromise = null
        throw err
      }
    })()

    return sessionPromise
  }

  function boxIoU(a: RawDetection, b: RawDetection): number {
    const x1 = Math.max(a.x1, b.x1)
    const y1 = Math.max(a.y1, b.y1)
    const x2 = Math.min(a.x2, b.x2)
    const y2 = Math.min(a.y2, b.y2)
    const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
    const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1)
    const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1)
    const union = areaA + areaB - inter
    return union > 0 ? inter / union : 0
  }

  function applyNms(detections: RawDetection[], iouThreshold: number): RawDetection[] {
    const sorted = [...detections].sort((a, b) => b.score - a.score)
    const kept: RawDetection[] = []

    for (const det of sorted) {
      const overlaps = kept.some((existing) => existing.classId === det.classId && boxIoU(existing, det) > iouThreshold)
      if (!overlaps) {
        kept.push(det)
      }
    }

    return kept
  }

  function preprocessLetterbox(sourceCanvas: HTMLCanvasElement, inputSize: number) {
    const srcW = sourceCanvas.width
    const srcH = sourceCanvas.height
    const scale = Math.min(inputSize / srcW, inputSize / srcH)
    const newW = Math.round(srcW * scale)
    const newH = Math.round(srcH * scale)
    const padX = Math.floor((inputSize - newW) / 2)
    const padY = Math.floor((inputSize - newH) / 2)

    const prepCanvas = document.createElement('canvas')
    prepCanvas.width = inputSize
    prepCanvas.height = inputSize
    const ctx = prepCanvas.getContext('2d')!
    ctx.fillStyle = '#727272'
    ctx.fillRect(0, 0, inputSize, inputSize)
    ctx.drawImage(sourceCanvas, 0, 0, srcW, srcH, padX, padY, newW, newH)

    const imageData = ctx.getImageData(0, 0, inputSize, inputSize).data
    const pixelCount = inputSize * inputSize
    const floatData = new Float32Array(3 * pixelCount)

    for (let i = 0; i < pixelCount; i++) {
      const offset = i * 4
      floatData[i] = imageData[offset] / 255
      floatData[pixelCount + i] = imageData[offset + 1] / 255
      floatData[2 * pixelCount + i] = imageData[offset + 2] / 255
    }

    return { floatData, scale, padX, padY }
  }

  function parseYoloOutput(
    outputTensor: { data: Float32Array | number[]; dims: readonly number[] },
    confThreshold: number,
  ): RawDetection[] {
    const data = outputTensor.data
    const dims = outputTensor.dims
    const results: RawDetection[] = []

    if (dims.length !== 3) {
      return results
    }

    const [, dim1, dim2] = dims

    // Case A: End-to-end exported [1, N, 6] -> [x1, y1, x2, y2, score, classId]
    if (dim2 === 6 && dim1 > 6) {
      for (let i = 0; i < dim1; i++) {
        const base = i * 6
        const score = Number(data[base + 4])
        if (score < confThreshold) continue
        results.push({
          x1: Number(data[base]),
          y1: Number(data[base + 1]),
          x2: Number(data[base + 2]),
          y2: Number(data[base + 3]),
          score,
          classId: Math.round(Number(data[base + 5])),
        })
      }
      return results
    }

    // Case B: Ultralytics YOLOv8/v11 [1, 4 + numClasses, numAnchors]
    if (dim1 >= 5 && dim1 < dim2) {
      const numClasses = dim1 - 4
      const numAnchors = dim2
      for (let i = 0; i < numAnchors; i++) {
        let bestClass = 0
        let bestScore = -Infinity
        for (let c = 0; c < numClasses; c++) {
          const score = Number(data[(4 + c) * numAnchors + i])
          if (score > bestScore) {
            bestScore = score
            bestClass = c
          }
        }
        if (bestScore < confThreshold) continue

        const cx = Number(data[i])
        const cy = Number(data[numAnchors + i])
        const w = Number(data[2 * numAnchors + i])
        const h = Number(data[3 * numAnchors + i])

        results.push({
          x1: cx - w / 2,
          y1: cy - h / 2,
          x2: cx + w / 2,
          y2: cy + h / 2,
          score: bestScore,
          classId: bestClass,
        })
      }
      return applyNms(results, 0.45)
    }

    // Case C: Transposed [1, numAnchors, 4 + numClasses]
    if (dim2 >= 5) {
      const numClasses = dim2 - 4
      for (let i = 0; i < dim1; i++) {
        const base = i * dim2
        let bestClass = 0
        let bestScore = -Infinity
        for (let c = 0; c < numClasses; c++) {
          const score = Number(data[base + 4 + c])
          if (score > bestScore) {
            bestScore = score
            bestClass = c
          }
        }
        if (bestScore < confThreshold) continue

        const cx = Number(data[base])
        const cy = Number(data[base + 1])
        const w = Number(data[base + 2])
        const h = Number(data[base + 3])

        results.push({
          x1: cx - w / 2,
          y1: cy - h / 2,
          x2: cx + w / 2,
          y2: cy + h / 2,
          score: bestScore,
          classId: bestClass,
        })
      }
      return applyNms(results, 0.45)
    }

    return results
  }

  function findNearestAjir(bibitBox: BoundingBox, ajirBoxes: BoundingBox[]): BoundingBox | null {
    if (ajirBoxes.length === 0) return null

    const bibitCenterX = bibitBox.x + bibitBox.width / 2
    const bibitBottomY = bibitBox.y + bibitBox.height

    let best: BoundingBox | null = null
    let bestDistance = Infinity

    for (const ajir of ajirBoxes) {
      const ajirCenterX = ajir.x + ajir.width / 2
      const ajirBottomY = ajir.y + ajir.height
      // Weight vertical bottom difference slightly higher so foreground/background planes match better
      const dx = bibitCenterX - ajirCenterX
      const dy = (bibitBottomY - ajirBottomY) * 1.4
      const dist = Math.hypot(dx, dy)
      if (dist < bestDistance) {
        bestDistance = dist
        best = ajir
      }
    }

    return best
  }

  async function detectImage(
    sourceCanvas: HTMLCanvasElement,
    options: {
      referenceHeightCm: number
      confidenceThreshold: number
      classOrder: ClassOrder
      manualPxPerCm?: number | null
    },
  ): Promise<{
    ajirDetections: AiDetection[]
    measurements: AiTreeMeasurement[]
    message: string
  }> {
    const ort = await import('onnxruntime-web')
    const session = await loadModel()

    const inputName = session.inputNames[0]
    const inputSize = DEFAULT_INPUT_SIZE
    const { floatData, scale, padX, padY } = preprocessLetterbox(sourceCanvas, inputSize)

    const inputTensor = new ort.Tensor('float32', floatData, [1, 3, inputSize, inputSize])
    const outputs = await session.run({ [inputName]: inputTensor })
    const outputName = session.outputNames[0]
    const outputTensor = outputs[outputName]

    const rawDetections = parseYoloOutput(outputTensor, options.confidenceThreshold)

    const bibitClassId = options.classOrder === 'bibit-ajir' ? 0 : 1
    const ajirClassId = options.classOrder === 'bibit-ajir' ? 1 : 0

    const detections: AiDetection[] = rawDetections
      .map((det) => {
        const x1 = Math.max(0, (det.x1 - padX) / scale)
        const y1 = Math.max(0, (det.y1 - padY) / scale)
        const x2 = Math.min(sourceCanvas.width, (det.x2 - padX) / scale)
        const y2 = Math.min(sourceCanvas.height, (det.y2 - padY) / scale)
        const width = x2 - x1
        const height = y2 - y1
        if (width < 8 || height < 8) return null

        const role: 'bibit' | 'ajir' = det.classId === ajirClassId ? 'ajir' : 'bibit'
        return {
          box: { x: x1, y: y1, width, height },
          confidence: det.score,
          classId: det.classId,
          role,
        }
      })
      .filter((item): item is AiDetection => item !== null)

    const ajirDetections = detections.filter((d) => d.role === 'ajir')
    const bibitDetections = detections
      .filter((d) => d.role === 'bibit' || (d.classId !== ajirClassId && d.classId !== bibitClassId))
      .sort((a, b) => a.box.x - b.box.x)

    if (bibitDetections.length === 0 && ajirDetections.length === 0) {
      return {
        ajirDetections: [],
        measurements: [],
        message:
          'Model belum mendeteksi bibit atau ajir. Coba turunkan Confidence Threshold atau gunakan pengukuran manual.',
      }
    }

    if (ajirDetections.length === 0 && !options.manualPxPerCm) {
      return {
        ajirDetections: [],
        measurements: [],
        message: `Terdeteksi ${bibitDetections.length} bibit, tetapi ajir belum terdeteksi. Tarik garis "Kalibrasi Manual" pada salah satu ajir lalu jalankan deteksi lagi.`,
      }
    }

    const ajirBoxes = ajirDetections.map((a) => a.box)
    const measurements: AiTreeMeasurement[] = bibitDetections.map((bibit, idx) => {
      const nearestAjir = findNearestAjir(bibit.box, ajirBoxes)
      const localPxPerCm = nearestAjir
        ? nearestAjir.height / options.referenceHeightCm
        : options.manualPxPerCm!

      return {
        id: Date.now() + idx,
        label: `Bibit #${idx + 1}`,
        pixelHeight: bibit.box.height,
        heightCm: Number((bibit.box.height / localPxPerCm).toFixed(1)),
        confidence: bibit.confidence,
        matchedAjirBox: nearestAjir ?? undefined,
        localPxPerCm,
        source: 'ai',
        box: bibit.box,
      }
    })

    const modeNote =
      ajirDetections.length > 0
        ? `${ajirDetections.length} ajir terdeteksi (skala lokal per ajir terdekat)`
        : 'memakai kalibrasi manual'

    return {
      ajirDetections,
      measurements,
      message: `Terdeteksi ${measurements.length} bibit menggunakan ${modeNote}.`,
    }
  }

  return {
    status,
    errorMessage,
    activeBackend,
    loadModel,
    detectImage,
  }
}
