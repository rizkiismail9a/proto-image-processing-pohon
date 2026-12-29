export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  css: ['~/assets/css/main.css'],
  vite: {
    optimizeDeps: {
      exclude: ['onnxruntime-web'],
    },
  },
  app: {
    head: {
      title: 'Monitor Tinggi Bibit Jati',
      htmlAttrs: {
        lang: 'id',
      },
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, maximum-scale=1',
        },
        {
          name: 'description',
          content:
            'MVP aplikasi web pengukur tinggi bibit pohon jati berbasis foto, OpenCV.js, dan ONNX Runtime Web',
        },
      ],
    },
  },
})
