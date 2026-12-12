import { useEffect, useState } from 'react'
import Layout from './components/Layout'
import { Card, Icon } from './components/ui'
import { AppContext } from './context'
import { INITIAL_COHORTS, INITIAL_COURSES, INITIAL_ROOMS } from './data'
import { NAV } from './nav'
import Availability from './pages/Availability'
import Cohorts from './pages/Cohorts'
import Constraints from './pages/Constraints'
import Courses from './pages/Courses'
import Dashboard from './pages/Dashboard'
import Doctors from './pages/Doctors'
import Rooms from './pages/Rooms'
import Scheduler from './pages/Scheduler'
import Timetable from './pages/Timetable'

const PAGES = {
  dashboard: Dashboard,
  doctors: Doctors,
  courses: Courses,
  cohorts: Cohorts,
  rooms: Rooms,
  availability: Availability,
  constraints: Constraints,
  scheduler: Scheduler,
  timetable: Timetable,
}

const getRoute = () => window.location.hash.replace('#/', '') || 'dashboard'

export default function App() {
  const [route, setRoute] = useState(getRoute)
  const [lang, setLang] = useState('en')
  const [message, setMessage] = useState(null)
  // Shared data: every page reads and edits the same lists (kept until the page is reloaded).
  const [cohorts, setCohorts] = useState(INITIAL_COHORTS)
  const [courses, setCourses] = useState(INITIAL_COURSES)
  const [rooms, setRooms] = useState(INITIAL_ROOMS)
  const [placements, setPlacements] = useState({}) // session id -> { day, slot, room }

  useEffect(() => {
    const onHash = () => {
      setRoute(getRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(timer)
  }, [message])

  const t = (en, ar) => (lang === 'ar' ? ar : en)
  const toast = (title, desc) => setMessage({ title, desc })

  const Page = PAGES[route]
  const nav = NAV.find((item) => item.path === route)

  return (
    <AppContext.Provider value={{ t, lang, setLang, toast, cohorts, setCohorts, courses, setCourses, rooms, setRooms, placements, setPlacements }}>
      <Layout route={route}>
        {Page ? (
          <Page />
        ) : (
          <Card className="py-16! text-center">
            <Icon name={nav?.icon ?? 'help'} className="text-5xl! text-secondary" />
            <h1 className="text-xl font-bold">{nav ? t(nav.en, nav.ar) : t('Page not found', 'الصفحة غير موجودة')}</h1>
            <p className="text-muted">{t('No design for this screen yet.', 'لا يوجد تصميم لهذه الشاشة بعد.')}</p>
          </Card>
        )}
      </Layout>
      {message && (
        <div role="status" className="fixed end-4 bottom-20 z-[70] max-w-sm rounded-xl bg-primary p-4 text-white shadow-xl lg:bottom-6">
          <div className="font-semibold">{message.title}</div>
          <div className="text-xs opacity-80">{message.desc}</div>
        </div>
      )}
    </AppContext.Provider>
  )
}
