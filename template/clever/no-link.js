// Expo gives every app a link of its own and opens it through that, so iOS asks "Open in ...?".
// Without one, Expo starts the app directly. Set `scheme` in app.json if your app needs links.
const { withInfoPlist } = require('expo/config-plugins');

module.exports = (config) =>
  config.scheme ? config : withInfoPlist(config, (c) => {
    delete c.modResults.CFBundleURLTypes;
    return c;
  });
