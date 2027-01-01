module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId
  if (projectId) {
    config.extra = { ...config.extra, eas: { ...config.extra?.eas, projectId } }
    config.plugins = config.plugins.map(plugin => Array.isArray(plugin) && plugin[0] === 'expo-notifications'
      ? [plugin[0], { ...plugin[1], enableRemoteNotifications: true }] : plugin)
  }
  if (process.env.NITKA_APP_GROUP === '1') {
    config.ios.entitlements = { ...config.ios.entitlements, 'com.apple.security.application-groups': ['group.fit.nitka.tracker'] }
  }
  return config
}
