import { createContext, useContext } from 'react'

export const AppContext = createContext(null)

// t('English', 'عربي') | toast('title', 'description')
export const useApp = () => useContext(AppContext)
