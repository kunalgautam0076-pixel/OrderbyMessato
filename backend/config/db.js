// Dummy db.js to prevent crashes while migrating to Mongo
module.exports = {
  query: async () => [[]],
  execute: async () => [[]],
  getConnection: async () => ({
    query: async () => [[]],
    release: () => {},
    commit: async () => {},
    rollback: async () => {},
    beginTransaction: async () => {}
  }),
  promise: () => ({
    query: async () => [[]],
    execute: async () => [[]]
  })
};
