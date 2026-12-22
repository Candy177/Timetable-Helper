import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import Layout from './components/Layout'
import { Button, Card, Icon } from './components/ui'
import { AppContext } from './context'
import { buildSessions } from './data'
import { NAV } from './nav'
import Availability from './pages/Availability'
import Cohorts from './pages/Cohorts'
import Constraints from './pages/Constraints'
import Courses from './pages/Courses'
import Dashboard from './pages/Dashboard'
import Doctors from './pages/Doctors'
import DoctorPortal from './pages/DoctorPortal'
import Login from './pages/Login'
import Rooms from './pages/Rooms'
import Scheduler from './pages/Scheduler'
import Timetable from './pages/Timetable'
import Accounts from './pages/Accounts'
import ChangeRequests from './pages/ChangeRequests'
import Profile from './pages/Profile'
import ScheduleSettings from './pages/ScheduleSettings'
import Departments from './pages/Departments'
import AcademicTitles from './pages/AcademicTitles'
import { DEFAULT_SCHEDULE } from './scheduleConfig'

const PAGES = {
  dashboard: Dashboard,
  doctors: Doctors,
  courses: Courses,
  cohorts: Cohorts,
  departments: Departments,
  academicTitles: AcademicTitles,
  rooms: Rooms,
  availability: Availability,
  constraints: Constraints,
  scheduler: Scheduler,
  timetable: Timetable,
  accounts: Accounts,
  requests: ChangeRequests,
  profile: Profile,
  settings: ScheduleSettings,
}
const DOCTOR_ROUTES = new Set(['dashboard', 'timetable', 'availability', 'requests', 'profile'])
const getRoute = () => window.location.hash.replace('#/', '').split('?')[0] || 'dashboard'

export default function App() {
  const [route, setRoute] = useState(getRoute)
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('unischedule-language') === 'ar' ? 'ar' : 'en' } catch { return 'en' }
  })
  const [message, setMessage] = useState(null)
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [portalData, setPortalData] = useState(null)
  const [scheduleSettings, setScheduleSettings] = useState(DEFAULT_SCHEDULE)
  const [departments, setDepartments] = useState([])
  const [academicTitles, setAcademicTitles] = useState([])

  const [status, setStatus] = useState('loading')
  const [loadError, setLoadError] = useState('')
  const [semesters, setSemesters] = useState([])
  const [doctors, setDoctors] = useState([])
  const [cohorts, setCohorts] = useState([])
  const [courses, setCourses] = useState([])
  const [rooms, setRooms] = useState([])
  const [placements, setPlacementsState] = useState({})
  const placementsRef = useRef({})

  const t = (en, ar) => (lang === 'ar' ? ar : en)
  const toast = useCallback((title, desc) => setMessage({ title, desc }), [])

  useEffect(() => {
    let cancelled = false
    api.get('/auth/me')
      .then((session) => { if (!cancelled) setUser(session) })
      .catch((err) => { if (!cancelled && err.status !== 401) setAuthError(err.message) })
      .finally(() => { if (!cancelled) setAuthLoading(false) })
    const expired = () => {
      setUser(null)
      setPortalData(null)
      setStatus('loading')
      setAuthError('Your session expired. Please sign in again. / انتهت الجلسة. سجّل الدخول مرة أخرى.')
    }
    window.addEventListener('auth-expired', expired)
    return () => { cancelled = true; window.removeEventListener('auth-expired', expired) }
  }, [])

  const load = useCallback(async () => {
    if (!user) return
    try {
      if (user.role === 'admin') {
        const data = await api.get('/bootstrap')
        setScheduleSettings(data.scheduleSettings ?? DEFAULT_SCHEDULE)
        setDepartments(data.departments ?? [])
        setAcademicTitles(data.academicTitles ?? [])
        setSemesters(data.semesters)
        setDoctors(data.doctors)
        setCohorts(data.cohorts)
        setCourses(data.courses)
        setRooms(data.rooms)
        placementsRef.current = data.placements
        setPlacementsState(data.placements)
        setPortalData(null)
      } else {
        const data = await api.get('/doctor/bootstrap')
        setPortalData(data)
        setScheduleSettings(data.scheduleSettings ?? DEFAULT_SCHEDULE)
        setSemesters([]); setDoctors([]); setCohorts([]); setCourses([]); setRooms([])
        placementsRef.current = {}; setPlacementsState({})
      }
      setLoadError('')
      setStatus('ready')
    } catch (err) {
      if (err.status === 401) return
      setLoadError(err.message)
      setStatus('error')
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    setStatus('loading')
    load()
  }, [user, load])

  const retry = () => { setStatus('loading'); load() }
  const handleLogin = (session) => { setAuthError(''); setUser(session); setRoute('dashboard'); window.location.hash = '#/dashboard' }
  const logout = async () => {
    try { await api.post('/auth/logout', {}) } catch { /* Clear the local view even when the server is down. */ }
    setUser(null); setPortalData(null); setAuthError(''); setStatus('loading')
    window.location.hash = '#/dashboard'
  }

  const saveTimer = useRef(null)
  const saveQueue = useRef(Promise.resolve())
  const langRef = useRef(lang)
  useEffect(() => { langRef.current = lang }, [lang])
  const setPlacements = useCallback((next) => {
    placementsRef.current = next
    setPlacementsState(next)
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const snapshot = placementsRef.current
      saveQueue.current = saveQueue.current.then(() => api.put('/placements', { placements: snapshot })).catch((err) => {
        const ar = langRef.current === 'ar'
        toast(ar ? 'تعذر حفظ الجدول' : 'Could not save the timetable', err.message)
      })
    }, 400)
  }, [toast])

  useEffect(() => {
    if (status !== 'ready' || user?.role !== 'admin') return
    const valid = new Set(buildSessions(courses, cohorts).map((s) => s.id))
    const entries = Object.entries(placementsRef.current)
    const kept = entries.filter(([id]) => valid.has(id))
    if (kept.length !== entries.length) setPlacements(Object.fromEntries(kept))
  }, [status, user?.role, courses, cohorts, setPlacements])

  useEffect(() => {
    const onHash = () => { setRoute(getRoute()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (user?.role === 'doctor' && !DOCTOR_ROUTES.has(route)) window.location.hash = '#/dashboard'
  }, [route, user?.role])
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    try { localStorage.setItem('unischedule-language', lang) } catch { /* Storage may be unavailable. */ }
  }, [lang])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(timer)
  }, [message])

  const currentSemester = user?.role === 'doctor' ? portalData?.semesters?.at(-1) ?? null : semesters.at(-1) ?? null
  const value = { t, lang, setLang, toast, user, setUser, logout, portalData, setPortalData, scheduleSettings, setScheduleSettings, departments, setDepartments, academicTitles, setAcademicTitles, semesters: user?.role === 'doctor' ? portalData?.semesters ?? [] : semesters, semester: currentSemester, doctors, setDoctors, cohorts, setCohorts, courses, setCourses, rooms, setRooms, placements, setPlacements }

  if (authLoading) return <div className="grid min-h-dvh place-items-center text-muted">{t('Checking your session...', 'جاري التحقق من الجلسة...')}</div>
  if (!user) return <><Login onLogin={handleLogin} t={t} />{authError && <div role="alert" className="fixed inset-x-4 bottom-4 mx-auto max-w-md rounded-xl bg-danger p-3 text-white">{authError}</div>}<button type="button" className="fixed end-4 top-4 rounded-lg bg-card px-3 py-2 text-xs" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>{lang === 'en' ? 'عربي' : 'EN'}</button></>

  const Page = user.role === 'doctor' ? null : PAGES[route]
  const nav = NAV.find((item) => item.path === route)
  let content
  if (status === 'loading') {
    content = <Card className="py-16! text-center"><Icon name="progress_activity" className="text-5xl! text-secondary" /><p className="text-muted">{t('Loading your information...', 'جاري تحميل بياناتك...')}</p></Card>
  } else if (status === 'error') {
    content = <Card className="space-y-3 py-12! text-center"><Icon name="cloud_off" className="text-5xl! text-danger" /><h1 className="m-0 text-xl font-bold">{t('Cannot reach the database', 'تعذر الاتصال بقاعدة البيانات')}</h1><p className="mx-auto max-w-xl break-words text-muted">{loadError}</p><div className="flex justify-center"><Button icon="refresh" onClick={retry}>{t('Try again', 'حاول مرة أخرى')}</Button></div></Card>
  } else if (route === 'profile') {
    content = <Profile />
  } else if (user.role === 'doctor') {
    content = <DoctorPortal page={DOCTOR_ROUTES.has(route) ? route : 'dashboard'} />
  } else if (Page) {
    content = <Page />
  } else {
    content = <Card className="py-16! text-center"><Icon name={nav?.icon ?? 'help'} className="text-5xl! text-secondary" /><h1 className="text-xl font-bold">{nav ? t(nav.en, nav.ar) : t('Page not found', 'الصفحة غير موجودة')}</h1><p className="text-muted">{t('No design for this screen yet.', 'لا يوجد تصميم لهذه الشاشة بعد.')}</p></Card>
  }

  return <AppContext.Provider value={value}>
    <Layout route={route}>{content}</Layout>
    {message && <div role="status" className="fixed end-4 bottom-20 z-[70] max-w-sm rounded-xl bg-primary p-4 text-white shadow-xl lg:bottom-6"><div className="font-semibold">{message.title}</div><div className="text-xs opacity-80">{message.desc}</div></div>}
  </AppContext.Provider>
}
