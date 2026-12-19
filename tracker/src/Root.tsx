import App from './App'
import DeleteProfile from './DeleteProfile'

const deletion = ['/delete-profile', '/delete-profile/'].includes(window.location.pathname)
export default deletion ? DeleteProfile : App
