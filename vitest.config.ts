import { defineConfig } from 'vitest/config'

// varias pruebas corren git de verdad y con el equipo cargado pasan de 5 s
export default defineConfig({ test: { globals: true, testTimeout: 15_000 } })
