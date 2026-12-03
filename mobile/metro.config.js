// Metro (el bundler de Expo). Además de mobile/, observa frontend/src para
// importar la geometría del diagrama que comparte con la web
// (src/lib/geometry.ts -> ../../../frontend/src/unitGeometry.ts). Esos
// archivos no importan paquetes, así que no hace falta tocar el resolver.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.watchFolders = [path.resolve(__dirname, '../frontend/src')]

module.exports = config
