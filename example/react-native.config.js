const path = require('path');
const pkg = require('../package.json');

// Link the library from the repository root (no npm install needed).
// The CLI reads the library's own react-native.config.js from `root`.
module.exports = {
  dependencies: {
    [pkg.name]: {
      root: path.join(__dirname, '..'),
    },
  },
};
