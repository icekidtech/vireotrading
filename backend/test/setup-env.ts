// Runs before any test file is imported: the app validates its environment at import time.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgres://not-used-in-tests';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.CORS_ORIGINS = 'http://localhost:3000';
