// 腾讯云可能返回 ArrayBuffer 或字符串，Workers 通常返回 Uint8Array。
function toBytes(chunk) {
  if (typeof chunk === 'string') return new TextEncoder().encode(chunk)
  if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  return new Uint8Array(chunk)
}

// 同时限制声明的长度和实际读取的字节数，兼容分块请求。
export async function readBody(request, maxBodyBytes) {
  if (Number(request.headers.get('content-length')) > maxBodyBytes) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBodyBytes)
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return new TextDecoder().decode(bytes.slice(0, length))
      const chunk = toBytes(value)
      if (length + chunk.byteLength > maxBodyBytes) {
        await reader.cancel()
        return null
      }
      bytes.set(chunk, length)
      length += chunk.byteLength
    }
  } finally {
    reader.releaseLock()
  }
}
