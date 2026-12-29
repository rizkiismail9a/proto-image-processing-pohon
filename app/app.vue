<template>
  <NuxtLoadingIndicator />
  <nav class="top-nav" aria-label="Mode deteksi">
    <NuxtLink to="/" class="nav-pill">
      OpenCV.js (Warna)
    </NuxtLink>
    <NuxtLink to="/ai" class="nav-pill">
      AI Model (ONNX v1)
    </NuxtLink>
  </nav>
  <NuxtLayout>
    <NuxtPage keepalive />
  </NuxtLayout>
</template>
