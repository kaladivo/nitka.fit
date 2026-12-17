const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
for (const folder of ['shared', 'assets', 'skill']) config.watchFolders.push(path.resolve(__dirname, '..', folder))
module.exports = config
