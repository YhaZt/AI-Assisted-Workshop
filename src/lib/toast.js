import { reactive } from 'vue'

export const toasts = reactive([])
let sequence = 0

export function notify(message, type = 'success', duration = 4500) {
  const id = ++sequence
  while (toasts.length >= 3) dismissToast(toasts[0].id)
  toasts.push({ id, message, type })
  setTimeout(() => dismissToast(id), duration)
  return id
}

export function dismissToast(id) {
  const index = toasts.findIndex(toast => toast.id === id)
  if (index >= 0) toasts.splice(index, 1)
}
