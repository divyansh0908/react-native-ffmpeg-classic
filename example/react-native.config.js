// Link local source packages; the environment flag enables the optional native plugin.
const path = require('path');
const packages = ['core'];
if (process.env.MEDIA_FORGE_FFMPEG === '1') packages.push('ffmpeg');
const dependencies = {};
for (const dir of packages) {
  const root = path.resolve(__dirname, '../packages', dir);
  dependencies[require(path.join(root, 'package.json')).name] = { root };
}
module.exports = { dependencies };
