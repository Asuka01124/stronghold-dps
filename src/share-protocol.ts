export const shareAlphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
export const shareCodeLength = 16
export const sharesPath = '/api/shares'
export const maxSharePayloadLength = 4096

export function isShareCode(value: unknown): value is string {
  return typeof value === 'string' && value.length === shareCodeLength && /^[A-Za-z0-9]+$/.test(value)
}
