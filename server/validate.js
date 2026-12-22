// Small helpers to check what the browser sends, and to turn SQL Server errors into clear HTTP errors.

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function str(value, name, { max = 200, required = true, fallback = '' } = {}) {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!v) {
    if (required) throw new HttpError(400, `${name} is required`)
    return fallback
  }
  if (v.length > max) throw new HttpError(400, `${name} is too long (max ${max})`)
  return v
}

export function int(value, name, min, max) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}`)
  return n
}

export function oneOf(value, name, allowed) {
  if (!allowed.includes(value)) throw new HttpError(400, `${name} must be one of: ${allowed.join(', ')}`)
  return value
}

// Turns any error thrown while handling a request into { status, message }.
export function toHttpError(err) {
  if (err instanceof HttpError) return err
  const number = err?.number ?? err?.originalError?.info?.number
  const text = String(err?.message ?? err)

  if (number === 2627 || number === 2601) {
    const dup = /duplicate key value is \((.*?)\)/i.exec(text)
    return new HttpError(409, dup ? `Already exists: ${dup[1]}` : 'This value already exists')
  }
  if (number === 547) {
    if (/DELETE statement/i.test(text)) return new HttpError(409, 'It is still used by other records, remove those first')
    return new HttpError(400, 'A value does not match an existing record, or it breaks a rule of the database')
  }
  if (['ELOGIN', 'ESOCKET', 'ETIMEOUT', 'ECONNCLOSED', 'ENOTOPEN', 'EINSTLOOKUP'].includes(err?.code)) {
    return new HttpError(503, `Cannot reach SQL Server: ${text}`)
  }
  if (err?.type === 'entity.parse.failed') return new HttpError(400, 'Invalid JSON body')
  return new HttpError(500, 'Unexpected server error')
}
