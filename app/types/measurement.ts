export type MarkerColor = 'red' | 'blue' | 'yellow'

export type InteractionMode = 'calibrate' | 'measure'

export interface Point2D {
  x: number
  y: number
}

export interface BoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export interface ReferenceCalibration {
  heightCm: number
  pixelHeight: number
  pxPerCm: number
  source: 'auto' | 'manual'
  box?: BoundingBox
  start?: Point2D
  end?: Point2D
}

export interface TreeMeasurement {
  id: number
  label: string
  heightCm: number
  pixelHeight: number
  source: 'auto' | 'manual'
  box?: BoundingBox
  start?: Point2D
  end?: Point2D
}
