import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/200.css'
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/800.css'
import '@fontsource/inter/900.css'
import '@fontsource/inter/900-italic.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/anton/400.css'
import '@fontsource/grenze-gotisch/700.css'
import '@fontsource/grenze-gotisch/800.css'
import '@fontsource/playfair-display/400-italic.css'
import '@fontsource/playfair-display/700.css'
import './styles.css'
import { getLang } from '../../shared/i18n/index.js'
import App from './App.jsx'
import { applyTheme, savedTheme } from './theme.js'

document.documentElement.lang = getLang()
applyTheme(savedTheme()) // до первого кадра — без вспышки другого оформления

createRoot(document.getElementById('root')).render(<App />)
