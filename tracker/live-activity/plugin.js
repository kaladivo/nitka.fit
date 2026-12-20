const { withAppDelegate, withFinalizedMod } = require('expo/config-plugins')
const { execFileSync } = require('node:child_process')

function installReminders(mod) {
  const app = mod.modResults
  const launch = 'return super.application(application, didFinishLaunchingWithOptions: launchOptions)'
  if (app.contents.includes('Reminders.shared.install()')) return mod
  if (!app.contents.includes(launch)) throw new Error('Unable to install Nitka notification delegate')
  app.contents = app.contents.replace(launch, launch.replace('return ', 'let launched = ') +
    '\n    Reminders.shared.install()\n    return launched')
  return mod
}

module.exports = config => withFinalizedMod(withAppDelegate(config, installReminders), ['ios', mod => {
  execFileSync('ruby', ['../live-activity/target.rb', config.version, config.ios.buildNumber || '1'], {
    cwd: mod.modRequest.platformProjectRoot, stdio: 'inherit',
  })
  return mod
}])
