import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mensajeAuth } from '../src/lib/mensaje-auth.ts'

test('traduce los errores comunes de Supabase Auth', () => {
  assert.equal(mensajeAuth('Invalid login credentials'), 'Correo o contraseña incorrectos.')
  assert.equal(mensajeAuth('Email not confirmed'), 'Confirma tu correo antes de entrar. Revisa tu bandeja de entrada.')
  assert.equal(mensajeAuth('User already registered'), 'Ya existe una cuenta con ese correo. Inicia sesión.')
  assert.equal(mensajeAuth('For security purposes, you can only request this after 42 seconds.'), 'Demasiados intentos. Espera un momento e inténtalo de nuevo.')
})

test('un error desconocido no se muestra en inglés', () => {
  assert.equal(mensajeAuth('Something odd happened'), 'No se pudo completar. Inténtalo de nuevo.')
})
