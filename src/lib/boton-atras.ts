// Botón atrás de Android: sin un listener, @capacitor/app solo retrocede si hay historial
// y en la primera pantalla no hace nada (la app nunca se cerraba). Con historial retrocede;
// sin historial, cierra la app como cualquier app de Android.
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'

if (Capacitor.getPlatform() === 'android') {
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) history.back()
    else App.exitApp()
  })
}
