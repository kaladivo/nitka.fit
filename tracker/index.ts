import { registerRootComponent } from 'expo'
import App from './src/App'
import DeleteProfile from './src/DeleteProfile'

const deletion = ['/delete-profile', '/delete-profile/'].includes(window.location.pathname)
registerRootComponent(deletion ? DeleteProfile : App)
