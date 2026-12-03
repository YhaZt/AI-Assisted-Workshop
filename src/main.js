import { createApp } from 'vue'
import '@fontsource-variable/manrope'
import '@fontsource/instrument-serif'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import './system.css'
import './atlas.css'
import './workbook.css'
import App from './App.vue'
import router from './router.js'
import { initGoogleAuth } from './lib/googleAuth.js'

initGoogleAuth()
createApp(App).use(router).mount('#app')
