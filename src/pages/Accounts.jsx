import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { useApp } from '../context'
import { Badge, Button, Card, ConfirmModal, IconButton, Modal, PageHeader, Stat, Table, inputClass } from '../components/ui'

const labelClass = 'flex flex-col gap-1 text-xs font-semibold'

const Avatar = ({ name, admin }) => (
  <span className={`flex size-10 shrink-0 items-center justify-center rounded-full text-base font-bold uppercase ${admin ? 'bg-navy text-white' : 'bg-secondary-soft text-secondary'}`}>
    {(name || '?').trim().charAt(0)}
  </span>
)

// One form for creating and for editing: every field of an account can be changed here.
//  - Doctor link: a doctor account always needs a doctor. An administrator account can be linked to a doctor or not.
//  - Password: your own account asks for the current password; any account asks for the new one twice.
function AccountForm({ account, accounts, doctors, isSelf, busy, onSave, onClose }) {
  const { t } = useApp()
  const [role, setRole] = useState(account?.role ?? 'doctor')
  const [doctorCode, setDoctorCode] = useState(account?.staff_code ?? '')
  const [username, setUsername] = useState(account?.username ?? '')
  const [oldPassword, setOldPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [armed, setArmed] = useState(false) // the password boxes stay read-only until clicked, so the browser cannot auto-fill them

  const linkedElsewhere = new Set(accounts.filter((a) => a.id !== account?.id).map((a) => a.staff_code).filter(Boolean))
  const options = doctors.filter((d) => !linkedElsewhere.has(d.id))
  const minLength = isSelf ? 8 : 6
  const typing = password !== '' || confirm !== ''

  const becomesAdmin = account?.role === 'doctor' && role === 'admin'
  const becomesDoctor = account?.role === 'admin' && role === 'doctor'
  const hadLink = Boolean(account?.staff_code)
  let linkHint = ''
  if (role === 'admin' && hadLink && doctorCode === '') linkHint = t('The link to the doctor will be removed.', 'سيتم فك الربط مع الدكتور.')
  else if (role === 'admin' && doctorCode && doctorCode !== (account?.staff_code ?? '')) linkHint = t('Linked as the doctor profile of this administrator. Administrator access stays.', 'سيتم الربط كملف دكتور لهذا الأدمن. صلاحية الأدمن تبقى كما هي.')
  else if (role === 'doctor' && hadLink && doctorCode && doctorCode !== account?.staff_code) linkHint = t('The account will move to the chosen doctor.', 'سيتم نقل الحساب إلى الدكتور المختار.')

  const submit = (event) => {
    event.preventDefault()
    setError('')
    if (typing || !account) {
      if (password.length < minLength) return setError(t(`The new password must be at least ${minLength} characters.`, `كلمة المرور الجديدة يجب ألا تقل عن ${minLength} أحرف.`))
      if (password !== confirm) return setError(t('The new password and its confirmation do not match.', 'كلمة المرور الجديدة وتأكيدها غير متطابقتين.'))
      if (isSelf && !oldPassword) return setError(t('Enter your current password.', 'اكتب كلمة المرور الحالية.'))
    }
    const active = new FormData(event.currentTarget).get('active') === 'on'
    onSave({ username: username.trim().toLowerCase(), role, doctorCode, active, oldPassword, password, confirmPassword: confirm })
  }

  return (
    <form onSubmit={submit} autoComplete="off" className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>{t('Account type', 'نوع الحساب')}
        <select className={inputClass} value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value)}>
          <option value="doctor">{t('Doctor', 'دكتور')}</option>
          <option value="admin">{t('Administrator', 'أدمن')}</option>
        </select>
      </label>
      <label className={labelClass}>{t('Linked doctor', 'الدكتور المرتبط')}
        <select
          required={role === 'doctor'}
          className={inputClass}
          value={doctorCode}
          onChange={(e) => { setDoctorCode(e.target.value); if (!account && !username) setUsername(e.target.value.toLowerCase()) }}
        >
          {role === 'admin'
            ? <option value="">{t('Not linked to a doctor', 'غير مرتبط بدكتور')}</option>
            : <option value="">{t('Choose a doctor', 'اختر دكتوراً')}</option>}
          {options.map((d) => <option key={d.id} value={d.id}>{d.en} • {d.id}</option>)}
        </select>
      </label>
      {linkHint && <p className="m-0 rounded-xl bg-secondary-soft p-3 text-xs text-secondary sm:col-span-2">{linkHint}</p>}
      {becomesAdmin && <p className="m-0 rounded-xl bg-warning-soft p-3 text-xs text-warning sm:col-span-2">{t('This account will get full administrator access.', 'سيحصل هذا الحساب على صلاحية الأدمن الكاملة.')}</p>}
      {becomesDoctor && <p className="m-0 rounded-xl bg-warning-soft p-3 text-xs text-warning sm:col-span-2">{t('This account will lose administrator access and only see the doctor pages.', 'سيفقد هذا الحساب صلاحية الأدمن ولن يرى إلا صفحات الدكتور.')}</p>}

      <label className={`${labelClass} sm:col-span-2`}>{t('Username', 'اسم المستخدم')}
        <input required minLength={3} maxLength={80} autoComplete="off" className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>

      <div className="grid gap-3 rounded-xl bg-low p-3 sm:col-span-2 sm:grid-cols-2">
        <div className="text-xs font-semibold sm:col-span-2">
          {account ? t('Change password (leave empty to keep it)', 'تغيير كلمة المرور (اتركها فارغة بدون تغيير)') : t('Password', 'كلمة المرور')}
        </div>
        {account && isSelf && (
          <label className={`${labelClass} sm:col-span-2`}>{t('Current password', 'كلمة المرور الحالية')}
            <input type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} required={typing} className={inputClass} value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
          </label>
        )}
        <label className={labelClass}>{t(`New password (${minLength}+ characters)`, `كلمة المرور الجديدة (${minLength} أحرف فأكثر)`)}
          <input type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} required={!account} minLength={minLength} maxLength={200} className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className={labelClass}>{t('Confirm new password', 'تأكيد كلمة المرور الجديدة')}
          <input type="password" autoComplete="new-password" readOnly={!armed} onFocus={() => setArmed(true)} required={!account || typing} minLength={minLength} maxLength={200} className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {account && !isSelf && <p className="m-0 text-xs text-muted sm:col-span-2">{t('The current password of another account is not needed: this resets it.', 'لا حاجة لكلمة المرور الحالية لحساب شخص آخر: هذا يعيد تعيينها.')}</p>}
      </div>

      <label className="flex items-center gap-2 rounded-xl bg-low p-3 text-[13px] font-semibold sm:col-span-2">
        <input name="active" type="checkbox" defaultChecked={account ? account.is_active : true} disabled={isSelf} className="size-4 accent-secondary" />
        {t('Account is active (can sign in)', 'الحساب فعال (يمكنه تسجيل الدخول)')}
      </label>

      {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger sm:col-span-2">{error}</p>}
      {account && <p className="m-0 text-xs text-muted sm:col-span-2">{t('Saving signs this account out on every device.', 'سيتم تسجيل خروج هذا الحساب من كل الأجهزة عند الحفظ.')}</p>}
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <Button variant="soft" disabled={busy} onClick={onClose}>{t('Cancel', 'إلغاء')}</Button>
        <Button type="submit" icon="save" disabled={busy || (role === 'doctor' && !doctorCode)}>{busy ? t('Saving...', 'جاري الحفظ...') : account ? t('Save', 'حفظ') : t('Create account', 'إنشاء الحساب')}</Button>
      </div>
    </form>
  )
}

export default function Accounts() {
  const { t, lang, toast, doctors, user, setUser } = useApp()
  const [accounts, setAccounts] = useState([])
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [form, setForm] = useState(null) // null | 'new' | an account
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.get('/doctor-users').then(setAccounts).catch((err) => toast('Could not load accounts / تعذر تحميل الحسابات', err.message)), [toast])
  useEffect(() => { load() }, [load])

  const list = useMemo(() => accounts.filter((a) =>
    (!roleFilter || a.role === roleFilter)
    && (!statusFilter || (statusFilter === 'active') === Boolean(a.is_active))
    && `${a.username} ${a.name_en ?? ''} ${a.name_ar ?? ''} ${a.staff_code ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [accounts, query, roleFilter, statusFilter])

  const activeCount = accounts.filter((a) => a.is_active).length
  const date = (value) => (value ? new Date(value).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) : '—')

  // One request for every kind of change. doctorCode: a code links, '' unlinks. Returns true when it worked.
  const update = async (account, patch) => {
    setBusy(true)
    try {
      await api.put(`/doctor-users/${account.id}`, {
        isActive: patch.isActive ?? Boolean(account.is_active),
        ...(patch.role ? { role: patch.role } : {}),
        ...(patch.doctorCode !== undefined ? { doctorCode: patch.doctorCode } : {}),
        ...(patch.username ? { username: patch.username } : {}),
        ...(patch.password ? { password: patch.password, confirmPassword: patch.confirmPassword, ...(patch.oldPassword ? { oldPassword: patch.oldPassword } : {}) } : {}),
      })
      if (patch.username && account.id === user.id) setUser({ ...user, username: patch.username, name: patch.username })
      await load()
      toast(t('Account updated', 'تم تحديث الحساب'), patch.username ?? account.username)
      return true
    } catch (err) {
      toast(t('Could not update account', 'تعذر تحديث الحساب'), err.message)
      return false
    } finally { setBusy(false) }
  }

  const save = async (values) => {
    if (form === 'new') {
      setBusy(true)
      try {
        await api.post('/doctor-users', { role: values.role, ...(values.doctorCode ? { doctorCode: values.doctorCode } : {}), username: values.username, password: values.password })
        if (!values.active) {
          const created = (await api.get('/doctor-users')).find((a) => a.username === values.username)
          if (created) await api.put(`/doctor-users/${created.id}`, { isActive: false })
        }
        await load()
        setForm(null)
        toast(values.role === 'admin' ? t('Administrator account created', 'تم إنشاء حساب الأدمن') : t('Doctor account created', 'تم إنشاء حساب الدكتور'), values.username)
      } catch (err) { toast(t('Could not create account', 'تعذر إنشاء الحساب'), err.message) }
      finally { setBusy(false) }
      return
    }
    const account = form
    const patch = {}
    if (values.username !== account.username) patch.username = values.username
    if (values.role !== account.role) patch.role = values.role
    if (values.doctorCode !== (account.staff_code ?? '')) patch.doctorCode = values.doctorCode
    if (values.active !== Boolean(account.is_active)) patch.isActive = values.active
    if (values.password) Object.assign(patch, { password: values.password, confirmPassword: values.confirmPassword, oldPassword: values.oldPassword })
    if (!Object.keys(patch).length) { setForm(null); return }
    if (await update(account, patch)) setForm(null)
  }

  const remove = async () => {
    const account = deleting
    setBusy(true)
    try {
      await api.delete(`/doctor-users/${account.id}`)
      await load()
      toast(t('Account deleted', 'تم حذف الحساب'), account.username)
    } catch (err) { toast(t('Could not delete account', 'تعذر حذف الحساب'), err.message) }
    finally { setBusy(false); setDeleting(null) }
  }

  return <>
    <PageHeader title={t('Login accounts', 'حسابات الدخول')} subtitle={t('Create, edit, link, disable and delete doctor and administrator accounts.', 'أنشئ وعدّل واربط وعطّل واحذف حسابات الدكاترة والأدمن.')}>
      <Button icon="person_add" onClick={() => setForm('new')}>{t('Add account', 'إضافة حساب')}</Button>
    </PageHeader>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label={t('Total accounts', 'كل الحسابات')} value={accounts.length} note={t('Doctors and administrators', 'دكاترة وأدمن')} />
      <Stat label={t('Active', 'فعالة')} value={activeCount} note={t('Can sign in', 'يمكنها الدخول')} />
      <Stat label={t('Disabled', 'معطلة')} value={accounts.length - activeCount} note={t('Cannot sign in', 'لا يمكنها الدخول')} />
      <Stat label={t('Administrators', 'الأدمن')} value={accounts.filter((a) => a.role === 'admin').length} note={t('Full access', 'صلاحية كاملة')} />
    </div>

    <div className="flex flex-wrap gap-2">
      <input className={`${inputClass} min-w-52 flex-1`} placeholder={t('Search username, doctor or code...', 'ابحث باسم المستخدم أو الدكتور أو الكود...')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <select className={inputClass} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label={t('Account type', 'نوع الحساب')}>
        <option value="">{t('All types', 'كل الأنواع')}</option>
        <option value="admin">{t('Administrators', 'الأدمن')}</option>
        <option value="doctor">{t('Doctors', 'الدكاترة')}</option>
      </select>
      <select className={inputClass} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label={t('Status', 'الحالة')}>
        <option value="">{t('All statuses', 'كل الحالات')}</option>
        <option value="active">{t('Active', 'فعال')}</option>
        <option value="disabled">{t('Disabled', 'معطل')}</option>
      </select>
    </div>

    <Table head={[t('Account', 'الحساب'), t('Type', 'النوع'), t('Status', 'الحالة'), t('Created', 'تاريخ الإنشاء'), '']}>
      {list.map((account) => {
        const isSelf = account.id === user.id
        const admin = account.role === 'admin'
        return <tr key={account.id} className={account.is_active ? '' : 'opacity-60'}>
          <td>
            <div className="flex items-center gap-3">
              <Avatar name={account.username} admin={admin} />
              <div className="min-w-0">
                <div className="font-semibold">{account.username}{isSelf && <span className="ms-1 text-[11px] font-normal text-muted">({t('you', 'أنت')})</span>}</div>
                <div className="flex items-center gap-1 truncate text-[11px] text-muted">
                  {account.name_en
                    ? <><span className="material-symbols-outlined text-[14px]!" aria-hidden="true">link</span>{t(account.name_en, account.name_ar || account.name_en)} • {account.staff_code}</>
                    : <><span className="material-symbols-outlined text-[14px]!" aria-hidden="true">link_off</span>{t('Not linked to a doctor', 'غير مرتبط بدكتور')}</>}
                </div>
              </div>
            </div>
          </td>
          <td><Badge tone={admin ? 'info' : 'neutral'}>{admin ? t('Administrator', 'أدمن') : t('Doctor', 'دكتور')}</Badge></td>
          <td><Badge tone={account.is_active ? 'success' : 'danger'}>{account.is_active ? t('Active', 'فعال') : t('Disabled', 'معطل')}</Badge></td>
          <td className="text-muted">{date(account.created_at)}</td>
          <td>
            <div className="flex justify-end gap-0.5">
              <IconButton icon="edit" label={t('Edit', 'تعديل')} disabled={busy} onClick={() => setForm(account)} />
              <IconButton icon={account.is_active ? 'block' : 'check_circle'} label={account.is_active ? t('Disable', 'تعطيل') : t('Enable', 'تفعيل')} tone={account.is_active ? 'text-warning' : 'text-success'} disabled={busy || isSelf} onClick={() => update(account, { isActive: !account.is_active })} />
              <IconButton icon="delete" label={t('Delete', 'حذف')} tone="text-danger" disabled={busy || isSelf} onClick={() => setDeleting(account)} />
            </div>
          </td>
        </tr>
      })}
    </Table>
    <p className="text-xs text-muted">
      {accounts.length === 0
        ? t('No accounts created yet.', 'لم يتم إنشاء حسابات بعد.')
        : t(`Showing ${list.length} of ${accounts.length} accounts`, `عرض ${list.length} من ${accounts.length} حساب`)}
    </p>

    {form && (
      <Modal title={form === 'new' ? t('Add account', 'إضافة حساب') : t('Edit account', 'تعديل الحساب')} onClose={() => { if (!busy) setForm(null) }}>
        <AccountForm
          key={form === 'new' ? 'new' : form.id}
          account={form === 'new' ? null : form}
          accounts={accounts}
          doctors={doctors}
          isSelf={form !== 'new' && form.id === user.id}
          busy={busy}
          onSave={save}
          onClose={() => setForm(null)}
        />
      </Modal>
    )}

    {deleting && <ConfirmModal
      title={t('Delete account?', 'حذف الحساب؟')}
      message={t(`"${deleting.username}" will no longer be able to sign in. ${deleting.name_en ? 'The doctor and their data are not deleted.' : ''}`, `لن يتمكن "${deleting.username}" من تسجيل الدخول بعد الآن. ${deleting.name_en ? 'لن يتم حذف الدكتور ولا بياناته.' : ''}`)}
      confirmLabel={t('Delete', 'حذف')}
      cancelLabel={t('Cancel', 'إلغاء')}
      onConfirm={remove}
      onClose={() => { if (!busy) setDeleting(null) }}
    />}
  </>
}
