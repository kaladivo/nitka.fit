const { withAppDelegate, withXcodeProject } = require('expo/config-plugins')

function installReminders(mod) {
  const app = mod.modResults
  const launch = 'return super.application(application, didFinishLaunchingWithOptions: launchOptions)'
  if (app.contents.includes('Reminders.shared.install()')) return mod
  if (!app.contents.includes(launch)) throw new Error('Unable to install Nitka notification delegate')
  app.contents = app.contents.replace(launch, launch.replace('return ', 'let launched = ') +
    '\n    Reminders.shared.install()\n    return launched')
  return mod
}

function bundleWorkout(mod) {
  const project = mod.modResults
  const app = project.getFirstTarget().uuid
  const name = 'Bundle workout actions'
  if (!project.buildPhase(name, app)) {
    project.addBuildPhase([], 'PBXShellScriptBuildPhase', name, app, {
      shellPath: '/bin/sh',
      shellScript: 'sh "$PROJECT_DIR/../live-activity/bundle.sh"',
      alwaysOutOfDate: true,
    })
  }
  return mod
}

module.exports = config => withXcodeProject(withAppDelegate(config, installReminders), bundleWorkout)
