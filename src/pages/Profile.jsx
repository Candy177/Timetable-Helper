import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { Button, Card, Icon, PageHeader, inputClass } from '../components/ui'

const TITLES = ['Professor', 'Assoc. Professor', 'Assist. Professor', 'Lecturer', 'Teaching Assistant']
const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

// A doctor edits their own email, Arabic name and academic title.
// The English name, department, weekly hours and day off belong to the administrator.
function DoctorForm({ doctor }) {
  const { t, toast, user, setUser, portalData, setPortalData } = useApp()
  const [busy, setBusy] = useState(false)
  const titles = [...new Set([doctor.title, ...TITLES].filter(Boolean))]

  const save = async (event) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      const saved = await api.put('/doctor/profile', { email: data.email.trim(), ar: data.ar.trim(), title: data.title })
      setPortalData({ ...portalData, doctor: saved })
      setUser({ ...user, nameAr: saved.nameAr })
      toast(t('Profile updated', 'تم تحديث البيانات'), saved.name)
    } catch (err) {
      toast(t('Could not save', 'تعذر الحفظ'), err.message)
    } finally { setBusy(false) }
  }

  return (
    <Card className="min-w-0 space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-low text-secondary"><Icon name="person" className="text-3xl!" /></span>
        <div className="min-w-0"><h2 className="m-0 break-words text-lg font-bold">{doctor.name}</h2><p className="m-0 text-xs text-muted">{doctor.department} • #{doctor.code}</p></div>
      </div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
        <label className={`${labelClass} sm:col-span-2`}>{t('Email', 'البريد الإلكتروني')}<input required name="email" type="email" maxLength={254} defaultValue={doctor.email ?? ''} className={inputClass} /></label>
        <label className={labelClass}>{t('Name (Arabic)', 'الاسم (عربي)')}<input required name="ar" dir="rtl" maxLength={200} defaultValue={doctor.nameAr ?? ''} className={inputClass} /></label>
        <label className={labelClass}>{t('Academic title', 'الدرجة العلمية')}<select name="title" defaultValue={doctor.title ?? ''} className={inputClass}>{titles.map((v) => <option key={v}>{v}</option>)}</select></label>
        <div className={`${labelClass} sm:col-span-2`}>
          <span>{t('Set by the administrator', 'يحددها الأدمن')}</span>
          <div className="grid gap-2 rounded-xl bg-low p-3 font-normal sm:grid-cols-3">
            <div><div className="text-[11px] text-muted">{t('Name (English)', 'الاسم (إنجليزي)')}</div>{doctor.name}</div>
            <div><div className="text-[11px] text-muted">{t('Max weekly hours', 'أقصى نصاب أسبوعي')}</div>{doctor.maxHours}</div>
            <div><div className="text-[11px] text-muted">{t('Day off', 'يوم الراحة')}</div>{doctor.off ?? '—'}</div>
          </div>
          <span className="font-normal text-muted">{t('Ask the administrator to change these.', 'اطلب من الأدمن تغيير هذه البيانات.')}</span>
        </div>
        <div className="flex sm:col-span-2 sm:justify-end"><Button type="submit" icon="save" disabled={busy}>{busy ? t('Saving...', 'جاري الحفظ...') : t('Save', 'حفظ')}</Button></div>
      </form>
    </Card>
  )
}

// Needs the current password and the new one typed twice. The other devices are signed out afterwards.
function PasswordForm() {
  const { t, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false) // read-only until clicked, so the browser cannot auto-fill the password boxes

  const submit = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const { oldPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form))
    setError('')
    if (newPassword.length < 8) return setError(t('The new password must be at least 8 characters.', 'كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.'))
    if (newPassword !== confirmPassword) return setError(t('The new password and its confirmation do not match.', 'كلمة المرور الجديدة وتأكيدها غير متطابقتين.'))
    if (newPassword === oldPassword) return setError(t('The new password must be different from the current one.', 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.'))
    setBusy(true)
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword, confirmPassword })
      form.reset()
      toast(t('Password changed', 'تم تغيير كلمة المرور'), t('Your other devices were signed out.', 'تم تسجيل الخروج من أجهزتك الأخرى.'))
    } catch (err) {
      setError(err.message)
    } finally { setBusy(false) }
  }

  return (
    <Card className="min-w-0 space-y-3">
      <h2 className="m-0 text-lg font-bold">{t('Change password', 'تغيير كلمة المرور')}</h2>
      <form className="space-y-3" onSubmit={submit} autoComplete="off">
        <label className={labelClass}>{t('Current password', 'كلمة المرور الحالية')}<input required name="oldPassword" type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} className={inputClass} /></label>
        <label className={labelClass}>{t('New password (8+ characters)', 'كلمة المرور الجديدة (8 أحرف فأكثر)')}<input required name="newPassword" type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} minLength={8} maxLength={200} className={inputClass} /></label>
        <label className={labelClass}>{t('Confirm new password', 'تأكيد كلمة المرور الجديدة')}<input required name="confirmPassword" type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} minLength={8} maxLength={200} className={inputClass} /></label>
        {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        <Button type="submit" icon="lock_reset" disabled={busy}>{busy ? t('Saving...', 'جاري الحفظ...') : t('Change password', 'تغيير كلمة المرور')}</Button>
      </form>
    </Card>
  )
}

export default function Profile() {
  const { t, lang, setLang, user, portalData } = useApp()
  const doctor = portalData?.doctor
  const name = doctor ? t(doctor.name, doctor.nameAr || doctor.name) : (user?.name || user?.username || '—')
  return <>
    <PageHeader title={t('My profile', 'ملفي الشخصي')} subtitle={t('Your details, password and display preferences.', 'بياناتك وكلمة المرور وتفضيلات العرض.')} />
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {doctor ? <DoctorForm doctor={doctor} /> : (
        <Card className="min-w-0 space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-low text-secondary"><Icon name="person" className="text-3xl!" /></span>
            <h2 className="m-0 break-words text-lg font-bold">{name}</h2>
          </div>
          <dl className="m-0 space-y-3">{[[t('Username', 'اسم المستخدم'), user?.username], [t('Role', 'الدور'), t('Administrator', 'أدمن')]].map(([label, value]) => <div key={label} className="rounded-xl bg-low p-3"><dt className="text-xs text-muted">{label}</dt><dd className="m-0 break-words font-semibold">{value}</dd></div>)}</dl>
        </Card>
      )}
      <PasswordForm />
      <Card className="min-w-0 space-y-3">
        <h2 className="m-0 text-lg font-bold">{t('Display preferences', 'تفضيلات العرض')}</h2>
        <p className="m-0 text-sm text-muted">{t('Choose the language used on this device.', 'اختر لغة العرض على هذا الجهاز.')}</p>
        <label className="flex flex-col gap-1 text-sm font-semibold">{t('Language', 'اللغة')}
          <select value={lang} onChange={(event) => setLang(event.target.value)} className="h-11 w-full rounded-xl border border-line bg-card px-3 text-base">
            <option value="en">English</option><option value="ar">العربية</option>
          </select>
        </label>
      </Card>
    </div>
  </>
}
