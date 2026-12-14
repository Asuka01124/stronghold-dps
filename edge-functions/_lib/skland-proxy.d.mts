export function forwardSklandRequest(request: Request, allowedOrigins?: readonly string[]): Promise<Response>
export function onRequest(context: { request: Request }): Promise<Response>
