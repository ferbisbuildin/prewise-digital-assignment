// Loaded before every test file: keeps the suite on the in-memory store so `npm test` never writes to a real database.
process.env.DATABASE_URL = "";
