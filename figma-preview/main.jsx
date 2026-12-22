import React from 'react'
import { createRoot } from 'react-dom/client'
import 'material-symbols/outlined.css'
import '../src/index.css'
import { AppContext } from '../src/context'
import { DEFAULT_SCHEDULE } from '../src/scheduleConfig'
import Layout from '../src/components/Layout'
import Login from '../src/pages/Login'
import Dashboard from '../src/pages/Dashboard'
import Doctors from '../src/pages/Doctors'
import Courses from '../src/pages/Courses'
import Rooms from '../src/pages/Rooms'
import Timetable from '../src/pages/Timetable'
import Scheduler from '../src/pages/Scheduler'
import Constraints from '../src/pages/Constraints'
import Availability from '../src/pages/Availability'
import Departments from '../src/pages/Departments'
import Cohorts from '../src/pages/Cohorts'
import AcademicTitles from '../src/pages/AcademicTitles'
import ScheduleSettings from '../src/pages/ScheduleSettings'
import ChangeRequests from '../src/pages/ChangeRequests'
import Accounts from '../src/pages/Accounts'
import Profile from '../src/pages/Profile'
import { api } from '../src/api'

// The preview uses local display data for pages that normally load on mount.
api.get = async path => {
  if (path === '/doctor-users') return [
    {id:1,username:'admin',role:'admin',is_active:true},
    {id:2,username:'ahmed',role:'doctor',staff_code:'D01',is_active:true},
  ]
  if (path === '/change-requests') return []
  return []
}

// Local display data for the design preview. No server connection is used.
const doctors = [
  {id:'D01',en:'Dr. Ahmed Hassan',ar:'د. أحمد حسن',dept:'CS',title:'Dr',load:12,max:18,filed:true,courses:'CS301'},
  {id:'D02',en:'Dr. Sara Mohamed',ar:'د. سارة محمد',dept:'AI',title:'Dr',load:14,max:18,filed:true,courses:'AI402'},
  {id:'D03',en:'Dr. Mahmoud Khaled',ar:'د. محمود خالد',dept:'SE',title:'Dr',load:10,max:16,filed:false,courses:'SE201'},
]
const cohorts = [
  {id:1,dept:'CS',level:3,students:120,groups:4},
  {id:2,dept:'AI',level:4,students:90,groups:3},
  {id:3,dept:'SE',level:2,students:100,groups:4},
]
const rooms = [
  {id:1,en:'Lecture Hall A',ar:'مدرج أ',type:'hall',capacity:150,use:'lecture',tags:['Projector','Whiteboard']},
  {id:2,en:'Computer Lab 1',ar:'معمل ١',type:'lab',capacity:35,use:'both',tags:['Computers','Wi-Fi']},
  {id:3,en:'Lecture Hall B',ar:'مدرج ب',type:'hall',capacity:120,use:'lecture',tags:['Projector']},
]
const courses = [
  {code:'CS301',en:'Database Systems',ar:'قواعد البيانات',cohortId:1,lectures:1,sections:1,staff:'Dr. Ahmed Hassan'},
  {code:'AI402',en:'Neural Networks',ar:'الشبكات العصبية',cohortId:2,lectures:1,sections:1,staff:'Dr. Sara Mohamed'},
  {code:'SE201',en:'Object-Oriented Design',ar:'التصميم كائني التوجه',cohortId:3,lectures:1,sections:1,staff:'Dr. Mahmoud Khaled'},
]
const placements = {}
for (const [i,c] of courses.entries()) {
  placements[c.code+'-L1'] = {day:i,slot:i,room:1}
  const count = cohorts[i].groups
  for (let g=1;g<=count;g++) placements[c.code+'-S1-G'+g] = {day:(i+g)%6,slot:3,room:2}
}
const noop = () => {}
const t = (en) => en
const value = {
  t, lang:'en', setLang:noop, toast:noop, user:{role:'admin',name:'Admin',username:'admin'},
  logout:noop, setUser:noop, semester:{name:'Fall 2025'}, semesters:[{name:'Fall 2025'}],
  doctors, cohorts, rooms, courses, placements, scheduleSettings:DEFAULT_SCHEDULE,
  departments:[{code:'CS',en:'Computer Science',ar:'علوم الحاسب'},{code:'AI',en:'Artificial Intelligence',ar:'الذكاء الاصطناعي'},{code:'SE',en:'Software Engineering',ar:'هندسة البرمجيات'}],
  academicTitles:[{code:'DR',en:'Lecturer',ar:'مدرس',lecture:true,section:true},{code:'TA',en:'Teaching Assistant',ar:'معيد',lecture:false,section:true}],
  setDoctors:noop,setCohorts:noop,setRooms:noop,setCourses:noop,setPlacements:noop,
  setScheduleSettings:noop,setDepartments:noop,setAcademicTitles:noop,
}
const pages = {dashboard:Dashboard,doctors:Doctors,courses:Courses,rooms:Rooms,timetable:Timetable,scheduler:Scheduler,constraints:Constraints,availability:Availability,departments:Departments,cohorts:Cohorts,academicTitles:AcademicTitles,settings:ScheduleSettings,requests:ChangeRequests,accounts:Accounts,profile:Profile}
function Preview() {
  const route = new URLSearchParams(location.search).get('page') || 'dashboard'
  const Page = pages[route] || Dashboard
  if (route === 'login') return <Login t={t} onLogin={noop}/>
  return <AppContext.Provider value={value}><Layout route={route}><Page/></Layout></AppContext.Provider>
}
createRoot(document.getElementById('root')).render(<Preview/>)
