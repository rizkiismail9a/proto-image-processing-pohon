<template>
  <Html lang="id">
    <main>
      <div class="lindungihutan">
        <slot />
      </div>
    </main>
  </Html>
</template>

<style>
:root {
  --bg: #f4f6f1;
  --surface: #ffffff;
  --surface-muted: #ebf0e6;
  --border: #d5dfd0;
  --text: #1c281f;
  --text-muted: #526356;
  --primary: #1f5c3a;
  --primary-hover: #17472d;
  --primary-soft: #e2efe7;
  --accent: #c96a0b;
  --accent-soft: #fdf0e1;
  --danger: #b42318;
  --danger-soft: #feeceb;
  --radius: 14px;
  --radius-sm: 10px;
  --shadow: 0 2px 12px rgba(24, 42, 29, 0.06);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background-color: var(--bg);
  color: var(--text);
  font-family:
    system-ui,
    -apple-system,
    "Segoe UI",
    Roboto,
    Helvetica,
    Arial,
    sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

button,
input,
select {
  font: inherit;
}

.app-shell {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px 16px 40px;
}

.app-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.app-title {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
  color: var(--primary);
  letter-spacing: -0.02em;
}

.app-subtitle {
  margin: 2px 0 0;
  font-size: 0.9rem;
  color: var(--text-muted);
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
}

.status-badge--ready {
  background: var(--primary-soft);
  border-color: #b7d7c3;
  color: var(--primary);
}

.status-badge--loading {
  background: var(--accent-soft);
  border-color: #f3cfa4;
  color: var(--accent);
}

.status-badge--error {
  background: var(--danger-soft);
  border-color: #f5c2bf;
  color: var(--danger);
}

.workspace-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;
}

@media (min-width: 900px) {
  .workspace-grid {
    grid-template-columns: minmax(0, 1.5fr) minmax(300px, 1fr);
    align-items: start;
  }
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  box-shadow: var(--shadow);
}

.card-title {
  margin: 0 0 12px;
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--text);
}

.stage-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.05s ease;
}

.btn:hover:not(:disabled) {
  background: var(--surface-muted);
}

.btn:active:not(:disabled) {
  transform: translateY(1px);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.btn-accent {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.btn-accent:hover:not(:disabled) {
  background: #ad5908;
}

.btn-danger {
  color: var(--danger);
  border-color: #f5c2bf;
  background: var(--danger-soft);
}

.btn-sm {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 0.8rem;
}

.btn-full {
  width: 100%;
}

.file-input-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

.canvas-stage {
  position: relative;
  width: 100%;
  min-height: 320px;
  border-radius: var(--radius-sm);
  border: 1px dashed var(--border);
  background: var(--surface-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.canvas-stage--has-media {
  border-style: solid;
  background: #141c16;
}

.stage-video,
.stage-canvas {
  display: block;
  width: 100%;
  height: auto;
  max-height: 68vh;
  object-fit: contain;
}

.stage-canvas {
  touch-action: none;
  cursor: crosshair;
}

.stage-placeholder {
  padding: 36px 20px;
  text-align: center;
  color: var(--text-muted);
  max-width: 380px;
}

.stage-placeholder strong {
  display: block;
  color: var(--text);
  margin-bottom: 6px;
  font-size: 1rem;
}

.camera-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.helper-text {
  margin: 10px 0 0;
  font-size: 0.84rem;
  color: var(--text-muted);
}

.feedback-banner {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  font-size: 0.86rem;
  background: var(--surface-muted);
  color: var(--text);
  border: 1px solid var(--border);
}

.feedback-banner--warning {
  background: var(--accent-soft);
  border-color: #f3cfa4;
  color: #7c3f04;
}

.sidebar-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.field-group label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.input {
  width: 100%;
  min-height: 40px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.92rem;
}

.input:focus {
  outline: 2px solid rgba(31, 92, 58, 0.25);
  border-color: var(--primary);
}

.mode-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}

.mode-btn {
  min-height: 38px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.mode-btn--calibrate {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: #8f4704;
}

.mode-btn--measure {
  background: var(--primary-soft);
  border-color: var(--primary);
  color: var(--primary);
}

.summary-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 12px;
}

.summary-tile {
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  border: 1px solid var(--border);
}

.summary-label {
  font-size: 0.78rem;
  color: var(--text-muted);
  font-weight: 600;
}

.summary-value {
  font-size: 1.45rem;
  font-weight: 700;
  color: var(--primary);
  margin-top: 2px;
}

.calibration-info {
  font-size: 0.82rem;
  color: var(--text-muted);
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  border: 1px solid #f3cfa4;
  margin-bottom: 12px;
}

.result-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.result-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
}

.result-item-name {
  font-weight: 600;
  font-size: 0.9rem;
}

.result-item-meta {
  font-size: 0.76rem;
  color: var(--text-muted);
}

.result-item-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.result-height {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--primary);
}

.empty-results {
  font-size: 0.86rem;
  color: var(--text-muted);
  margin: 0;
}
</style>
