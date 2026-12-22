import { useState } from 'react'
import { api } from '../api'
import { Button, Card, Icon, inputClass } from '../components/ui'

export default function Login({ onLogin, t }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const user = await api.post('/auth/login', { username, password })
      onLogin(user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-low p-4">
      <Card className="w-full max-w-sm space-y-5 p-6!">
        <div className="text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-navy text-white"><Icon name="calendar_month" /></div>
          <h1 className="mt-3 text-xl font-bold text-primary">UniSchedule</h1>
          <p className="text-sm text-muted">{t('Sign in to continue', 'سجّل الدخول للمتابعة')}</p>
        </div>
        <form className="space-y-4" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-xs font-semibold">{t('Username', 'اسم المستخدم')}
            <input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">{t('Password', 'كلمة المرور')}
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </label>
          {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? t('Signing in...', 'جاري الدخول...') : t('Sign in', 'دخول')}</Button>
        </form>
      </Card>
    </main>
  )
}
