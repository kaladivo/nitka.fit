const { withFinalizedMod } = require('expo/config-plugins')
const { execFileSync } = require('node:child_process')

module.exports = config => withFinalizedMod(config, ['ios', mod => {
  execFileSync('ruby', ['../live-activity/target.rb', config.version, config.ios.buildNumber || '1'], {
    cwd: mod.modRequest.platformProjectRoot, stdio: 'inherit',
  })
  return mod
}])
