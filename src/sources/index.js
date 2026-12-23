module.exports = Object.fromEntries(
  [require('./youtube'), require('./twitch'), require('./instagram'), require('./x'), require('./telegram'), require('./pinterest'), require('./kick'), require('./bluesky'), require('./vgen'), require('./rss'), require('./page')].map((n) => [n.id, n])
);
