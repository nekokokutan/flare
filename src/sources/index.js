module.exports = Object.fromEntries(
  [require('./youtube'), require('./twitch'), require('./instagram'), require('./x'), require('./kick'), require('./bluesky'), require('./vgen'), require('./rss')].map((n) => [n.id, n])
);
