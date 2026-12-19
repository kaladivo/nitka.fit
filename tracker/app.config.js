module.exports = ({ config }) => {
  if (process.env.NITKA_APP_GROUP === '1') {
    config.ios.entitlements = { ...config.ios.entitlements, 'com.apple.security.application-groups': ['group.fit.nitka.tracker'] }
  }
  return config
}
