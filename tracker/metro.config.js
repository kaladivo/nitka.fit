const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')]
for (const folder of ['shared', 'assets', 'skill', 'sync']) config.watchFolders.push(path.resolve(__dirname, '..', folder))
// Resolve one Evolu runtime for the tracker and the shared sync sources.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name.startsWith('@evolu/common')) {
    return context.resolveRequest({ ...context, originModulePath: __filename }, name, platform)
  }
  return context.resolveRequest(context, name, platform)
}
module.exports = config
